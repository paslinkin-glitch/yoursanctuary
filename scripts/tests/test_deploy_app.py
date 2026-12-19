"""Offline tests for the guarded app/ deploy helper."""
from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import deploy_app  # noqa: E402


class FakeNotFound(Exception):
    def __init__(self):
        self.response = {
            "Error": {"Code": "NoSuchKey"},
            "ResponseMetadata": {"HTTPStatusCode": 404},
        }


class FakePaginator:
    def __init__(self, client):
        self.client = client

    def paginate(self, Bucket, Prefix="", Delimiter=None):
        keys = sorted(self.client.objects)
        if Delimiter:
            contents = []
            prefixes = set()
            for key in keys:
                if not key.startswith(Prefix):
                    continue
                rest = key[len(Prefix):]
                if "/" in rest:
                    prefixes.add(Prefix + rest.split("/", 1)[0] + "/")
                else:
                    contents.append(self.client.item(key))
            return [{
                "Contents": contents,
                "CommonPrefixes": [{"Prefix": prefix} for prefix in sorted(prefixes)],
            }]
        return [{"Contents": [self.client.item(key) for key in keys if key.startswith(Prefix)]}]


class FakeS3:
    def __init__(self):
        self.objects = {}
        self.put_calls = []
        self.copy_calls = []
        self.fail_on = None

    def seed(self, key, body, **meta):
        self.objects[key] = {
            "body": body.encode("utf-8") if isinstance(body, str) else body,
            "meta": {
                "ContentType": meta.get("ContentType", "text/plain; charset=utf-8"),
                "CacheControl": meta.get("CacheControl", "public, max-age=0, must-revalidate"),
                "ContentEncoding": meta.get("ContentEncoding", "identity"),
            },
        }

    def item(self, key):
        body = self.objects[key]["body"]
        return {
            "Key": key,
            "Size": len(body),
            "ETag": '"' + hashlib.md5(body).hexdigest() + '"',
            "LastModified": datetime(2026, 12, 18, tzinfo=timezone.utc),
        }

    def get_paginator(self, name):
        if name != "list_objects_v2":
            raise AssertionError(name)
        return FakePaginator(self)

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            raise FakeNotFound()
        record = self.objects[Key]
        body = record["body"]
        return {
            "ContentLength": len(body),
            "ETag": '"' + hashlib.md5(body).hexdigest() + '"',
            "LastModified": datetime(2026, 12, 18, tzinfo=timezone.utc),
            **record["meta"],
        }

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise FakeNotFound()
        return {"Body": io.BytesIO(self.objects[Key]["body"])}

    def put_object(self, Bucket, Key, Body, **extra):
        if self.fail_on == Key:
            raise RuntimeError("simulated failure")
        data = Body if isinstance(Body, bytes) else Body.read()
        self.put_calls.append({"Bucket": Bucket, "Key": Key, "Body": data, **extra})
        encoding = extra.get("ContentEncoding", "")
        if encoding == "identity":
            # Timeweb/SDK records identity,aws-chunked on a streaming PUT.
            encoding = "identity,aws-chunked"
        meta = {
            "ContentType": extra.get("ContentType", "application/octet-stream"),
            "CacheControl": extra.get("CacheControl", ""),
            "ContentEncoding": encoding,
        }
        if "Metadata" in extra:
            meta["Metadata"] = dict(extra["Metadata"])
        self.objects[Key] = {"body": data, "meta": meta}

    def copy_object(self, Bucket, Key, CopySource, MetadataDirective, **extra):
        if Key not in self.objects:
            raise FakeNotFound()
        self.copy_calls.append({
            "Bucket": Bucket, "Key": Key, "CopySource": CopySource,
            "MetadataDirective": MetadataDirective, **extra,
        })
        meta = dict(self.objects[Key]["meta"])
        meta["ContentType"] = extra.get("ContentType", meta["ContentType"])
        meta["CacheControl"] = extra.get("CacheControl", meta["CacheControl"])
        meta["ContentEncoding"] = extra.get("ContentEncoding", meta["ContentEncoding"])
        if "Metadata" in extra:
            meta["Metadata"] = dict(extra["Metadata"])
        self.objects[Key]["meta"] = meta


class DeployAppTests(unittest.TestCase):
    def make_fixture(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        app = base / "app"
        (app / "assets").mkdir(parents=True)
        (app / "index.html").write_text("new index", encoding="utf-8")
        (app / "assets" / "app.css").write_text("same css", encoding="utf-8")
        (app / "sw.js").write_text("new sw", encoding="utf-8")
        env = base / "empty.env"
        env.write_text("", encoding="utf-8")
        fake = FakeS3()
        fake.seed("index.html", "old index",
                  ContentType="text/html; charset=utf-8",
                  ContentEncoding="aws-chunked")
        fake.seed("assets/app.css", "same css",
                  ContentType="text/css; charset=utf-8",
                  CacheControl="public, max-age=604800")
        fake.seed("unrelated.txt", "keep me",
                  ContentType="text/plain; charset=utf-8")
        fake.seed("assets/extra.webp", b"older asset",
                  ContentType="image/webp",
                  CacheControl="public, max-age=604800")
        fake.seed("new_relise_v2/video.mp4", b"media must stay untouched",
                  ContentType="video/mp4",
                  CacheControl="public, max-age=31536000, immutable")
        return base, app, env, fake

    def run_cli(self, args, fake, factory=None):
        factory = factory or (lambda _args: fake)
        out = io.StringIO()
        err = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = deploy_app.main(args, client_factory=factory)
        return code, out.getvalue(), err.getvalue()

    def test_dry_run_is_read_only(self):
        base, app, env, fake = self.make_fixture()
        before = {key: value["body"] for key, value in fake.objects.items()}
        code, out, err = self.run_cli([
            "--app-dir", str(app), "--env-file", str(env),
            "--backup-dir", str(base / "backup"),
        ], fake)
        self.assertEqual(code, 0, err)
        self.assertEqual(fake.put_calls, [])
        self.assertFalse((base / "backup").exists())
        self.assertEqual(before, {key: value["body"] for key, value in fake.objects.items()})
        self.assertIn("DRY-RUN", out)

    def test_apply_backs_up_changed_objects_and_uploads_every_file(self):
        base, app, env, fake = self.make_fixture()
        backup = base / "backup"
        code, out, err = self.run_cli([
            "--apply", "--no-public-check", "--app-dir", str(app),
            "--env-file", str(env), "--backup-dir", str(backup),
        ], fake)
        self.assertEqual(code, 0, err)
        self.assertIn("DEPLOY OK", out)
        self.assertEqual(len(fake.put_calls), 3)
        uploaded = {call["Key"]: call for call in fake.put_calls}
        self.assertEqual(set(uploaded), {"index.html", "assets/app.css", "sw.js"})
        self.assertEqual(uploaded["index.html"]["ContentType"], "text/html; charset=utf-8")
        self.assertEqual(uploaded["index.html"]["CacheControl"], "public, max-age=0, must-revalidate")
        self.assertEqual(uploaded["index.html"]["ContentEncoding"], "identity")
        self.assertEqual(uploaded["assets/app.css"]["CacheControl"], "public, max-age=604800")
        self.assertEqual(len(fake.copy_calls), 3)
        self.assertEqual(fake.objects["index.html"]["meta"]["ContentEncoding"], "identity")
        self.assertEqual(fake.objects["new_relise_v2/video.mp4"]["body"], b"media must stay untouched")

        self.assertTrue((backup / "objects" / "index.html").exists())
        self.assertEqual((backup / "objects" / "index.html").read_text(encoding="utf-8"), "old index")
        self.assertFalse((backup / "objects" / "assets" / "app.css").exists())
        manifest = json.loads((backup / "manifest.json").read_text(encoding="utf-8"))
        keys = {item["key"] for item in manifest["objects"]}
        self.assertIn("unrelated.txt", keys)
        self.assertIn("assets/extra.webp", keys)
        self.assertNotIn("new_relise_v2/video.mp4", keys)
        self.assertEqual(manifest["backed_up"], ["index.html"])

    def test_apply_stops_on_first_upload_error(self):
        base, app, env, fake = self.make_fixture()
        fake.fail_on = "index.html"
        code, out, err = self.run_cli([
            "--apply", "--no-public-check", "--app-dir", str(app),
            "--env-file", str(env), "--backup-dir", str(base / "backup"),
        ], fake)
        self.assertEqual(code, 1)
        self.assertIn("DEPLOY FAILED", err)
        self.assertEqual([call["Key"] for call in fake.put_calls], ["assets/app.css"])
        self.assertEqual(fake.objects["index.html"]["body"], b"old index")
        self.assertEqual(fake.objects["new_relise_v2/video.mp4"]["body"], b"media must stay untouched")

    def test_missing_credentials_names_fields_without_values(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(deploy_app.DeployError) as raised:
                deploy_app.make_client(deploy_app.parse_args([]))
        self.assertIn("S3_ACCESS_KEY", str(raised.exception))
        self.assertIn("S3_SECRET_KEY", str(raised.exception))


if __name__ == "__main__":
    unittest.main()

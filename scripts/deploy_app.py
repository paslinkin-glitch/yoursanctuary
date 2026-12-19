#!/usr/bin/env python3
"""Deploy the static app/ shell to the Timeweb S3 website bucket.

The default mode is a read-only dry run. --apply first saves every remote
object that will change into a backup directory, uploads the local tree with
the existing Content-Type/Cache-Control metadata, and verifies the stored
objects. Nothing is ever deleted from the bucket.

Credentials are read from the environment or from timeweb.env/.env. Their
values are never printed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BUCKET = "digital-sanctuary"
DEFAULT_ENDPOINT = "https://s3.twcstorage.ru"
DEFAULT_REGION = "ru-1"
DEFAULT_PUBLIC_URL = "https://digital-sanctuary.website.twcstorage.ru/"

TEXT_EXTENSIONS = {
    ".html", ".htm", ".js", ".css", ".json", ".svg", ".txt", ".md", ".xml",
}

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
}

SHELL_CACHE_CONTROL = "public, max-age=0, must-revalidate"
ASSET_CACHE_CONTROL = "public, max-age=604800"


class DeployError(RuntimeError):
    """A deployment step failed; the process must stop."""


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    with path.open(encoding="utf-8-sig") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if key:
                os.environ.setdefault(key, value.strip().strip('"').strip("'"))


def env_paths(args) -> list[Path]:
    if getattr(args, "env_file", None):
        return [Path(item).expanduser().resolve() for item in args.env_file]
    return [ROOT / "timeweb.env", ROOT / ".env"]


def resolve_settings(args) -> None:
    load_env_file_for_args(args)
    if not args.endpoint:
        args.endpoint = (os.environ.get("S3_ENDPOINT") or DEFAULT_ENDPOINT).rstrip("/")
    if not args.bucket:
        args.bucket = os.environ.get("S3_BUCKET") or DEFAULT_BUCKET
    if not args.region:
        args.region = os.environ.get("S3_REGION") or DEFAULT_REGION
    args.prefix = (args.prefix or "").strip("/")
    if not args.app_dir:
        args.app_dir = str(ROOT / "app")
    if not args.backup_dir:
        args.backup_dir = str(ROOT / "docs" / ("deploy-before-" + datetime.now().strftime("%Y-%m-%d")))
    if not args.public_url:
        args.public_url = DEFAULT_PUBLIC_URL


def load_env_file_for_args(args) -> None:
    for path in env_paths(args):
        load_env_file(path)


def make_client(args):
    import boto3
    from botocore.config import Config

    access = (os.environ.get("S3_ACCESS_KEY") or "").strip()
    secret = (os.environ.get("S3_SECRET_KEY") or "").strip()
    missing = [name for name, value in (("S3_ACCESS_KEY", access), ("S3_SECRET_KEY", secret)) if not value]
    if missing:
        raise DeployError("missing S3 credentials: " + ", ".join(missing))
    return boto3.client(
        "s3",
        endpoint_url=args.endpoint,
        region_name=args.region,
        aws_access_key_id=access,
        aws_secret_access_key=secret,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 5, "mode": "standard"},
        ),
    )


def md5_file(path: Path) -> str:
    digest = hashlib.md5()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def content_type_for(key: str) -> str:
    suffix = Path(key).suffix.lower()
    if suffix in CONTENT_TYPES:
        return CONTENT_TYPES[suffix]
    return "application/octet-stream"


def cache_control_for(key: str, remote: dict | None) -> str:
    if remote and remote.get("CacheControl"):
        return str(remote["CacheControl"])
    suffix = Path(key).suffix.lower()
    if suffix in (".html", ".htm", ".js", ".css", ".json"):
        return SHELL_CACHE_CONTROL
    return ASSET_CACHE_CONTROL


def is_not_found(error: Exception) -> bool:
    response = getattr(error, "response", {}) or {}
    code = str((response.get("Error") or {}).get("Code") or "")
    status = (response.get("ResponseMetadata") or {}).get("HTTPStatusCode")
    return code in ("404", "NoSuchKey", "NotFound") or status == 404


def remote_head(client, bucket: str, key: str) -> dict | None:
    try:
        return client.head_object(Bucket=bucket, Key=key)
    except Exception as error:  # botocore ClientError has .response
        if is_not_found(error):
            return None
        raise DeployError("head " + key + ": " + type(error).__name__)


def local_entries(app_dir: Path, prefix: str) -> list[dict]:
    if not app_dir.is_dir():
        raise DeployError("app directory not found: " + str(app_dir))
    entries = []
    for path in sorted(app_dir.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(app_dir).as_posix()
        key = (prefix + "/" + relative) if prefix else relative
        entries.append({
            "key": key,
            "relative": relative,
            "path": path,
            "size": path.stat().st_size,
            "md5": md5_file(path),
            "sha256": sha256_file(path),
        })
    if not entries:
        raise DeployError("app directory is empty: " + str(app_dir))
    return entries


def build_plan(client, bucket: str, app_dir: Path, prefix: str) -> list[dict]:
    entries = local_entries(app_dir, prefix)
    for entry in entries:
        head = remote_head(client, bucket, entry["key"])
        entry["remote"] = head
        if head is None:
            entry["status"] = "new"
        else:
            etag = str(head.get("ETag") or "").strip('"')
            same = (
                not etag.endswith("-")
                and etag.lower() == entry["md5"].lower()
                and int(head.get("ContentLength") or -1) == entry["size"]
            )
            entry["status"] = "same" if same else "changed"
        entry["upload_args"] = upload_args(entry)
    return entries


def upload_args(entry: dict) -> dict:
    remote = entry.get("remote") or {}
    args = {
        "ContentType": remote.get("ContentType") or content_type_for(entry["key"]),
        "CacheControl": cache_control_for(entry["key"], remote),
        "ContentEncoding": "identity",
    }
    for field in ("ContentDisposition", "ContentLanguage"):
        if remote.get(field):
            args[field] = remote[field]
    if remote.get("Metadata"):
        args["Metadata"] = dict(remote["Metadata"])
    return args


def list_scope_objects(client, bucket: str, prefixes: list[str]) -> dict[str, dict]:
    objects: dict[str, dict] = {}
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Delimiter="/"):
        for item in page.get("Contents", []) or []:
            objects[item["Key"]] = {
                "key": item["Key"],
                "size": item.get("Size"),
                "etag": str(item.get("ETag") or "").strip('"'),
                "last_modified": item.get("LastModified").isoformat() if hasattr(item.get("LastModified"), "isoformat") else item.get("LastModified"),
            }
    for prefix in prefixes:
        for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
            for item in page.get("Contents", []) or []:
                objects[item["Key"]] = {
                    "key": item["Key"],
                    "size": item.get("Size"),
                    "etag": str(item.get("ETag") or "").strip('"'),
                    "last_modified": item.get("LastModified").isoformat() if hasattr(item.get("LastModified"), "isoformat") else item.get("LastModified"),
                }
    return objects


def backup_plan(client, bucket: str, plan: list[dict], backup_dir: Path, prefix: str = "") -> list[str]:
    if backup_dir.exists() and any(backup_dir.iterdir()):
        raise DeployError("backup directory is not empty: " + str(backup_dir))
    prefixes = sorted({entry["key"].split("/", 1)[0] + "/" for entry in plan if "/" in entry["key"]})
    scope = list_scope_objects(client, bucket, prefixes)
    changed = [entry for entry in plan if entry["status"] in ("changed", "new")]
    saved = []
    backup_dir.mkdir(parents=True, exist_ok=True)
    for entry in changed:
        if not entry.get("remote"):
            continue
        body = client.get_object(Bucket=bucket, Key=entry["key"])["Body"].read()
        target = backup_dir / "objects" / entry["relative"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        saved.append(entry["key"])
    manifest = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "bucket": bucket,
        "prefix": prefix,
        "objects": [scope[key] for key in sorted(scope)],
        "backed_up": sorted(saved),
        "plan": [
            {
                "key": entry["key"],
                "status": entry["status"],
                "size": entry["size"],
                "md5": entry["md5"],
                "remote_etag": (entry.get("remote") or {}).get("ETag"),
            }
            for entry in plan
        ],
    }
    (backup_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return saved


def upload_plan(client, bucket: str, plan: list[dict], apply: bool) -> list[str]:
    if not apply:
        return []
    uploaded = []
    for entry in plan:
        body = entry["path"].read_bytes()
        try:
            client.put_object(Bucket=bucket, Key=entry["key"], Body=body, **entry["upload_args"])
        except Exception as error:
            raise DeployError("upload " + entry["key"] + ": " + type(error).__name__)
        uploaded.append(entry["key"])
        print("uploaded", entry["key"], "(" + str(entry["size"]) + " bytes)")
    return uploaded


def normalize_metadata(client, bucket: str, plan: list[dict]) -> None:
    """Copy each key onto itself with a clean Content-Encoding.

    A streaming PUT may make the SDK append ``aws-chunked``; CopyObject with
    MetadataDirective=REPLACE stores the intended header without rewriting
    the body.
    """
    for entry in plan:
        params = {
            "Bucket": bucket,
            "Key": entry["key"],
            "CopySource": {"Bucket": bucket, "Key": entry["key"]},
            "MetadataDirective": "REPLACE",
        }
        params.update(entry["upload_args"])
        try:
            client.copy_object(**params)
        except Exception as error:
            raise DeployError("metadata " + entry["key"] + ": " + type(error).__name__)


def verify_stored(client, bucket: str, plan: list[dict]) -> None:
    for entry in plan:
        head = remote_head(client, bucket, entry["key"])
        if head is None:
            raise DeployError("verify missing: " + entry["key"])
        if int(head.get("ContentLength") or -1) != entry["size"]:
            raise DeployError("verify size: " + entry["key"])
        etag = str(head.get("ETag") or "").strip('"')
        if etag.lower() != entry["md5"].lower():
            raise DeployError("verify etag: " + entry["key"])
        wanted = entry["upload_args"]
        if str(head.get("ContentType") or "") != wanted["ContentType"]:
            raise DeployError("verify content-type: " + entry["key"])
        if str(head.get("CacheControl") or "") != wanted["CacheControl"]:
            raise DeployError("verify cache-control: " + entry["key"])
        encoding = str(head.get("ContentEncoding") or "")
        if encoding.lower() not in ("", "identity"):
            raise DeployError("verify content-encoding: " + entry["key"])


def verify_public(url: str, plan: list[dict], attempts: int = 8, delay: float = 2.0) -> None:
    pending = [entry for entry in plan if Path(entry["key"]).suffix.lower() in TEXT_EXTENSIONS]
    last_error = ""
    for attempt in range(attempts):
        remaining = []
        for entry in pending:
            target = url.rstrip("/") + "/" + quote(entry["key"], safe="/")
            target += "?deploycheck=" + str(int(time.time() * 1000)) + "-" + str(attempt)
            request = urllib.request.Request(target, headers={
                "Cache-Control": "no-cache",
                "Pragma": "no-cache",
                "User-Agent": "yoursanctuary-deploy-check",
            })
            try:
                with urllib.request.urlopen(request, timeout=20) as response:
                    body = response.read()
                if hashlib.sha256(body).hexdigest() != entry["sha256"]:
                    remaining.append(entry["key"])
                    last_error = "content mismatch: " + entry["key"]
            except Exception as error:
                remaining.append(entry["key"])
                last_error = "fetch " + entry["key"] + ": " + type(error).__name__
        pending = remaining
        if not pending:
            return
        if attempt + 1 < attempts:
            time.sleep(delay)
    raise DeployError("public verification failed: " + (last_error or "unknown"))


def print_plan(plan: list[dict], apply: bool) -> None:
    counts = {"same": 0, "changed": 0, "new": 0}
    for entry in plan:
        counts[entry["status"]] += 1
    print("mode", "APPLY" if apply else "DRY-RUN")
    print("files", len(plan), "same", counts["same"], "changed", counts["changed"], "new", counts["new"])
    for entry in plan:
        if entry["status"] != "same" or apply:
            print(entry["status"], entry["key"], entry["size"])
    if not apply:
        print("DRY-RUN: no files were written to S3 and no backup was created")


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Deploy app/ to the Timeweb S3 website bucket.")
    parser.add_argument("--apply", action="store_true", help="upload; without it the command is a read-only dry run")
    parser.add_argument("--app-dir", default="")
    parser.add_argument("--bucket", default="")
    parser.add_argument("--endpoint", default="")
    parser.add_argument("--region", default="")
    parser.add_argument("--prefix", default="")
    parser.add_argument("--backup-dir", default="")
    parser.add_argument("--env-file", action="append", default=[])
    parser.add_argument("--public-url", default="")
    parser.add_argument("--no-public-check", action="store_true")
    parser.add_argument("--fix-metadata", action="store_true", help="rewrite Content-Encoding on already uploaded objects without re-uploading")
    return parser.parse_args(argv)


def main(argv=None, client_factory=None) -> int:
    args = parse_args(argv)
    try:
        resolve_settings(args)
        client = (client_factory or make_client)(args)
        plan = build_plan(client, args.bucket, Path(args.app_dir).resolve(), args.prefix)
        if args.fix_metadata:
            if not args.apply:
                print("DRY-RUN: metadata fix would touch", len(plan), "objects")
                return 0
            normalize_metadata(client, args.bucket, plan)
            verify_stored(client, args.bucket, plan)
            if not args.no_public_check:
                verify_public(args.public_url, plan)
                print("public verification OK (text assets)")
            print("METADATA OK", "files", len(plan))
            return 0
        print_plan(plan, args.apply)
        if not args.apply:
            return 0
        backup_dir = Path(args.backup_dir).resolve()
        saved = backup_plan(client, args.bucket, plan, backup_dir, args.prefix)
        print("backup", str(backup_dir), "objects", len(saved))
        upload_plan(client, args.bucket, plan, True)
        normalize_metadata(client, args.bucket, plan)
        verify_stored(client, args.bucket, plan)
        if not args.no_public_check:
            verify_public(args.public_url, plan)
            print("public verification OK (text assets)")
        print("DEPLOY OK", "files", len(plan), "backed_up", len(saved))
        return 0
    except DeployError as error:
        print("DEPLOY FAILED: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

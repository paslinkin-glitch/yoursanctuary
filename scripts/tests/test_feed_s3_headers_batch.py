"""Offline tests for the batched feed S3 header migration helper."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import feed_s3_headers_batch as batch  # noqa: E402


def acl(owner="OWNER", public=False):
    grants = [{
        "Grantee": {"Type": "CanonicalUser", "ID": owner},
        "Permission": "FULL_CONTROL",
    }]
    if public:
        grants.insert(0, {
            "Grantee": {"Type": "Group", "URI": "http://acs.amazonaws.com/groups/global/AllUsers"},
            "Permission": "READ",
        })
    return {"Owner": {"ID": owner}, "Grants": grants}


class FeedS3HeadersBatchTests(unittest.TestCase):
    def test_snapshot_comparison_normalizes_integer_lengths(self):
        self.assertEqual(
            batch.compare_snapshot({"content_length": "10"}, {"content_length": 10},
                                   ["content_length"]),
            [],
        )
        self.assertEqual(
            batch.compare_snapshot({"content_length": "10"}, {"content_length": 11},
                                   ["content_length"]),
            ["content_length: '10' -> '11'"],
        )

    def test_acl_states_and_hashes(self):
        self.assertEqual(batch.acl_state(acl())[0], "private")
        self.assertEqual(batch.acl_state(acl(public=True))[0], "public-read")
        self.assertNotEqual(batch.acl_sha256(acl()), batch.acl_sha256(acl(public=True)))
        self.assertEqual(batch.acl_sha256(acl()), batch.acl_sha256(acl()))

    def test_unknown_extra_grant_is_rejected(self):
        extra = acl()
        extra["Grants"].append({
            "Grantee": {"Type": "CanonicalUser", "ID": "OTHER"},
            "Permission": "READ",
        })
        self.assertEqual(batch.acl_state(extra)[0], "unknown")
        with self.assertRaises(batch.MigrationError):
            batch.build_params("bucket", "key", {}, "unknown", "identity",
                               batch.EXPECTED_CACHE_CONTROL, batch.EXPECTED_CONTENT_TYPE)

    def test_build_params_preserves_metadata_and_only_public_acl(self):
        head = {
            "Metadata": {"rendition": "720"},
            "ContentDisposition": "inline",
            "ContentLanguage": "ru",
        }
        private = batch.build_params(
            "bucket", "key", head, "private", "identity",
            batch.EXPECTED_CACHE_CONTROL, batch.EXPECTED_CONTENT_TYPE,
        )
        self.assertNotIn("ACL", private)
        self.assertEqual(private["Metadata"], {"rendition": "720"})
        self.assertEqual(private["ContentEncoding"], "identity")
        self.assertEqual(private["ContentDisposition"], "inline")
        self.assertEqual(private["ContentLanguage"], "ru")

        public = batch.build_params(
            "bucket", "key", head, "public-read", None,
            batch.EXPECTED_CACHE_CONTROL, batch.EXPECTED_CONTENT_TYPE,
        )
        self.assertEqual(public["ACL"], "public-read")
        self.assertNotIn("ContentEncoding", public)

    def test_restore_log_includes_failed_keys(self):
        class FakePath:
            def read_text(self, encoding=None):
                return "\n".join([
                    json.dumps({"event": "key", "key": "a", "status": "ok"}),
                    json.dumps({"event": "error", "key": "b", "error": "boom"}),
                    json.dumps({"event": "key", "key": "a", "status": "ok"}),
                ]) + "\n"

        self.assertEqual(batch.keys_from_apply_log(FakePath()), ["a", "b"])

    def test_unsupported_object_fields_are_rejected(self):
        with self.assertRaises(batch.MigrationError):
            batch.check_unsupported_fields({"Expires": "tomorrow"})
        with self.assertRaises(batch.MigrationError):
            batch.check_unsupported_fields({"TagCount": 2})
        batch.check_unsupported_fields({"ContentType": "video/mp4", "Metadata": {}})


if __name__ == "__main__":
    unittest.main()

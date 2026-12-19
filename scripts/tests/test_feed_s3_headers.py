"""Offline tests for the feed S3 header audit/repair helper."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import feed_s3_headers  # noqa: E402


class FeedS3HeadersTests(unittest.TestCase):
    def test_aws_chunked_and_no_cache_are_reported(self):
        issues = feed_s3_headers.issues_for_head({
            "ContentEncoding": "aws-chunked",
            "CacheControl": "no-cache",
            "ContentType": "video/mp4",
        })
        self.assertIn("content_encoding:aws-chunked", issues)
        self.assertIn("cache_control:no-cache", issues)
        self.assertNotIn("content_type:video/mp4", issues)

    def test_clean_headers_need_no_repair(self):
        self.assertEqual(feed_s3_headers.issues_for_head({
            "ContentType": "video/mp4",
            "CacheControl": "public, max-age=31536000, immutable",
        }), [])

    def test_repair_sets_identity_and_immutable_cache_and_keeps_metadata(self):
        params = feed_s3_headers.build_copy_request(
            "digital-sanctuary",
            "new_relise_v2/story 1/1-01-720.mp4",
            {
                "Metadata": {"source-id": "ys14-01"},
                "ContentDisposition": "inline",
                "ContentLanguage": "ru",
            },
            acl="public-read",
        )
        self.assertEqual(params["MetadataDirective"], "REPLACE")
        self.assertEqual(params["Metadata"], {"source-id": "ys14-01"})
        self.assertEqual(params["ContentEncoding"], "identity")
        self.assertEqual(params["CacheControl"], "public, max-age=31536000, immutable")
        self.assertEqual(params["ContentType"], "video/mp4")
        self.assertEqual(params["ACL"], "public-read")
        self.assertEqual(params["ContentDisposition"], "inline")
        self.assertEqual(params["ContentLanguage"], "ru")
        self.assertEqual(params["CopySource"], {
            "Bucket": "digital-sanctuary",
            "Key": "new_relise_v2/story 1/1-01-720.mp4",
        })

    def test_empty_acl_is_omitted(self):
        params = feed_s3_headers.build_copy_request(
            "digital-sanctuary", "new_relise_v2/x.mp4", {}, acl="",
        )
        self.assertNotIn("ACL", params)

    def test_video_key_iteration_skips_non_video_files_and_duplicates(self):
        class Paginator:
            def paginate(self, Bucket, Prefix):
                return [{
                    "Contents": [
                        {"Key": "new_relise_v2/a.mp4"},
                        {"Key": "new_relise_v2/a.mp4"},
                        {"Key": "new_relise_v2/b.txt"},
                        {"Key": "new_relise_v2/c.webm"},
                    ]
                }]

        class Client:
            def get_paginator(self, name):
                self.name = name
                return Paginator()

        self.assertEqual(list(feed_s3_headers.iter_video_keys(
            Client(), "digital-sanctuary", ["new_relise_v2/"],
        )), ["new_relise_v2/a.mp4", "new_relise_v2/c.webm"])


if __name__ == "__main__":
    unittest.main()

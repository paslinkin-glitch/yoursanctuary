"""Offline unit tests for the three cloud media downloaders.

No test downloads media, runs ffmpeg/ffprobe or touches S3. The URL opener is
replaced with an in-memory response so truncation, magic-byte, size and cleanup
rules can be checked without network access.
"""
from __future__ import annotations

import io
import json
import sys
import tempfile
import types
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
for entry in (str(SCRIPTS), str(ROOT)):
    if entry not in sys.path:
        sys.path.insert(0, entry)

import adaptive_video  # noqa: E402
import build_catalog  # noqa: E402
import https_fetch  # noqa: E402
import import_pexels  # noqa: E402
import video_pipeline  # noqa: E402

MP4_HEAD = b"\x00\x00\x00\x18ftypisom"


def video_bytes(size: int) -> bytes:
    if size < len(MP4_HEAD):
        raise ValueError("size is smaller than the MP4 head")
    return MP4_HEAD + b"\x00" * (size - len(MP4_HEAD))


def text_with_ftyp(size: int) -> bytes:
    head = b"x" * 20 + b"ftyp"
    return head + b"\x00" * (size - len(head))


class FakeResponse:
    def __init__(self, body: bytes, headers: dict | None = None, fail_after_reads: int | None = None):
        self._buffer = io.BytesIO(body)
        self.headers = headers or {}
        self._fail_after_reads = fail_after_reads
        self._reads = 0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, size: int = -1) -> bytes:
        self._reads += 1
        if self._fail_after_reads is not None and self._reads > self._fail_after_reads:
            raise OSError("connection reset")
        return self._buffer.read(size)

    def geturl(self) -> str:
        return "https://media.example.test/final.mp4"


def response(body: bytes, content_type: str = "video/mp4", length: int | None = None,
             extra: dict | None = None, fail_after_reads: int | None = None) -> FakeResponse:
    headers = {
        "Content-Type": content_type,
        "Content-Length": str(len(body) if length is None else length),
    }
    headers.update(extra or {})
    return FakeResponse(body, headers=headers, fail_after_reads=fail_after_reads)


def audio_only_probe() -> str:
    return json.dumps({
        "streams": [{"codec_type": "audio", "codec_name": "aac"}],
        "format": {"format_name": "mp4", "duration": "7.0", "size": "1000"},
    })


class VideoPipelineDownloadTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.target = Path(self.tmp.name) / "source.mp4"
        self.http = types.SimpleNamespace(user_agent="test-agent", timeout=5)
        self.cfg = {
            "filters": {"max_source_mb": 1},
            "download": {"download_retries": 1, "chunk_bytes": 32, "min_file_bytes": 16},
            "search": {"request_timeout_seconds": 5, "retry_backoff_seconds": 0},
        }

    def download(self, url_open, url="https://media.example.test/source.mp4"):
        with patch.object(video_pipeline, "open_https", url_open):
            return video_pipeline.download_file(self.http, url, self.target, self.cfg)

    def test_success_cleans_the_part_file(self):
        result = self.download(lambda *_args, **_kwargs: response(video_bytes(64)))
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["bytes"], 64)
        self.assertTrue(self.target.exists())
        self.assertEqual([p.name for p in Path(self.tmp.name).iterdir()], ["source.mp4"])

    def test_ftyp_inside_text_is_not_a_video_container(self):
        result = self.download(lambda *_args, **_kwargs: response(text_with_ftyp(64)))
        self.assertFalse(result["ok"])
        self.assertIn("not a known video container", result["error"])
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_html_content_type_is_rejected_before_writing(self):
        result = self.download(lambda *_args, **_kwargs: response(video_bytes(64), content_type="text/html"))
        self.assertFalse(result["ok"])
        self.assertIn("not a media response", result["error"])
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_http_url_is_rejected_without_a_request(self):
        calls = []
        result = self.download(
            lambda *_args, **_kwargs: calls.append(1),
            url="http://internal.example.test/source.mp4",
        )
        self.assertFalse(result["ok"])
        self.assertIn("only https", result["error"])
        self.assertEqual(calls, [])

    def test_declared_size_above_the_ceiling_is_rejected(self):
        result = self.download(
            lambda *_args, **_kwargs: response(video_bytes(64), length=2 * 1024 * 1024),
        )
        self.assertFalse(result["ok"])
        self.assertIn("file above ceiling", result["error"])
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_body_shorter_than_content_length_is_rejected(self):
        result = self.download(
            lambda *_args, **_kwargs: response(video_bytes(64), length=114),
        )
        self.assertFalse(result["ok"])
        self.assertIn("truncated download", result["error"])
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_a_file_without_a_video_stream_is_rejected_by_the_probe_parser(self):
        with patch.object(video_pipeline, "run_command", return_value=audio_only_probe()):
            with self.assertRaises(video_pipeline.PipelineError) as caught:
                video_pipeline.ffprobe(self.target)
        self.assertIn("no video stream", str(caught.exception))


class VideoPipelineFilterTests(unittest.TestCase):
    def test_http_file_url_is_filtered_before_download(self):
        cfg = {
            "filters": {
                "banned_words": [],
                "require_license": True,
                "min_duration_seconds": 3,
                "max_duration_seconds": 900,
                "max_source_mb": 300,
                "min_output_width": 1080,
            },
        }
        status, reason = video_pipeline.candidate_problem({
            "title": "forest",
            "file_url": "http://internal.example.test/source.mp4",
            "license": "CC BY 4.0",
        }, cfg)
        self.assertEqual(status, "SKIPPED_FILTER")
        self.assertEqual(reason, "insecure_file_url")
        status, reason = video_pipeline.candidate_problem({
            "title": "forest",
            "file_url": "https://media.example.test/source.mp4",
            "license": "CC BY 4.0",
        }, cfg)
        self.assertEqual((status, reason), ("", ""))


class BuildCatalogDownloadTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.target = Path(self.tmp.name) / "source.mp4"

    def download(self, url_open, url="https://media.example.test/source.mp4"):
        with patch.object(build_catalog, "open_https", url_open):
            return build_catalog.download(url, self.target)

    def test_success_cleans_the_part_file(self):
        written = self.download(lambda *_args, **_kwargs: response(video_bytes(200_001)))
        self.assertEqual(written, 200_001)
        self.assertTrue(self.target.exists())
        self.assertEqual([p.name for p in Path(self.tmp.name).iterdir()], ["source.mp4"])

    def test_network_failure_removes_the_part_file(self):
        fake = response(video_bytes(200_001), fail_after_reads=1)
        with self.assertRaises(OSError):
            self.download(lambda *_args, **_kwargs: fake)
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_html_content_type_is_rejected(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(video_bytes(200_001), content_type="text/html"))
        self.assertIn("not a media response", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_http_url_is_rejected(self):
        with self.assertRaises(ValueError) as caught:
            self.download(lambda *_args, **_kwargs: None, url="http://internal.example.test/source.mp4")
        self.assertIn("only https", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_text_with_ftyp_is_not_a_video_container(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(text_with_ftyp(200_001)))
        self.assertIn("not a known video container", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_body_shorter_than_content_length_is_rejected(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(video_bytes(200_001), length=200_051))
        self.assertIn("truncated", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_audio_only_file_is_rejected_by_the_probe_parser(self):
        with patch.object(build_catalog, "run", return_value=audio_only_probe()):
            with self.assertRaises(RuntimeError) as caught:
                build_catalog.ffprobe(self.target)
        self.assertIn("no video stream", str(caught.exception))


class ImportPexelsDownloadTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.target = Path(self.tmp.name) / "source.mp4"
        throttle = patch.object(import_pexels, "throttle", lambda: None)
        throttle.start()
        self.addCleanup(throttle.stop)

    def download(self, url_open, url="https://media.example.test/source.mp4"):
        with patch.object(import_pexels, "open_https", url_open):
            return import_pexels.stream_download(url, self.target)

    def test_success_cleans_the_part_file(self):
        written = self.download(lambda *_args, **_kwargs: response(video_bytes(300_001)))
        self.assertEqual(written, 300_001)
        self.assertTrue(self.target.exists())
        self.assertEqual([p.name for p in Path(self.tmp.name).iterdir()], ["source.mp4"])

    def test_text_with_ftyp_is_not_a_video_container(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(text_with_ftyp(300_001)))
        self.assertIn("not a known video container", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_body_shorter_than_content_length_is_rejected(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(video_bytes(300_001), length=300_051))
        self.assertIn("truncated", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_html_content_type_is_rejected(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(video_bytes(300_001), content_type="text/html"))
        self.assertIn("not a video response", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_http_url_is_rejected(self):
        with self.assertRaises(ValueError) as caught:
            self.download(lambda *_args, **_kwargs: None, url="http://internal.example.test/source.mp4")
        self.assertIn("only https", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_declared_size_above_the_ceiling_is_rejected(self):
        with self.assertRaises(RuntimeError) as caught:
            self.download(lambda *_args, **_kwargs: response(video_bytes(300_001),
                                                             length=import_pexels.MAX_SOURCE_BYTES + 1))
        self.assertIn("too heavy", str(caught.exception))
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_audio_only_file_is_rejected_by_the_probe_parser(self):
        with patch.object(import_pexels, "run", return_value=audio_only_probe()):
            with self.assertRaises(RuntimeError) as caught:
                import_pexels.ffprobe(self.target)
        self.assertIn("no video stream", str(caught.exception))

    def test_http_candidates_are_ignored_before_download(self):
        found = {}
        import_pexels.add_candidate(found, "http://media.example.test/a.mp4")
        self.assertEqual(found, {})
        import_pexels.add_candidate(found, "https://media.example.test/a.mp4")
        self.assertEqual(list(found), ["https://media.example.test/a.mp4"])


class AdaptiveVideoUploadTests(unittest.TestCase):
    def test_only_filter_accepts_item_ids_and_keys(self):
        jobs = [
            {"id": "p02-16", "key": "new_relise_v2/story 1/1-16.mp4"},
            {"id": "u-01", "key": "new_relise_v2/anima_animus/new-08.mp4"},
        ]
        self.assertEqual(adaptive_video.select_jobs(jobs, ["p02-16"]), [jobs[0]])
        self.assertEqual(adaptive_video.select_jobs(jobs, ["new_relise_v2/anima_animus/new-08.mp4"]),
                         [jobs[1]])

    def test_new_renditions_are_uploaded_without_a_stored_transfer_encoding(self):
        stored = {}
        uploads = []

        class Client:
            def upload_file(self, path, bucket, key, ExtraArgs):
                uploads.append(ExtraArgs)
                stored[key] = Path(path).stat().st_size

        def download(_url, target):
            Path(target).write_bytes(b"x" * 60000)

        def encode(_source, target, _spec, _kbps):
            Path(target).write_bytes(b"y" * 30000)

        def probe(_path):
            return {"width": 720, "height": 1280, "duration": 7.0}

        item = {
            "id": "scene-01",
            "group": "test",
            "key": "mp4-720-new/scene-01.mp4",
            "url": "https://s3.example.test/digital-sanctuary/scene-01.mp4",
            "duration": 7.0,
        }
        with patch.object(adaptive_video, "s3_client", return_value=Client()), \
                patch.object(adaptive_video, "remote_size", return_value=100000), \
                patch.object(adaptive_video, "head_size", side_effect=lambda _client, key: stored.get(key, 0)), \
                patch.object(adaptive_video, "download", download), \
                patch.object(adaptive_video, "ffprobe", probe), \
                patch.object(adaptive_video, "encode", encode), \
                patch.object(adaptive_video, "log", lambda *_args: None), \
                patch.object(adaptive_video, "verify_public", lambda *_args: None):
            result = adaptive_video.process(item, True)
        self.assertEqual(len(result["outputs"]), 2)
        self.assertEqual(len(uploads), 2)
        self.assertTrue(all(item.get("ContentEncoding") == "identity" for item in uploads))


class HttpsRedirectTests(unittest.TestCase):
    def test_redirect_to_http_is_rejected(self):
        handler = https_fetch.HttpsOnlyRedirectHandler()
        request = urllib.request.Request("https://media.example.test/a.mp4")
        with self.assertRaises(urllib.error.HTTPError):
            handler.redirect_request(request, None, 302, "Found", {},
                                     "http://internal.example.test/a.mp4")

    def test_redirect_to_https_is_allowed(self):
        handler = https_fetch.HttpsOnlyRedirectHandler()
        request = urllib.request.Request("https://media.example.test/a.mp4")
        followed = handler.redirect_request(request, None, 302, "Found", {},
                                            "https://cdn.example.test/a.mp4")
        self.assertEqual(followed.full_url, "https://cdn.example.test/a.mp4")

    def test_require_https_rejects_http(self):
        with self.assertRaises(ValueError):
            https_fetch.require_https("http://media.example.test/a.mp4")
        self.assertEqual(https_fetch.require_https("https://media.example.test/a.mp4"),
                         "https://media.example.test/a.mp4")


if __name__ == "__main__":
    unittest.main()

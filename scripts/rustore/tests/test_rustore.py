"""Offline tests for the RuStore client, planner and versioning."""

from __future__ import annotations

import base64
import json
import tempfile
import threading
import unittest
from unittest import mock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from scripts.rustore import rustore_api
from scripts.rustore.planner import plan_release
from scripts.rustore.rustore_api import (
    RuStoreAPIError,
    RuStoreClient,
    VersionSummary,
    auth_signature,
    redact,
)
from scripts.rustore.versioning import (
    VersionError,
    compute_version_code,
    normalize_version_name,
    validate_version_code,
)

PACKAGE = "ru.yoursanctuary.android"


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, _format: str, *_args: object) -> None:  # silence test output
        return

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _serve(self, method: str) -> None:
        parsed = urlparse(self.path)
        body = self._read_body()
        owner: MockServer = self.server.owner  # type: ignore[attr-defined]
        owner.requests.append(
            {
                "method": method,
                "path": parsed.path,
                "query": parse_qs(parsed.query),
                "headers": {key.lower(): value for key, value in self.headers.items()},
                "body": body,
            }
        )
        status, payload, headers = owner.responder(method, parsed.path, parsed.query, body, self.headers)
        raw = json.dumps(payload).encode("utf-8") if payload is not None else b""
        self.send_response(status)
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802 - http.server API
        self._serve("GET")

    def do_POST(self) -> None:  # noqa: N802 - http.server API
        self._serve("POST")

    def do_DELETE(self) -> None:  # noqa: N802 - http.server API
        self._serve("DELETE")


class MockServer:
    def __init__(self) -> None:
        self.requests: list[dict] = []
        self.responses: list[tuple[int, object, dict]] = []
        self.auth_count = 0
        self.responder = self.default_responder
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.httpd.owner = self  # type: ignore[attr-defined]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def base_url(self) -> str:
        host, port = self.httpd.server_address[:2]
        return f"http://{host}:{port}"

    def __enter__(self) -> "MockServer":
        self.thread.start()
        return self

    def __exit__(self, *_exc: object) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=5)

    def default_responder(self, method: str, path: str, query: str, body: bytes, headers) -> tuple[int, object, dict]:
        if path == "/public/auth/":
            self.auth_count += 1
            return 200, {"code": "OK", "body": {"jwe": "test-token", "ttl": 900}}, {}
        if path == "/public/v1/application":
            return (
                200,
                {
                    "code": "OK",
                    "body": {
                        "content": [
                            {
                                "appId": 478564,
                                "packageName": PACKAGE,
                                "appName": "YOURSANCTUARY",
                                "appStatus": "PUBLISHED",
                                "versionCode": 8,
                                "versionName": "0.1.7",
                                "companyName": "YOURSANCTUARY",
                            }
                        ]
                    },
                },
                {},
            )
        if path.endswith("/version"):
            return 200, {"code": "OK", "body": {"content": [], "totalElements": 0}}, {}
        if path.endswith("/commit") or path.endswith("/publish"):
            return 200, {"code": "OK", "body": None}, {}
        if path.endswith("/apk"):
            return 200, {"code": "OK", "body": {"permissions": {}}}, {}
        return 404, {"code": "error", "message": "not found"}, {}


def make_client(server: MockServer, *, attempts: int = 3, sleep=None) -> RuStoreClient:
    return RuStoreClient(
        "1234567",
        "unused-private-key",
        base_url=server.base_url,
        max_attempts=attempts,
        signer=lambda message: b"signature-bytes",
        sleep=sleep or (lambda _seconds: None),
        timeout=5,
        upload_timeout=5,
    )


class AuthTests(unittest.TestCase):
    def test_auth_payload_and_token_cache(self) -> None:
        signed: list[bytes] = []

        def signer(message: bytes) -> bytes:
            signed.append(message)
            return b"signature-bytes"

        with MockServer() as server:
            client = RuStoreClient(
                "1234567",
                "unused",
                base_url=server.base_url,
                signer=signer,
                sleep=lambda _seconds: None,
                timeout=5,
            )
            self.assertEqual(client.authenticate(), "test-token")
            self.assertEqual(client.authenticate(), "test-token")
            self.assertEqual(server.auth_count, 1)
            auth_request = server.requests[0]
            body = json.loads(auth_request["body"])
            self.assertEqual(body["keyId"], "1234567")
            self.assertEqual(body["signature"], base64.b64encode(b"signature-bytes").decode())
            self.assertEqual(signed[0].decode(), f"1234567{body['timestamp']}")

    def test_401_refreshes_token_once(self) -> None:
        with MockServer() as server:
            calls = {"count": 0}
            original = server.responder

            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/v1/application":
                    calls["count"] += 1
                    if calls["count"] == 1:
                        return 401, {"code": "error", "message": "token expired"}, {}
                return original(method, path, query, body, headers)

            server.responder = responder
            client = make_client(server)
            apps = client.get_apps(PACKAGE)
            self.assertEqual(len(apps), 1)
            self.assertEqual(server.auth_count, 2)

    def test_retry_after_header(self) -> None:
        with MockServer() as server:
            calls = {"count": 0}
            delays: list[float] = []
            original = server.responder

            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/v1/application":
                    calls["count"] += 1
                    if calls["count"] == 1:
                        return 429, {"code": "error", "message": "rate limited"}, {"Retry-After": "1"}
                return original(method, path, query, body, headers)

            server.responder = responder
            client = make_client(server, sleep=delays.append)
            client.get_apps(PACKAGE)
            self.assertEqual(calls["count"], 2)
            self.assertTrue(delays and delays[0] >= 1.0)

    def test_retry_exhaustion(self) -> None:
        with MockServer() as server:
            original = server.responder

            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/v1/application":
                    return 503, {"code": "error", "message": "unavailable"}, {}
                return original(method, path, query, body, headers)

            server.responder = responder
            client = make_client(server, attempts=2)
            with self.assertRaises(RuStoreAPIError) as caught:
                client.get_apps(PACKAGE)
            self.assertEqual(caught.exception.status, 503)
            self.assertEqual(caught.exception.attempts, 2)


class ApiTests(unittest.TestCase):
    def test_versions_and_draft_creation(self) -> None:
        with MockServer() as server:
            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/auth/":
                    return server.default_responder(method, path, query, body, headers)
                if path == "/public/v1/application":
                    return 200, {"code": "OK", "body": {"content": [{"appId": 1, "packageName": PACKAGE, "appName": "YS", "versionCode": 8}]}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "GET":
                    return 200, {"code": "OK", "body": {"content": [{"versionId": 10, "versionCode": 8, "versionName": "0.1.7", "versionStatus": "ACTIVE"}]}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "POST":
                    captured["body"] = json.loads(body)
                    return 200, {"code": "OK", "body": 77}, {}
                return 404, {"code": "error", "message": "not found"}, {}

            captured: dict = {}
            server.responder = responder
            client = make_client(server)
            apps = client.get_apps(PACKAGE)
            self.assertEqual(apps[0].version_code, 8)
            versions = client.get_versions(PACKAGE)
            self.assertEqual(versions[0].status, "ACTIVE")
            version_id = client.create_version(PACKAGE, {"whatsNew": "test", "publishType": "MANUAL"})
            self.assertEqual(version_id, 77)
            self.assertEqual(captured["body"]["whatsNew"], "test")

    def test_upload_apk_multipart(self) -> None:
        with MockServer() as server:
            with tempfile.TemporaryDirectory() as directory:
                apk = Path(directory) / "app-release.apk"
                apk.write_bytes(b"APK-DATA-123")
                client = make_client(server)
                client.upload_apk(PACKAGE, 77, str(apk))
            upload = [item for item in server.requests if item["path"].endswith("/apk")][0]
            self.assertEqual(upload["method"], "POST")
            self.assertEqual(upload["query"]["isMainApk"], ["true"])
            self.assertIn(b"APK-DATA-123", upload["body"])
            self.assertIn(b'app-release.apk', upload["body"])

    def test_redacts_tokens_and_private_keys(self) -> None:
        text = 'token=test-token jwe="abcdef" -----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----'
        cleaned = redact(text, ["test-token"])
        self.assertNotIn("test-token", cleaned)
        self.assertNotIn("secret", cleaned)
        self.assertNotIn("abcdef", cleaned)


def version(version_id: int, code: int, status: str, testing_type: str | None = None) -> VersionSummary:
    return VersionSummary(
        version_id=version_id,
        version_code=code,
        version_name=f"0.2.{code}",
        status=status,
        publish_type="MANUAL",
        testing_type=testing_type,
        whats_new="test",
    )


class PlannerTests(unittest.TestCase):
    def test_no_active_version_blocks_first_release(self) -> None:
        plan = plan_release([], 1001)
        self.assertEqual(plan.action, "blocked")
        self.assertIn("NO_ACTIVE_VERSION", plan.blockers)

    def test_target_must_be_greater(self) -> None:
        plan = plan_release([version(1, 1001, "ACTIVE")], 1001)
        self.assertEqual(plan.action, "already_active")
        plan = plan_release([version(1, 1002, "ACTIVE")], 1001)
        self.assertEqual(plan.action, "blocked")
        self.assertIn("VERSION_CODE_NOT_GREATER", plan.blockers)

    def test_resume_draft(self) -> None:
        plan = plan_release([version(1, 1000, "ACTIVE"), version(2, 1001, "DRAFT")], 1001)
        self.assertEqual(plan.action, "resume_draft")
        self.assertEqual(plan.version_id, 2)

    def test_publish_ready(self) -> None:
        plan = plan_release([version(2, 1001, "READY_FOR_PUBLICATION")], 1001, publish_when_ready=True)
        self.assertEqual(plan.action, "publish_ready")

    def test_create_new(self) -> None:
        plan = plan_release([version(1, 1000, "ACTIVE")], 1001)
        self.assertEqual(plan.action, "create_new")
        self.assertTrue(plan.can_submit)

    def test_draft_type_conflict(self) -> None:
        plan = plan_release([version(1, 1001, "DRAFT", testing_type="BETA")], 1001, testing_type="release")
        self.assertEqual(plan.action, "blocked")
        self.assertIn("DRAFT_TESTING_TYPE_CONFLICT", plan.blockers)


class VersioningTests(unittest.TestCase):
    def test_compute_and_bounds(self) -> None:
        self.assertEqual(compute_version_code(1), 1001)
        self.assertEqual(compute_version_code(1, base=2000, offset=5), 2006)
        with self.assertRaises(VersionError):
            compute_version_code(0)
        self.assertEqual(validate_version_code(2_100_000_000), 2_100_000_000)
        with self.assertRaises(VersionError):
            validate_version_code(2_100_000_001)

    def test_version_name(self) -> None:
        self.assertEqual(normalize_version_name(" 0.2.1 "), "0.2.1")
        self.assertEqual(normalize_version_name(""), "0.2.0")
        with self.assertRaises(VersionError):
            normalize_version_name("bad/name")


class SignatureTests(unittest.TestCase):
    def test_auth_signature_is_base64(self) -> None:
        signature = auth_signature(lambda _message: b"\x01\x02", "key", "2026-01-01T00:00:00.000+00:00")
        self.assertEqual(signature, base64.b64encode(b"\x01\x02").decode())


class OrchestrationTests(unittest.TestCase):
    def _apk(self, directory: str) -> str:
        path = Path(directory) / "app-release.apk"
        path.write_bytes(b"APK-DATA-ORCH")
        return str(path)

    def _run_submit(self, server: MockServer, version_code: int = 1001):
        from scripts.rustore import release

        with tempfile.TemporaryDirectory() as directory:
            report = str(Path(directory) / "report.json")
            apk = self._apk(directory)
            with mock.patch.object(release, "client_from_env", lambda **_kwargs: make_client(server)):
                code = release.main(
                    [
                        "submit",
                        "--package", PACKAGE,
                        "--version-code", str(version_code),
                        "--apk", apk,
                        "--whats-new", "test release",
                        "--publish-type", "manual",
                        "--publish-when-ready",
                        "--wait-minutes", "0",
                        "--report", report,
                    ]
                )
            payload = json.loads(Path(report).read_text(encoding="utf-8"))
            return code, payload

    def test_submit_creates_uploads_and_publishes(self) -> None:
        with MockServer() as server:
            state = {"created": 0, "committed": False, "published": False}

            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/auth/":
                    return server.default_responder(method, path, query, body, headers)
                if path == "/public/v1/application":
                    return 200, {"code": "OK", "body": {"content": [{"appId": 1, "packageName": PACKAGE, "appName": "YS"}]}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "GET":
                    active = {"versionId": 10, "versionCode": 8, "versionName": "0.1.7", "versionStatus": "ACTIVE"}
                    if state["published"]:
                        current = {"versionId": 77, "versionCode": 1001, "versionName": "0.2.1", "versionStatus": "ACTIVE"}
                    elif state["committed"]:
                        current = {"versionId": 77, "versionCode": 1001, "versionName": "0.2.1", "versionStatus": "READY_FOR_PUBLICATION"}
                    elif state["created"]:
                        current = {"versionId": 77, "versionCode": 1001, "versionName": "0.2.1", "versionStatus": "DRAFT"}
                    else:
                        current = None
                    content = [active] + ([current] if current else [])
                    return 200, {"code": "OK", "body": {"content": content}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "POST":
                    state["created"] += 1
                    return 200, {"code": "OK", "body": 77}, {}
                if path.endswith("/apk"):
                    return 200, {"code": "OK", "body": {}}, {}
                if path.endswith("/commit"):
                    state["committed"] = True
                    return 200, {"code": "OK", "body": None}, {}
                if path.endswith("/publish"):
                    state["published"] = True
                    return 200, {"code": "OK", "body": None}, {}
                return 404, {"code": "error", "message": "not found"}, {}

            server.responder = responder
            code, report = self._run_submit(server)
            self.assertEqual(code, 0)
            self.assertEqual(state["created"], 1)
            self.assertTrue(state["committed"])
            self.assertTrue(state["published"])
            self.assertIn("draft_created", report["actions"])
            self.assertIn("apk_uploaded", report["actions"])
            self.assertIn("published", report["actions"])

    def test_submit_is_idempotent_after_publication(self) -> None:
        with MockServer() as server:
            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/auth/":
                    return server.default_responder(method, path, query, body, headers)
                if path == "/public/v1/application":
                    return 200, {"code": "OK", "body": {"content": [{"appId": 1, "packageName": PACKAGE, "appName": "YS"}]}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "GET":
                    return 200, {"code": "OK", "body": {"content": [{"versionId": 77, "versionCode": 1001, "versionName": "0.2.1", "versionStatus": "ACTIVE"}]}}, {}
                self.fail(f"unexpected write {method} {path}")

            server.responder = responder
            code, report = self._run_submit(server)
            self.assertEqual(code, 0)
            self.assertIn("already_active", report["actions"])

    def test_submit_blocks_without_active_version(self) -> None:
        with MockServer() as server:
            def responder(method: str, path: str, query: str, body: bytes, headers):
                if path == "/public/auth/":
                    return server.default_responder(method, path, query, body, headers)
                if path == "/public/v1/application":
                    return 200, {"code": "OK", "body": {"content": [{"appId": 1, "packageName": PACKAGE, "appName": "YS"}]}}, {}
                if path == f"/public/v1/application/{PACKAGE}/version" and method == "GET":
                    return 200, {"code": "OK", "body": {"content": []}}, {}
                self.fail(f"unexpected write {method} {path}")

            server.responder = responder
            code, report = self._run_submit(server)
            self.assertEqual(code, 3)
            self.assertIn("NO_ACTIVE_VERSION", report["blockers"])


if __name__ == "__main__":
    unittest.main()

"""Minimal, dependency-light client for the official RuStore Public API.

Only the publishing endpoints used by the release pipeline are implemented.
The client never prints or returns the private key, the JWE token or request
signatures. Errors carry the API ``code``/``message`` after redaction so a
failed GitHub Actions run stays useful without leaking credentials.
"""

from __future__ import annotations

import base64
import datetime as _dt
import hashlib
import http.client
import json
import os
import random
import re
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, Mapping, Sequence

DEFAULT_BASE_URL = "https://public-api-m.rustore.ru"
DEFAULT_PACKAGE = "ru.yoursanctuary.android"
TOKEN_REFRESH_MARGIN_SECONDS = 60

RETRYABLE_STATUSES = frozenset({408, 425, 429, 500, 502, 503, 504})
RETRYABLE_EXCEPTIONS = (
    urllib.error.URLError,
    TimeoutError,
    ConnectionError,
    http.client.RemoteDisconnected,
    http.client.IncompleteRead,
    ssl.SSLError,
)

_JSON_SECRET_KEYS = ("jwe", "signature", "privateKey", "private_key", "token")


def utc_timestamp() -> str:
    """Return the timestamp shape RuStore expects, in UTC."""
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="milliseconds")


def _b64decode_flexible(value: str) -> bytes:
    cleaned = "".join(value.split())
    padding = "=" * (-len(cleaned) % 4)
    return base64.b64decode(cleaned + padding)


def decode_private_key(value: str | bytes) -> bytes:
    """Accept base64-encoded PEM/DER (RuStore Console format) or raw PEM."""
    if not value or not value.strip():
        raise ValueError("RuStore private key is empty")
    if isinstance(value, bytes):
        text = value.decode("utf-8").strip().replace("\\n", "\n")
    else:
        text = value.strip().replace("\\n", "\n")
    if "BEGIN" in text and "PRIVATE KEY" in text:
        return text.encode("utf-8")
    try:
        return _b64decode_flexible(text)
    except Exception as exc:  # noqa: BLE001 - surfaced as a configuration error
        raise ValueError("RuStore private key is neither PEM nor base64 PEM/DER") from exc


def _sign_with_cryptography(private_key_bytes: bytes, message: bytes) -> bytes:
    try:
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding
    except ImportError as exc:  # pragma: no cover - exercised only without the lib
        raise RuntimeError("cryptography is not installed") from exc

    if b"BEGIN" in private_key_bytes:
        key = serialization.load_pem_private_key(private_key_bytes, password=None)
    else:
        key = serialization.load_der_private_key(private_key_bytes, password=None)
    return key.sign(message, padding.PKCS1v15(), hashes.SHA512())

def _sign_with_openssl(private_key_bytes: bytes, message: bytes) -> bytes:
    handle, path = tempfile.mkstemp(prefix="rustore-key-", suffix=".pem")
    try:
        os.chmod(path, 0o600)
        with os.fdopen(handle, "wb") as stream:
            stream.write(private_key_bytes)
        completed = subprocess.run(
            ["openssl", "dgst", "-sha512", "-sign", path],
            input=message,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
        if completed.returncode != 0:
            raise RuntimeError("openssl could not sign the RuStore auth timestamp")
        return completed.stdout
    finally:
        try:
            os.remove(path)
        except OSError:
            pass


def build_signer(private_key_value: str | bytes) -> Callable[[bytes], bytes]:
    """Return a callable that signs bytes with SHA512withRSA (PKCS#1 v1.5)."""
    key_bytes = decode_private_key(private_key_value)

    def sign(message: bytes) -> bytes:
        try:
            return _sign_with_cryptography(key_bytes, message)
        except (RuntimeError, ValueError):
            return _sign_with_openssl(key_bytes, message)

    return sign


def auth_signature(signer: Callable[[bytes], bytes], key_id: str, timestamp: str) -> str:
    message = f"{key_id}{timestamp}".encode("utf-8")
    return base64.b64encode(signer(message)).decode("ascii")


class RuStoreAPIError(RuntimeError):
    """A sanitized API failure with enough context for a CI report."""

    def __init__(
        self,
        message: str,
        *,
        status: int | None = None,
        code: str | None = None,
        attempts: int = 0,
        path: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.attempts = attempts
        self.path = path

    @property
    def retryable(self) -> bool:
        return bool(self.status and self.status in RETRYABLE_STATUSES)

    def as_dict(self) -> dict[str, Any]:
        return {
            "message": str(self),
            "status": self.status,
            "code": self.code,
            "attempts": self.attempts,
            "path": self.path,
        }


class RuStoreConfigurationError(RuntimeError):
    """Missing or malformed local configuration."""


@dataclass
class AppSummary:
    app_id: int | None
    package_name: str
    app_name: str
    status: str | None
    version_code: int | None
    version_name: str | None
    company_name: str | None
    raw: Mapping[str, Any] = field(default_factory=dict, repr=False)

    def as_dict(self) -> dict[str, Any]:
        return {
            "appId": self.app_id,
            "packageName": self.package_name,
            "appName": self.app_name,
            "appStatus": self.status,
            "versionCode": self.version_code,
            "versionName": self.version_name,
            "companyName": self.company_name,
        }


@dataclass
class VersionSummary:
    version_id: int | None
    version_code: int | None
    version_name: str | None
    status: str
    publish_type: str | None
    testing_type: str | None
    whats_new: str | None
    raw: Mapping[str, Any] = field(default_factory=dict, repr=False)

    @property
    def is_active(self) -> bool:
        return self.status in {"ACTIVE", "PARTIAL_ACTIVE"}

    @property
    def is_ready(self) -> bool:
        return self.status in {"READY_FOR_PUBLICATION", "PUBLISHED"}

    @property
    def is_draft(self) -> bool:
        return self.status == "DRAFT"

    @property
    def is_rejected(self) -> bool:
        return self.status in {
            "REJECTED_BY_MODERATOR",
            "REJECTED_BY_SECURITY",
            "AUTO_CHECK_FAILED",
        }

    @property
    def is_in_review(self) -> bool:
        return self.status in {"TAKEN_FOR_MODERATION", "MODERATION", "AUTO_CHECK"}

    def as_dict(self) -> dict[str, Any]:
        return {
            "versionId": self.version_id,
            "versionCode": self.version_code,
            "versionName": self.version_name,
            "versionStatus": self.status,
            "publishType": self.publish_type,
            "testingType": self.testing_type,
            "whatsNew": self.whats_new,
        }


def _unwrap_payload(payload: Any) -> Any:
    if isinstance(payload, Mapping) and "body" in payload:
        return payload.get("body")
    return payload


def _api_message(payload: Any) -> str:
    if isinstance(payload, Mapping):
        for key in ("message", "error", "description"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return ""


def redact(text: str, secrets: Iterable[str] = ()) -> str:
    """Remove credentials from any text that may reach a log or report."""
    result = text
    for secret in secrets:
        if secret and len(secret) >= 8:
            result = result.replace(secret, "***")
    # JSON-embedded tokens and signatures, even when the exact value is unknown.
    result = re.sub(
        r'("(?:jwe|signature|privateKey|private_key|token|Public-Token)"\s*:\s*")[^"]*(")',
        r"\1***\2",
        result,
        flags=re.IGNORECASE,
    )
    result = re.sub(
        r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----",
        "***PRIVATE KEY***",
        result,
        flags=re.DOTALL,
    )
    result = re.sub(
        r"(?i)\b(jwe|signature|privatekey|private_key|token|public-token)\b\s*[:=]\s*[\"']?[^\"'\s,}]+[\"']?",
        r"\1=***",
        result,
    )
    result = re.sub(r"(?i)(Public-Token\s*[:=]\s*)\S+", r"\1***", result)
    return result


def _parse_json(raw: bytes) -> Any:
    if not raw:
        return {}
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None


class RuStoreClient:
    """Small synchronous client with retries, token caching and redaction."""

    def __init__(
        self,
        key_id: str,
        private_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 60.0,
        upload_timeout: float = 600.0,
        max_attempts: int = 5,
        signer: Callable[[bytes], bytes] | None = None,
        sleep: Callable[[float], None] = time.sleep,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        if not key_id or not key_id.strip():
            raise RuStoreConfigurationError("RUSTORE_KEY_ID is empty")
        self.key_id = key_id.strip()
        self._signer = signer or build_signer(private_key)
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.upload_timeout = upload_timeout
        self.max_attempts = max(1, max_attempts)
        self._sleep = sleep
        self._logger = logger or (lambda _message: None)
        self._token: str | None = None
        self._token_expires_at = 0.0
        self._secrets: list[str] = [self.key_id.strip()]
        try:
            secret_value = private_key.decode("utf-8") if isinstance(private_key, bytes) else private_key
            self._secrets.append(secret_value.strip())
        except (AttributeError, UnicodeDecodeError):
            pass

    # ------------------------------------------------------------------ auth

    def authenticate(self, *, force: bool = False) -> str:
        now = time.monotonic()
        if not force and self._token and now < self._token_expires_at:
            return self._token

        timestamp = utc_timestamp()
        signature = auth_signature(self._signer, self.key_id, timestamp)
        body = {"keyId": self.key_id, "timestamp": timestamp, "signature": signature}
        payload = self._request_json(
            "POST",
            "/public/auth/",
            body=body,
            auth=False,
            attempts=3,
            absolute=True,
        )
        data = _unwrap_payload(payload)
        if not isinstance(data, Mapping) or not data.get("jwe"):
            raise RuStoreAPIError(
                "RuStore auth response did not contain a JWE token",
                code=str(payload.get("code")) if isinstance(payload, Mapping) else None,
                path="/public/auth/",
            )
        token = str(data["jwe"])
        ttl = int(data.get("ttl") or 900)
        self._secrets.append(token)
        self._token = token
        self._token_expires_at = now + max(60, ttl - TOKEN_REFRESH_MARGIN_SECONDS)
        self._logger("RuStore API: authenticated, token cached")
        return token

    # --------------------------------------------------------------- request

    def _url(self, path: str, params: Mapping[str, Any] | None = None) -> str:
        url = f"{self.base_url}{path}"
        if params:
            clean = {key: value for key, value in params.items() if value is not None}
            if clean:
                url = f"{url}?{urllib.parse.urlencode(clean, doseq=True)}"
        return url

    def _headers(self, token: str | None) -> dict[str, str]:
        headers = {"Accept": "application/json", "User-Agent": "yoursanctuary-rustore-ci/1"}
        if token:
            headers["Public-Token"] = token
        return headers

    def _request_json(
        self,
        method: str,
        path: str,
        *,
        body: Mapping[str, Any] | None = None,
        params: Mapping[str, Any] | None = None,
        auth: bool = True,
        attempts: int | None = None,
        absolute: bool = False,
    ) -> Any:
        token = self.authenticate() if auth else None
        last_error: Exception | None = None
        max_attempts = attempts or self.max_attempts
        for attempt in range(1, max_attempts + 1):
            try:
                data = None
                headers = self._headers(token)
                if body is not None:
                    data = json.dumps(body, separators=(",", ":")).encode("utf-8")
                    headers["Content-Type"] = "application/json"
                url = f"{self.base_url}{path}" if absolute else self._url(path, params)
                request = urllib.request.Request(url, data=data, headers=headers, method=method)
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    raw = response.read()
                payload = _parse_json(raw)
                if isinstance(payload, Mapping) and str(payload.get("code", "")).lower() == "error":
                    raise RuStoreAPIError(
                        redact(_api_message(payload) or "RuStore API returned an error", self._secrets)[:800],
                        status=response.status,
                        code=str(payload.get("code")),
                        path=path,
                    )
                return payload if payload is not None else {}
            except urllib.error.HTTPError as exc:
                raw = exc.read() if hasattr(exc, "read") else b""
                payload = _parse_json(raw)
                message = _api_message(payload) or exc.reason or "HTTP error"
                error = RuStoreAPIError(
                    redact(str(message), self._secrets)[:800],
                    status=exc.code,
                    code=str(payload.get("code")) if isinstance(payload, Mapping) else None,
                    attempts=attempt,
                    path=path,
                )
                if exc.code == 401 and auth and attempt < max_attempts:
                    self._logger("RuStore API: token rejected, refreshing once")
                    token = self.authenticate(force=True)
                    continue
                if error.retryable and attempt < max_attempts:
                    self._sleep(self._retry_delay(attempt, exc.headers.get("Retry-After")))
                    last_error = error
                    continue
                raise error from None
            except RETRYABLE_EXCEPTIONS as exc:
                last_error = exc
                if attempt < max_attempts:
                    self._sleep(self._retry_delay(attempt, None))
                    continue
                reason = getattr(exc, "reason", "")
                detail = f"{type(exc).__name__}: {reason}" if reason else type(exc).__name__
                raise RuStoreAPIError(
                    redact(f"Network error talking to RuStore API: {detail}", self._secrets),
                    attempts=attempt,
                    path=path,
                ) from None
        raise RuStoreAPIError("RuStore API request failed", attempts=max_attempts, path=path)

    def _retry_delay(self, attempt: int, retry_after: str | None) -> float:
        if retry_after:
            try:
                return min(60.0, max(1.0, float(retry_after)))
            except ValueError:
                pass
        base = min(30.0, 2 ** (attempt - 1))
        return base + random.uniform(0, 0.4)

    # ------------------------------------------------------------- publishing

    def get_apps(self, package_name: str | None = None) -> list[AppSummary]:
        params: dict[str, Any] = {}
        if package_name:
            params["appPackage"] = package_name
        try:
            payload = self._request_json("GET", "/public/v1/application", params=params or None)
        except RuStoreAPIError as exc:
            if exc.status == 400 and params:
                payload = self._request_json("GET", "/public/v1/application")
            else:
                raise
        body = _unwrap_payload(payload)
        items = body.get("content") if isinstance(body, Mapping) else None
        if not isinstance(items, list):
            items = []
        apps: list[AppSummary] = []
        for item in items:
            if not isinstance(item, Mapping):
                continue
            package = str(item.get("packageName") or "")
            if package_name and package and package != package_name:
                continue
            apps.append(
                AppSummary(
                    app_id=item.get("appId"),
                    package_name=package,
                    app_name=str(item.get("appName") or ""),
                    status=item.get("appStatus"),
                    version_code=_as_int(item.get("versionCode")),
                    version_name=item.get("versionName"),
                    company_name=item.get("companyName"),
                    raw=item,
                )
            )
        return apps

    def get_versions(
        self,
        package_name: str,
        *,
        version_ids: Sequence[int] | None = None,
        testing_type: str = "ALL",
        size: int = 100,
    ) -> list[VersionSummary]:
        params: dict[str, Any] = {"filterTestingType": testing_type}
        if version_ids:
            params["ids"] = ",".join(str(value) for value in version_ids)
        else:
            params["page"] = 0
            params["size"] = max(1, min(100, size))
        payload = self._request_json(
            "GET",
            f"/public/v1/application/{urllib.parse.quote(package_name, safe='')}/version",
            params=params,
        )
        body = _unwrap_payload(payload)
        items = body.get("content") if isinstance(body, Mapping) else None
        if not isinstance(items, list):
            items = []
        versions: list[VersionSummary] = []
        for item in items:
            if not isinstance(item, Mapping):
                continue
            status = str(item.get("versionStatus") or item.get("status") or "UNKNOWN")
            versions.append(
                VersionSummary(
                    version_id=_as_int(item.get("versionId")),
                    version_code=_as_int(item.get("versionCode")),
                    version_name=item.get("versionName"),
                    status=status,
                    publish_type=item.get("publishType"),
                    testing_type=item.get("testingType") or item.get("filterTestingType"),
                    whats_new=item.get("whatsNew"),
                    raw=item,
                )
            )
        versions.sort(key=lambda version: (version.version_code or 0), reverse=True)
        return versions

    def create_version(self, package_name: str, body: Mapping[str, Any]) -> int:
        payload = self._request_json(
            "POST",
            f"/public/v1/application/{urllib.parse.quote(package_name, safe='')}/version",
            body=body,
        )
        data = _unwrap_payload(payload)
        version_id = None
        if isinstance(data, Mapping):
            version_id = data.get("versionId")
            if version_id is None and isinstance(data.get("content"), Mapping):
                version_id = data["content"].get("versionId")
        elif isinstance(data, (int, str)):
            version_id = data
        if version_id is None:
            raise RuStoreAPIError("RuStore did not return a draft versionId")
        return int(version_id)

    def upload_apk(
        self,
        package_name: str,
        version_id: int,
        apk_path: str,
        *,
        is_main: bool = True,
        services_type: str = "Unknown",
    ) -> Mapping[str, Any]:
        if not os.path.isfile(apk_path):
            raise RuStoreConfigurationError(f"APK not found: {apk_path}")
        path = (
            f"/public/v1/application/{urllib.parse.quote(package_name, safe='')}"
            f"/version/{int(version_id)}/apk"
        )
        query = urllib.parse.urlencode({"isMainApk": str(is_main).lower(), "servicesType": services_type})
        token = self.authenticate()
        last_error: Exception | None = None
        for attempt in range(1, self.max_attempts + 1):
            try:
                return self._upload_once(path, query, apk_path, token)
            except urllib.error.HTTPError as exc:
                raw = exc.read() if hasattr(exc, "read") else b""
                payload = _parse_json(raw)
                message = _api_message(payload) or str(exc.reason)
                error = RuStoreAPIError(
                    redact(message, self._secrets)[:800],
                    status=exc.code,
                    code=str(payload.get("code")) if isinstance(payload, Mapping) else None,
                    attempts=attempt,
                    path=path,
                )
                if exc.code == 401 and attempt < self.max_attempts:
                    token = self.authenticate(force=True)
                    continue
                if error.retryable and attempt < self.max_attempts:
                    self._sleep(self._retry_delay(attempt, exc.headers.get("Retry-After")))
                    last_error = error
                    continue
                raise error from None
            except RETRYABLE_EXCEPTIONS as exc:
                last_error = exc
                if attempt < self.max_attempts:
                    self._sleep(self._retry_delay(attempt, None))
                    continue
                raise RuStoreAPIError(
                    redact(f"Network error uploading APK: {type(exc).__name__}", self._secrets),
                    attempts=attempt,
                    path=path,
                ) from None
        raise RuStoreAPIError("APK upload failed", attempts=self.max_attempts, path=path)

    def _upload_once(
        self,
        path: str,
        query: str,
        apk_path: str,
        token: str,
    ) -> Mapping[str, Any]:
        boundary = f"----ys{uuid.uuid4().hex}"
        file_name = os.path.basename(apk_path)
        prefix = (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{file_name}"\r\n'
            f"Content-Type: application/vnd.android.package-archive\r\n\r\n"
        ).encode("utf-8")
        suffix = f"\r\n--{boundary}--\r\n".encode("utf-8")
        file_size = os.path.getsize(apk_path)
        total = len(prefix) + file_size + len(suffix)
        parsed = urllib.parse.urlsplit(self.base_url)
        connection_class = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
        connection = connection_class(parsed.hostname, parsed.port, timeout=self.upload_timeout)
        try:
            connection.putrequest("POST", f"{path}?{query}", skip_host=False, skip_accept_encoding=True)
            connection.putheader("Accept", "application/json")
            connection.putheader("User-Agent", "yoursanctuary-rustore-ci/1")
            connection.putheader("Public-Token", token)
            connection.putheader("Content-Type", f"multipart/form-data; boundary={boundary}")
            connection.putheader("Content-Length", str(total))
            connection.endheaders()
            connection.send(prefix)
            with open(apk_path, "rb") as stream:
                while True:
                    chunk = stream.read(1024 * 1024)
                    if not chunk:
                        break
                    connection.send(chunk)
            connection.send(suffix)
            response = connection.getresponse()
            raw = response.read()
            payload = _parse_json(raw)
            if response.status >= 400:
                message = _api_message(payload) or f"HTTP {response.status}"
                raise RuStoreAPIError(
                    redact(str(message), self._secrets)[:800],
                    status=response.status,
                    code=str(payload.get("code")) if isinstance(payload, Mapping) else None,
                    path=path,
                )
            if isinstance(payload, Mapping) and str(payload.get("code", "")).lower() == "error":
                raise RuStoreAPIError(
                    redact(_api_message(payload) or "APK upload rejected", self._secrets)[:800],
                    status=response.status,
                    code=str(payload.get("code")),
                    path=path,
                )
            return payload if isinstance(payload, Mapping) else {"raw": True}
        finally:
            connection.close()

    def commit_version(self, package_name: str, version_id: int, *, priority: int = 0) -> None:
        self._request_json(
            "POST",
            f"/public/v1/application/{urllib.parse.quote(package_name, safe='')}"
            f"/version/{int(version_id)}/commit",
            params={"priorityUpdate": max(0, min(5, int(priority)))},
        )

    def publish_version(self, package_name: str, version_id: int) -> None:
        self._request_json(
            "POST",
            f"/public/v1/application/{urllib.parse.quote(package_name, safe='')}"
            f"/version/{int(version_id)}/publish",
        )

    def stop_beta(self, package_name: str, *, passed: bool = True) -> None:
        self._request_json(
            "POST",
            f"/public/v1/apps/{urllib.parse.quote(package_name, safe='')}/beta-testing/stop",
            params={"passed": "true" if passed else "false"},
        )


def _as_int(value: Any) -> int | None:
    try:
        if value is None or value == "":
            return None
        return int(value)
    except (TypeError, ValueError):
        return None


def client_from_env(
    *,
    package_name: str | None = None,
    base_url: str | None = None,
) -> RuStoreClient:
    key_id = os.environ.get("RUSTORE_KEY_ID", "")
    private_key = os.environ.get("RUSTORE_PRIVATE_KEY", "")
    if not key_id or not private_key:
        raise RuStoreConfigurationError("RUSTORE_KEY_ID or RUSTORE_PRIVATE_KEY is missing")
    return RuStoreClient(
        key_id,
        private_key,
        base_url=base_url or os.environ.get("RUSTORE_API_BASE", DEFAULT_BASE_URL),
    )

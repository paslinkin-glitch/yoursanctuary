"""Telegram notifications for the RuStore pipeline (free Bot API only)."""

from __future__ import annotations

import argparse
import html
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any, Mapping

TELEGRAM_API = "https://api.telegram.org"

_EVENTS: dict[str, tuple[str, str]] = {
    "start": ("🚀", "YOURSANCTUARY · release started"),
    "success": ("✅", "YOURSANCTUARY · release succeeded"),
    "failure": ("❌", "YOURSANCTUARY · release failed"),
    "submitted": ("📨", "YOURSANCTUARY · sent to RuStore moderation"),
    "ready": ("🟡", "YOURSANCTUARY · approved, waiting for publication"),
    "published": ("🟢", "YOURSANCTUARY · published in RuStore"),
    "rejected": ("⛔", "YOURSANCTUARY · rejected by RuStore"),
    "beta": ("🧪", "YOURSANCTUARY · beta channel"),
    "check": ("🔐", "YOURSANCTUARY · RuStore API check"),
    "watch": ("👀", "YOURSANCTUARY · moderation update"),
}

_FIELD_ORDER = (
    "repo",
    "version",
    "version_code",
    "channel",
    "status",
    "commit",
    "run_url",
    "message",
)


@dataclass
class TelegramConfig:
    token: str
    chat_id: str
    thread_id: str | None = None

    @property
    def configured(self) -> bool:
        return bool(self.token and self.chat_id)


def config_from_env() -> TelegramConfig:
    return TelegramConfig(
        token=os.environ.get("TELEGRAM_BOT_TOKEN", "").strip(),
        chat_id=os.environ.get("TELEGRAM_CHAT_ID", "").strip(),
        thread_id=os.environ.get("TELEGRAM_MESSAGE_THREAD_ID", "").strip() or None,
    )


def _escaped(value: Any) -> str:
    return html.escape(str(value), quote=False)


def render_message(event: str, fields: Mapping[str, Any]) -> str:
    icon, title = _EVENTS.get(event, ("ℹ️", f"YOURSANCTUARY · {event}"))
    lines = [f"{icon} <b>{_escaped(title)}</b>"]
    for key in _FIELD_ORDER:
        value = fields.get(key)
        if value is None or value == "":
            continue
        label = {
            "repo": "Repository",
            "version": "Version",
            "version_code": "versionCode",
            "channel": "Channel",
            "status": "Status",
            "commit": "Commit",
            "run_url": "Run",
            "message": "Details",
        }[key]
        if key == "run_url":
            safe = html.escape(str(value), quote=True)
            lines.append(f"{label}: <a href=\"{safe}\">GitHub Actions</a>")
        elif key == "commit":
            lines.append(f"{label}: <code>{_escaped(value)}</code>")
        else:
            lines.append(f"{label}: {_escaped(value)}")
    return "\n".join(lines)[:4000]


def send_message(text: str, config: TelegramConfig | None = None, *, attempts: int = 3) -> bool:
    """Send HTML to Telegram. Missing configuration is a quiet no-op."""
    cfg = config or config_from_env()
    if not cfg.configured:
        print("TELEGRAM_SKIPPED: TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID are not configured")
        return False

    payload: dict[str, Any] = {
        "chat_id": cfg.chat_id,
        "text": text[:4096],
        "parse_mode": "HTML",
        "disable_web_page_preview": "true",
    }
    if cfg.thread_id:
        payload["message_thread_id"] = cfg.thread_id
    data = urllib.parse.urlencode(payload).encode("utf-8")
    url = f"{TELEGRAM_API}/bot{cfg.token}/sendMessage"
    for attempt in range(1, max(1, attempts) + 1):
        request = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                body = json.loads(response.read().decode("utf-8") or "{}")
            if body.get("ok"):
                print("TELEGRAM_SENT")
                return True
            print(f"TELEGRAM_ERROR: {body.get('description', 'unknown error')}")
        except urllib.error.HTTPError as exc:
            description = ""
            try:
                body = json.loads(exc.read().decode("utf-8") or "{}")
                description = str(body.get("description", ""))
                retry_after = int(body.get("parameters", {}).get("retry_after", 0) or 0)
            except Exception:  # noqa: BLE001 - diagnostic only
                retry_after = 0
            print(f"TELEGRAM_HTTP_{exc.code}: {description or exc.reason}")
            if exc.code == 429 and attempt < attempts:
                time.sleep(min(60, max(1, retry_after or 2 * attempt)))
                continue
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            print(f"TELEGRAM_NETWORK_ERROR: {type(exc).__name__}")
            if attempt < attempts:
                time.sleep(2 * attempt)
                continue
        return False
    return False


def notify(event: str, fields: Mapping[str, Any]) -> bool:
    return send_message(render_message(event, fields))


def _parse_fields(values: list[str]) -> dict[str, str]:
    fields: dict[str, str] = {}
    for item in values:
        if "=" not in item:
            continue
        key, value = item.split("=", 1)
        fields[key.strip()] = value.strip()
    return fields


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Send a YOURSANCTUARY release notification")
    parser.add_argument("--event", default="start")
    parser.add_argument("--field", action="append", default=[], help="key=value")
    parser.add_argument("--text", help="send this text instead of a rendered event")
    parser.add_argument("--json", help="JSON object with fields")
    args = parser.parse_args(argv)

    fields = _parse_fields(args.field)
    if args.json:
        fields.update(json.loads(args.json))
    text = args.text or render_message(args.event, fields)
    ok = send_message(text)
    return 0 if ok or not config_from_env().configured else 1


if __name__ == "__main__":
    sys.exit(main())

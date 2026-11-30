#!/usr/bin/env python3
"""Convert the sixteen ambient cycles to 8.0 s AAC-LC loops.

Cloud-only tooling for GitHub Actions (ubuntu-latest). The script downloads the
existing 24.0 s MP3 loops from the public bucket, renders each one with the
runner's FFmpeg into an 8.0 s seamless AAC-LC (.m4a) loop at 72 kbps, and writes
the sixteen files to:

    s3://digital-sanctuary/audio-cycles/shadow-01.m4a ... path-04.m4a

No media file is ever downloaded, decoded or encoded on a local machine. Do not
run this script outside GitHub Actions.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

try:
    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:  # pragma: no cover - the workflow installs boto3 first
    boto3 = None
    Config = None

    class BotoCoreError(Exception):
        pass

    class ClientError(Exception):
        pass


TRACKS = [
    "shadow-01", "shadow-02", "shadow-03", "shadow-04",
    "trickster-01", "trickster-02", "trickster-03", "trickster-04",
    "calm-01", "calm-02", "calm-03", "calm-04",
    "path-01", "path-02", "path-03", "path-04",
]

# The public storage origin. The bucket is served through its S3 endpoint.
SOURCE_ORIGIN = "https://twcstorage.ru"
SOURCE_BASE = "https://s3.twcstorage.ru/digital-sanctuary/audio-cycles/"
PUBLIC_BASE = SOURCE_BASE
KEY_PREFIX = "audio-cycles/"

LOOP_SECONDS = 8.0
BITRATE = "72k"
SAMPLE_RATE = 44100
CHANNELS = 2
CONTENT_TYPE = "audio/mp4"
CACHE_CONTROL = "public, max-age=31536000, immutable"
FILTER_CHAIN = (
    "highpass=f=175,lowpass=f=6500,"
    "afade=t=in:st=0:d=1.0,afade=t=out:st=7.0:d=1.0,"
    "loudnorm=I=-20:TP=-3:LRA=6"
)
USER_AGENT = (
    "YoursanctuaryAudioBot/30 "
    "(+https://yoursanctuary.ru; cloud 8s m4a cycle converter)"
)
DOWNLOAD_ATTEMPTS = 4
MAX_SOURCE_BYTES = 8 * 1024 * 1024
EXPECTED_MAX_BYTES = 120 * 1024


def log(message: str) -> None:
    print(message, flush=True)


def fail(message: str) -> None:
    log("ERROR: " + message)
    raise SystemExit(1)


def which(binary: str) -> str:
    path = shutil.which(binary)
    if not path:
        fail(f"{binary} is not installed in the runner")
    return path


def download_source(url: str, destination: Path) -> int:
    last_error = ""
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.status != 200:
                    last_error = f"HTTP {response.status}"
                else:
                    declared = response.headers.get("Content-Length")
                    if declared and int(declared) > MAX_SOURCE_BYTES:
                        raise RuntimeError(f"source is unexpectedly large ({declared} B)")
                    payload = response.read()
                    if not payload:
                        raise RuntimeError("empty source response")
                    destination.write_bytes(payload)
                    return len(payload)
        except urllib.error.HTTPError as exc:
            last_error = f"HTTP {exc.code}"
        except (urllib.error.URLError, TimeoutError, OSError, RuntimeError) as exc:
            last_error = str(exc)
        time.sleep(0.8 * attempt)
    raise RuntimeError(f"download failed after {DOWNLOAD_ATTEMPTS} attempts: {last_error}")


def probe(path: Path, ffprobe: str) -> dict:
    result = subprocess.run(
        [
            ffprobe, "-v", "error", "-print_format", "json",
            "-show_format", "-show_streams", str(path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError("ffprobe failed: " + (result.stderr or "").strip()[-400:])
    info = json.loads(result.stdout or "{}")
    stream = next(
        (item for item in info.get("streams", []) if item.get("codec_type") == "audio"),
        {},
    )
    duration = 0.0
    for value in (stream.get("duration"), info.get("format", {}).get("duration")):
        try:
            duration = float(value)
            break
        except (TypeError, ValueError):
            continue
    return {
        "duration": duration,
        "codec": stream.get("codec_name", ""),
        "profile": stream.get("profile", ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "bit_rate": int(stream.get("bit_rate") or 0),
        "format": info.get("format", {}).get("format_name", ""),
    }


def render_loop(source: Path, destination: Path, ffmpeg: str) -> None:
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(source),
        "-t", f"{LOOP_SECONDS:.1f}",
        "-af", FILTER_CHAIN,
        "-c:a", "aac",
        "-b:a", BITRATE,
        "-ar", str(SAMPLE_RATE),
        "-ac", str(CHANNELS),
        "-movflags", "+faststart",
        str(destination),
    ]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg render failed: " + (result.stderr or "").strip()[-500:])


def validate_loop(path: Path, ffprobe: str) -> dict:
    details = probe(path, ffprobe)
    if not (LOOP_SECONDS - 0.2 <= details["duration"] <= LOOP_SECONDS + 0.35):
        raise RuntimeError(f"unexpected duration {details['duration']:.2f}s")
    if details["codec"] != "aac":
        raise RuntimeError(f"unexpected codec {details['codec'] or 'unknown'}")
    if details["sample_rate"] != SAMPLE_RATE:
        raise RuntimeError(f"unexpected sample rate {details['sample_rate']}")
    if details["channels"] != CHANNELS:
        raise RuntimeError(f"unexpected channel count {details['channels']}")
    if "mp4" not in details["format"]:
        raise RuntimeError(f"unexpected container {details['format']}")
    size = path.stat().st_size
    if size > EXPECTED_MAX_BYTES:
        raise RuntimeError(f"unexpectedly heavy file ({size} B)")
    details["bytes"] = size
    details["kb"] = round(size / 1024.0, 1)
    return details


def s3_client(endpoint: str, region: str):
    if boto3 is None:
        fail("boto3 is not installed; run python -m pip install boto3")
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name=region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 5, "mode": "standard"},
        ),
    )


def upload_loop(client, bucket: str, key: str, path: Path) -> int:
    size = path.stat().st_size
    with open(path, "rb") as handle:
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=handle.read(),
            ContentType=CONTENT_TYPE,
            CacheControl=CACHE_CONTROL,
        )
    head = client.head_object(Bucket=bucket, Key=key)
    remote_size = int(head.get("ContentLength", 0))
    if remote_size and remote_size != size:
        raise RuntimeError(f"HEAD reports {remote_size} B, local file is {size} B")
    remote_type = str(head.get("ContentType") or "")
    if remote_type and remote_type != CONTENT_TYPE:
        raise RuntimeError(f"HEAD reports Content-Type {remote_type}")
    return size


def public_head(url: str) -> tuple[int, int, str]:
    last_status = 0
    for attempt in range(1, 4):
        request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                return (
                    int(response.status),
                    int(response.headers.get("Content-Length") or 0),
                    str(response.headers.get("Content-Type") or ""),
                )
        except urllib.error.HTTPError as exc:
            last_status = int(exc.code or 0)
            if last_status in (403, 404):
                time.sleep(1.0 * attempt)
                continue
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(1.0 * attempt)
    return last_status, 0, ""


def write_report(rows: list[dict], meta: dict) -> Path:
    uploaded = [row for row in rows if row.get("status") == "UPLOADED"]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bucket": meta["bucket"],
        "endpoint": meta["endpoint"],
        "mode": meta["mode"],
        "prefix": KEY_PREFIX,
        "source_origin": SOURCE_ORIGIN,
        "source_base": SOURCE_BASE,
        "public_base": PUBLIC_BASE,
        "duration_seconds": LOOP_SECONDS,
        "codec": "AAC-LC",
        "bitrate": BITRATE,
        "sample_rate": SAMPLE_RATE,
        "channels": CHANNELS,
        "filter": FILTER_CHAIN,
        "content_type": CONTENT_TYPE,
        "cache_control": CACHE_CONTROL,
        "total_seconds": round(meta["total_seconds"], 1),
        "expected": len(rows),
        "uploaded": len(uploaded),
        "failed": len(rows) - len(uploaded),
        "tracks": rows,
    }
    json_path = Path("convert-cycles-m4a-report.json")
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [
        "# 8 s AAC/M4A cycles report",
        "",
        f"Generated: {report['generated_at']}",
        f"Mode: {report['mode']} | bucket: `{report['bucket']}` | prefix: `{KEY_PREFIX}`",
        f"Target: `{LOOP_SECONDS:.1f} s` AAC-LC `{BITRATE}` `{SAMPLE_RATE} Hz` stereo",
        f"Filter: `{FILTER_CHAIN}`",
        f"Uploaded: {report['uploaded']} / {report['expected']} | failed: {report['failed']}",
        "",
        "| # | Track | Duration | Codec | Size KB | HEAD | Status |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for index, row in enumerate(rows, start=1):
        lines.append(
            "| {index} | `{track}.m4a` | {duration} | {codec} | {kb} | {head} | {status} |".format(
                index=index,
                track=row.get("track", ""),
                duration=(f"{row['duration']:.2f} s" if row.get("duration") else "-"),
                codec=row.get("codec") or "-",
                kb=(f"{row['kb']:.1f}" if row.get("kb") else "-"),
                head=(f"`{row.get('head_status', 0)}`" if row.get("head_status") else "-"),
                status=row.get("status", ""),
            )
        )
    if report["failed"]:
        lines.extend(["", "## Errors", ""])
        for row in rows:
            if row.get("status") == "UPLOADED":
                continue
            lines.append(f"- `{row.get('track')}`: {row.get('error') or 'unknown error'}")
    md_path = Path("convert-cycles-m4a-report.md")
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert the 16 cycles to 8 s AAC/M4A in S3")
    parser.add_argument("--execute", action="store_true", help="upload the converted loops")
    parser.add_argument("--dry-run", action="store_true", help="render only, never touch the bucket")
    parser.add_argument("--keep-workdir", action="store_true", help="do not delete temp files")
    args = parser.parse_args()

    started = time.monotonic()
    execute = args.execute and not args.dry_run
    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")

    bucket = os.environ.get("S3_BUCKET", "digital-sanctuary").strip() or "digital-sanctuary"
    endpoint = os.environ.get("S3_ENDPOINT", "").strip()
    region = os.environ.get("S3_REGION", "ru-1").strip() or "ru-1"
    if execute:
        missing = [name for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_ENDPOINT")
                   if not os.environ.get(name)]
        if missing:
            fail("missing environment: " + ", ".join(missing))
        client = s3_client(endpoint, region)
    else:
        client = None

    workdir = Path(tempfile.mkdtemp(prefix="sanctuary-m4a-"))
    log("=" * 72)
    log("Yoursanctuary - 16 ambient cycles -> 8.0 s AAC-LC / 72 kbps / .m4a")
    log(f"bucket: {bucket} | endpoint: {endpoint or '(dry run)'} | region: {region}")
    log(f"mode: {'EXECUTE' if execute else 'DRY RUN'} | prefix: {KEY_PREFIX}")
    log(f"source: {SOURCE_BASE}")
    log(f"filter: {FILTER_CHAIN}")
    log(f"encoder: -c:a aac -b:a {BITRATE} -ar {SAMPLE_RATE} -ac {CHANNELS} -movflags +faststart")
    log(f"content-type: {CONTENT_TYPE} | cache-control: {CACHE_CONTROL}")
    log("=" * 72)

    rows: list[dict] = []
    for index, track in enumerate(TRACKS, start=1):
        row: dict = {"track": track, "status": "PENDING"}
        rows.append(row)
        source_url = f"{SOURCE_BASE}{track}.mp3"
        row["source_url"] = source_url
        try:
            log(f"[{index:02d}/16] {track}: downloading {source_url}")
            source = workdir / f"{track}.mp3"
            source_bytes = download_source(source_url, source)
            source_info = probe(source, ffprobe)
            row["source_bytes"] = source_bytes
            row["source_duration"] = round(source_info["duration"], 3)
            if source_info["duration"] < LOOP_SECONDS:
                raise RuntimeError(
                    f"source is only {source_info['duration']:.2f}s, need {LOOP_SECONDS:.1f}s",
                )

            output = workdir / f"{track}.m4a"
            log(f"[{index:02d}/16] {track}: encoding {LOOP_SECONDS:.1f}s AAC-LC")
            render_loop(source, output, ffmpeg)
            details = validate_loop(output, ffprobe)
            row.update({
                "duration": round(details["duration"], 3),
                "codec": details["codec"],
                "sample_rate": details["sample_rate"],
                "channels": details["channels"],
                "bit_rate": details["bit_rate"],
                "bytes": details["bytes"],
                "kb": details["kb"],
            })

            if execute:
                key = f"{KEY_PREFIX}{track}.m4a"
                uploaded_bytes = upload_loop(client, bucket, key, output)
                row.update({
                    "status": "UPLOADED",
                    "s3_key": key,
                    "uploaded_bytes": uploaded_bytes,
                    "public_url": f"{PUBLIC_BASE}{track}.m4a",
                })
                log(f"  [ok] {track}.m4a <- {uploaded_bytes} B ({details['kb']:.1f} KB)")
            else:
                row["status"] = "RENDERED"
                row["public_url"] = f"{PUBLIC_BASE}{track}.m4a"
                log(f"  [dry] {track}.m4a | {details['kb']:.1f} KB")
        except (RuntimeError, BotoCoreError, ClientError, OSError, ValueError) as exc:
            row["status"] = "FAILED"
            row["error"] = str(exc)
            log(f"  [fail] {track}: {exc}")

    if execute:
        log("Verifying the public HEAD status of every uploaded loop ...")
        for row in rows:
            if row.get("status") != "UPLOADED" or not row.get("public_url"):
                continue
            status, size, content_type = public_head(row["public_url"])
            row["head_status"] = status
            row["head_bytes"] = size
            row["head_content_type"] = content_type
            if status != 200:
                log(f"  HEAD {status} {row['public_url']}")
            elif row.get("uploaded_bytes") and size and size != row["uploaded_bytes"]:
                log(f"  HEAD size {size} != {row['uploaded_bytes']} for {row['track']}")
            else:
                log(f"  HEAD {status} {row['public_url']} ({size} B, {content_type})")

    total_seconds = time.monotonic() - started
    report_path = write_report(rows, {
        "bucket": bucket,
        "endpoint": endpoint,
        "mode": "execute" if execute else "dry-run",
        "total_seconds": total_seconds,
    })

    log("")
    log("=" * 72)
    log("FINAL TABLE")
    log(f"{'#':>2}  {'track':<14} {'duration':>8} {'size KB':>7}  {'HEAD':>4}  status")
    for index, row in enumerate(rows, start=1):
        duration_text = f"{row['duration']:.2f}s" if row.get("duration") else "-"
        size_text = f"{row['kb']:.1f}" if row.get("kb") else "-"
        head_text = str(row.get("head_status") or "-")
        log(
            f"{index:>2}  {row['track'] + '.m4a':<14} {duration_text:>8} "
            f"{size_text:>7}  {head_text:>4}  {row.get('status', '')}"
        )
    uploaded = sum(1 for row in rows if row.get("status") == "UPLOADED")
    log(f"uploaded: {uploaded} / {len(rows)} | elapsed: {total_seconds:.1f}s")
    if execute:
        log(f"public base: {PUBLIC_BASE}")
    log(f"report: {report_path.resolve()}")
    log("=" * 72)

    if not args.keep_workdir:
        shutil.rmtree(workdir, ignore_errors=True)

    if execute and uploaded < len(rows):
        raise SystemExit(1)


if __name__ == "__main__":
    main()

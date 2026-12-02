"""Render the four session recordings to WebM/Opus and M4A/AAC on S3.

Cloud-only. The runner downloads the current public MP3 masters from
s3://digital-sanctuary/audio-session-v1/, renders one WebM/Opus and one
M4A/AAC file per track, validates codec, duration, channels and size with
ffprobe, uploads both to the next free audio-session-vN/ prefix and checks
public HEAD, CORS and a 206 ranged response. Nothing is deleted.

Freesound originals need an authenticated API download; no such token is
configured, so the already published CC0 MP3 masters in audio-session-v1/
are the source, as allowed by the task.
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
except ImportError:
    boto3 = None
    Config = None


TRACKS = [
    "forest-wind",
    "deep-water",
    "calm-river",
    "shore-seagulls",
]
BUCKET = "digital-sanctuary"
ENDPOINT = "https://s3.twcstorage.ru"
REGION = "ru-1"
SOURCE_PREFIX = "audio-session-v1/"
SOURCE_BASE = "https://s3.twcstorage.ru/digital-sanctuary/audio-session-v1/"
VERSION_START = 2
VERSION_MAX = 20
CACHE_CONTROL = "public, max-age=31536000, immutable"
ORIGIN = "https://yoursanctuary.ru"
USER_AGENT = "YoursanctuaryAudioBot/31 (+https://yoursanctuary.ru; cloud session transcoder)"
DOWNLOAD_ATTEMPTS = 4
MAX_SOURCE_BYTES = 12 * 1024 * 1024
WEBM_BITRATE = "96k"
M4A_BITRATE = "128k"
WEBM_SAMPLE_RATE = 48000
M4A_SAMPLE_RATE = 44100
CHANNELS = 2
DURATION_TOLERANCE = 1.0
MIN_SIZE = 100_000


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


def download(url: str, destination: Path) -> int:
    last_error = ""
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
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
        "duration": round(duration, 3),
        "codec": stream.get("codec_name", ""),
        "profile": stream.get("profile", ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "bit_rate": int(stream.get("bit_rate") or 0),
        "format": info.get("format", {}).get("format_name", ""),
    }


def render(source: Path, destination: Path, ffmpeg: str, kind: str) -> None:
    if kind == "webm":
        codec = ["-c:a", "libopus", "-b:a", WEBM_BITRATE,
                 "-ar", str(WEBM_SAMPLE_RATE), "-application", "audio"]
    else:
        codec = ["-c:a", "aac", "-b:a", M4A_BITRATE,
                 "-ar", str(M4A_SAMPLE_RATE), "-movflags", "+faststart"]
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(source), "-vn", "-ac", str(CHANNELS),
        *codec, str(destination),
    ]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg render failed: " + (result.stderr or "").strip()[-500:])


def validate(path: Path, ffprobe: str, kind: str, source_duration: float, source_bytes: int) -> dict:
    details = probe(path, ffprobe)
    expected_codec = "opus" if kind == "webm" else "aac"
    expected_rate = WEBM_SAMPLE_RATE if kind == "webm" else M4A_SAMPLE_RATE
    expected_container = "webm" if kind == "webm" else "mp4"
    if details["codec"] != expected_codec:
        raise RuntimeError(f"unexpected codec {details['codec'] or 'unknown'}")
    if details["sample_rate"] != expected_rate:
        raise RuntimeError(f"unexpected sample rate {details['sample_rate']}")
    if details["channels"] != CHANNELS:
        raise RuntimeError(f"unexpected channel count {details['channels']}")
    if expected_container not in details["format"]:
        raise RuntimeError(f"unexpected container {details['format']}")
    if abs(details["duration"] - source_duration) > DURATION_TOLERANCE:
        raise RuntimeError(
            f"duration {details['duration']:.2f}s differs from source {source_duration:.2f}s"
        )
    size = path.stat().st_size
    if size < MIN_SIZE:
        raise RuntimeError(f"unexpectedly small file ({size} B)")
    details["bytes"] = size
    details["mb"] = round(size / (1024 * 1024), 2)
    details["percent_of_mp3"] = round(100.0 * size / source_bytes, 1) if source_bytes else 0.0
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


def choose_prefix(client, bucket: str) -> str:
    for number in range(VERSION_START, VERSION_MAX + 1):
        prefix = f"audio-session-v{number}/"
        listing = client.list_objects_v2(Bucket=bucket, Prefix=prefix, MaxKeys=1)
        if listing.get("KeyCount", 0) == 0:
            return prefix
    fail(f"no free audio-session-vN prefix between v{VERSION_START} and v{VERSION_MAX}")


def upload(client, bucket: str, key: str, path: Path, content_type: str) -> int:
    size = path.stat().st_size
    with open(path, "rb") as handle:
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=handle.read(),
            ContentType=content_type,
            CacheControl=CACHE_CONTROL,
        )
    head = client.head_object(Bucket=bucket, Key=key)
    remote_size = int(head.get("ContentLength", 0))
    if remote_size != size:
        raise RuntimeError(f"HEAD reports {remote_size} B, local file is {size} B")
    remote_type = str(head.get("ContentType") or "")
    if remote_type != content_type:
        raise RuntimeError(f"HEAD reports Content-Type {remote_type}")
    return size


def public_checks(url: str, expected_type: str, expected_size: int) -> dict:
    result = {"url": url, "head": 0, "content_type": "", "size": 0,
              "cors": "", "range": 0, "content_range": ""}
    for attempt in range(1, 4):
        request = urllib.request.Request(
            url, method="HEAD",
            headers={"User-Agent": USER_AGENT, "Origin": ORIGIN},
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                result["head"] = int(response.status)
                result["content_type"] = str(response.headers.get("Content-Type") or "")
                result["size"] = int(response.headers.get("Content-Length") or 0)
                result["cors"] = str(response.headers.get("Access-Control-Allow-Origin") or "")
                break
        except urllib.error.HTTPError as exc:
            result["head"] = int(exc.code or 0)
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(1.0 * attempt)
    if result["head"] != 200:
        raise RuntimeError(f"public HEAD returned {result['head']}")
    if result["content_type"] != expected_type:
        raise RuntimeError(f"public Content-Type {result['content_type']}")
    if result["size"] != expected_size:
        raise RuntimeError(f"public size {result['size']} B, expected {expected_size} B")
    if result["cors"] not in ("*", ORIGIN):
        raise RuntimeError(f"CORS header {result['cors'] or 'missing'}")
    request = urllib.request.Request(
        url, headers={
            "User-Agent": USER_AGENT,
            "Origin": ORIGIN,
            "Range": "bytes=0-1023",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        result["range"] = int(response.status)
        result["content_range"] = str(response.headers.get("Content-Range") or "")
    if result["range"] != 206:
        raise RuntimeError(f"range request returned {result['range']}, not 206")
    if not result["content_range"].startswith("bytes 0-1023/"):
        raise RuntimeError(f"unexpected Content-Range {result['content_range']}")
    return result


def write_report(rows: list[dict], meta: dict) -> tuple[Path, Path]:
    json_path = Path(f"{meta['prefix'].rstrip('/')}-report.json")
    md_path = Path(f"{meta['prefix'].rstrip('/')}-report.md")
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bucket": meta["bucket"],
        "endpoint": meta["endpoint"],
        "prefix": meta["prefix"],
        "source": meta["source"],
        "mode": meta["mode"],
        "tracks": rows,
    }
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# Session audio WebM/M4A report",
        "",
        f"Bucket: `{meta['bucket']}` • prefix: `{meta['prefix']}` • mode: {meta['mode']}",
        f"Source: {meta['source']}",
        "",
        "| Track | MP3 MB | WebM/Opus | WebM MB | M4A/AAC | M4A MB | % of MP3 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        lines.append(
            "| {track} | {mp3:.2f} | {webm_codec} {webm_rate} Hz {webm_duration:.2f}s | "
            "{webm_mb:.2f} | {m4a_codec} {m4a_rate} Hz {m4a_duration:.2f}s | {m4a_mb:.2f} | "
            "{webm_percent:.1f}% / {m4a_percent:.1f}% |".format(
                track=row["track"],
                mp3=row["source"]["bytes"] / (1024 * 1024),
                webm_codec=row["webm"]["codec"], webm_rate=row["webm"]["sample_rate"],
                webm_duration=row["webm"]["duration"], webm_mb=row["webm"]["mb"],
                m4a_codec=row["m4a"]["codec"], m4a_rate=row["m4a"]["sample_rate"],
                m4a_duration=row["m4a"]["duration"], m4a_mb=row["m4a"]["mb"],
                webm_percent=row["webm"]["percent_of_mp3"],
                m4a_percent=row["m4a"]["percent_of_mp3"],
            )
        )
    lines += [
        "",
        "Public checks per file: HEAD 200, MIME, size, CORS and Range 206.",
        "Existing audio and video objects were not modified or deleted.",
        "",
    ]
    md_path.write_text("\n".join(lines), encoding="utf-8")
    return json_path, md_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Render and upload the four session layers")
    parser.add_argument("--execute", action="store_true", help="render, upload and verify")
    parser.add_argument("--dry-run", action="store_true", help="render and verify locally only")
    args = parser.parse_args()
    if args.execute and args.dry_run:
        fail("choose either --execute or --dry-run")
    execute = args.execute

    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")
    bucket = os.environ.get("S3_BUCKET", BUCKET).strip() or BUCKET
    endpoint = (os.environ.get("S3_ENDPOINT", ENDPOINT).strip() or ENDPOINT).rstrip("/")
    region = os.environ.get("S3_REGION", REGION).strip() or REGION
    public_base = f"{endpoint}/{bucket}/"

    log(f"bucket={bucket} endpoint={endpoint} mode={'EXECUTE' if execute else 'DRY RUN'}")
    log(f"source={SOURCE_BASE} (Freesound originals require authenticated download; not configured)")

    rows = []
    with tempfile.TemporaryDirectory(prefix="sanctuary-session-audio-") as work:
        workdir = Path(work)
        for track in TRACKS:
            source_url = SOURCE_BASE + track + ".mp3"
            source_path = workdir / f"{track}.mp3"
            source_bytes = download(source_url, source_path)
            source = probe(source_path, ffprobe)
            if source["codec"] != "mp3":
                raise RuntimeError(f"{track}: source codec {source['codec']} is not mp3")
            log(f"{track}: source {source_bytes} B, {source['duration']:.2f}s, {source['codec']}")

            webm_path = workdir / f"{track}.webm"
            m4a_path = workdir / f"{track}.m4a"
            render(source_path, webm_path, ffmpeg, "webm")
            render(source_path, m4a_path, ffmpeg, "m4a")
            webm = validate(webm_path, ffprobe, "webm", source["duration"], source_bytes)
            m4a = validate(m4a_path, ffprobe, "m4a", source["duration"], source_bytes)
            log(f"{track}: webm {webm['bytes']} B {webm['duration']:.2f}s {webm['codec']}; "
                f"m4a {m4a['bytes']} B {m4a['duration']:.2f}s {m4a['codec']}")

            rows.append({
                "track": track,
                "source": {"url": source_url, "bytes": source_bytes, **source},
                "webm": webm,
                "m4a": m4a,
            })

        prefix = SOURCE_PREFIX
        if execute:
            client = s3_client(endpoint, region)
            prefix = choose_prefix(client, bucket)
            log(f"target prefix: {prefix}")
            for row in rows:
                track = row["track"]
                for kind, path, content_type in (
                    ("webm", workdir / f"{track}.webm", "audio/webm"),
                    ("m4a", workdir / f"{track}.m4a", "audio/mp4"),
                ):
                    key = prefix + track + "." + kind
                    size = upload(client, bucket, key, path, content_type)
                    url = public_base + key
                    checks = public_checks(url, content_type, size)
                    row[kind]["url"] = url
                    row[kind]["public"] = checks
                    log(f"{track}.{kind}: uploaded {size} B; HEAD {checks['head']} "
                        f"CORS {checks['cors']} range {checks['range']}")
                    if row[kind]["duration"] < 1:
                        raise RuntimeError(f"{track}.{kind}: zero duration after upload")

        meta = {
            "bucket": bucket,
            "endpoint": endpoint,
            "prefix": prefix,
            "source": SOURCE_BASE,
            "mode": "EXECUTE" if execute else "DRY RUN",
        }
        json_path, md_path = write_report(rows, meta)
        log("report: " + str(json_path))

    total_webm = sum(row["webm"]["bytes"] for row in rows)
    total_m4a = sum(row["m4a"]["bytes"] for row in rows)
    total_mp3 = sum(row["source"]["bytes"] for row in rows)
    log(f"totals: mp3 {total_mp3} B, webm {total_webm} B, m4a {total_m4a} B")


if __name__ == "__main__":
    main()

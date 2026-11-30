#!/usr/bin/env python3
"""Build fifteen quiet, beatless dream-pop / ambient loops in the cloud.

GitHub Actions only. The runner searches the Internet Archive for recordings
with a commercial-friendly licence (CC0, Public Domain, CC BY 3.0 or CC BY 4.0),
rejects metadata that mentions voices or loud instruments, rejects windows with
sharp percussive peaks, renders 8.0 s AAC-LC loops and writes them to:

    s3://digital-sanctuary/audio-dreampop/dp-01.m4a ... dp-15.m4a

The old audio prefixes are deleted only after all fifteen local files have been
rendered and validated. Video prefixes are never listed for deletion.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

try:
    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:  # pragma: no cover - the workflow installs boto3
    boto3 = None
    Config = None

    class BotoCoreError(Exception):
        pass

    class ClientError(Exception):
        pass


ARCHIVE_SEARCH = "https://archive.org/advancedsearch.php"
ARCHIVE_METADATA = "https://archive.org/metadata/"
ARCHIVE_DOWNLOAD = "https://archive.org/download/"
USER_AGENT = (
    "YoursanctuaryAudioBot/36 "
    "(+https://yoursanctuary.ru; cloud dream-pop audio builder)"
)

TRACK_COUNT = 15
LOOP_SECONDS = 8.0
BITRATE = "72k"
SAMPLE_RATE = 44100
CHANNELS = 2
CONTENT_TYPE = "audio/mp4"
CACHE_CONTROL = "public, max-age=31536000, immutable"
KEY_PREFIX = "audio-dreampop/"
PUBLIC_BASE = "https://s3.twcstorage.ru/digital-sanctuary/audio-dreampop/"
FILTER_CHAIN = (
    "highpass=f=180,lowpass=f=5400,"
    "afade=t=in:st=0:d=1.2,afade=t=out:st=6.8:d=1.2,"
    "loudnorm=I=-22:TP=-4:LRA=5"
)
MAX_DYNAMIC_DB = 16.0
SEARCH_TIMEOUT_SECONDS = 240
MIN_SOURCE_SECONDS = 10.5
MAX_SOURCE_BYTES = 32 * 1024 * 1024
EXPECTED_MIN_BYTES = 42 * 1024
EXPECTED_MAX_BYTES = 105 * 1024
DOWNLOAD_ATTEMPTS = 2

CLEAN_PREFIXES = ("audio/", "audio-cycles/", "audio-tp15/", "audio-v2/", "audio-dreampop/")
VIDEO_PREFIXES = ("mp4-",)

PHASE_QUERIES = {
    "shadow": (
        "dark ambient drone instrumental",
        "minimalist dark synth pad",
        "quiet melancholic guitar reverb",
        "deep atmospheric drone",
    ),
    "trickster_abyss": (
        "pulsing ambient synth",
        "hypnotic ambient drone",
        "evolving synth pad ambient",
        "minimalist tension ambient",
    ),
    "calm": (
        "soft ethereal ambient",
        "quiet ambient guitar",
        "peaceful warm synth pad",
    ),
    "path": (
        "warm uplifting ambient",
        "gentle dreamy synth",
        "soft horizon ambient pad",
        "serene ambient instrumental",
    ),
}

PHASE_FALLBACKS = {
    "shadow": (
        '(subject:("dark ambient") OR title:("dark ambient") OR subject:(drone) '
        'OR title:(drone)) AND mediatype:audio'
    ),
    "trickster_abyss": (
        '(subject:(ambient) OR title:(ambient)) AND '
        '(title:(pulse OR pulsing OR hypnotic OR evolving OR tension OR synth pad)) '
        'AND mediatype:audio'
    ),
    "calm": (
        '(subject:(ambient) OR title:(ambient)) AND '
        '(title:(soft OR ethereal OR quiet OR peaceful OR calm OR guitar)) '
        'AND mediatype:audio'
    ),
    "path": (
        '(subject:(ambient) OR title:(ambient)) AND '
        '(title:(warm OR uplifting OR dreamy OR serene OR dawn OR horizon)) '
        'AND mediatype:audio'
    ),
}

TRACKS = [
    {"id": "dp-01", "phase": "shadow"},
    {"id": "dp-02", "phase": "shadow"},
    {"id": "dp-03", "phase": "shadow"},
    {"id": "dp-04", "phase": "shadow"},
    {"id": "dp-05", "phase": "trickster_abyss"},
    {"id": "dp-06", "phase": "trickster_abyss"},
    {"id": "dp-07", "phase": "trickster_abyss"},
    {"id": "dp-08", "phase": "trickster_abyss"},
    {"id": "dp-09", "phase": "calm"},
    {"id": "dp-10", "phase": "calm"},
    {"id": "dp-11", "phase": "calm"},
    {"id": "dp-12", "phase": "path"},
    {"id": "dp-13", "phase": "path"},
    {"id": "dp-14", "phase": "path"},
    {"id": "dp-15", "phase": "path"},
]

FORBIDDEN_RE = re.compile(
    r"\b(?:vocal|vocals|singing|singer|voice|lyrics|choir|spoken|speech|"
    r"podcast|drums?|percussion|beats?|snare|kick|cymbal|distortion|"
    r"overdrive|fuzz|heavy|rock|metal|punk|hardcore|techno|house|trance|"
    r"dubstep|loud|brass|trumpet|saxophone|horror|scream)\b",
    re.IGNORECASE,
)
SYNTHETIC_RE = re.compile(
    r"\b(?:white noise|pink noise|brown noise|sine wave|test tone|"
    r"frequency sweep|calibration tone|noise generator)\b",
    re.IGNORECASE,
)
POSITIVE_RE = re.compile(
    r"\b(?:ambient|synth|synthesizer|drone|drones|pad|pads|ethereal|"
    r"atmospheric|atmosphere|dreamy|dream|space|cosmic|meditative|"
    r"meditation|soundscape|texture|textures|twilight|calm|stillness|"
    r"horizon|float|floating|slow|deep|quiet|soft|gentle|warm|serene|"
    r"instrumental|guitar|reverb)\b",
    re.IGNORECASE,
)

AUDIO_EXTENSIONS = (".mp3", ".ogg", ".oga", ".wav", ".flac", ".m4a", ".opus", ".aif", ".aiff")
FORMAT_PRIORITY = {
    "vbr mp3": 0,
    "128kbps mp3": 1,
    "mp3": 1,
    "ogg vorbis": 2,
    "flac": 3,
    "wav": 4,
    "apple lossless audio": 5,
}
METADATA_CACHE: dict[str, dict] = {}
SEARCH_CACHE: dict[str, list[dict]] = {}


def log(message: str = "") -> None:
    print(message, flush=True)


def warn(message: str) -> None:
    print("WARNING: " + message, flush=True)


def fail(message: str) -> "NoReturn":
    print("ERROR: " + message, file=sys.stderr, flush=True)
    raise SystemExit(1)


def which(name: str) -> str:
    path = shutil.which(name)
    if not path:
        fail(f"{name} is not installed; the cloud workflow installs FFmpeg first")
    return path


def run(command: list[str], check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(
        command,
        check=check,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def http_json(url: str, timeout: int = 18, attempts: int = 2, deadline: float = 0.0) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        if deadline and time.monotonic() >= deadline:
            raise RuntimeError("search deadline reached")
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                payload = response.read()
            return json.loads(payload.decode("utf-8", errors="replace"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                json.JSONDecodeError, OSError) as exc:
            last_error = exc
            if attempt < attempts:
                time.sleep(0.8 * attempt)
    raise RuntimeError(f"request failed: {url} ({last_error})")


def plain_text(value) -> str:
    if isinstance(value, list):
        value = " ".join(str(part) for part in value)
    text = html.unescape(str(value or ""))
    return re.sub(r"<[^>]+>", " ", text).strip()


def license_label(url: str, rights: str = "") -> str:
    lowered = f"{url} {rights}".lower()
    if not lowered.strip():
        return ""
    if any(token in lowered for token in (
        "noncommercial", "/nc/", "-nc/", "-nc.", "/nd/", "-nd/", "-nd.", "noderiv",
    )):
        return ""
    if "publicdomain/zero" in lowered:
        return "CC0 1.0"
    if "publicdomain/mark" in lowered or "public domain" in lowered:
        return "Public Domain"
    if "creativecommons.org/licenses/by/3.0" in lowered:
        return "CC BY 3.0"
    if "creativecommons.org/licenses/by/4.0" in lowered:
        return "CC BY 4.0"
    return ""


def allowed_text(text: str) -> bool:
    if not text.strip():
        return False
    if SYNTHETIC_RE.search(text):
        return False
    return not FORBIDDEN_RE.search(text)


def positive_score(text: str) -> int:
    return len(POSITIVE_RE.findall(text))


def search_archive(query: str, deadline: float, rows: int = 80) -> list[dict]:
    if time.monotonic() >= deadline:
        return []
    if query in SEARCH_CACHE:
        return SEARCH_CACHE[query]
    params = [
        ("q", query),
        ("fl[]", "identifier"),
        ("fl[]", "title"),
        ("fl[]", "creator"),
        ("fl[]", "subject"),
        ("fl[]", "description"),
        ("fl[]", "licenseurl"),
        ("fl[]", "rights"),
        ("fl[]", "downloads"),
        ("fl[]", "year"),
        ("rows", str(rows)),
        ("page", "1"),
        ("sort[]", "downloads desc"),
        ("output", "json"),
    ]
    url = ARCHIVE_SEARCH + "?" + urllib.parse.urlencode(params)
    try:
        payload = http_json(url, timeout=18, attempts=2, deadline=deadline)
    except RuntimeError as exc:
        warn(str(exc))
        return []
    docs = payload.get("response", {}).get("docs", [])
    result = [doc for doc in docs if isinstance(doc, dict) and doc.get("identifier")]
    SEARCH_CACHE[query] = result
    return result


def harvest_documents(deadline: float) -> dict[str, list[dict]]:
    jobs: list[tuple[str, str]] = []
    for phase, phrases in PHASE_QUERIES.items():
        for phrase in phrases:
            jobs.append((
                phase,
                f'(title:("{phrase}") OR subject:("{phrase}") OR description:("{phrase}")) '
                f'AND mediatype:audio',
            ))
        jobs.append((phase, PHASE_FALLBACKS[phase]))

    docs_by_phase: dict[str, list[dict]] = {phase: [] for phase in PHASE_QUERIES}
    seen: set[str] = set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futures = {
            pool.submit(search_archive, query, deadline): (phase, query)
            for phase, query in jobs
        }
        for future in concurrent.futures.as_completed(futures):
            phase, query = futures[future]
            try:
                docs = future.result()
            except Exception as exc:
                warn(f"search failed for {query[:72]!r}: {exc}")
                continue
            accepted = 0
            for doc in docs:
                identifier = str(doc.get("identifier") or "")
                if not identifier or identifier in seen:
                    continue
                if not license_label(
                    str(doc.get("licenseurl") or ""),
                    plain_text(doc.get("rights") or ""),
                ):
                    continue
                seen.add(identifier)
                docs_by_phase[phase].append(doc)
                accepted += 1
            log(f"  {accepted:2d} licensed / {len(docs):2d} found  {query[:76]}")

    for phase in docs_by_phase:
        docs_by_phase[phase].sort(
            key=lambda doc: int(doc.get("downloads") or 0),
            reverse=True,
        )
    return docs_by_phase


def metadata_for(identifier: str, deadline: float) -> dict:
    if identifier in METADATA_CACHE:
        return METADATA_CACHE[identifier]
    if time.monotonic() >= deadline:
        return {}
    try:
        payload = http_json(
            ARCHIVE_METADATA + urllib.parse.quote(identifier, safe=""),
            timeout=18,
            attempts=2,
            deadline=deadline,
        )
    except RuntimeError as exc:
        warn(f"{identifier}: metadata unavailable ({exc})")
        return {}
    METADATA_CACHE[identifier] = payload
    return payload


def is_audio_file(name: str, fmt: str) -> bool:
    lowered = name.lower()
    if not lowered.endswith(AUDIO_EXTENSIONS):
        return False
    if any(tag in lowered for tag in ("64kb", "spectrogram", "_thumb", "___ia", "_meta.")):
        return False
    lowered_fmt = fmt.lower()
    if lowered_fmt in FORMAT_PRIORITY:
        return True
    return any(tag in lowered_fmt for tag in (
        "mp3", "ogg", "wav", "flac", "audio", "m4a", "opus", "aiff",
    ))


def candidates_from_item(identifier: str, search_doc: dict, phase: str,
                         deadline: float) -> list[dict]:
    meta = metadata_for(identifier, deadline)
    if not meta:
        return []
    metadata = meta.get("metadata", {}) if isinstance(meta.get("metadata"), dict) else {}
    title = plain_text(metadata.get("title") or search_doc.get("title") or "")
    creator = plain_text(metadata.get("creator") or search_doc.get("creator") or "")
    subjects = plain_text(metadata.get("subject") or search_doc.get("subject") or "")
    description = plain_text(metadata.get("description") or search_doc.get("description") or "")
    rights = plain_text(metadata.get("rights") or search_doc.get("rights") or "")
    meta_license = str(metadata.get("licenseurl") or search_doc.get("licenseurl") or "")
    licence = license_label(meta_license, rights)
    if not licence:
        return []
    context = f"{title} {creator} {subjects} {description[:1400]} {rights}"
    if not allowed_text(context):
        return []

    files = meta.get("files", [])
    if not isinstance(files, list):
        return []
    rows: list[dict] = []
    for entry in files:
        if not isinstance(entry, dict):
            continue
        name = str(entry.get("name") or "")
        fmt = str(entry.get("format") or "")
        if not name or not is_audio_file(name, fmt):
            continue
        if str(entry.get("private") or "").lower() == "true":
            continue
        try:
            size = int(entry.get("size") or 0)
        except (TypeError, ValueError):
            size = 0
        if size and size > MAX_SOURCE_BYTES:
            continue
        file_title = plain_text(entry.get("title") or name)
        file_text = f"{file_title} {name}"
        if not allowed_text(f"{context} {file_text}"):
            continue
        score = positive_score(f"{context} {file_text}")
        if score <= 0:
            continue
        rows.append({
            "identifier": identifier,
            "name": name,
            "title": file_title,
            "format": fmt or name.rsplit(".", 1)[-1],
            "size": size,
            "score": score,
            "priority": FORMAT_PRIORITY.get(fmt.lower(), 6),
            "phase": phase,
            "license": licence,
            "author": creator or "Internet Archive contributor",
            "context": title or file_title,
            "url": (
                ARCHIVE_DOWNLOAD
                + urllib.parse.quote(identifier, safe="")
                + "/"
                + urllib.parse.quote(name, safe="/")
            ),
        })
    rows.sort(key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12))
    return rows[:2]


def build_pool(docs_by_phase: dict[str, list[dict]], deadline: float) -> dict[str, list[dict]]:
    pools: dict[str, list[dict]] = {phase: [] for phase in PHASE_QUERIES}
    for phase, docs in docs_by_phase.items():
        shortlist = docs[:32]
        if not shortlist:
            continue
        log(f"Reading metadata for {len(shortlist)} {phase} item(s) ...")
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
            futures = {
                executor.submit(candidates_from_item, str(doc["identifier"]), doc, phase, deadline): doc
                for doc in shortlist
            }
            for future in concurrent.futures.as_completed(futures):
                try:
                    rows = future.result()
                except Exception as exc:
                    warn(f"metadata candidate failed: {exc}")
                    continue
                for row in rows:
                    key = row["identifier"] + "::" + row["name"]
                    if any(key == existing["identifier"] + "::" + existing["name"]
                           for existing in pools[phase]):
                        continue
                    pools[phase].append(row)
        pools[phase].sort(
            key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12),
        )
        log(f"  {phase}: {len(pools[phase])} playable candidate(s)")
    return pools


def download_source(candidate: dict, destination: Path) -> Path:
    last_error: Exception | None = None
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        request = urllib.request.Request(
            candidate["url"],
            headers={
                "User-Agent": USER_AGENT,
                "Range": f"bytes=0-{MAX_SOURCE_BYTES - 1}",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=90) as response, \
                    open(destination, "wb") as handle:
                total = 0
                while True:
                    chunk = response.read(256 * 1024)
                    if not chunk:
                        break
                    handle.write(chunk)
                    total += len(chunk)
                    if total >= MAX_SOURCE_BYTES:
                        break
            if destination.stat().st_size < 24 * 1024:
                raise RuntimeError("download is too small to be audio")
            return destination
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                OSError, RuntimeError) as exc:
            last_error = exc
            destination.unlink(missing_ok=True)
            if attempt < DOWNLOAD_ATTEMPTS:
                time.sleep(1.2 * attempt)
    raise RuntimeError(f"download failed: {candidate['url']} ({last_error})")


def probe(path: Path, ffprobe: str) -> dict:
    result = run([
        ffprobe, "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(path),
    ], check=False)
    if result.returncode != 0:
        raise RuntimeError("ffprobe rejected the file")
    try:
        payload = json.loads(result.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"ffprobe returned invalid JSON: {exc}") from exc
    try:
        duration = float(payload.get("format", {}).get("duration") or 0.0)
    except (TypeError, ValueError):
        duration = 0.0
    stream = next(
        (item for item in payload.get("streams", []) if item.get("codec_type") == "audio"),
        None,
    )
    if not stream:
        raise RuntimeError("no audio stream")
    return {"duration": duration, "stream": stream}


def volume_stats(path: Path, start: float, seconds: float, ffmpeg: str) -> dict:
    result = run([
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "info",
        "-ss", f"{max(0.0, start):.3f}", "-t", f"{seconds:.3f}", "-i", str(path),
        "-vn", "-af", "volumedetect", "-f", "null", "-",
    ], check=False)
    mean_match = re.search(r"mean_volume:\s*(-?[\d.]+)\s*dB", result.stderr or "")
    max_match = re.search(r"max_volume:\s*(-?[\d.]+)\s*dB", result.stderr or "")
    if not mean_match or not max_match:
        raise RuntimeError("volumedetect returned no levels")
    mean = float(mean_match.group(1))
    peak = float(max_match.group(1))
    return {
        "mean_volume": mean,
        "max_volume": peak,
        "dynamic_db": round(peak - mean, 3),
    }


def choose_window(path: Path, duration: float, seed: int, ffmpeg: str) -> dict:
    if duration < MIN_SOURCE_SECONDS:
        raise RuntimeError(f"source is only {duration:.1f}s")
    span = max(0.0, duration - LOOP_SECONDS - 0.25)
    offsets: list[float] = []
    if span > 0.5:
        for ratio in (0.12, 0.38, 0.64, 0.86):
            offsets.append(min(span, span * ratio))
    else:
        offsets.append(0.0)
    if seed:
        offsets.insert(0, min(span, ((seed % 997) / 997.0) * span))
    unique: list[float] = []
    for offset in offsets:
        if all(abs(offset - previous) > 0.4 for previous in unique):
            unique.append(offset)

    best: dict | None = None
    first_error = ""
    for offset in unique[:4]:
        try:
            stats = volume_stats(path, offset, LOOP_SECONDS, ffmpeg)
        except RuntimeError as exc:
            first_error = str(exc)
            continue
        if stats["mean_volume"] <= -52.0 or stats["max_volume"] <= -30.0:
            continue
        if stats["dynamic_db"] > MAX_DYNAMIC_DB:
            continue
        stats["start"] = round(offset, 3)
        stats["softness"] = abs(stats["mean_volume"] + 25.0)
        if best is None or stats["dynamic_db"] < best["dynamic_db"]:
            best = stats
        if stats["dynamic_db"] <= 10.0:
            break
    if best is None:
        suffix = f" ({first_error})" if first_error else ""
        raise RuntimeError(f"no calm window under {MAX_DYNAMIC_DB:.0f} dB peak-to-mean{suffix}")
    return best


def render_loop(source: Path, start: float, destination: Path, ffmpeg: str) -> None:
    command = [
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
        "-ss", f"{start:.3f}",
        "-i", str(source),
        "-t", f"{LOOP_SECONDS:.1f}",
        "-map_metadata", "-1",
        "-vn",
        "-af", FILTER_CHAIN,
        "-c:a", "aac",
        "-profile:a", "aac_low",
        "-b:a", BITRATE,
        "-ar", str(SAMPLE_RATE),
        "-ac", str(CHANNELS),
        "-movflags", "+faststart",
        str(destination),
    ]
    result = run(command, check=False)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg render failed: " + (result.stderr or "")[-500:])


def validate_loop(path: Path, ffprobe: str) -> dict:
    details = probe(path, ffprobe)
    if not (LOOP_SECONDS - 0.35 <= details["duration"] <= LOOP_SECONDS + 0.35):
        raise RuntimeError(f"unexpected duration {details['duration']:.2f}s")
    stream = details["stream"]
    if str(stream.get("codec_name") or "").lower() != "aac":
        raise RuntimeError(f"unexpected codec {stream.get('codec_name')}")
    if int(stream.get("sample_rate") or 0) != SAMPLE_RATE:
        raise RuntimeError(f"unexpected sample rate {stream.get('sample_rate')}")
    if int(stream.get("channels") or 0) != CHANNELS:
        raise RuntimeError(f"unexpected channel count {stream.get('channels')}")
    size = path.stat().st_size
    if size < EXPECTED_MIN_BYTES or size > EXPECTED_MAX_BYTES:
        raise RuntimeError(f"unexpected file size {size} B")
    return {
        "duration": round(details["duration"], 3),
        "codec": stream.get("codec_name", ""),
        "profile": stream.get("profile", ""),
        "sample_rate": SAMPLE_RATE,
        "channels": CHANNELS,
        "bytes": size,
        "kb": round(size / 1024.0, 1),
    }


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


def list_keys(client, bucket: str, prefix: str) -> list[str]:
    keys: list[str] = []
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
        for entry in page.get("Contents", []) or []:
            key = str(entry.get("Key") or "")
            if key:
                keys.append(key)
    return keys


def cleanup_audio(client, bucket: str, report: dict) -> None:
    for prefix in CLEAN_PREFIXES:
        keys = list_keys(client, bucket, prefix)
        unsafe = [key for key in keys if not key.startswith(prefix) or key.startswith(VIDEO_PREFIXES)]
        if unsafe:
            raise RuntimeError(f"unsafe cleanup candidate under {prefix}: {unsafe[:5]}")
        deleted = 0
        errors: list[str] = []
        for offset in range(0, len(keys), 1000):
            batch = keys[offset:offset + 1000]
            if not batch:
                continue
            response = client.delete_objects(
                Bucket=bucket,
                Delete={"Objects": [{"Key": key} for key in batch], "Quiet": True},
            )
            deleted += len(batch) - len(response.get("Errors", []) or [])
            for error in response.get("Errors", []) or []:
                errors.append(f"{error.get('Key')}: {error.get('Message')}")
        remaining = list_keys(client, bucket, prefix)
        report[prefix] = {
            "listed": len(keys),
            "deleted": deleted,
            "remaining": len(remaining),
            "errors": errors[:10],
        }
        log(f"  cleanup {prefix}: {deleted} deleted, {len(remaining)} remaining")
        if remaining or errors:
            raise RuntimeError(f"cleanup incomplete for {prefix}: {len(remaining)} left")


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
    if remote_size != size:
        raise RuntimeError(f"HEAD reports {remote_size} B, local file is {size} B")
    if str(head.get("ContentType") or "") != CONTENT_TYPE:
        raise RuntimeError(f"HEAD reports Content-Type {head.get('ContentType')}")
    return size


def public_head(url: str) -> tuple[int, int, str]:
    status = 0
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
            status = int(exc.code or 0)
        except (urllib.error.URLError, TimeoutError, OSError):
            status = 0
        time.sleep(1.0 * attempt)
    return status, 0, ""


def write_report(rows: list[dict], meta: dict) -> Path:
    uploaded = [row for row in rows if row.get("status") == "UPLOADED"]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bucket": meta["bucket"],
        "endpoint": meta["endpoint"] or "(dry run)",
        "mode": meta["mode"],
        "prefix": KEY_PREFIX,
        "public_base": PUBLIC_BASE,
        "duration_seconds": LOOP_SECONDS,
        "codec": "AAC-LC",
        "bitrate": BITRATE,
        "sample_rate": SAMPLE_RATE,
        "channels": CHANNELS,
        "filter": FILTER_CHAIN,
        "max_dynamic_db": MAX_DYNAMIC_DB,
        "content_type": CONTENT_TYPE,
        "cache_control": CACHE_CONTROL,
        "search_timeout_seconds": SEARCH_TIMEOUT_SECONDS,
        "cleanup": meta.get("cleanup", {}),
        "deleted_total": meta.get("deleted_total", 0),
        "expected": len(rows),
        "uploaded": len(uploaded),
        "failed": len(rows) - len(uploaded),
        "tracks": rows,
    }
    json_path = Path("dreampop-15-report.json")
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    cleanup = report["cleanup"]
    lines = [
        "# 15 dream-pop / ambient loops",
        "",
        f"Generated: {report['generated_at']}",
        f"Mode: {report['mode']} | bucket: `{report['bucket']}` | prefix: `{KEY_PREFIX}`",
        f"Target: `{LOOP_SECONDS:.1f} s` AAC-LC `{BITRATE}` `{SAMPLE_RATE} Hz` stereo",
        f"Filter: `{FILTER_CHAIN}`",
        f"Acoustic gate: `max_volume - mean_volume <= {MAX_DYNAMIC_DB:.0f} dB`",
        f"Uploaded: {report['uploaded']} / {report['expected']} | failed: {report['failed']}",
        "",
        "## S3 cleanup",
        "",
        f"Old audio objects deleted: **{report['deleted_total']}**",
        "",
        "| Prefix | Listed | Deleted | Remaining |",
        "| --- | --- | --- | --- |",
    ]
    for prefix in CLEAN_PREFIXES:
        entry = cleanup.get(prefix, {})
        lines.append(
            f"| `{prefix}` | {entry.get('listed', 0)} | {entry.get('deleted', 0)} | "
            f"{entry.get('remaining', 0)} |"
        )
    lines.extend([
        "",
        "## Tracks",
        "",
        "| # | Track | Phase | Author | License | Size KB | Duration | HEAD | Status |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ])
    for row in rows:
        lines.append(
            "| {index} | `{track}.m4a` | {phase} | {author} | {license} | {kb} | {duration} | {head} | {status} |".format(
                index=row.get("index", ""),
                track=row.get("track", ""),
                phase=row.get("phase", ""),
                author=str(row.get("author") or "-").replace("|", "/")[:58],
                license=row.get("license") or "-",
                kb=(f"{row['kb']:.1f}" if row.get("kb") else "-"),
                duration=(f"{row['duration']:.2f} s" if row.get("duration") else "-"),
                head=(f"`{row.get('head_status')}`" if row.get("head_status") else "-"),
                status=row.get("status", ""),
            )
        )
    if report["failed"]:
        lines.extend(["", "## Errors", ""])
        for row in rows:
            if row.get("status") == "UPLOADED":
                continue
            lines.append(f"- `{row.get('track')}`: {row.get('error') or 'unknown error'}")
    md_path = Path("dreampop-15-report.md")
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path


def candidate_order(pools: dict[str, list[dict]], phase: str, index: int,
                    used: set[str], used_items: set[str]) -> list[dict]:
    primary = [row for row in pools.get(phase, []) if candidate_key(row) not in used]
    secondary = []
    for other_phase, rows in pools.items():
        if other_phase == phase:
            continue
        secondary.extend(row for row in rows if candidate_key(row) not in used)
    primary.sort(key=lambda row: (row["identifier"] in used_items, -row["score"], row["priority"]))
    secondary.sort(key=lambda row: (row["identifier"] in used_items, -row["score"], row["priority"]))
    ordered = primary + secondary
    if ordered:
        shift = index % len(ordered)
        ordered = ordered[shift:] + ordered[:shift]
    return ordered


def candidate_key(row: dict) -> str:
    return row["identifier"] + "::" + row["name"]


def main() -> None:
    parser = argparse.ArgumentParser(description="Build 15 dream-pop loops in S3")
    parser.add_argument("--execute", action="store_true", help="clean the bucket and upload")
    parser.add_argument("--dry-run", action="store_true", help="render only, never touch the bucket")
    parser.add_argument("--keep-workdir", action="store_true", help="keep temporary files")
    args = parser.parse_args()

    started = time.monotonic()
    execute = args.execute and not args.dry_run
    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")

    bucket = os.environ.get("S3_BUCKET", "digital-sanctuary").strip() or "digital-sanctuary"
    endpoint = os.environ.get("S3_ENDPOINT", "").strip()
    region = os.environ.get("S3_REGION", "ru-1").strip() or "ru-1"
    client = None
    if execute:
        missing = [
            name for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_ENDPOINT")
            if not os.environ.get(name)
        ]
        if missing:
            fail("missing environment: " + ", ".join(missing))
        client = s3_client(endpoint, region)

    workdir = Path(tempfile.mkdtemp(prefix="sanctuary-dreampop-"))
    log("=" * 76)
    log("Yoursanctuary - 15 quiet beatless dream-pop / ambient loops")
    log(f"bucket: {bucket} | endpoint: {endpoint or '(dry run)'} | region: {region}")
    log(f"mode: {'EXECUTE' if execute else 'DRY RUN'} | prefix: {KEY_PREFIX}")
    log(f"filter: {FILTER_CHAIN}")
    log(f"search budget: {SEARCH_TIMEOUT_SECONDS}s | acoustic gate: dynamic <= {MAX_DYNAMIC_DB:.0f} dB")
    log("=" * 76)

    rows: list[dict] = []
    cleanup_report: dict = {}
    deleted_total = 0
    failures: list[str] = []

    try:
        search_started = time.monotonic()
        deadline = search_started + SEARCH_TIMEOUT_SECONDS
        log("Harvesting licensed Internet Archive sources ...")
        docs_by_phase = harvest_documents(deadline)
        pools = build_pool(docs_by_phase, deadline)
        pool_size = sum(len(rows) for rows in pools.values())
        log(f"Harvest finished in {time.monotonic() - search_started:.1f}s with {pool_size} candidate(s)")
        if pool_size < TRACK_COUNT:
            fail(f"only {pool_size} usable sources for {TRACK_COUNT} tracks")

        used: set[str] = set()
        used_items: set[str] = set()
        downloaded: dict[str, Path] = {}
        failed_candidates: set[str] = set()

        for index, track in enumerate(TRACKS, start=1):
            name = track["id"]
            phase = track["phase"]
            log("")
            log(f"[{index:02d}/15] {name} ({phase})")
            ordered = candidate_order(pools, phase, index, used, used_items)
            chosen = None
            source_path = None
            source_info = None
            window = None
            attempts = 0
            errors: list[str] = []

            for candidate in ordered:
                key = candidate_key(candidate)
                if key in used or key in failed_candidates:
                    continue
                if attempts >= 14:
                    break
                attempts += 1
                if key in downloaded:
                    candidate_path = downloaded[key]
                else:
                    suffix = Path(candidate["name"]).suffix or ".mp3"
                    candidate_path = workdir / (hashlib.sha1(key.encode()).hexdigest() + suffix)
                    try:
                        download_source(candidate, candidate_path)
                        downloaded[key] = candidate_path
                    except RuntimeError as exc:
                        failed_candidates.add(key)
                        errors.append(str(exc))
                        continue
                try:
                    info = probe(candidate_path, ffprobe)
                    if info["duration"] < MIN_SOURCE_SECONDS:
                        raise RuntimeError(f"source is only {info['duration']:.1f}s")
                    seed = int(hashlib.sha1(name.encode()).hexdigest()[:8], 16)
                    window = choose_window(candidate_path, info["duration"], seed, ffmpeg)
                except RuntimeError as exc:
                    failed_candidates.add(key)
                    errors.append(f"{candidate['identifier']}: {exc}")
                    continue
                chosen = candidate
                source_path = candidate_path
                source_info = info
                break

            if chosen is None or source_path is None or source_info is None or window is None:
                failures.append(name)
                rows.append({
                    "index": index,
                    "track": name,
                    "phase": phase,
                    "status": "FAILED",
                    "error": "; ".join(errors[-3:]) or "no calm licensed source",
                })
                warn(f"{name}: no source ({'; '.join(errors[-3:])})")
                continue

            output = workdir / f"{name}.m4a"
            try:
                render_loop(source_path, window["start"], output, ffmpeg)
                details = validate_loop(output, ffprobe)
            except RuntimeError as exc:
                failures.append(name)
                failed_candidates.add(candidate_key(chosen))
                rows.append({
                    "index": index,
                    "track": name,
                    "phase": phase,
                    "status": "FAILED",
                    "author": chosen["author"],
                    "license": chosen["license"],
                    "error": str(exc),
                })
                warn(f"{name}: render failed ({exc})")
                continue

            used.add(candidate_key(chosen))
            used_items.add(chosen["identifier"])
            row = {
                "index": index,
                "track": name,
                "phase": phase,
                "status": "RENDERED",
                "author": chosen["author"],
                "license": chosen["license"],
                "source_title": chosen["title"],
                "source_context": chosen["context"],
                "source_identifier": chosen["identifier"],
                "source_file": chosen["name"],
                "source_url": chosen["url"],
                "source_start": window["start"],
                "source_mean_db": window["mean_volume"],
                "source_max_db": window["max_volume"],
                "source_dynamic_db": window["dynamic_db"],
                "duration": details["duration"],
                "codec": details["codec"],
                "profile": details["profile"],
                "sample_rate": details["sample_rate"],
                "channels": details["channels"],
                "bytes": details["bytes"],
                "kb": details["kb"],
            }
            rows.append(row)
            log(
                f"  rendered {name}.m4a | {details['kb']:.1f} KB | "
                f"{window['dynamic_db']:.1f} dB | {chosen['license']} | {chosen['author']}"
            )

        rendered = [row for row in rows if row.get("status") == "RENDERED"]
        if len(rendered) != TRACK_COUNT:
            log("")
            log(f"Rendered {len(rendered)} / {TRACK_COUNT}; bucket left untouched.")
            write_report(rows, {
                "bucket": bucket,
                "endpoint": endpoint,
                "mode": "execute" if execute else "dry-run",
                "cleanup": cleanup_report,
                "deleted_total": deleted_total,
            })
            raise SystemExit(1)

        if execute:
            log("")
            log("All 15 loops are validated. Cleaning the old audio prefixes ...")
            cleanup_audio(client, bucket, cleanup_report)
            deleted_total = sum(entry.get("deleted", 0) for entry in cleanup_report.values())
            log(f"Cleanup total: {deleted_total} object(s)")

            for row in rendered:
                key = KEY_PREFIX + row["track"] + ".m4a"
                try:
                    uploaded = upload_loop(client, bucket, key, workdir / f"{row['track']}.m4a")
                    row["status"] = "UPLOADED"
                    row["s3_key"] = key
                    row["uploaded_bytes"] = uploaded
                    row["public_url"] = PUBLIC_BASE + row["track"] + ".m4a"
                except (BotoCoreError, ClientError, OSError, RuntimeError) as exc:
                    row["status"] = "UPLOAD_FAILED"
                    row["error"] = str(exc)
                    failures.append(row["track"])
                    warn(f"{row['track']}: upload failed ({exc})")

            log("")
            log("Verifying public HEAD 200 for every uploaded track ...")
            for row in rendered:
                if row.get("status") != "UPLOADED":
                    continue
                status, size, content_type = public_head(row["public_url"])
                row["head_status"] = status
                row["head_bytes"] = size
                row["head_content_type"] = content_type
                if status != 200:
                    failures.append(row["track"])
                    warn(f"{row['track']}: HEAD {status}")
                else:
                    log(f"  HEAD 200 {row['public_url']} ({size} B, {content_type})")
        else:
            log("")
            log("Dry run: all 15 loops validated; no bucket access.")

        report_path = write_report(rows, {
            "bucket": bucket,
            "endpoint": endpoint,
            "mode": "execute" if execute else "dry-run",
            "cleanup": cleanup_report,
            "deleted_total": deleted_total,
        })

        log("")
        log("=" * 76)
        log("FINAL TABLE")
        log(f"{'#':>2}  {'track':<8} {'phase':<16} {'author':<26} {'license':<12} {'KB':>6}  {'HEAD':>4}  status")
        for row in rows:
            size_text = f"{row['kb']:.1f}" if row.get("kb") else "-"
            log(
                f"{row.get('index', 0):>2}  {row.get('track', ''):<8} "
                f"{row.get('phase', ''):<16} {str(row.get('author') or '-')[:26]:<26} "
                f"{str(row.get('license') or '-'):<12} "
                f"{size_text:>6}  {str(row.get('head_status') or '-'):>4}  "
                f"{row.get('status', '')}"
            )
        uploaded = sum(1 for row in rows if row.get("status") == "UPLOADED")
        log(f"deleted from S3: {deleted_total} | uploaded: {uploaded} / {TRACK_COUNT} | "
            f"elapsed: {time.monotonic() - started:.1f}s")
        log(f"report: {report_path.resolve()}")
        log("=" * 76)

        if failures or (execute and uploaded != TRACK_COUNT):
            raise SystemExit(1)
    finally:
        if not args.keep_workdir:
            shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    main()

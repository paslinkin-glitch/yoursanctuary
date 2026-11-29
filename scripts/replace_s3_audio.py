#!/usr/bin/env python3
"""Rebuild the thirty live audio files in s3://digital-sanctuary/audio/.

Cloud-only tooling for GitHub Actions (ubuntu-latest). It searches the Internet
Archive for real, openly published recordings, cuts each take into a click-free
22.0 s loop, removes the low-frequency bed with a fixed FFmpeg chain, and
overwrites the exact production keys:

    water-01..04  space-01..03  road-01..04  fog-01..05
    rain-01..04   city-01..04   fire-01..03  people-01..03

No aevalsrc, anoisesrc or any other synthetic generator is used. Every output
starts from a downloaded field recording or a published ambient music take.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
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
except ImportError:  # pragma: no cover - the workflow installs boto3 first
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
    "YoursanctuaryAudioBot/20 "
    "(+https://yoursanctuary.ru; cloud audio replacement)"
)

LOOP_SECONDS = 22.0
FILTER_CHAIN = (
    "highpass=f=185,lowpass=f=6500,"
    "afade=t=in:st=0:d=1.5,afade=t=out:st=20.5:d=1.5,"
    "loudnorm=I=-20:TP=-3:LRA=6"
)
CONTENT_TYPE = "audio/mpeg"
CACHE_CONTROL = "public, max-age=3600"
KEY_PREFIX = "audio/"
SAMPLE_RATE = 44100
CHANNELS = 2
BITRATE = "128k"

# Search tuned to real recordings, never to noise generators. Each family gets
# several independent queries, and the harvest walks all of them so one dead
# collection cannot starve a category.
FAMILIES = {
    "water": {
        "count": 4,
        "keywords": ("ocean", "wave", "river", "waterfall", "stream", "water"),
        "queries": [
            'title:("ocean waves") AND mediatype:audio',
            'title:(waterfall) AND mediatype:audio AND subject:("field recording")',
            'title:(river) AND mediatype:audio AND subject:("field recording")',
            'title:("water sounds") AND mediatype:audio',
            'subject:("nature sounds") AND title:(water OR stream OR ocean) AND mediatype:audio',
            'title:(water OR ocean OR river OR stream) AND mediatype:audio',
        ],
    },
    "space": {
        "count": 3,
        "keywords": ("ambient", "piano", "space", "dark", "drone", "cosmic"),
        "queries": [
            'title:("ambient piano") AND mediatype:audio',
            'subject:("dark ambient") AND mediatype:audio',
            'title:("ambient music") AND mediatype:audio',
            'subject:(ambient) AND title:(piano OR space OR cosmic) AND mediatype:audio',
            'subject:(ambient) AND mediatype:audio',
        ],
    },
    "road": {
        "count": 4,
        "keywords": ("ambient", "piano", "road", "travel", "journey", "drone"),
        "queries": [
            'title:("ambient piano") AND mediatype:audio',
            'subject:("dark ambient") AND mediatype:audio',
            'title:(ambient) AND mediatype:audio AND subject:(piano)',
            'subject:(ambient) AND title:(road OR journey OR travel) AND mediatype:audio',
            'subject:(ambient) AND mediatype:audio',
        ],
    },
    "fog": {
        "count": 5,
        "keywords": ("fog", "mist", "wind", "forest", "dark ambient", "ambient"),
        "queries": [
            'subject:("dark ambient") AND mediatype:audio',
            'title:("forest wind") AND mediatype:audio',
            'subject:("field recording") AND title:(fog OR mist OR wind OR forest) AND mediatype:audio',
            'title:("nature sounds") AND mediatype:audio AND subject:(wind)',
            'title:(ambient) AND mediatype:audio AND subject:(dark)',
            'subject:(ambient) AND mediatype:audio',
        ],
    },
    "rain": {
        "count": 4,
        "keywords": ("rain", "storm", "thunder", "shower", "forest"),
        "queries": [
            'title:(rain) AND mediatype:audio AND subject:("field recording")',
            'title:("rain sounds") AND mediatype:audio',
            'subject:("nature sounds") AND title:rain AND mediatype:audio',
            'title:(rain) AND mediatype:audio AND subject:(storm)',
            'title:(rain) AND mediatype:audio',
        ],
    },
    "city": {
        "count": 4,
        "keywords": ("city", "street", "urban", "cafe", "traffic", "ambience"),
        "queries": [
            'title:("city sounds") AND mediatype:audio',
            'title:("city ambience") AND mediatype:audio',
            'subject:("field recording") AND title:(city OR street OR urban) AND mediatype:audio',
            'title:(cafe OR restaurant) AND mediatype:audio AND subject:(ambience)',
            'title:(city OR street OR urban) AND mediatype:audio',
        ],
    },
    "fire": {
        "count": 3,
        "keywords": ("fire", "fireplace", "campfire", "flame", "wood"),
        "queries": [
            'title:("fireplace") AND mediatype:audio',
            'title:("campfire") AND mediatype:audio',
            'subject:("field recording") AND title:(fire OR flames) AND mediatype:audio',
            'title:(fire) AND mediatype:audio AND subject:(nature)',
            'title:(fire OR fireplace OR campfire) AND mediatype:audio',
        ],
    },
    "people": {
        "count": 3,
        "keywords": ("people", "crowd", "cafe", "restaurant", "voice", "ambience"),
        "queries": [
            'title:(crowd) AND mediatype:audio AND subject:("field recording")',
            'title:("people talking") AND mediatype:audio',
            'title:(cafe OR restaurant) AND mediatype:audio AND subject:(ambience)',
            'subject:("field recording") AND title:(people OR voices OR crowd) AND mediatype:audio',
            'title:(people OR crowd OR cafe) AND mediatype:audio',
        ],
    },
}

FORMAT_PRIORITY = {
    "vbr mp3": 0,
    "128kbps mp3": 1,
    "mp3": 1,
    "ogg vorbis": 2,
    "wav": 3,
    "flac": 4,
}
AUDIO_EXTENSIONS = (".mp3", ".ogg", ".oga", ".wav", ".flac")
MAX_SOURCE_BYTES = 32 * 1024 * 1024
MAX_LISTED_BYTES = 200 * 1024 * 1024
MIN_SOURCE_SECONDS = LOOP_SECONDS + 2.0
DOWNLOAD_ATTEMPTS = 3
SYNTHETIC_MARKERS = (
    "test tone", "sine wave", "white noise", "pink noise", "brown noise",
    "noise generator", "frequency sweep", "calibration tone",
)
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
        fail(f"{name} is not installed; the workflow installs FFmpeg first")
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


def http_json(url: str, attempts: int = 3) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = response.read()
            return json.loads(payload.decode("utf-8", errors="replace"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                json.JSONDecodeError, OSError) as exc:
            last_error = exc
            if attempt < attempts:
                time.sleep(2.0 * attempt)
    raise RuntimeError(f"request failed: {url} ({last_error})")


def search_archive(query: str, rows: int = 50) -> list[dict]:
    if query in SEARCH_CACHE:
        return SEARCH_CACHE[query]
    params = [
        ("q", query),
        ("fl[]", "identifier"),
        ("fl[]", "title"),
        ("fl[]", "licenseurl"),
        ("fl[]", "year"),
        ("rows", str(rows)),
        ("page", "1"),
        ("sort[]", "downloads desc"),
        ("output", "json"),
    ]
    url = ARCHIVE_SEARCH + "?" + urllib.parse.urlencode(params)
    try:
        payload = http_json(url)
    except RuntimeError as exc:
        warn(str(exc))
        return []
    docs = payload.get("response", {}).get("docs", [])
    result = [doc for doc in docs if isinstance(doc, dict) and doc.get("identifier")]
    SEARCH_CACHE[query] = result
    return result


def metadata_for(identifier: str) -> dict:
    if identifier in METADATA_CACHE:
        return METADATA_CACHE[identifier]
    try:
        payload = http_json(ARCHIVE_METADATA + urllib.parse.quote(identifier, safe=""))
    except RuntimeError as exc:
        warn(str(exc))
        return {}
    METADATA_CACHE[identifier] = payload
    return payload


def looks_like_audio(name: str, fmt: str) -> bool:
    lowered = name.lower()
    if not lowered.endswith(AUDIO_EXTENSIONS):
        return False
    if any(tag in lowered for tag in ("64kb", "spectrogram", "_thumb", "___ia", "_meta.")):
        return False
    if fmt in FORMAT_PRIORITY or fmt == "":
        return True
    return any(tag in fmt for tag in ("mp3", "ogg", "wav", "flac", "wave"))


def keyword_score(text: str, keywords: tuple[str, ...]) -> int:
    lowered = text.lower()
    return sum(1 for word in keywords if word in lowered)


def audio_candidates(identifier: str, family: dict) -> list[dict]:
    meta = metadata_for(identifier)
    files = meta.get("files", [])
    if not isinstance(files, list):
        return []

    item_title = str(meta.get("metadata", {}).get("title") or "")
    subjects = meta.get("metadata", {}).get("subject")
    if isinstance(subjects, list):
        subject_text = " ".join(str(part) for part in subjects)
    else:
        subject_text = str(subjects or "")
    context = f"{item_title} {subject_text}"
    context_lower = context.lower()
    if any(marker in context_lower for marker in SYNTHETIC_MARKERS):
        return []

    candidates: list[dict] = []
    for entry in files:
        if not isinstance(entry, dict):
            continue
        name = str(entry.get("name") or "")
        fmt = str(entry.get("format") or "").lower()
        if not name or not looks_like_audio(name, fmt):
            continue
        if str(entry.get("private") or "").lower() == "true":
            continue
        try:
            size = int(entry.get("size") or 0)
        except (TypeError, ValueError):
            size = 0
        if size and size > MAX_LISTED_BYTES:
            continue
        priority = FORMAT_PRIORITY.get(fmt, 5)
        title = str(entry.get("title") or name)
        score = keyword_score(title + " " + name + " " + context, family["keywords"])
        candidates.append({
            "identifier": identifier,
            "name": name,
            "format": fmt or name.rsplit(".", 1)[-1],
            "size": size,
            "title": title,
            "score": score,
            "priority": priority,
            "url": ARCHIVE_DOWNLOAD + urllib.parse.quote(identifier, safe="") + "/" +
                   urllib.parse.quote(name, safe="/"),
        })

    candidates.sort(key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12))
    return candidates


def harvest_pool(family_name: str, family: dict) -> list[dict]:
    identifiers: list[str] = []
    seen: set[str] = set()
    for query in family["queries"]:
        docs = search_archive(query)
        log(f"  search {family_name}: {len(docs)} item(s) for {query[:64]!r}")
        for doc in docs:
            identifier = str(doc.get("identifier"))
            if identifier in seen:
                continue
            seen.add(identifier)
            identifiers.append(identifier)

    pool: list[dict] = []
    inspected = 0
    for identifier in identifiers:
        if len(pool) >= 10:
            break
        inspected += 1
        try:
            candidates = audio_candidates(identifier, family)
        except Exception as exc:  # one broken metadata record must not stop the run
            warn(f"{identifier}: metadata could not be read ({exc})")
            continue
        for candidate in candidates:
            if candidate["identifier"] in {row["identifier"] for row in pool}:
                continue
            pool.append(candidate)
            break
        if inspected >= 24:
            break

    pool.sort(key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12))
    log(f"  pool {family_name}: {len(pool)} source(s) from {inspected} item(s)")
    return pool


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
            with urllib.request.urlopen(request, timeout=180) as response, \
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
            if destination.stat().st_size < 32 * 1024:
                raise RuntimeError("download is too small to be audio")
            return destination
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                OSError, RuntimeError) as exc:
            last_error = exc
            destination.unlink(missing_ok=True)
            if attempt < DOWNLOAD_ATTEMPTS:
                time.sleep(2.0 * attempt)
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
    duration = 0.0
    try:
        duration = float(payload.get("format", {}).get("duration") or 0.0)
    except (TypeError, ValueError):
        duration = 0.0
    audio_stream = next(
        (stream for stream in payload.get("streams", []) if stream.get("codec_type") == "audio"),
        None,
    )
    if not audio_stream:
        raise RuntimeError("no audio stream")
    return {"duration": duration, "stream": audio_stream}


def decoded_duration(path: Path, ffmpeg: str) -> float:
    """Measure the audio that is really present, not the header duration.

    A ranged download of a long MP3 keeps the original Xing header, which may
    claim the full length while only the first megabytes exist locally. The
    decode walk tells the truth and keeps the loop window inside real audio.
    """
    result = run([
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "info",
        "-i", str(path), "-vn", "-f", "null", "-",
    ], check=False)
    matches = re.findall(r"time=(\d+):(\d+):([\d.]+)", result.stderr or "")
    if not matches:
        return 0.0
    hours, minutes, seconds = matches[-1]
    try:
        return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    except ValueError:
        return 0.0


def mean_volume(path: Path, start: float, seconds: float, ffmpeg: str) -> float:
    result = run([
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "info",
        "-ss", f"{max(0.0, start):.3f}", "-t", f"{seconds:.3f}", "-i", str(path),
        "-vn", "-af", "volumedetect", "-f", "null", "-",
    ], check=False)
    match = re.search(r"mean_volume:\s*(-?[\d.]+)\s*dB", result.stderr or "")
    if not match:
        return -120.0
    try:
        return float(match.group(1))
    except ValueError:
        return -120.0


def choose_window(path: Path, duration: float, seed: int, ffmpeg: str) -> float:
    if duration <= MIN_SOURCE_SECONDS:
        return 0.0
    span = max(0.0, duration - LOOP_SECONDS - 1.0)
    first = (seed % 997) / 997.0 * span
    offsets = [
        first,
        span * 0.25,
        span * 0.5,
        span * 0.75,
        max(0.0, span - 0.5),
    ]
    best_offset = offsets[0]
    best_volume = -120.0
    for offset in offsets:
        volume = mean_volume(path, offset, min(LOOP_SECONDS, duration - offset), ffmpeg)
        if volume > best_volume:
            best_volume = volume
            best_offset = offset
        if volume >= -32.0:
            break
    if best_volume <= -55.0:
        raise RuntimeError(f"silent window (mean {best_volume:.1f} dB)")
    return min(best_offset, max(0.0, duration - LOOP_SECONDS - 0.25))


def render_loop(source: Path, start: float, destination: Path, ffmpeg: str) -> None:
    command = [
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
        "-ss", f"{start:.3f}",
        "-i", str(source),
        "-t", f"{LOOP_SECONDS:.1f}",
        "-map_metadata", "-1",
        "-vn",
        "-af", FILTER_CHAIN,
        "-ac", str(CHANNELS),
        "-ar", str(SAMPLE_RATE),
        "-c:a", "libmp3lame",
        "-b:a", BITRATE,
        "-write_xing", "1",
        "-id3v2_version", "3",
        str(destination),
    ]
    result = run(command, check=False)
    if result.returncode != 0:
        raise RuntimeError("FFmpeg render failed: " + (result.stderr or "")[-500:])


def validate_loop(path: Path, ffprobe: str) -> dict:
    result = probe(path, ffprobe)
    duration = result["duration"]
    stream = result["stream"]
    if not (21.3 <= duration <= 23.2):
        raise RuntimeError(f"unexpected duration {duration:.2f}s")
    if int(stream.get("sample_rate") or 0) != SAMPLE_RATE:
        raise RuntimeError(f"unexpected sample rate {stream.get('sample_rate')}")
    if int(stream.get("channels") or 0) != CHANNELS:
        raise RuntimeError(f"unexpected channel count {stream.get('channels')}")
    return {"duration": duration, "sample_rate": SAMPLE_RATE, "channels": CHANNELS}


def track_names() -> list[tuple[str, str]]:
    names: list[tuple[str, str]] = []
    for family_name in ("city", "fire", "fog", "people", "rain", "road", "space", "water"):
        count = FAMILIES[family_name]["count"]
        for index in range(1, count + 1):
            names.append((f"{family_name}-{index:02d}", family_name))
    expected = 30
    if len(names) != expected:
        fail(f"internal registry error: {len(names)} tracks instead of {expected}")
    return names


def s3_client(bucket: str, endpoint: str, region: str):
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
    return size


def main() -> None:
    parser = argparse.ArgumentParser(description="Replace the 30 audio objects in S3")
    parser.add_argument("--execute", action="store_true",
                        help="upload the rendered loops (the workflow default)")
    parser.add_argument("--dry-run", action="store_true",
                        help="render only, never touch the bucket")
    parser.add_argument("--only", default="", help="replace a single track id, e.g. water-01")
    parser.add_argument("--keep-workdir", action="store_true", help="do not delete temp files")
    args = parser.parse_args()

    execute = args.execute and not args.dry_run
    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")

    bucket = os.environ.get("S3_BUCKET", "digital-sanctuary").strip()
    endpoint = os.environ.get("S3_ENDPOINT", "").strip()
    region = os.environ.get("S3_REGION", "ru-1").strip() or "ru-1"
    if execute:
        missing = [name for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_ENDPOINT")
                   if not os.environ.get(name)]
        if missing:
            fail("missing environment: " + ", ".join(missing))
        client = s3_client(bucket, endpoint, region)
    else:
        client = None

    names = track_names()
    if args.only:
        names = [row for row in names if row[0] == args.only]
        if not names:
            fail(f"unknown track id: {args.only}")

    workdir = Path(tempfile.mkdtemp(prefix="sanctuary-s3-audio-"))
    log("=" * 72)
    log("Yoursanctuary — cloud replacement of the 30 audio objects")
    log(f"bucket: {bucket} | endpoint: {endpoint or '(dry run)'} | region: {region}")
    log(f"mode: {'EXECUTE' if execute else 'DRY RUN'} | tracks: {len(names)}")
    log(f"filter: {FILTER_CHAIN}")
    log("=" * 72)

    rows: list[dict] = []
    updated: list[str] = []
    failures: list[str] = []

    try:
        pools: dict[str, list[dict]] = {}
        for family_name, family in FAMILIES.items():
            log("")
            log(f"--- harvesting {family_name} ({family['count']} track(s)) ---")
            pool = harvest_pool(family_name, family)
            if not pool:
                fail(f"no usable Internet Archive sources for {family_name}")
            pools[family_name] = pool

        source_files: dict[str, Path] = {}
        for index, (name, family_name) in enumerate(names, start=1):
            pool = pools[family_name]
            log("")
            log(f"[{index}/{len(names)}] {name} ({family_name})")

            chosen = None
            source_path = None
            source_info = None
            errors: list[str] = []

            # Try every pool member before borrowing a neighbour family. The
            # candidate used for a track is rotated by its index so a family
            # with a small pool still yields distinct takes.
            ordered_pool = pool[index % len(pool):] + pool[:index % len(pool)]
            for candidate in ordered_pool:
                cache_key = candidate["identifier"] + "::" + candidate["name"]
                if cache_key in source_files:
                    candidate_path = source_files[cache_key]
                else:
                    suffix = Path(candidate["name"]).suffix or ".mp3"
                    candidate_path = workdir / (hashlib.sha1(cache_key.encode()).hexdigest() + suffix)
                    try:
                        download_source(candidate, candidate_path)
                        source_files[cache_key] = candidate_path
                    except RuntimeError as exc:
                        errors.append(str(exc))
                        continue
                try:
                    info = probe(candidate_path, ffprobe)
                except RuntimeError as exc:
                    errors.append(f"{candidate['identifier']}: {exc}")
                    source_files.pop(cache_key, None)
                    continue
                decoded = decoded_duration(candidate_path, ffmpeg)
                if decoded > 0:
                    info["duration"] = min(info["duration"], decoded) \
                        if info["duration"] > 0 else decoded
                if info["duration"] < MIN_SOURCE_SECONDS:
                    errors.append(f"{candidate['identifier']}: only {info['duration']:.1f}s")
                    continue
                chosen = candidate
                source_path = candidate_path
                source_info = info
                break

            if chosen is None or source_path is None or source_info is None:
                failures.append(name)
                warn(f"{name}: no source could be prepared; " + "; ".join(errors[-3:]))
                rows.append({"track": name, "status": "FAILED", "errors": errors[-5:]})
                continue

            seed = int(hashlib.sha1(name.encode()).hexdigest()[:8], 16)
            output = workdir / f"{name}.mp3"
            try:
                start = choose_window(source_path, source_info["duration"], seed, ffmpeg)
                render_loop(source_path, start, output, ffmpeg)
                details = validate_loop(output, ffprobe)
            except RuntimeError as exc:
                failures.append(name)
                warn(f"{name}: render failed ({exc})")
                rows.append({
                    "track": name,
                    "status": "FAILED",
                    "source": chosen["identifier"],
                    "errors": [str(exc)],
                })
                continue

            row = {
                "track": name,
                "status": "RENDERED",
                "source_identifier": chosen["identifier"],
                "source_file": chosen["name"],
                "source_title": chosen["title"],
                "source_format": chosen["format"],
                "source_url": chosen["url"],
                "source_start": round(start, 3),
                "duration": round(details["duration"], 3),
                "bytes": output.stat().st_size,
            }

            if execute:
                key = KEY_PREFIX + name + ".mp3"
                try:
                    uploaded = upload_loop(client, bucket, key, output)
                except (BotoCoreError, ClientError, OSError, RuntimeError) as exc:
                    failures.append(name)
                    warn(f"{name}: upload failed ({exc})")
                    row["status"] = "UPLOAD_FAILED"
                    row["errors"] = [str(exc)]
                    rows.append(row)
                    continue
                row["status"] = "UPLOADED"
                row["s3_key"] = key
                row["uploaded_bytes"] = uploaded
                updated.append(name)
                log(f"  uploaded s3://{bucket}/{key} "
                    f"({uploaded} B, {details['duration']:.2f}s, {CACHE_CONTROL})")
            else:
                log(f"  rendered {output.name} "
                    f"({row['bytes']} B, {details['duration']:.2f}s) dry run")

            rows.append(row)

        report = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "bucket": bucket,
            "endpoint": endpoint,
            "mode": "execute" if execute else "dry-run",
            "filter": FILTER_CHAIN,
            "expected": len(names),
            "updated": len(updated),
            "failed": len(failures),
            "tracks": rows,
        }
        report_path = Path("audio-replace-report.json")
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2),
                               encoding="utf-8")

        log("")
        log("=" * 72)
        log(f"updated: {len(updated)} / {len(names)}")
        if updated:
            log("S3 objects rewritten:")
            for name in updated:
                log(f"  s3://{bucket}/{KEY_PREFIX}{name}.mp3")
        if failures:
            log("failed: " + ", ".join(failures))
        log(f"report: {report_path.resolve()}")
        log("=" * 72)

        if failures:
            raise SystemExit(1)
    finally:
        if not args.keep_workdir:
            shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    main()

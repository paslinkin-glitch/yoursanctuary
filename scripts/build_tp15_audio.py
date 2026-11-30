#!/usr/bin/env python3
"""Build the fifteen light synth-ambient loops for the Twin Peaks chapter.

Cloud-only tooling for GitHub Actions (ubuntu-latest). The script searches the
Internet Archive and Wikimedia Commons for real, openly published ambient /
drone / synth-pad recordings, rejects anything that mentions the forbidden
instrument, nature or noise vocabulary, cuts a 24.0 s loop, cleans it with the
fixed FFmpeg chain and uploads it to:

    s3://digital-sanctuary/audio-tp15/tp-01.mp3 ... tp-15.mp3

No synthetic oscillator, noise or test-tone generator is used. Every output
starts from a downloaded recording.
"""

from __future__ import annotations

import argparse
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
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = (
    "YoursanctuaryAudioBot/27 "
    "(+https://yoursanctuary.ru; cloud ambient loop builder)"
)

LOOP_SECONDS = 24.0
TRACK_COUNT = 15
FILTER_CHAIN = (
    "highpass=f=180,lowpass=f=5800,"
    "afade=t=in:st=0:d=2.0,afade=t=out:st=22.0:d=2.0,"
    "loudnorm=I=-20:TP=-3:LRA=5"
)
CONTENT_TYPE = "audio/mpeg"
CACHE_CONTROL = "public, max-age=31536000, immutable"
KEY_PREFIX = "audio-tp15/"
SAMPLE_RATE = 44100
CHANNELS = 2
BITRATE = "128k"
MAX_SOURCE_BYTES = 48 * 1024 * 1024
MIN_SOURCE_SECONDS = LOOP_SECONDS + 4.0

# The five requested searches, then calmer fallbacks that stay inside the same
# synth-ambient aesthetic and keep the harvest alive when one query is thin.
SEARCH_TERMS = (
    "ambient synth pad",
    "ethereal drone",
    "dreamy ambient",
    "atmospheric pad",
    "space ambient",
)
FALLBACK_TERMS = (
    "ambient drone",
    "dark ambient",
    "meditative ambient",
    "cosmic ambient",
    "soundscape ambient",
)
ARCHIVE_EXTRA_QUERIES = (
    "collection:netlabels AND subject:(ambient) AND mediatype:audio",
    "subject:(ambient) AND mediatype:audio AND title:(drone OR pad OR ethereal)",
    "subject:(new age) AND mediatype:audio AND title:(ambient OR drone)",
)

ARCHIVE_QUERIES = []
for _term in SEARCH_TERMS:
    ARCHIVE_QUERIES.append(f'title:("{_term}") AND mediatype:audio')
    ARCHIVE_QUERIES.append(f'subject:("{_term}") AND mediatype:audio')
for _term in FALLBACK_TERMS:
    ARCHIVE_QUERIES.append(f'title:("{_term}") AND mediatype:audio')
    ARCHIVE_QUERIES.append(f'subject:("{_term}") AND mediatype:audio')
ARCHIVE_QUERIES.extend(ARCHIVE_EXTRA_QUERIES)

FORBIDDEN_RE = re.compile(
    r"\b(?:piano|pianos|pianist|jazz|saxophone|sax|drums?|percussion|"
    r"rain|ocean|water|forest|birds?|nature|vocal|vocals?|voice|voices|"
    r"horror|noise|noises|noisy)\b|underwater|rainforest",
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
    r"horizon|float|floating|slow|deep)\b",
    re.IGNORECASE,
)

AUDIO_EXTENSIONS = (".mp3", ".ogg", ".oga", ".wav", ".flac", ".m4a", ".opus")
FORMAT_PRIORITY = {
    "vbr mp3": 0,
    "128kbps mp3": 1,
    "mp3": 1,
    "ogg vorbis": 2,
    "flac": 3,
    "wav": 4,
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


def http_json(url: str, attempts: int = 4) -> dict:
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


def plain_text(value) -> str:
    if isinstance(value, list):
        value = " ".join(str(part) for part in value)
    text = html.unescape(str(value or ""))
    return re.sub(r"<[^>]+>", " ", text)


def search_archive(query: str, rows: int = 50) -> list[dict]:
    if query in SEARCH_CACHE:
        return SEARCH_CACHE[query]
    params = [
        ("q", query),
        ("fl[]", "identifier"),
        ("fl[]", "title"),
        ("fl[]", "subject"),
        ("fl[]", "description"),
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


def is_audio_name(name: str, fmt: str = "") -> bool:
    lowered = name.lower()
    if not lowered.endswith(AUDIO_EXTENSIONS):
        return False
    if any(tag in lowered for tag in ("64kb", "spectrogram", "_thumb", "___ia", "_meta.")):
        return False
    fmt_lower = fmt.lower()
    if fmt_lower in FORMAT_PRIORITY:
        return True
    return any(tag in fmt_lower for tag in ("mp3", "ogg", "wav", "flac", "audio", "m4a", "opus"))


def allowed_text(*parts: str) -> bool:
    text = " ".join(part for part in parts if part)
    if not text.strip():
        return False
    if SYNTHETIC_RE.search(text):
        return False
    if FORBIDDEN_RE.search(text):
        return False
    return True


def positive_score(text: str) -> int:
    return len(POSITIVE_RE.findall(text))


def archive_candidates(identifier: str, search_doc: dict) -> list[dict]:
    meta = metadata_for(identifier)
    if not meta:
        return []
    metadata = meta.get("metadata", {}) if isinstance(meta.get("metadata"), dict) else {}
    item_title = plain_text(metadata.get("title") or search_doc.get("title") or "")
    subjects = plain_text(metadata.get("subject") or search_doc.get("subject") or "")
    description = plain_text(metadata.get("description") or search_doc.get("description") or "")
    context = f"{item_title} {subjects} {description[:1400]}"
    if not allowed_text(context):
        return []

    files = meta.get("files", [])
    if not isinstance(files, list):
        return []
    candidates: list[dict] = []
    for entry in files:
        if not isinstance(entry, dict):
            continue
        name = str(entry.get("name") or "")
        fmt = str(entry.get("format") or "")
        if not name or not is_audio_name(name, fmt):
            continue
        if str(entry.get("private") or "").lower() == "true":
            continue
        try:
            size = int(entry.get("size") or 0)
        except (TypeError, ValueError):
            size = 0
        if size and size > MAX_SOURCE_BYTES:
            continue
        title = plain_text(entry.get("title") or name)
        file_text = f"{title} {name}"
        if not allowed_text(context + " " + file_text):
            continue
        score = positive_score(context + " " + file_text)
        if score <= 0:
            continue
        candidates.append({
            "source": "archive",
            "identifier": identifier,
            "name": name,
            "title": title,
            "format": fmt or name.rsplit(".", 1)[-1],
            "size": size,
            "score": score,
            "priority": FORMAT_PRIORITY.get(fmt.lower(), 5),
            "url": ARCHIVE_DOWNLOAD + urllib.parse.quote(identifier, safe="") + "/" +
                   urllib.parse.quote(name, safe="/"),
        })

    candidates.sort(key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12))
    return candidates[:2]


def search_commons(term: str, limit: int = 40) -> list[dict]:
    key = "commons::" + term
    if key in SEARCH_CACHE:
        return SEARCH_CACHE[key]
    params = {
        "action": "query",
        "list": "search",
        "srsearch": f"{term} filetype:audio",
        "srnamespace": "6",
        "srlimit": str(limit),
        "format": "json",
        "formatversion": "2",
    }
    url = COMMONS_API + "?" + urllib.parse.urlencode(params)
    try:
        payload = http_json(url)
    except RuntimeError as exc:
        warn(str(exc))
        return []
    hits = payload.get("query", {}).get("search", [])
    result = [hit for hit in hits if isinstance(hit, dict) and hit.get("title")]
    SEARCH_CACHE[key] = result
    return result


def commons_info(title: str) -> dict:
    key = "commons-info::" + title
    if key in METADATA_CACHE:
        return METADATA_CACHE[key]
    params = {
        "action": "query",
        "titles": title,
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "format": "json",
        "formatversion": "2",
    }
    url = COMMONS_API + "?" + urllib.parse.urlencode(params)
    try:
        payload = http_json(url)
    except RuntimeError as exc:
        warn(str(exc))
        return {}
    pages = payload.get("query", {}).get("pages", [])
    info = pages[0].get("imageinfo", [{}])[0] if pages else {}
    METADATA_CACHE[key] = info if isinstance(info, dict) else {}
    return METADATA_CACHE[key]


def commons_candidate(hit: dict) -> dict | None:
    title = str(hit.get("title") or "")
    if not title.lower().startswith("file:"):
        return None
    name = title[5:]
    if not is_audio_name(name):
        return None
    info = commons_info(title)
    if not info:
        return None
    mime = str(info.get("mime") or "")
    if mime and not mime.startswith("audio/"):
        return None
    try:
        size = int(info.get("size") or 0)
    except (TypeError, ValueError):
        size = 0
    if size and size > MAX_SOURCE_BYTES:
        return None
    extmeta = info.get("extmetadata", {}) if isinstance(info.get("extmetadata"), dict) else {}
    description = plain_text((extmeta.get("ImageDescription") or {}).get("value"))
    categories = plain_text((extmeta.get("Categories") or {}).get("value"))
    artist = plain_text((extmeta.get("Artist") or {}).get("value"))
    snippet = plain_text(hit.get("snippet") or "")
    context = f"{title} {description[:1400]} {categories} {artist} {snippet}"
    if not allowed_text(context):
        return None
    score = positive_score(context)
    if score <= 0:
        return None
    url = str(info.get("url") or "")
    if not url:
        return None
    return {
        "source": "commons",
        "identifier": "commons:" + title,
        "name": name,
        "title": title,
        "format": mime or name.rsplit(".", 1)[-1],
        "size": size,
        "score": score,
        "priority": 2,
        "url": url,
    }


def harvest() -> list[dict]:
    pool: list[dict] = []
    seen: set[str] = set()
    seen_items: set[str] = set()

    def add(candidate: dict | None) -> None:
        if not candidate:
            return
        key = candidate["identifier"] + "::" + candidate["name"]
        if key in seen:
            return
        seen.add(key)
        pool.append(candidate)

    log("Searching the Internet Archive ...")
    for query in ARCHIVE_QUERIES:
        docs = search_archive(query)
        log(f"  {len(docs):2d} item(s)  {query[:78]}")
        for doc in docs[:24]:
            identifier = str(doc.get("identifier"))
            if identifier in seen_items:
                continue
            seen_items.add(identifier)
            try:
                for candidate in archive_candidates(identifier, doc):
                    add(candidate)
            except Exception as exc:  # one broken record must not stop the run
                warn(f"{identifier}: metadata could not be read ({exc})")
        if len(pool) >= 60:
            break

    log("Searching Wikimedia Commons ...")
    terms = list(SEARCH_TERMS) + list(FALLBACK_TERMS)
    for term in terms:
        hits = search_commons(term)
        log(f"  {len(hits):2d} file(s)  {term}")
        for hit in hits[:24]:
            try:
                add(commons_candidate(hit))
            except Exception as exc:
                warn(f"{hit.get('title')}: Commons metadata failed ({exc})")
        if len(pool) >= 60:
            break

    pool.sort(key=lambda row: (-row["score"], row["priority"], row["size"] or 10**12))
    log(f"Harvested {len(pool)} usable source candidate(s)")
    return pool


def download_source(candidate: dict, destination: Path) -> Path:
    last_error: Exception | None = None
    for attempt in range(1, 4):
        request = urllib.request.Request(
            candidate["url"],
            headers={"User-Agent": USER_AGENT, "Range": f"bytes=0-{MAX_SOURCE_BYTES - 1}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=240) as response, \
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
            if attempt < 3:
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
        span * 0.22,
        span * 0.45,
        span * 0.68,
        max(0.0, span - 0.5),
    ]
    best_offset = offsets[0]
    best_volume = -120.0
    for offset in offsets:
        volume = mean_volume(path, offset, min(LOOP_SECONDS, duration - offset), ffmpeg)
        if volume > best_volume:
            best_volume = volume
            best_offset = offset
        if volume >= -30.0:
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
    if not (23.0 <= duration <= 25.0):
        raise RuntimeError(f"unexpected duration {duration:.2f}s")
    if int(stream.get("sample_rate") or 0) != SAMPLE_RATE:
        raise RuntimeError(f"unexpected sample rate {stream.get('sample_rate')}")
    if int(stream.get("channels") or 0) != CHANNELS:
        raise RuntimeError(f"unexpected channel count {stream.get('channels')}")
    return {"duration": duration, "sample_rate": SAMPLE_RATE, "channels": CHANNELS}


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


def track_names() -> list[str]:
    return [f"tp-{index:02d}" for index in range(1, TRACK_COUNT + 1)]


def source_key(candidate: dict) -> str:
    return candidate["identifier"] + "::" + candidate["name"]


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the 15 ambient loops in S3")
    parser.add_argument("--execute", action="store_true",
                        help="upload the rendered loops (the workflow default)")
    parser.add_argument("--dry-run", action="store_true",
                        help="render only, never touch the bucket")
    parser.add_argument("--only", default="", help="build a single track id, e.g. tp-03")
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
        names = [row for row in names if row == args.only]
        if not names:
            fail(f"unknown track id: {args.only}")

    workdir = Path(tempfile.mkdtemp(prefix="sanctuary-tp15-audio-"))
    log("=" * 72)
    log("Yoursanctuary — 15 Twin Peaks synth-ambient loops")
    log(f"bucket: {bucket} | endpoint: {endpoint or '(dry run)'} | region: {region}")
    log(f"mode: {'EXECUTE' if execute else 'DRY RUN'} | tracks: {len(names)}")
    log(f"filter: {FILTER_CHAIN}")
    log(f"cache-control: {CACHE_CONTROL}")
    log("=" * 72)

    rows: list[dict] = []
    uploaded: list[str] = []
    failures: list[str] = []

    try:
        pool = harvest()
        if len(pool) < len(names):
            fail(f"only {len(pool)} usable sources for {len(names)} tracks")
        if len({candidate["identifier"] for candidate in pool}) < len(names):
            fail("the harvest did not reach enough distinct items for 15 tracks")

        used_sources: set[str] = set()
        used_items: set[str] = set()
        source_files: dict[str, Path] = {}

        for index, name in enumerate(names, start=1):
            log("")
            log(f"[{index}/{len(names)}] {name}")
            seed = int(hashlib.sha1(name.encode()).hexdigest()[:8], 16)
            ordered = pool[index % len(pool):] + pool[:index % len(pool)]
            chosen = None
            source_path = None
            source_info = None
            errors: list[str] = []

            for candidate in ordered:
                key = source_key(candidate)
                if key in used_sources:
                    continue
                if candidate["identifier"] in used_items:
                    continue
                if key in source_files:
                    candidate_path = source_files[key]
                else:
                    suffix = Path(candidate["name"]).suffix or ".mp3"
                    candidate_path = workdir / (hashlib.sha1(key.encode()).hexdigest() + suffix)
                    try:
                        download_source(candidate, candidate_path)
                        source_files[key] = candidate_path
                    except RuntimeError as exc:
                        errors.append(str(exc))
                        continue
                try:
                    info = probe(candidate_path, ffprobe)
                except RuntimeError as exc:
                    errors.append(f"{candidate['identifier']}: {exc}")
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

            used_sources.add(source_key(chosen))
            used_items.add(chosen["identifier"])
            row = {
                "track": name,
                "status": "RENDERED",
                "source_kind": chosen["source"],
                "source_identifier": chosen["identifier"],
                "source_file": chosen["name"],
                "source_title": chosen["title"],
                "source_url": chosen["url"],
                "source_start": round(start, 3),
                "duration": round(details["duration"], 3),
                "sample_rate": details["sample_rate"],
                "channels": details["channels"],
                "bytes": output.stat().st_size,
            }

            if execute:
                key_name = KEY_PREFIX + name + ".mp3"
                try:
                    uploaded_bytes = upload_loop(client, bucket, key_name, output)
                except (BotoCoreError, ClientError, OSError, RuntimeError) as exc:
                    failures.append(name)
                    warn(f"{name}: upload failed ({exc})")
                    row["status"] = "UPLOAD_FAILED"
                    row["errors"] = [str(exc)]
                    rows.append(row)
                    continue
                row["status"] = "UPLOADED"
                row["s3_key"] = key_name
                row["uploaded_bytes"] = uploaded_bytes
                uploaded.append(name)
                log(f"  uploaded s3://{bucket}/{key_name} "
                    f"({uploaded_bytes} B, {details['duration']:.2f}s, {CACHE_CONTROL})")
            else:
                log(f"  rendered {output.name} "
                    f"({row['bytes']} B, {details['duration']:.2f}s) dry run")

            log(f"  source: {chosen['source']} | {chosen['identifier']} | {chosen['name']}")
            rows.append(row)

        report = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "bucket": bucket,
            "endpoint": endpoint,
            "mode": "execute" if execute else "dry-run",
            "filter": FILTER_CHAIN,
            "cache_control": CACHE_CONTROL,
            "expected": len(names),
            "uploaded": len(uploaded),
            "failed": len(failures),
            "tracks": rows,
        }
        report_path = Path("audio-tp15-report.json")
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2),
                               encoding="utf-8")

        log("")
        log("=" * 72)
        log(f"uploaded: {len(uploaded)} / {len(names)}")
        if uploaded:
            log("S3 objects written:")
            for name in uploaded:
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

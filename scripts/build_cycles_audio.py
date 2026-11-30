#!/usr/bin/env python3
"""Build the sixteen licensed four-phase ambient loops for the sanctuary.

Cloud-only tooling for GitHub Actions (ubuntu-latest). The script queries the
Internet Archive advanced search API, keeps only items whose metadata declares a
commercially usable licence (CC0, Public Domain, CC BY 3.0, CC BY 4.0) and
rejects anything carrying an NC / ND clause. Four phase-specific searches are
run, four 24.0 s seamless loops are rendered per phase with FFmpeg and the
sixteen MP3 files are written to:

    s3://digital-sanctuary/audio-cycles/shadow-01.mp3 ... path-04.mp3

No synthetic oscillator, noise or test-tone generator is used.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, NoReturn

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
    "YoursanctuaryAudioBot/28 "
    "(+https://yoursanctuary.ru; cloud four-phase ambient loop builder)"
)

LOOP_SECONDS = 24.0
FADE_SECONDS = 1.8
SEARCH_TIMEOUT_SECONDS = 240
RUN_BUDGET_SECONDS = 380
METADATA_LIMIT = 220
SOURCE_ATTEMPTS_PER_PHASE = 6
TRACKS_PER_PHASE = 4

FILTER_CHAIN = (
    "highpass=f=175,lowpass=f=6500,"
    "afade=t=in:st=0:d=1.8,afade=t=out:st=22.2:d=1.8,"
    "loudnorm=I=-20:TP=-3:LRA=6"
)
CONTENT_TYPE = "audio/mpeg"
CACHE_CONTROL = "public, max-age=31536000, immutable"
KEY_PREFIX = "audio-cycles/"
PUBLIC_BASE = "https://s3.twcstorage.ru/digital-sanctuary/" + KEY_PREFIX
SAMPLE_RATE = 44100
CHANNELS = 2
BITRATE = "128k"
MAX_SOURCE_BYTES = 24 * 1024 * 1024
MIN_SOURCE_SECONDS = 28.0

FIELDS = (
    "identifier",
    "title",
    "subject",
    "description",
    "creator",
    "licenseurl",
    "rights",
    "date",
    "downloads",
)

PHASES: dict[str, dict[str, Any]] = {
    "shadow": {
        "tracks": ["shadow-01", "shadow-02", "shadow-03", "shadow-04"],
        "character": "dark ambient drone, deep atmospheric texture",
        "queries": [
            'title:("dark ambient") AND mediatype:audio',
            'subject:("dark ambient" OR "dark drone" OR "deep ambient") AND mediatype:audio',
            'title:(drone OR atmospheric) AND subject:(dark OR deep OR cinematic OR mysterious) AND mediatype:audio',
            'subject:("atmospheric drone" OR "dark soundscape" OR "deep drone") AND mediatype:audio',
            'title:(shadow OR night OR abyss OR subterranean OR cavern) AND mediatype:audio',
            'subject:("dark ambient" OR "cinematic ambient") AND mediatype:audio',
        ],
        "positive": re.compile(
            r"\b(?:dark|darker|drone|drones|deep|atmospheric|atmosphere|shadow|"
            r"shadows|night|nocturnal|abyss|abyssal|low|mysterious|mystery|"
            r"cavern|cavernous|subterranean|dusk|gloom|gloomy|sombre|somber|"
            r"cinematic|texture|textures|layer|layers)\b",
            re.IGNORECASE,
        ),
    },
    "trickster_abyss": {
        "tracks": ["trickster-01", "trickster-02", "trickster-03", "trickster-04"],
        "character": "pulsing ambient, rhythmic atmospheric synthesizer",
        "queries": [
            'title:("pulsing ambient" OR "rhythmic ambient" OR "ambient pulse") AND mediatype:audio',
            'subject:(ambient) AND subject:(rhythmic OR pulsing OR sequencer OR arpeggio) AND mediatype:audio',
            'title:("electronic ambient" OR "ambient techno" OR "modular synth") AND mediatype:audio',
            'subject:("berlin school" OR "synth sequence" OR "ambient electronic") AND mediatype:audio',
            'title:(pulse OR pulses OR rhythm OR sequence OR motion) AND subject:(ambient OR electronic) AND mediatype:audio',
            'subject:("modular synth" OR "analog synth" OR "synth ambient") AND mediatype:audio',
        ],
        "positive": re.compile(
            r"\b(?:puls(?:e|es|ing)|rhythm(?:ic|s)?|sequenc(?:e|er|es|ing)|"
            r"arpegg(?:io|ios|iated)?|synth(?:esizer|esizers)?|electronic|"
            r"modular|motion|kinetic|moving|drive|driving|current|currents|"
            r"trickster|abyss|abyssal|shapeshift(?:ing)?|restless)\b",
            re.IGNORECASE,
        ),
    },
    "calm": {
        "tracks": ["calm-01", "calm-02", "calm-03", "calm-04"],
        "character": "ethereal ambient, soft spatial synth, quiet strings",
        "queries": [
            'title:("ethereal ambient" OR "soft ambient" OR "quiet ambient") AND mediatype:audio',
            'subject:(ambient) AND subject:(ethereal OR calm OR peaceful OR meditative OR stillness) AND mediatype:audio',
            'title:(ethereal OR gentle OR soothing) AND subject:(ambient OR drone OR meditation) AND mediatype:audio',
            'subject:("meditation ambient" OR "healing drone" OR "soft drone") AND mediatype:audio',
            'subject:(relaxation OR "stress relief" OR sleep OR healing OR spa) AND mediatype:audio',
            'title:(sleep OR healing OR meditation OR relaxation) AND mediatype:audio',
        ],
        "positive": re.compile(
            r"\b(?:ethereal|soft|softly|quiet|quietly|still|stillness|calm|"
            r"gentle|gentlely|airy|air|floating|float|meditat(?:e|ion|ive)|"
            r"peaceful|peace|serene|serenity|slow|slowly|space|spatial|"
            r"weightless|delicate|tender|hush|silence)\b",
            re.IGNORECASE,
        ),
    },
    "path": {
        "tracks": ["path-01", "path-02", "path-03", "path-04"],
        "character": "uplifting ambient, warm harmonic horizon",
        "queries": [
            'title:("uplifting ambient" OR "warm ambient" OR "bright ambient") AND mediatype:audio',
            'subject:(ambient) AND subject:(uplifting OR hopeful OR warm OR sunrise OR dawn) AND mediatype:audio',
            'title:("space ambient" OR "cosmic ambient" OR "harmonic ambient") AND mediatype:audio',
            'subject:("light ambient" OR "open horizon" OR "expansive ambient") AND mediatype:audio',
            'title:(dawn OR sunrise OR morning OR horizon OR light) AND subject:(ambient OR drone OR soundscape) AND mediatype:audio',
            'subject:("new age" OR "space music" OR uplifting OR hopeful OR inspirational) AND mediatype:audio',
        ],
        "positive": re.compile(
            r"\b(?:uplift(?:ing)?|warm|warmth|hope|hopeful|dawn|sunrise|"
            r"morning|light|bright|horizon|open|opening|expansive|radiant|"
            r"glow|glowing|golden|harmonic|harmonics|path|journey|home|"
            r"arrival|bloom|blooming|rise|rising)\b",
            re.IGNORECASE,
        ),
    },
}

GENERIC_QUERIES = (
    "subject:(ambient) AND mediatype:audio",
    "subject:(drone) AND mediatype:audio",
    "subject:(soundscape) AND mediatype:audio",
    "collection:netlabels AND mediatype:audio AND (subject:ambient OR subject:drone)",
)
GENERIC_ROWS = 250
GENERIC_POOL_TARGET = 24

BLACKLIST_RE = re.compile(
    r"\b(?:vocal|vocals|voice|voices|voiced|rap|raps|rapper|drum|drums|"
    r"drummer|percussion|percussive|metal|rock|horror|scream|screams|"
    r"screaming|speech|podcast|podcasts|remix|remixes|cover|song|songs|"
    r"band|choir|chant|anthem|war|death|dead|blood|hell|demonic|vile|"
    r"chernobyl|nuclear|radiation|apocalypse|doom|sinister|terror|"
    r"nightmare)\b",
    re.IGNORECASE,
)
RESTRICTED_LICENSE_RE = re.compile(
    r"(?:-nc\b|-nd\b|-sa\b|/nc\b|/nd\b|/sa\b|noncommercial|non-commercial|"
    r"noderiv|no-deriv|no derivatives)",
    re.IGNORECASE,
)
CC_BY_RE = re.compile(r"licenses/(by[a-z-]*)/(\d\.\d)", re.IGNORECASE)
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


class SearchTimeout(Exception):
    pass


def log(message: str = "") -> None:
    print(message, flush=True)


def warn(message: str) -> None:
    print("WARNING: " + message, flush=True)


def fail(message: str) -> NoReturn:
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


def remaining(deadline: float) -> float:
    return deadline - time.monotonic()


def http_json(url: str, attempts: int = 3, timeout: int = 25) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                payload = response.read()
            return json.loads(payload.decode("utf-8", errors="replace"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                json.JSONDecodeError, OSError) as exc:
            last_error = exc
            if attempt < attempts:
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"request failed: {url} ({last_error})")


def plain_text(value: Any) -> str:
    if isinstance(value, (list, tuple)):
        value = " ".join(str(part) for part in value)
    elif isinstance(value, dict):
        value = " ".join(str(part) for part in value.values())
    text = html.unescape(str(value or ""))
    return re.sub(r"<[^>]+>", " ", text)


def clean_credit(value: Any) -> str:
    text = plain_text(value).strip()
    if not text:
        return ""
    if "@" in text:
        text = text.split("@", 1)[0].strip()
    return text


def license_texts(*values: Any) -> list[str]:
    texts: list[str] = []
    for value in values:
        if not value:
            continue
        if isinstance(value, (list, tuple)):
            for part in value:
                texts.append(str(part))
        elif isinstance(value, dict):
            for part in value.values():
                texts.append(str(part))
        else:
            texts.append(str(value))
    return texts


def detect_license(*values: Any) -> tuple[str, str]:
    """Return (label, evidence) for a commercially usable licence, else ('', '')."""
    texts = license_texts(*values)
    joined = " ".join(texts)
    lowered = joined.lower()

    if RESTRICTED_LICENSE_RE.search(lowered):
        return "", ""
    for text in texts:
        low = text.lower()
        if "publicdomain/zero" in low:
            return "CC0 1.0", text
        if "publicdomain/mark" in low:
            return "Public Domain Mark 1.0", text
        match = CC_BY_RE.search(low)
        if match:
            kind = match.group(1)
            version = match.group(2)
            if kind == "by" and version in ("3.0", "4.0"):
                return f"CC BY {version}", text
            return "", ""

    if re.search(r"\bcc[- ]?0\b", lowered) or re.search(r"\bcc0\b", lowered):
        return "CC0 1.0", joined
    if re.search(r"\bcc[- ]?by[- ]?4(?:\.0)?\b", lowered) or "attribution 4.0" in lowered:
        return "CC BY 4.0", joined
    if re.search(r"\bcc[- ]?by[- ]?3(?:\.0)?\b", lowered) or "attribution 3.0" in lowered:
        return "CC BY 3.0", joined
    if "public domain" in lowered and "not public domain" not in lowered:
        return "Public Domain", joined
    return "", ""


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


def phase_score(phase: str, text: str) -> int:
    return len(PHASES[phase]["positive"].findall(text))


def classify_phase(text: str) -> str:
    best = ""
    best_score = 0
    for phase in PHASES:
        score = phase_score(phase, text)
        if score > best_score:
            best = phase
            best_score = score
    return best


def search_archive(query: str, rows: int = 100) -> list[dict]:
    key = f"{rows}::{query}"
    if key in SEARCH_CACHE:
        return SEARCH_CACHE[key]
    params: list[tuple[str, str]] = [("q", query)]
    for field in FIELDS:
        params.append(("fl[]", field))
    params.extend([
        ("rows", str(rows)),
        ("page", "1"),
        ("sort[]", "downloads desc"),
        ("output", "json"),
    ])
    url = ARCHIVE_SEARCH + "?" + urllib.parse.urlencode(params)
    try:
        payload = http_json(url, timeout=20)
    except RuntimeError as exc:
        warn(str(exc))
        return []
    docs = payload.get("response", {}).get("docs", [])
    result = [doc for doc in docs if isinstance(doc, dict) and doc.get("identifier")]
    SEARCH_CACHE[key] = result
    return result


def metadata_for(identifier: str) -> dict:
    if identifier in METADATA_CACHE:
        return METADATA_CACHE[identifier]
    try:
        payload = http_json(
            ARCHIVE_METADATA + urllib.parse.quote(identifier, safe=""),
            timeout=20,
        )
    except RuntimeError as exc:
        warn(f"{identifier}: {exc}")
        payload = {}
    METADATA_CACHE[identifier] = payload
    return payload


def pick_source_file(meta: dict, identifier: str, context: str) -> dict | None:
    metadata = meta.get("metadata", {}) if isinstance(meta.get("metadata"), dict) else {}
    files = meta.get("files", [])
    if not isinstance(files, list):
        return None
    options: list[dict] = []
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
        if size and size < 64 * 1024:
            continue
        title = plain_text(entry.get("title") or name)
        file_text = f"{title} {name}"
        if BLACKLIST_RE.search(file_text):
            continue
        if not phase_score_for_context(context + " " + file_text):
            continue
        options.append({
            "name": name,
            "format": fmt or name.rsplit(".", 1)[-1],
            "size": size,
            "priority": FORMAT_PRIORITY.get(fmt.lower(), 5),
            "duration": entry.get("length") or "",
            "url": ARCHIVE_DOWNLOAD
            + urllib.parse.quote(identifier, safe="")
            + "/" + urllib.parse.quote(name, safe="/"),
        })
    if not options:
        return None
    options.sort(key=lambda row: (row["priority"], row["size"] or 10**12))
    return options[0]


def phase_score_for_context(context: str) -> int:
    total = 0
    for phase in PHASES:
        total += phase_score(phase, context)
    return total


def candidate_from_doc(doc: dict, phase: str) -> dict | None:
    identifier = str(doc.get("identifier") or "")
    if not identifier:
        return None
    title = plain_text(doc.get("title") or identifier)
    subjects = plain_text(doc.get("subject") or "")
    description = plain_text(doc.get("description") or "")
    context = f"{title} {subjects} {description[:800]}"
    if BLACKLIST_RE.search(context):
        return None
    label, evidence = detect_license(
        doc.get("licenseurl"), doc.get("rights"), doc.get("license"),
    )
    if not label:
        return None
    score = phase_score(phase, context) if phase else phase_score_for_context(context)
    if phase and score <= 0:
        return None
    creator = clean_credit(doc.get("creator") or "") or "Unknown"
    return {
        "phase": phase,
        "identifier": identifier,
        "item_title": title,
        "creator": creator,
        "license": label,
        "license_url": evidence or "",
        "context": context,
        "score": score,
    }


def expand_candidate(item: dict, phase: str) -> dict | None:
    identifier = item["identifier"]
    meta = metadata_for(identifier)
    if not meta:
        return None
    metadata = meta.get("metadata", {}) if isinstance(meta.get("metadata"), dict) else {}
    item_context = " ".join((
        plain_text(metadata.get("title") or item["item_title"]),
        plain_text(metadata.get("subject") or ""),
        plain_text(metadata.get("description") or "")[:900],
    ))
    if BLACKLIST_RE.search(item_context):
        return None
    label, evidence = detect_license(
        metadata.get("licenseurl"),
        metadata.get("rights"),
        metadata.get("license"),
        item["license_url"],
    )
    if not label:
        return None
    file_entry = pick_source_file(meta, identifier, item_context)
    if not file_entry:
        return None
    creator = clean_credit(
        metadata.get("creator")
        or metadata.get("artist")
        or metadata.get("uploader")
        or metadata.get("publisher")
        or item["creator"],
    ) or "Unknown"
    return {
        "phase": phase,
        "identifier": identifier,
        "item_title": plain_text(metadata.get("title") or item["item_title"]),
        "creator": creator,
        "license": label,
        "license_url": evidence or item["license_url"],
        "file": file_entry["name"],
        "format": file_entry["format"],
        "size": file_entry["size"],
        "url": file_entry["url"],
        "context": item_context,
        "score": phase_score(phase, item_context) if phase else phase_score_for_context(item_context),
    }


def harvest(pools: dict[str, list[dict]], generic: list[dict], deadline: float) -> None:
    docs: dict[str, list[dict]] = {phase: [] for phase in PHASES}
    seen: dict[str, set[str]] = {phase: set() for phase in PHASES}
    generic_docs: list[dict] = []
    generic_seen: set[str] = set()

    jobs: list[tuple[str, str, int]] = []
    for phase, spec in PHASES.items():
        for query in spec["queries"]:
            jobs.append((phase, query, 100))
    for query in GENERIC_QUERIES:
        jobs.append(("", query, GENERIC_ROWS))

    log("Searching the Internet Archive for licensed ambient sources ...")
    for phase, query, rows in jobs:
        if remaining(deadline) < 8:
            warn("search budget reached; stopping the query list")
            break
        hits = search_archive(query, rows)
        accepted = 0
        for doc in hits:
            if remaining(deadline) < 5:
                break
            identifier = str(doc.get("identifier") or "")
            if not identifier:
                continue
            text = " ".join(plain_text(doc.get(field) or "") for field in
                            ("title", "subject", "description"))
            if BLACKLIST_RE.search(text):
                continue
            label, _ = detect_license(
                doc.get("licenseurl"), doc.get("rights"), doc.get("license"),
            )
            if not label:
                continue
            if not phase:
                if identifier in generic_seen:
                    continue
                item = candidate_from_doc(doc, "")
                if not item:
                    continue
                generic_seen.add(identifier)
                generic_docs.append(item)
                accepted += 1
                continue
            if identifier in seen[phase]:
                continue
            item = candidate_from_doc(doc, phase)
            if not item:
                continue
            seen[phase].add(identifier)
            docs[phase].append(item)
            accepted += 1
        label_text = phase or "generic licensed"
        log(f"  {accepted:3d} usable  [{label_text:15s}] {query[:70]}")

    for phase in PHASES:
        docs[phase].sort(key=lambda row: -row["score"])

    total_docs = sum(len(rows) for rows in docs.values())
    log(f"Licensed documents before metadata: {total_docs} (+{len(generic_docs)} generic)")

    metadata_calls = 0
    order = sorted(PHASES, key=lambda name: len(docs[name]))
    for phase in order:
        for item in docs[phase]:
            if len(pools[phase]) >= SOURCE_ATTEMPTS_PER_PHASE + 2:
                break
            if metadata_calls >= METADATA_LIMIT:
                warn("metadata request cap reached")
                break
            if remaining(deadline) < 12:
                warn("search budget reached while reading metadata")
                break
            metadata_calls += 1
            expanded = expand_candidate(item, phase)
            if expanded:
                pools[phase].append(expanded)

    for item in generic_docs:
        if len(generic) >= GENERIC_POOL_TARGET:
            break
        if metadata_calls >= METADATA_LIMIT:
            warn("metadata request cap reached while filling the generic pool")
            break
        if remaining(deadline) < 12:
            warn("search budget reached while filling the generic pool")
            break
        if any(row["identifier"] == item["identifier"] for rows in pools.values() for row in rows):
            continue
        metadata_calls += 1
        expanded = expand_candidate(item, "")
        if expanded:
            generic.append(expanded)

    used: set[tuple[str, str]] = set()
    for phase in PHASES:
        unique: list[dict] = []
        for item in pools[phase]:
            key = (item["identifier"], item["file"])
            if key in used:
                continue
            used.add(key)
            unique.append(item)
        pools[phase] = unique[:SOURCE_ATTEMPTS_PER_PHASE]

    used_ids = {item["identifier"] for rows in pools.values() for item in rows}

    def best_generic(phase: str) -> dict | None:
        ranked = sorted(
            generic,
            key=lambda row: (-phase_score(phase, row["context"]), row["identifier"]),
        )
        for row in ranked:
            if row["identifier"] in used_ids:
                continue
            return row
        return None

    def borrow(phase: str, item: dict) -> None:
        borrowed = dict(item)
        borrowed["phase"] = phase
        borrowed["fallback"] = True
        borrowed["score"] = phase_score(phase, borrowed["context"])
        pools[phase].append(borrowed)
        used_ids.add(item["identifier"])

    while True:
        hungry = [name for name in sorted(PHASES, key=lambda key: len(pools[key]))
                  if len(pools[name]) < TRACKS_PER_PHASE]
        if not hungry:
            break
        progressed = False
        for phase in hungry:
            item = best_generic(phase)
            if not item:
                break
            borrow(phase, item)
            progressed = True
        if not progressed:
            break

    for phase in PHASES:
        while len(pools[phase]) < TRACKS_PER_PHASE + 2:
            item = best_generic(phase)
            if not item:
                break
            borrow(phase, item)
        log(f"  {phase}: {len(pools[phase])} candidate(s), "
            f"{sum(1 for row in pools[phase] if row.get('fallback'))} borrowed from the generic pool")

    for phase in PHASES:
        log(f"  {phase}: {len(pools[phase])} licensed candidate(s) ready")


def download_source(candidate: dict, destination: Path, deadline: float) -> Path:
    last_error: Exception | None = None
    attempts = 2
    for attempt in range(1, attempts + 1):
        if remaining(deadline) < 30:
            raise RuntimeError("run budget exhausted before download")
        request = urllib.request.Request(
            candidate["url"],
            headers={
                "User-Agent": USER_AGENT,
                "Range": f"bytes=0-{MAX_SOURCE_BYTES - 1}",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=45) as response, \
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
            if destination.stat().st_size < 64 * 1024:
                raise RuntimeError("download is too small to be audio")
            return destination
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError,
                OSError, RuntimeError) as exc:
            last_error = exc
            destination.unlink(missing_ok=True)
            if attempt < attempts:
                time.sleep(1.5 * attempt)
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
    if duration <= LOOP_SECONDS + 1.0:
        return 0.0
    span = max(0.0, duration - LOOP_SECONDS - 0.6)
    first = (seed % 997) / 997.0 * span
    offsets = [
        first,
        span * 0.24,
        span * 0.48,
        span * 0.72,
        max(0.0, span),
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
    if not (LOOP_SECONDS - 0.25 <= duration <= LOOP_SECONDS + 0.8):
        raise RuntimeError(f"unexpected duration {duration:.2f}s")
    if int(stream.get("sample_rate") or 0) != SAMPLE_RATE:
        raise RuntimeError(f"unexpected sample rate {stream.get('sample_rate')}")
    if int(stream.get("channels") or 0) != CHANNELS:
        raise RuntimeError(f"unexpected channel count {stream.get('channels')}")
    bit_rate = int(stream.get("bit_rate") or 0)
    return {
        "duration": duration,
        "sample_rate": SAMPLE_RATE,
        "channels": CHANNELS,
        "bit_rate": bit_rate,
    }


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


def public_head(url: str) -> tuple[int, int]:
    last_status = 0
    for attempt in range(1, 4):
        request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                return int(response.status), int(response.headers.get("Content-Length") or 0)
        except urllib.error.HTTPError as exc:
            last_status = int(exc.code or 0)
            if last_status in (403, 404):
                time.sleep(1.0 * attempt)
                continue
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(1.0 * attempt)
    return last_status, 0


def track_rows() -> list[dict]:
    rows: list[dict] = []
    for phase, spec in PHASES.items():
        for track in spec["tracks"]:
            rows.append({"track": track, "phase": phase, "character": spec["character"]})
    return rows


def write_report(rows: list[dict], meta: dict) -> Path:
    uploaded = [row for row in rows if row.get("status") == "UPLOADED"]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bucket": meta["bucket"],
        "endpoint": meta["endpoint"],
        "mode": meta["mode"],
        "prefix": KEY_PREFIX,
        "public_base": PUBLIC_BASE,
        "filter": FILTER_CHAIN,
        "cache_control": CACHE_CONTROL,
        "search_seconds": round(meta["search_seconds"], 1),
        "total_seconds": round(meta["total_seconds"], 1),
        "expected": len(rows),
        "uploaded": len(uploaded),
        "failed": len(rows) - len(uploaded),
        "tracks": rows,
    }
    json_path = Path("cycles-audio-report.json")
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [
        "# Cycles audio report",
        "",
        f"Generated: {report['generated_at']}",
        f"Mode: {report['mode']} В· bucket: `{report['bucket']}` В· prefix: `{KEY_PREFIX}`",
        f"Filter: `{FILTER_CHAIN}`",
        f"Uploaded: {report['uploaded']} / {report['expected']} В· failed: {report['failed']}",
        "",
        "| # | Track | Phase | Author | License | Source | Duration | HEAD | Status |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for index, row in enumerate(rows, start=1):
        lines.append(
            "| {index} | `{track}` | {phase} | {author} | {license} | {source} | {duration} | {head} | {status} |".format(
                index=index,
                track=row.get("track", ""),
                phase=row.get("phase", ""),
                author=(row.get("author") or "вЂ”").replace("|", "/"),
                license=(row.get("license") or "вЂ”").replace("|", "/"),
                source=(row.get("source_identifier") or "вЂ”").replace("|", "/"),
                duration=(f"{row['duration']:.2f} s" if row.get("duration") else "вЂ”"),
                head=(f"`{row.get('head_status', 0)}`" if row.get("head_status") else "вЂ”"),
                status=row.get("status", ""),
            )
        )
    if report["failed"]:
        lines.extend(["", "## Errors", ""])
        for row in rows:
            if row.get("status") == "UPLOADED":
                continue
            detail = "; ".join(str(part) for part in row.get("errors", [])) or "no source"
            lines.append(f"- `{row.get('track')}`: {detail}")
    md_path = Path("cycles-audio-report.md")
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the 16 four-phase ambient loops in S3")
    parser.add_argument("--execute", action="store_true",
                        help="upload the rendered loops (the workflow default)")
    parser.add_argument("--dry-run", action="store_true",
                        help="render only, never touch the bucket")
    parser.add_argument("--keep-workdir", action="store_true", help="do not delete temp files")
    args = parser.parse_args()

    started = time.monotonic()
    run_deadline = started + RUN_BUDGET_SECONDS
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
        client = s3_client(bucket, endpoint, region)
    else:
        client = None

    workdir = Path(tempfile.mkdtemp(prefix="sanctuary-cycles-audio-"))
    log("=" * 72)
    log("Yoursanctuary вЂ” 16 licensed four-phase ambient loops")
    log(f"bucket: {bucket} | endpoint: {endpoint or '(dry run)'} | region: {region}")
    log(f"mode: {'EXECUTE' if execute else 'DRY RUN'} | prefix: {KEY_PREFIX}")
    log(f"filter: {FILTER_CHAIN}")
    log(f"search timeout: {SEARCH_TIMEOUT_SECONDS}s | run budget: {RUN_BUDGET_SECONDS}s")
    log(f"cache-control: {CACHE_CONTROL}")
    log("=" * 72)

    rows = track_rows()
    pools: dict[str, list[dict]] = {phase: [] for phase in PHASES}
    generic: list[dict] = []

    search_started = time.monotonic()
    if hasattr(signal, "SIGALRM"):
        def on_alarm(signum, frame):  # noqa: ARG001 - signal handler signature
            raise SearchTimeout()

        previous = signal.signal(signal.SIGALRM, on_alarm)
        signal.alarm(SEARCH_TIMEOUT_SECONDS)
        try:
            harvest(pools, generic, min(search_started + SEARCH_TIMEOUT_SECONDS, run_deadline))
        except SearchTimeout:
            warn(f"search hard-stopped after {SEARCH_TIMEOUT_SECONDS}s; "
                 "continuing with the candidates already collected")
        finally:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, previous)
    else:  # pragma: no cover - Windows fallback, the workflow runs on Linux
        try:
            harvest(pools, generic, min(search_started + SEARCH_TIMEOUT_SECONDS, run_deadline))
        except Exception as exc:  # noqa: BLE001 - never leave a partial run hanging
            warn(f"search stopped: {exc}")
    search_seconds = time.monotonic() - search_started
    log(f"Search finished in {search_seconds:.1f}s")
    for phase in PHASES:
        log(f"  {phase}: {len(pools[phase])} candidate(s)")

    short = [phase for phase in PHASES if len(pools[phase]) < TRACKS_PER_PHASE]
    if short:
        warn("not enough licensed sources for: " + ", ".join(short))

    downloaded: dict[tuple[str, str], Path] = {}
    download_targets: list[dict] = []
    for phase in PHASES:
        download_targets.extend(pools[phase])

    if download_targets:
        log(f"Downloading {len(download_targets)} source file(s) ...")
        with ThreadPoolExecutor(max_workers=8) as pool_exec:
            futures = {}
            for item in download_targets:
                key = (item["identifier"], item["file"])
                suffix = Path(item["file"]).suffix or ".mp3"
                destination = workdir / (hashlib.sha1(
                    (item["identifier"] + "::" + item["file"]).encode(),
                ).hexdigest() + suffix)
                futures[pool_exec.submit(download_source, item, destination, run_deadline)] = (key, destination)
            for future in as_completed(futures):
                key, destination = futures[future]
                try:
                    downloaded[key] = future.result()
                except Exception as exc:  # noqa: BLE001 - one bad file must not stop the run
                    warn(f"{key[0]}: {exc}")
        log(f"Downloaded {len(downloaded)} source file(s)")

    failures: list[str] = []
    used_sources: set[str] = set()
    uploaded: list[str] = []
    record_by_track = {row["track"]: row for row in rows}

    for phase, spec in PHASES.items():
        built = 0
        for candidate in pools[phase]:
            if built >= TRACKS_PER_PHASE:
                break
            if remaining(run_deadline) < 40:
                warn("run budget exhausted while rendering")
                break
            key = (candidate["identifier"], candidate["file"])
            source_path = downloaded.get(key)
            if not source_path or not source_path.exists():
                continue
            if candidate["identifier"] in used_sources:
                continue
            source_info = None
            try:
                source_info = probe(source_path, ffprobe)
                if source_info["duration"] < MIN_SOURCE_SECONDS:
                    decoded = decoded_duration(source_path, ffmpeg)
                    if decoded > 0:
                        source_info["duration"] = min(source_info["duration"], decoded) \
                            if source_info["duration"] > 0 else decoded
                if source_info["duration"] < MIN_SOURCE_SECONDS:
                    raise RuntimeError(
                        f"source is only {source_info['duration']:.1f}s, need {MIN_SOURCE_SECONDS:.0f}s",
                    )
            except (RuntimeError, json.JSONDecodeError) as exc:
                failures.append(f"{phase}: {candidate['identifier']} ({exc})")
                warn(f"{phase}: unusable source {candidate['identifier']} ({exc})")
                continue

            track = spec["tracks"][built]
            output = workdir / f"{track}.mp3"
            seed = int(hashlib.sha1(track.encode()).hexdigest()[:8], 16)
            try:
                start = choose_window(source_path, source_info["duration"], seed, ffmpeg)
                render_loop(source_path, start, output, ffmpeg)
                details = validate_loop(output, ffprobe)
            except RuntimeError as exc:
                failures.append(f"{phase}: {candidate['identifier']} ({exc})")
                warn(f"{track}: render failed ({exc})")
                continue

            used_sources.add(candidate["identifier"])
            built += 1
            row = record_by_track[track]
            row.update({
                "status": "RENDERED",
                "author": candidate["creator"],
                "license": candidate["license"],
                "license_url": candidate["license_url"],
                "generic_fallback": bool(candidate.get("fallback")),
                "source_identifier": candidate["identifier"],
                "source_title": candidate["item_title"],
                "source_file": candidate["file"],
                "source_url": candidate["url"],
                "source_start": round(start, 3),
                "duration": round(details["duration"], 3),
                "sample_rate": details["sample_rate"],
                "channels": details["channels"],
                "bit_rate": details["bit_rate"],
                "bytes": output.stat().st_size,
            })

            if execute:
                key_name = KEY_PREFIX + track + ".mp3"
                try:
                    uploaded_bytes = upload_loop(client, bucket, key_name, output)
                except (BotoCoreError, ClientError, OSError, RuntimeError) as exc:
                    failures.append(f"{track}: upload failed ({exc})")
                    warn(f"{track}: upload failed ({exc})")
                    row["status"] = "UPLOAD_FAILED"
                    row["errors"] = [str(exc)]
                    continue
                row["status"] = "UPLOADED"
                row["s3_key"] = key_name
                row["uploaded_bytes"] = uploaded_bytes
                row["public_url"] = PUBLIC_BASE + track + ".mp3"
                uploaded.append(track)
                log(f"  [{phase}] {track} <- {candidate['identifier']} "
                    f"| {candidate['license']} | {uploaded_bytes} B | {details['duration']:.2f}s")
            else:
                log(f"  [{phase}] {track} <- {candidate['identifier']} "
                    f"| {candidate['license']} | {details['duration']:.2f}s dry run")

        for missing_index in range(built, TRACKS_PER_PHASE):
            track = spec["tracks"][missing_index]
            failures.append(f"{track}: no licensed source could be rendered")
            record_by_track[track]["status"] = "FAILED"
            record_by_track[track].setdefault("errors", []).append(
                "no licensed source could be rendered",
            )

    if execute and uploaded:
        log("Verifying the public HEAD status of every uploaded loop ...")
        for row in rows:
            if row.get("status") != "UPLOADED" or not row.get("public_url"):
                continue
            status, size = public_head(row["public_url"])
            row["head_status"] = status
            row["head_bytes"] = size
            if status != 200:
                warn(f"{row['track']}: public HEAD returned {status}")
            elif row.get("uploaded_bytes") and size and size != row["uploaded_bytes"]:
                warn(f"{row['track']}: public HEAD size {size} != {row['uploaded_bytes']}")
            log(f"  HEAD {status} {row['public_url']} ({size} B)")

    total_seconds = time.monotonic() - started
    report_path = write_report(rows, {
        "bucket": bucket,
        "endpoint": endpoint,
        "mode": "execute" if execute else "dry-run",
        "search_seconds": search_seconds,
        "total_seconds": total_seconds,
    })

    log("")
    log("=" * 72)
    log(f"uploaded: {len(uploaded)} / {len(rows)}")
    if uploaded:
        log("S3 objects written:")
        for track in uploaded:
            log(f"  s3://{bucket}/{KEY_PREFIX}{track}.mp3")
    if failures:
        log("failed:")
        for line in failures:
            log("  " + line)
    log(f"report: {report_path.resolve()}")
    log("=" * 72)

    if len(uploaded) < len(rows) and execute:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

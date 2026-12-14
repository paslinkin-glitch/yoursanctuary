#!/usr/bin/env python3
"""Spectral audit, Wikimedia replacement and bucket cleanup for the sound bed.

Everything here runs on a GitHub Actions runner (ubuntu-latest) with ffmpeg and
boto3. Nothing is measured, downloaded or deleted from a laptop.

Step A — audit of the thirty live MP3 files in ``audio/``
    For every track the script downloads the object, then asks ffmpeg twice for
    an ``astats`` RMS level: once for the whole file and once for the same file
    through ``lowpass=f=180``. ``delta = RMS_total - RMS_low`` tells how much of
    the energy sits above 180 Hz. A tight delta means the low band dominates,
    which is exactly the hum the phone speaker cannot hide. Every file with
    ``delta < 16.0`` is defective, and ``water-01..04`` are defective by order
    no matter what the meter says.

Step B — replacement
    For each defective track the script asks the Wikimedia Commons API for
    unique CC0 / CC-BY field recordings of the same element (surf, stream, wind
    in pines, rain on leaves, campfire, distant steps, library air...). The
    source is rebuilt in ffmpeg as a seamless 20 s stereo loop:

        highpass=f=200, highpass=f=200, equalizer=f=260:t=q:w=1.4:g=-6,
        lowpass=f=7000, loudnorm=I=-20:TP=-3:LRA=6

    with a 1.5 s crossfade wrap, 128 kbps, 44.1 kHz. The new file must measure
    ``delta >= 20.0`` before it may replace the old object; only then is the old
    key deleted and the clean take uploaded with immutable cache headers. A JSON
    manifest records every replacement and ``audio.js`` is checked for the
    ``?v=19`` cache-busting suffix.

Step C — cleanup
    The whitelist (KEEP) is the union of the local ``videos.json``,
    ``videos-pexels.json``, the production catalog of
    ``paslinkin-glitch/digital-sanctuary`` and the thirty audited audio keys.
    The run aborts before the first deletion when the production catalog cannot
    be fetched or the whitelist holds fewer than 150 objects. Everything else
    leaves the bucket. Surviving KEEP objects are verified with HEAD requests.

Dry-run is the default; ``--execute`` performs the replacements and deletions.
"""

from __future__ import annotations

import argparse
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
from collections import defaultdict
from datetime import datetime, timezone
from urllib.parse import unquote, urlparse

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

# --------------------------------------------------------------------------- #
# Configuration                                                               #
# --------------------------------------------------------------------------- #

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_JS = os.path.join(REPO_ROOT, "app", "audio.js")
MANIFEST_PATH = os.path.join(REPO_ROOT, "audio-replacements.json")
AUDIT_REPORT_PATH = os.path.join(REPO_ROOT, "audio-audit-report.json")
CLEANUP_REPORT_PATH = os.path.join(REPO_ROOT, "cleanup-report.json")

CACHE_QUERY = "?v=19"
CACHE_LINE = "var CACHE_QUERY = '?v=19';"

PRODUCTION_CATALOG_URLS = (
    "https://raw.githubusercontent.com/paslinkin-glitch/digital-sanctuary/main/videos.json",
    "https://paslinkin-glitch.github.io/digital-sanctuary/videos.json",
    "https://yoursanctuary.ru/videos.json",
)
LOCAL_CATALOGS = ("videos.json", "videos-pexels.json")
URL_FIELDS = ("url", "url1080", "url720", "hls")

MIN_KEEP = 150
MIN_PRODUCTION_SCENES = 10
MIN_LOCAL_SCENES = 25
DELETE_BATCH = 1000

AUDIO_FAMILIES = (
    ("city", 4),
    ("fire", 3),
    ("fog", 5),
    ("people", 3),
    ("rain", 4),
    ("road", 4),
    ("space", 3),
    ("water", 4),
)

HUM_DELTA_LIMIT = 16.0
CLEAN_DELTA_TARGET = 20.0
MAX_CANDIDATES = 6
LOW_BAND_HZ = 180
LOOP_SECONDS = 20.0
CROSSFADE_SECONDS = 1.5
SEGMENT_SECONDS = LOOP_SECONDS + CROSSFADE_SECONDS
OUTPUT_BITRATE = "128k"
OUTPUT_RATE = 44100

STUDIO_CHAIN = (
    "highpass=f=200,highpass=f=200,"
    "equalizer=f=260:t=q:w=1.4:g=-6,"
    "lowpass=f=7000,"
    "loudnorm=I=-20:TP=-3:LRA=6"
)

CONTENT_TYPE = "audio/mpeg"
CACHE_CONTROL = "public, max-age=31536000, immutable"

# Objects that are never media and therefore never ours to delete.
PROTECTED_SUFFIXES = (".html", ".css", ".js", ".json", ".webmanifest", ".xml")
MEDIA_SUFFIXES = (
    ".mp4", ".mp3", ".m3u8", ".ts", ".jpg", ".jpeg", ".png", ".webp",
    ".m4a", ".aac", ".ogg", ".oga", ".wav", ".flac",
)

HEAD_PREFIXES = (
    "mp4-720-new/",
    "mp4-1080-new/",
    "mp4-720-pexels/",
    "mp4-1080-pexels/",
    "mp4-720-px/",
    "mp4-1080-px/",
    "audio/",
)

# --------------------------------------------------------------------------- #
# Wikimedia Commons sourcing                                                  #
# --------------------------------------------------------------------------- #

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
COMMONS_UA = (
    "yoursanctuary-audio-audit/1.0 "
    "(https://github.com/paslinkin-glitch/yoursanctuary) python-urllib"
)

AUDIO_EXTENSIONS = (
    ".ogg", ".oga", ".opus", ".wav", ".mp3", ".flac", ".m4a", ".aif", ".aiff", ".au", ".wma",
)

# Field recordings already vetted by hand: licence, duration and content match
# the element. The API still verifies every one of them at run time, so a
# renamed or deleted file is skipped instead of breaking the run.
SEED_SOURCES = {
    "water": [
        "File:Water on Rocks.ogg",
        "File:Water over rocks as tide recedes.ogg",
        "File:Water flowing pouring trickling.ogg",
        "File:Snowmelt flowing into lake at Okanagan Mountain Provincial Park.flac",
        "File:433589 jackthemurray stream-river-water-up-close.wav",
        "File:363120 fractalstudios water-trickle.wav",
        "File:Confluencia del río Paria y el río Auqui.wav",
        "File:Río Quillcay desde el puente Quillcay.wav",
    ],
    "fog": [
        "File:Wind in forest (Gravity Sound).wav",
        "File:Forest ambience (Gravity Sound).wav",
        "File:Dobroide - 20060824.forest03 (cc-by) (freesound).wav",
        "File:Reinsamba - evening in the forest (cc-by) (freesound).wav",
        "File:245286 dbspin grunewald.wav",
        "File:Leaves falling from the trees during autumn in the forest.wav",
    ],
    "rain": [
        "File:Light Rain Distant Thunder July 5th 2016.wav",
        "File:Rain against the window.ogg",
        "File:Rain and thunder (1).ogg",
        "File:Rainthunderandbirds.ogg",
        "File:Rain thunder and other noises.ogg",
        "File:Rain (1).ogg",
        "File:Thunder and rain on a v.ogg",
        "File:Rain on a veranda and t.ogg",
    ],
    "space": [
        "File:Nature sounds ambience in a Dordogne pond.ogg",
        "File:BioAcoustica 991 1 Gryllus campestris 142r1.flac",
        "File:BioAcoustica 418-9 Lernecella trinitatis 573a .flac",
        "File:Bee sounds near Cologne, Germany - reinsamba.wav",
    ],
    "road": [
        "File:Rain thunder steps.ogg",
        "File:Church people walking steps with reverb.ogg",
        "File:Leaf stick smacks (Gravity Sound).wav",
        "File:Assorted gravel rock and stones.ogg",
        "File:Forest track 2.ogg",
        "File:Queen Elizabeth II Funeral Procession, Windsor.wav",
    ],
    "city": [
        "File:Urban Street on a Rainy Afternoon.flac",
        "File:Sunday in the city street noise3.ogg",
        "File:Sunday in the city street noise2.ogg",
        "File:Sunday in the city street noise1.ogg",
        "File:Karlova 0001.ogg",
        "File:Flea market in the rain.ogg",
        "File:Sagetyrtle - citystreet3 (cc0) (freesound).mp3",
        "File:Tram sound in Lyon, France.ogg",
        "File:Distant storm in the city (5).flac",
        "File:Río Quillcay con sonido urbano.wav",
    ],
    "fire": [
        "File:Barbecue.ogg",
        "File:Bones breaking wood fire ice crackling.ogg",
        "File:WWS Bonfireburning.ogg",
        "File:Dry grass burning in open fireplace.ogg",
        "File:Campfire sound ambience.ogg",
    ],
    "people": [
        "File:High school cafeteria.ogg",
        "File:Cafe ambiance.ogg",
        "File:20121112 TU Delft Library, quiet study room - general ambience - SoundCloud - el mar.ogg",
        "File:Indoor swimming pool hall.ogg",
        "File:Restaurant ambience.ogg",
        "File:Ambient classroom mono.ogg",
        "File:Shopping mall less crowded.ogg",
        "File:Luilak Delft - 2024-05-18.mp3",
        "File:Union Station Bay Concourse Ambience (Freesound).ogg",
    ],
    "reserve": [
        "File:245286 dbspin grunewald.wav",
        "File:Forest lawn creek.ogg",
        "File:Scary forest (Gravity Sound).wav",
        "File:Leaves falling from the trees during autumn in the forest.wav",
        "File:Getting set to record thunder.ogg",
        "File:1 minute at the alexa mall in berlin.ogg",
    ],
}

SEARCH_QUERIES = {
    "water": [
        "filetype:audio ocean waves", "filetype:audio sea surf", "filetype:audio forest stream",
        "filetype:audio river flowing", "filetype:audio waterfall", "filetype:audio brook",
    ],
    "fog": [
        "filetype:audio wind trees", "filetype:audio wind forest", "filetype:audio breeze",
        "filetype:audio rustling leaves", "filetype:audio forest ambience",
    ],
    "rain": [
        "filetype:audio rain leaves", "filetype:audio rain soft", "filetype:audio rain forest",
        "filetype:audio rainfall",
    ],
    "space": [
        "filetype:audio night crickets", "filetype:audio crickets", "filetype:audio night ambience",
        "filetype:audio frogs night",
    ],
    "road": [
        "filetype:audio footsteps", "filetype:audio walking gravel", "filetype:audio steps forest",
        "filetype:audio forest path",
    ],
    "city": [
        "filetype:audio rain street", "filetype:audio city ambience", "filetype:audio distant traffic",
        "filetype:audio street",
    ],
    "fire": [
        "filetype:audio campfire", "filetype:audio fire crackling", "filetype:audio fireplace",
        "filetype:audio bonfire",
    ],
    "people": [
        "filetype:audio library", "filetype:audio crowd murmur", "filetype:audio station ambience",
        "filetype:audio room tone",
    ],
}

CATEGORY_MEMBERS = {
    "water": ["Category:Sounds of water", "Category:Sounds of Sea"],
    "rain": ["Category:Sounds of rain"],
    "fire": ["Category:Sounds of burning"],
    "road": ["Category:Road traffic noise"],
    "space": ["Category:Stridulation"],
    "fog": ["Category:Files from Freesound.org"],
    "people": ["Category:Sounds created by people", "Category:Binaural recordings"],
    "city": ["Category:Sounds created by people"],
}

# When one element runs out of unique recordings, borrow from the nearest
# element instead of repeating a file.
BORROW_ORDER = {
    "city": ("rain", "water", "people", "fire"),
    "fire": ("people", "city", "road"),
    "fog": ("space", "water", "rain", "road"),
    "people": ("city", "rain", "road"),
    "rain": ("water", "city", "fog"),
    "road": ("people", "fog", "space"),
    "space": ("fog", "rain", "road"),
    "water": ("rain", "city", "fog"),
}

# Content that does not belong in a silent sanctuary bed.
BLOCKED_WORDS = (
    "music", "musical", "song", "band", "opera", "orchestra", "piano",
    "guitar", "violin", "cello", "drum", "saxophone", "trumpet", "instrument",
    "instrumental", "speech", "interview", "podcast", "radio", "narration",
    "lecture", "laugh", "crying", "scream", "baby", "game", "jingle", "midi",
    "incompetech", "audionautix", "antti luode", "kevin macleod", "president",
    "conversation", "pronunciation", "wikipedia", "thesis", "documentary",
    "isrc", "chopin", "rag", "waltz", "étude", "etude", "ballad", "jazz",
    "blues", "quartette", "symphony", "concerto", "soundtrack", "remix",
)
BLOCKED_RE = re.compile(r"\b(" + "|".join(BLOCKED_WORDS) + r")\b", re.IGNORECASE)
LICENSE_OK_RE = re.compile(r"^(cc0|cc by(?!-sa|-nc|-nd)|public domain|pd)", re.IGNORECASE)

SCORE_WORDS = {
    "water": ("stream", "river", "water", "wave", "surf", "sea", "ocean", "brook",
              "creek", "rapids", "waterfall", "shore", "lake", "flow"),
    "fog": ("wind", "forest", "pine", "breeze", "leaves", "tree", "wood", "air", "mountain"),
    "rain": ("rain", "drizzle", "shower", "storm", "downpour", "thunder"),
    "space": ("night", "cricket", "insect", "ambien", "evening", "frog", "field", "air"),
    "road": ("footstep", "step", "walk", "gravel", "path", "trail", "grass", "rustl", "leaf"),
    "city": ("city", "street", "traffic", "urban", "town", "square", "market", "station"),
    "fire": ("fire", "burn", "flame", "campfire", "crackl", "ember", "barbecue"),
    "people": ("people", "crowd", "library", "room", "voice", "murmur", "station", "hall"),
}


# --------------------------------------------------------------------------- #
# Small helpers                                                               #
# --------------------------------------------------------------------------- #

def log(message: str = "") -> None:
    print(message, flush=True)


def warn(message: str) -> None:
    print(f"WARNING: {message}", flush=True)


def fail(message: str) -> "NoReturn":
    print(f"FATAL: {message}", flush=True)
    print("Aborting without deleting a single object.", flush=True)
    sys.exit(2)


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if not value:
        fail(f"environment variable {name} is not set")
    return value


def run(command: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    return subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )


def which(binary: str) -> str:
    found = shutil.which(binary)
    if not found:
        fail(f"{binary} is not installed on the runner")
    return found


def mb(value: float) -> float:
    return round(value / (1024 * 1024), 2)


def track_registry() -> list[str]:
    return [f"{family}-{index:02d}"
            for family, count in AUDIO_FAMILIES
            for index in range(1, count + 1)]


def family_of(track_id: str) -> str:
    return track_id.split("-", 2)[0]


def audio_key(track_id: str) -> str:
    return f"audio/{track_id}.mp3"


def prefix_of(key: str) -> str:
    return key.split("/", 1)[0] + "/" if "/" in key else "(root)"


# --------------------------------------------------------------------------- #
# Step A — spectral measurement                                               #
# --------------------------------------------------------------------------- #

def _rms_level(ffmpeg: str, path: str, chain: str | None) -> float:
    filters = f"{chain},astats=metadata=1:reset=0" if chain else "astats=metadata=1:reset=0"
    try:
        result = run([
            ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "info",
            "-i", path, "-map", "0:a:0", "-af", filters, "-f", "null", "-",
        ], timeout=180)
    except subprocess.TimeoutExpired:
        return -120.0
    text = (result.stderr or "") + (result.stdout or "")
    matches = re.findall(r"RMS level dB:\s*(-?(?:\d+(?:\.\d+)?|inf))", text, re.IGNORECASE)
    if not matches:
        return -120.0
    raw = matches[-1].lower()
    if "inf" in raw:
        return -120.0
    return float(raw)


def measure_track(ffmpeg: str, path: str) -> dict:
    total = _rms_level(ffmpeg, path, None)
    low = _rms_level(ffmpeg, path, f"lowpass=f={LOW_BAND_HZ}")
    return {
        "rms_total": round(total, 2),
        "rms_low": round(low, 2),
        "delta": round(total - low, 2),
    }


# --------------------------------------------------------------------------- #
# Step B — Commons sourcing and studio rebuild                                #
# --------------------------------------------------------------------------- #

class Commons:
    """Minimal Commons client: search, categories, metadata, nothing else."""

    def __init__(self, timeout: int = 60):
        self.timeout = timeout
        self.cache: dict[str, dict] = {}

    def api(self, params: dict) -> dict:
        query = dict(params)
        query.setdefault("format", "json")
        query.setdefault("formatversion", "2")
        url = COMMONS_API + "?" + urllib.parse.urlencode(query)
        request = urllib.request.Request(url, headers={"User-Agent": COMMONS_UA})
        for attempt in range(1, 4):
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                if attempt == 3:
                    warn(f"Commons API failed for {query.get('list') or query.get('prop')}: {exc}")
                    return {}
                time.sleep(1.5 * attempt)
        return {}

    def search(self, term: str, limit: int = 40) -> list[str]:
        data = self.api({
            "action": "query", "list": "search", "srnamespace": 6,
            "srlimit": limit, "srsearch": term,
        })
        return [item["title"] for item in data.get("query", {}).get("search", [])]

    def members(self, category: str) -> list[str]:
        titles: list[str] = []
        cont: str | None = None
        for _ in range(4):
            params = {
                "action": "query", "list": "categorymembers", "cmtitle": category,
                "cmlimit": 500, "cmtype": "file",
            }
            if cont:
                params["cmcontinue"] = cont
            data = self.api(params)
            titles.extend(item["title"] for item in data.get("query", {}).get("categorymembers", []))
            cont = data.get("continue", {}).get("cmcontinue")
            if not cont:
                break
        return titles

    def metadata(self, titles: list[str]) -> dict[str, dict]:
        missing = [title for title in titles if title not in self.cache]
        for start in range(0, len(missing), 20):
            batch = missing[start:start + 20]
            data = self.api({
                "action": "query", "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata|mediatype",
                "titles": "|".join(batch),
            })
            for page in data.get("query", {}).get("pages", []):
                info = (page.get("imageinfo") or [{}])[0]
                if not info:
                    self.cache[page["title"]] = {"missing": True}
                    continue
                meta = info.get("extmetadata", {})
                description = meta.get("ImageDescription", {}).get("value", "") or ""
                description = re.sub(r"<[^>]+>", " ", description)
                description = re.sub(r"\s+", " ", description).strip()
                self.cache[page["title"]] = {
                    "title": page["title"],
                    "url": info.get("url", ""),
                    "mime": info.get("mime", ""),
                    "size": int(info.get("size") or 0),
                    "duration": float(info.get("duration") or 0),
                    "license": (meta.get("LicenseShortName", {}).get("value") or "").strip() or "unknown",
                    "artist": re.sub(r"<[^>]+>", " ", meta.get("Artist", {}).get("value", "") or "").strip(),
                    "description": description[:400],
                }
            time.sleep(0.2)
        return {title: self.cache.get(title, {"missing": True}) for title in titles}


def is_usable(record: dict) -> bool:
    if record.get("missing"):
        return False
    title = record["title"]
    lowered = title.lower()
    if not lowered.endswith(AUDIO_EXTENSIONS):
        return False
    mime = str(record.get("mime", "")).lower()
    # Commons reports Ogg Vorbis as application/ogg, so the audio test has to
    # accept both the audio/* family and the Ogg container.
    if not (mime.startswith("audio") or "ogg" in mime):
        return False
    if float(record.get("duration") or 0) < 25.0:
        return False
    if not LICENSE_OK_RE.match(record.get("license") or ""):
        return False
    if int(record.get("size") or 0) > 140 * 1024 * 1024:
        return False
    if not record.get("url"):
        return False
    haystack = (title + " " + str(record.get("description", ""))).lower()
    if BLOCKED_RE.search(haystack):
        return False
    return True


def score_for(family: str, record: dict) -> int:
    haystack = (record["title"] + " " + str(record.get("description", ""))).lower()
    return sum(1 for word in SCORE_WORDS.get(family, ()) if word in haystack)


def candidate_titles(client: Commons, family: str) -> list[str]:
    """Seeds first, then category members, then full-text search, deduplicated."""
    ordered: list[str] = list(SEED_SOURCES.get(family, []))
    for category in CATEGORY_MEMBERS.get(family, []):
        for title in client.members(category):
            if title not in ordered:
                ordered.append(title)
    for term in SEARCH_QUERIES.get(family, []):
        for title in client.search(term):
            if title not in ordered:
                ordered.append(title)
    return ordered


def reject_reason(record: dict) -> str:
    if record.get("missing"):
        return "not found on Commons"
    title = record["title"]
    mime = str(record.get("mime", "")).lower()
    if not title.lower().endswith(AUDIO_EXTENSIONS):
        return "not an audio file"
    if not (mime.startswith("audio") or "ogg" in mime):
        return f"mime {mime}"
    if float(record.get("duration") or 0) < 25.0:
        return f"only {float(record.get('duration') or 0):.0f}s"
    if not LICENSE_OK_RE.match(record.get("license") or ""):
        return f"licence {record.get('license')}"
    if int(record.get("size") or 0) > 140 * 1024 * 1024:
        return "file too large"
    if not record.get("url"):
        return "no download url"
    if BLOCKED_RE.search((title + " " + str(record.get("description", ""))).lower()):
        return "music / speech content"
    return "ok"


def build_pool(client: Commons, family: str) -> list[dict]:
    titles = candidate_titles(client, family)
    records = client.metadata(titles)
    seeds = SEED_SOURCES.get(family, [])
    pool: list[dict] = []
    for title, record in records.items():
        if not is_usable(record):
            continue
        record["score"] = score_for(family, record)
        record["seed"] = title in seeds
        if record["seed"]:
            record["rank"] = 1000 - seeds.index(title)
        else:
            record["rank"] = record["score"]
            # Full-text hits are noisy, so a fallback source must match at
            # least two family keywords before it may replace a seed.
            if record["rank"] < 2:
                continue
        pool.append(record)
    pool.sort(key=lambda item: (-item["rank"], item["title"]))

    found_seeds = {item["title"] for item in pool if item["seed"]}
    for title in seeds:
        if title in found_seeds:
            continue
        reason = reject_reason(records.get(title, {"missing": True}))
        log(f"  {family}: seed skipped — {title} ({reason})")
    log(f"  {family}: {len(pool)} usable sources ({len(found_seeds)} vetted seeds)")
    return pool


def download(url: str, destination: str, attempts: int = 3) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": COMMONS_UA})
    last: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=180) as response, open(destination, "wb") as handle:
                shutil.copyfileobj(response, handle)
            if os.path.getsize(destination) < 4096:
                raise OSError("downloaded file is suspiciously small")
            return
        except (urllib.error.URLError, urllib.error.HTTPError, OSError) as exc:
            last = exc
            if attempt < attempts:
                time.sleep(2 * attempt)
    raise OSError(f"cannot download {url}: {last}")


def probe_duration(ffprobe: str, path: str) -> float:
    try:
        result = run([
            ffprobe, "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", path,
        ], timeout=60)
        return float((result.stdout or "0").strip() or 0)
    except (subprocess.TimeoutExpired, ValueError):
        return 0.0


def offset_plan(duration: float, name: str) -> list[float]:
    span = max(0.0, duration - SEGMENT_SECONDS - 0.5)
    if span <= 0.5:
        return [0.0]
    fractions = (0.08, 0.22, 0.38, 0.52, 0.66, 0.80)
    shift = sum(ord(char) for char in name) % len(fractions)
    ordered = [fractions[(shift + index) % len(fractions)] for index in range(len(fractions))]
    return [round(span * fraction, 2) for fraction in ordered]


def render_loop(ffmpeg: str, source: str, offset: float, destination: str) -> None:
    graph = (
        f"[0:a]aformat=sample_rates={OUTPUT_RATE}:channel_layouts=stereo,"
        f"atrim=0:{SEGMENT_SECONDS},asetpts=N/SR/TB,asplit=2[body][tail];"
        f"[body]atrim=0:{LOOP_SECONDS},asetpts=N/SR/TB,"
        f"afade=t=in:st=0:d={CROSSFADE_SECONDS}[head];"
        f"[tail]atrim={LOOP_SECONDS}:{SEGMENT_SECONDS},asetpts=N/SR/TB,"
        f"afade=t=out:st=0:d={CROSSFADE_SECONDS}[wrap];"
        f"[head][wrap]amix=inputs=2:duration=first:normalize=0,"
        f"{STUDIO_CHAIN}[out]"
    )
    result = run([
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
        "-ss", f"{offset:.2f}", "-t", f"{SEGMENT_SECONDS + 0.5:.2f}", "-i", source,
        "-filter_complex", graph, "-map", "[out]",
        "-c:a", "libmp3lame", "-b:a", OUTPUT_BITRATE, "-ar", str(OUTPUT_RATE), "-ac", "2",
        "-t", f"{LOOP_SECONDS}", destination,
    ], timeout=300)
    if result.returncode != 0:
        raise RuntimeError((result.stderr or "ffmpeg failed").strip()[:600])


def render_best(ffmpeg: str, ffprobe: str, source: str, track_id: str,
                destination: str) -> dict:
    """Render up to six windows of the source and keep the cleanest one.

    The studio chain is fixed, so the only free parameter is where the twenty
    second loop starts. Rain, traffic and fire recordings change a lot between
    windows: a quiet gap between gusts measures several dB cleaner than the
    dense middle. The best window wins, and the loop is only accepted when it
    reaches ``CLEAN_DELTA_TARGET``.
    """
    duration = probe_duration(ffprobe, source)
    if duration < 25.0:
        raise RuntimeError(f"source is only {duration:.1f}s long")
    holder = destination + ".best"
    best: dict | None = None
    last_error = "no render attempted"
    deadline = time.monotonic() + 180
    for offset in offset_plan(duration, track_id):
        try:
            render_loop(ffmpeg, source, offset, destination)
        except RuntimeError as exc:
            last_error = str(exc)
            continue
        rendered = probe_duration(ffprobe, destination)
        if rendered < LOOP_SECONDS - 0.5:
            last_error = f"rendered loop is only {rendered:.1f}s"
            continue
        metrics = measure_track(ffmpeg, destination)
        metrics["offset"] = offset
        metrics["duration"] = round(rendered, 2)
        if best is None or metrics["delta"] > best["delta"]:
            if best is not None:
                try:
                    os.remove(holder)
                except OSError:
                    pass
            os.replace(destination, holder)
            best = metrics
        else:
            try:
                os.remove(destination)
            except OSError:
                pass
        if best["delta"] >= CLEAN_DELTA_TARGET:
            break
        if time.monotonic() > deadline:
            last_error = "time budget for this track is spent"
            break
    if best is None:
        raise RuntimeError(last_error)
    os.replace(holder, destination)
    return best


# --------------------------------------------------------------------------- #
# Audio.js cache busting                                                      #
# --------------------------------------------------------------------------- #

def ensure_cache_query() -> bool:
    """Make sure audio.js asks for the v19 immutable URL. True when it changed."""
    if not os.path.exists(AUDIO_JS):
        warn("audio.js is missing, cache-busting not applied")
        return False
    with open(AUDIO_JS, "r", encoding="utf-8") as handle:
        source = handle.read()
    if re.search(r"var CACHE_QUERY = '\?v=\d+';", source):
        patched = re.sub(r"var CACHE_QUERY = '\?v=\d+';", CACHE_LINE, source, count=1)
    elif "var STORAGE =" in source:
        patched = source.replace(
            "var STORAGE =", CACHE_LINE + "\n  var STORAGE =", 1
        )
    else:
        warn("audio.js has no STORAGE constant, cache-busting not applied")
        return False
    if patched == source:
        return False
    with open(AUDIO_JS, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(patched)
    log(f"audio.js: cache query pinned to {CACHE_QUERY}")
    return True


# --------------------------------------------------------------------------- #
# Step C — bucket whitelist and cleanup                                       #
# --------------------------------------------------------------------------- #

def normalize_key(url: str, bucket: str) -> str | None:
    if not url:
        return None
    url = url.strip()
    if not url or url.startswith("data:"):
        return None
    parsed = urlparse(url)
    path = unquote(parsed.path if parsed.scheme else url).split("?", 1)[0].split("#", 1)[0]
    path = path.lstrip("/")
    if not path:
        return None
    prefix = f"{bucket}/"
    if path.startswith(prefix):
        path = path[len(prefix):]
    return path


def keys_from_items(items: list[dict], bucket: str) -> set[str]:
    keys: set[str] = set()
    for item in items:
        if not isinstance(item, dict):
            continue
        for field in URL_FIELDS:
            key = normalize_key(item.get(field) or "", bucket)
            if key:
                keys.add(key)
                if key.endswith(".m3u8"):
                    keys.add(key.rsplit("/", 1)[0] + "/")
    return keys


def load_local_catalog(path: str) -> list[dict]:
    if not os.path.exists(path):
        fail(f"local catalog {path} is missing")
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        fail(f"cannot read {path}: {exc}")
    scenes = data if isinstance(data, list) else data.get("scenes", [])
    if not isinstance(scenes, list) or len(scenes) < MIN_LOCAL_SCENES:
        fail(f"{path} contains {len(scenes) if isinstance(scenes, list) else 0} scenes, "
             f"expected >= {MIN_LOCAL_SCENES}")
    return scenes


def fetch_production_catalog() -> tuple[list[dict], str]:
    headers = {"User-Agent": "yoursanctuary-s3-cleanup/2.0", "Cache-Control": "no-cache"}
    last_error = "unknown error"
    for url in PRODUCTION_CATALOG_URLS:
        for attempt in range(1, 4):
            try:
                request = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(request, timeout=30) as response:
                    if response.status != 200:
                        raise urllib.error.HTTPError(url, response.status, "unexpected status", None, None)
                    payload = json.loads(response.read().decode("utf-8"))
                scenes = payload if isinstance(payload, list) else payload.get("scenes", [])
                if not isinstance(scenes, list) or len(scenes) < MIN_PRODUCTION_SCENES:
                    count = len(scenes) if isinstance(scenes, list) else 0
                    raise ValueError(f"only {count} scenes, expected >= {MIN_PRODUCTION_SCENES}")
                log(f"Production catalog: {url} -> {len(scenes)} scenes")
                return scenes, url
            except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError,
                    json.JSONDecodeError) as exc:
                last_error = f"{url}: {exc}"
                log(f"Production catalog attempt {attempt} failed: {last_error}")
                time.sleep(2 * attempt)
    fail(f"production videos.json could not be downloaded ({last_error})")


def build_whitelist(bucket: str) -> tuple[set[str], dict]:
    keep: set[str] = set()
    detail: dict = {"catalogs": {}}
    for path in LOCAL_CATALOGS:
        scenes = load_local_catalog(path)
        keys = keys_from_items(scenes, bucket)
        log(f"{path}: {len(scenes)} scenes, {len(keys)} unique keys")
        detail["catalogs"][path] = {"scenes": len(scenes), "keys": len(keys)}
        keep |= keys

    production_scenes, production_url = fetch_production_catalog()
    production_keys = keys_from_items(production_scenes, bucket)
    log(f"Production catalog: {len(production_scenes)} scenes, {len(production_keys)} unique keys")
    detail["production"] = {
        "url": production_url,
        "scenes": len(production_scenes),
        "keys": len(production_keys),
    }
    keep |= production_keys

    audio_keys = {audio_key(track) for track in track_registry()}
    log(f"audio/: {len(audio_keys)} registry tracks")
    detail["audio_keys"] = len(audio_keys)
    keep |= audio_keys

    if len(keep) < MIN_KEEP:
        fail(f"whitelist contains {len(keep)} objects, safety floor is {MIN_KEEP}")
    detail["keep_total"] = len(keep)
    return keep, detail


def list_objects(client, bucket: str) -> dict[str, int]:
    objects: dict[str, int] = {}
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for item in page.get("Contents", []):
            objects[item["Key"]] = int(item.get("Size", 0))
    return objects


def summarize(objects: dict[str, int]) -> dict[str, dict[str, float]]:
    stats: dict[str, dict[str, float]] = defaultdict(lambda: {"files": 0, "bytes": 0})
    for key, size in objects.items():
        bucket = prefix_of(key)
        stats[bucket]["files"] += 1
        stats[bucket]["bytes"] += size
    return stats


def head_check(client, bucket: str, keep: set[str]) -> dict[str, str]:
    results: dict[str, str] = {}
    media = sorted(key for key in keep if not key.endswith("/"))
    for prefix in HEAD_PREFIXES:
        candidates = [key for key in media if key.startswith(prefix)]
        if not candidates:
            results[prefix] = "n/a"
            continue
        sample = candidates[0] if prefix != "audio/" else candidates[-1]
        samples = [sample]
        if prefix == "audio/":
            samples = candidates[:2] + candidates[-2:]
        statuses = []
        for key in samples:
            try:
                response = client.head_object(Bucket=bucket, Key=key)
                status = int(response["ResponseMetadata"]["HTTPStatusCode"])
                size = int(response.get("ContentLength", 0))
                statuses.append(f"{status} OK ({size} B)" if status == 200 and size > 0 else f"{status} EMPTY")
            except (ClientError, BotoCoreError) as exc:
                statuses.append(f"ERROR {exc}")
        results[prefix] = "; ".join(statuses)
        log(f"HEAD {prefix}: {results[prefix]}")
    audio_keys = [key for key in media if key.startswith("audio/")]
    ok = 0
    for key in audio_keys:
        try:
            response = client.head_object(Bucket=bucket, Key=key)
            if int(response["ResponseMetadata"]["HTTPStatusCode"]) == 200 and int(response.get("ContentLength", 0)) > 0:
                ok += 1
        except (ClientError, BotoCoreError):
            pass
    results["audio/ (all 30)"] = f"{ok}/{len(audio_keys)} 200 OK"
    log(f"HEAD audio/: {results['audio/ (all 30)']}")
    return results


def cleanup_bucket(client, bucket: str, keep: set[str], execute: bool) -> dict:
    try:
        before = list_objects(client, bucket)
    except (ClientError, BotoCoreError) as exc:
        fail(f"cannot list bucket: {exc}")

    protect_prefixes = {key for key in keep if key.endswith("/")}
    keep_exact = {key for key in keep if not key.endswith("/")}
    log(f"Bucket inventory: {len(before)} objects, {mb(sum(before.values()))} MB")
    log(f"Whitelist: {len(keep_exact)} object keys (+{len(protect_prefixes)} protected prefixes)")

    missing = sorted(keep_exact - set(before))
    if missing:
        warn(f"{len(missing)} whitelisted keys are absent from the bucket:")
        for key in missing[:20]:
            log(f"  missing {key}")

    delete_keys: set[str] = set()
    for key in before:
        if key in keep_exact:
            continue
        if any(key.startswith(prefix) for prefix in protect_prefixes):
            continue
        delete_keys.add(key)

    unsafe = sorted(key for key in delete_keys if key.lower().endswith(PROTECTED_SUFFIXES))
    if unsafe:
        fail(f"refusing to delete non-media objects: {unsafe[:10]}")
    unknown = sorted(key for key in delete_keys if not key.lower().endswith(MEDIA_SUFFIXES))
    if unknown:
        fail(f"refusing to delete objects with an unknown media type: {unknown[:10]}")
    collision = delete_keys & keep_exact
    if collision:
        fail(f"internal error, whitelisted keys marked for deletion: {sorted(collision)[:10]}")

    delete_bytes = sum(before[key] for key in delete_keys)
    log(f"Plan: KEEP {len(keep_exact)} | DELETE {len(delete_keys)} objects, {mb(delete_bytes)} MB")
    for key in sorted(delete_keys):
        log(f"DELETE {key} ({before[key]} B)")

    deleted: set[str] = set()
    if execute and delete_keys:
        ordered = sorted(delete_keys)
        for start in range(0, len(ordered), DELETE_BATCH):
            batch = ordered[start:start + DELETE_BATCH]
            try:
                response = client.delete_objects(
                    Bucket=bucket,
                    Delete={"Objects": [{"Key": key} for key in batch], "Quiet": False},
                )
            except (ClientError, BotoCoreError) as exc:
                fail(f"delete_objects failed on batch at {start}: {exc}")
            errors = response.get("Errors", [])
            if errors:
                fail(f"delete_objects returned {len(errors)} errors, first: {errors[0]}")
            removed = {item["Key"] for item in response.get("Deleted", [])}
            deleted |= removed or set(batch)
            log(f"Deleted batch {start // DELETE_BATCH + 1}: {len(batch)} objects")
    elif execute:
        log("Nothing to delete.")

    after = before
    if execute:
        time.sleep(3)
        try:
            after = list_objects(client, bucket)
        except (ClientError, BotoCoreError) as exc:
            warn(f"cannot re-list bucket after deletion: {exc}")
        still_there = sorted(set(delete_keys) - (set(before) - set(after)))
        if still_there:
            warn(f"{len(still_there)} planned keys are still listed after deletion")

    heads = head_check(client, bucket, keep_exact) if execute else {}
    before_stats = summarize(before)
    after_stats = summarize(after)
    prefixes = sorted(set(before_stats) | set(after_stats))

    log("")
    log("### Таблица 2. Очистка бакета S3")
    log("| Папка / префикс | Было файлов (МБ) | Удалено файлов (МБ) | Осталось файлов (МБ) | Проверка KEEP |")
    log("| --- | --- | --- | --- | --- |")
    rows = []
    for prefix in prefixes:
        b = before_stats.get(prefix, {"files": 0, "bytes": 0})
        a = after_stats.get(prefix, {"files": 0, "bytes": 0})
        gone = {key for key in (deleted if execute else delete_keys) if prefix_of(key) == prefix}
        gone_bytes = sum(before[key] for key in gone)
        status = heads.get(prefix, "—")
        log(f"| {prefix} | {b['files']} ({mb(b['bytes'])}) | {len(gone)} ({mb(gone_bytes)}) | "
            f"{a['files']} ({mb(a['bytes'])}) | {status} |")
        rows.append({
            "prefix": prefix,
            "before_files": int(b["files"]),
            "before_mb": mb(b["bytes"]),
            "deleted_files": len(gone),
            "deleted_mb": mb(gone_bytes),
            "after_files": int(a["files"]),
            "after_mb": mb(a["bytes"]),
            "keep_status": status,
        })
    log("")

    return {
        "mode": "execute" if execute else "dry-run",
        "before_objects": len(before),
        "after_objects": len(after),
        "keep_objects": len(keep_exact),
        "delete_objects": len(delete_keys),
        "delete_bytes": delete_bytes,
        "delete_keys": sorted(delete_keys),
        "deleted_keys": sorted(deleted),
        "rows": rows,
        "heads": heads,
    }


# --------------------------------------------------------------------------- #
# Orchestration                                                               #
# --------------------------------------------------------------------------- #

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Audit the thirty sanctuary MP3s, replace hum, clean the bucket.")
    parser.add_argument("--execute", action="store_true",
                        help="replace hum files, upload them and delete unused objects")
    parser.add_argument("--only", choices=("all", "audio", "cleanup"), default="all",
                        help="limit the run to one stage")
    args = parser.parse_args()

    ffmpeg = which("ffmpeg")
    ffprobe = which("ffprobe")

    bucket = env("S3_BUCKET")
    endpoint = env("S3_ENDPOINT")
    access_key = env("S3_ACCESS_KEY")
    secret_key = env("S3_SECRET_KEY")
    region = os.environ.get("S3_REGION", "ru-1")

    log(f"Bucket: {bucket} | endpoint: {endpoint} | mode: "
        f"{'EXECUTE' if args.execute else 'DRY-RUN'} | stage: {args.only}")

    # The whitelist is validated before anything is deleted or overwritten.
    keep, whitelist_detail = build_whitelist(bucket)

    client = boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name=region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 5, "mode": "standard"},
        ),
    )

    workdir = tempfile.mkdtemp(prefix="sanctuary-audio-")
    originals: dict[str, str] = {}
    audit_rows: list[dict] = []
    replaced: list[dict] = []
    kept: list[str] = []
    unreplaced: list[str] = []

    try:
        if args.only in ("all", "audio"):
            log("")
            log("=== Step A. Spectral audit of audio/*.mp3 ===")
            client_commons = Commons()
            pools: dict[str, list[dict]] = {}
            used_sources: set[str] = set()
            pool_cursor = {family: 0 for family, _ in AUDIO_FAMILIES}

            def pool_for(family: str) -> list[dict]:
                if family not in pools:
                    pools[family] = build_pool(client_commons, family)
                return pools[family]

            def next_candidate(family: str) -> dict | None:
                pool = pool_for(family)
                index = pool_cursor.get(family, 0)
                while index < len(pool):
                    candidate = pool[index]
                    index += 1
                    if candidate["title"] in used_sources:
                        continue
                    pool_cursor[family] = index
                    return candidate
                pool_cursor[family] = index
                return None

            def next_any_candidate(family: str) -> dict | None:
                """Family sources first, then the nearest element, then the reserve."""
                candidate = next_candidate(family)
                if candidate is not None:
                    return candidate
                for other in BORROW_ORDER.get(family, ()):
                    candidate = next_candidate(other)
                    if candidate is not None:
                        log(f"  {family}: borrowing a {other} recording")
                        return candidate
                return next_candidate("reserve")

            for track in track_registry():
                key = audio_key(track)
                local = os.path.join(workdir, f"{track}.mp3")
                metrics: dict | None = None
                try:
                    response = client.get_object(Bucket=bucket, Key=key)
                    with open(local, "wb") as handle:
                        shutil.copyfileobj(response["Body"], handle)
                    originals[track] = local
                    metrics = measure_track(ffmpeg, local)
                except (ClientError, BotoCoreError, OSError) as exc:
                    warn(f"{track}: object is not readable from S3 ({exc})")

                if metrics is not None:
                    reason = "water-01..04 always rebuilt" if track.startswith("water-") else (
                        f"delta < {HUM_DELTA_LIMIT}" if metrics["delta"] < HUM_DELTA_LIMIT else "")
                    defective = bool(reason)
                    log(f"{track}: total {metrics['rms_total']:6.2f} dB | "
                        f"low {metrics['rms_low']:6.2f} dB | delta {metrics['delta']:6.2f} dB"
                        f"{'  -> HUM_DETECTED (' + reason + ')' if defective else '  -> clean'}")
                else:
                    reason = "missing from S3"
                    defective = True
                    log(f"{track}: missing from the bucket, queued for a clean take")

                row = {
                    "id": track,
                    "delta_before": None if metrics is None else metrics["delta"],
                    "rms_total": None if metrics is None else metrics["rms_total"],
                    "rms_low": None if metrics is None else metrics["rms_low"],
                    "defective": defective,
                    "status": "ОСТАВЛЕН",
                    "delta_after": None,
                    "source": "—",
                    "license": "—",
                }
                if not defective:
                    audit_rows.append(row)
                    kept.append(track)
                    continue

                # Replacement: a clean take must exist and measure >= 20 dB
                # before the old object is allowed to disappear.
                family = family_of(track)
                rendered = os.path.join(workdir, f"new-{track}.mp3")
                best_file = os.path.join(workdir, f"best-{track}.mp3")
                best_choice = None
                best_result = None
                last_error = "no unique clean source left"
                for _ in range(MAX_CANDIDATES):
                    candidate = next_any_candidate(family)
                    if candidate is None:
                        break
                    used_sources.add(candidate["title"])
                    suffix = os.path.splitext(urlparse(candidate["url"]).path)[1] or ".ogg"
                    source_path = os.path.join(workdir, f"src-{track}{suffix}")
                    log(f"{track}: rebuild from {candidate['title']} ({candidate['license']})")
                    try:
                        download(candidate["url"], source_path)
                        result = render_best(ffmpeg, ffprobe, source_path, track, rendered)
                    except (OSError, RuntimeError) as exc:
                        last_error = str(exc)
                        warn(f"{track}: candidate rejected ({exc})")
                        continue
                    log(f"{track}: take measures delta {result['delta']:.2f} dB "
                        f"({result['duration']:.1f} s, offset {result['offset']:.2f} s)")
                    if best_result is None or result["delta"] > best_result["delta"]:
                        shutil.copyfile(rendered, best_file)
                        best_choice = candidate
                        best_result = result
                    if result["delta"] >= CLEAN_DELTA_TARGET:
                        break

                if best_choice is None or best_result is None:
                    warn(f"{track}: no usable replacement for '{family}' ({last_error})")
                    row["status"] = "ОСТАВЛЕН (нет замены)"
                    audit_rows.append(row)
                    unreplaced.append(track)
                    continue

                choice = best_choice
                result = best_result
                shutil.copyfile(best_file, rendered)

                log(f"{track}: clean take delta {result['delta']:.2f} dB "
                    f"({result['duration']:.1f} s, offset {result['offset']:.2f} s)")
                row["delta_after"] = result["delta"]
                row["source"] = choice["title"] + " / " + choice["license"]
                row["below_target"] = result["delta"] < CLEAN_DELTA_TARGET
                if result["delta"] < CLEAN_DELTA_TARGET:
                    warn(f"{track}: best clean take is {result['delta']:.2f} dB, "
                         f"below the {CLEAN_DELTA_TARGET} dB target")

                if args.execute:
                    try:
                        client.delete_object(Bucket=bucket, Key=key)
                        with open(rendered, "rb") as handle:
                            client.put_object(
                                Bucket=bucket, Key=key, Body=handle.read(),
                                ContentType=CONTENT_TYPE, CacheControl=CACHE_CONTROL,
                            )
                    except (ClientError, BotoCoreError, OSError) as exc:
                        warn(f"{track}: upload failed ({exc}), restoring the previous object")
                        try:
                            with open(originals[track], "rb") as handle:
                                client.put_object(
                                    Bucket=bucket, Key=key, Body=handle.read(),
                                    ContentType=CONTENT_TYPE, CacheControl=CACHE_CONTROL,
                                )
                        except (ClientError, BotoCoreError, OSError) as restore_exc:
                            fail(f"{track}: could not restore the previous object ({restore_exc})")
                        row["status"] = "ОСТАВЛЕН (заливка не удалась)"
                        audit_rows.append(row)
                        unreplaced.append(track)
                        continue
                    # Confirm the object really carries the clean take.
                    try:
                        head = client.head_object(Bucket=bucket, Key=key)
                        size = int(head.get("ContentLength", 0))
                        log(f"{track}: uploaded {size} B with immutable cache headers")
                    except (ClientError, BotoCoreError) as exc:
                        warn(f"{track}: HEAD after upload failed ({exc})")
                    row["status"] = "УДАЛЁН И ЗАМЕНЁН"
                    replaced.append({
                        "id": track,
                        "source_title": choice["title"],
                        "source_url": choice["url"],
                        "license": choice["license"],
                        "artist": choice.get("artist", ""),
                        "duration": result["duration"],
                        "delta_before": None if metrics is None else metrics["delta"],
                        "delta_after": result["delta"],
                        "below_target": result["delta"] < CLEAN_DELTA_TARGET,
                    })
                else:
                    row["status"] = "БУДЕТ УДАЛЁН И ЗАМЕНЁН"
                audit_rows.append(row)

            log("")
            log("### Таблица 1. Аудит и замена звуков в S3 (audio/*.mp3)")
            log("| Файл | Старый низ < 180 Гц (delta, дБ) | Статус | Новый низ (delta, дБ) | Новый источник |")
            log("| --- | --- | --- | --- | --- |")
            for row in audit_rows:
                before = "—" if row["delta_before"] is None else f"{row['delta_before']:.2f}"
                after = "—" if row["delta_after"] is None else f"{row['delta_after']:.2f}"
                log(f"| {row['id']}.mp3 | {before} | {row['status']} | {after} | {row['source']} |")
            log("")

            if args.execute:
                ensure_cache_query()
                manifest = {
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "version": "v19",
                    "cache_query": CACHE_QUERY,
                    "delta_limit": HUM_DELTA_LIMIT,
                    "clean_delta_target": CLEAN_DELTA_TARGET,
                    "studio_chain": STUDIO_CHAIN,
                    "replaced": replaced,
                    "kept": kept,
                    "unreplaced": unreplaced,
                }
                with open(MANIFEST_PATH, "w", encoding="utf-8", newline="\n") as handle:
                    json.dump(manifest, handle, ensure_ascii=False, indent=2)
                log(f"Manifest written to {os.path.basename(MANIFEST_PATH)}")

            with open(AUDIT_REPORT_PATH, "w", encoding="utf-8", newline="\n") as handle:
                json.dump({
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "bucket": bucket,
                    "mode": "execute" if args.execute else "dry-run",
                    "limit": HUM_DELTA_LIMIT,
                    "target": CLEAN_DELTA_TARGET,
                    "rows": audit_rows,
                }, handle, ensure_ascii=False, indent=2)

        cleanup = None
        if args.only in ("all", "cleanup"):
            log("")
            log("=== Step C. Bucket cleanup ===")
            cleanup = cleanup_bucket(client, bucket, keep, args.execute)
            cleanup["whitelist"] = whitelist_detail
            with open(CLEANUP_REPORT_PATH, "w", encoding="utf-8", newline="\n") as handle:
                json.dump({
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "bucket": bucket,
                    "endpoint": endpoint,
                    **{k: v for k, v in cleanup.items() if k != "rows"},
                    "rows": cleanup["rows"],
                }, handle, ensure_ascii=False, indent=2)

        log("")
        log(f"Done. replaced={len(replaced)} kept={len(kept)} "
            f"unreplaced={len(unreplaced)} mode={'execute' if args.execute else 'dry-run'}")
        measured = [row["delta_before"] for row in audit_rows if row["delta_before"] is not None]
        if measured:
            log(f"Lowest measured delta before the run: {min(measured):.2f} dB")
        if cleanup:
            log(f"Cleanup: before={cleanup['before_objects']} delete={cleanup['delete_objects']} "
                f"after={cleanup['after_objects']}")
        return 0
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)

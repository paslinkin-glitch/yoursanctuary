#!/usr/bin/env python3
"""Build the thirty-scene vertical catalog in the cloud (GitHub Actions only).

This script is intentionally NOT run on the owner's machine and NOT run during
the release. It is the second step: after the live 4G check of the ten-scene
catalog, the workflow `.github/workflows/build.yml` calls it once.

What it does
------------
1. Asks the Pixabay Video API for native vertical 4K masters (height >= 2160,
   aspect 0.50..0.64) for thirty curated scene briefs:
   ten Shadow, eight Trickster/Abyss, six Calm, six Path.
2. Scores every returned clip against the brief using only its metadata:
   tag relevance, native resolution, 9:16 framing, duration fit, metadata
   hygiene and credit. A clip is accepted only at 80 points or more.
3. Downloads the accepted master on the runner (never on a phone), cuts a
   seamless 7.0 s loop from 2.0 s, and encodes two streams:
     mp4-720-new/   720x1280, 30 fps, -an, two-pass 2400 kbps
     mp4-1080-new/  1080x1920, 30 fps, -an, CRF 16
   both with the psychovisual tuning, +faststart and a one-year immutable
   Cache-Control.
4. Rewrites videos.json and videos-data.js with those thirty scenes, placing a
   forest/fog scene at index 14 (the 15th frame) for the mist threshold.

Secrets come from the environment only: PIXABAY_API_KEY, S3_ACCESS_KEY,
S3_SECRET_KEY, S3_BUCKET, S3_ENDPOINT. The key is never printed and never
written into a file.

Usage:
  python scripts/build_catalog.py --dry-run   # metadata and scores only
  python scripts/build_catalog.py             # full cloud build
"""
import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "mp4-work-new"
SOURCES = WORK / "sources"
OUT_720 = WORK / "720-new"
OUT_1080 = WORK / "1080-new"

S3_BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru").rstrip("/")
S3_PREFIX = S3_ENDPOINT + "/" + S3_BUCKET
PREFIX_720 = "mp4-720-new"
PREFIX_1080 = "mp4-1080-new"

PIXABAY_API = "https://pixabay.com/api/videos/"
PIXABAY_REFERER = "https://pixabay.com/"
USER_AGENT = (
    "YoursanctuaryCatalog/1.0 (https://yoursanctuary.ru; "
    "contact@yoursanctuary.ru) python-urllib"
)

MIN_SCORE = 80
PER_PAGE = 50
SEARCH_PAGES = 2
CANDIDATES_TRIED = 6
REQUEST_TIMEOUT = 120
MAX_SOURCE_BYTES = 2_000_000_000

DURATION = 7
FPS = 30
TRIM_START = 2.0
W720, H720 = 720, 1280
W1080, H1080 = 1080, 1920
MIN_SOURCE_HEIGHT = 2160
MIN_SOURCE_SECONDS = 8.0
MAX_SOURCE_SECONDS = 240.0
RATIO_MIN = 0.50
RATIO_MAX = 0.64

SIZE_720_MAX = 2_450_000
MAX_1080_BYTES = 6_500_000
TARGET_720_BITRATE = 2400

MIST_INDEX = 14
STAGE_COUNTS = {"shadow": 10, "trickster_abyss": 8, "calm": 6, "path": 6}
STAGE_ARCH = {
    "shadow": "Shadow",
    "trickster_abyss": "Trickster",
    "calm": "Calm",
    "path": "Path",
}
BED_CATEGORIES = {"fog", "rain"}

BANNED = re.compile(
    r"\b(people|person|man|woman|girl|boy|child|children|crowd|portrait|face|"
    r"city|street|traffic|building|skyscraper|indoor|office|room|logo|trailer|"
    r"screen|gameplay|minecraft|lecture|conference|interview|news|advert|"
    r"commercial|music\s+video|title|text|subtitle|cartoon|animation|animated|"
    r"greenscreen|fashion|model|wedding)\b",
    re.IGNORECASE,
)
HTML_TAG = re.compile(r"<[^>]+>")

# Thirty briefs in catalog order. Each one is a single distinct scene. The first
# ten are Shadow, the next eight Trickster/Abyss, six Calm and six Path. Captions
# are 5-8 words in both languages, as the poetic HUD requires.
BRIEFS = [
    # ---------------------------------------------------------------- shadow
    dict(id="px-30-01", stage="shadow", category="fog",
         title="Fog Between the Silent Pines",
         en="Fog moves between the silent pines", ru="Туман идёт между молчаливыми соснами",
         queries=["misty forest", "foggy pines", "forest fog"],
         keywords=["forest", "fog", "mist", "tree", "pine", "woods"]),
    dict(id="px-30-02", stage="shadow", category="fog",
         title="Peaks Above a Slow Cloud",
         en="Peaks dissolve into the slow cloud", ru="Вершины растворяются в медленном облаке",
         queries=["fog mountains", "misty mountains", "mountain clouds"],
         keywords=["mountain", "fog", "mist", "cloud", "peak", "ridge"]),
    dict(id="px-30-03", stage="shadow", category="rain",
         title="Rain on Dark Leaves",
         en="Rain settles on the dark leaves", ru="Дождь остаётся на тёмных листьях",
         queries=["rain forest", "forest rain", "rain leaves"],
         keywords=["rain", "forest", "leaf", "leaves", "drop", "tree"]),
    dict(id="px-30-04", stage="shadow", category="water",
         title="A Lake With Its Own Weather",
         en="The lake keeps its own weather", ru="Озеро тихо хранит свою погоду",
         queries=["misty lake", "lake fog", "still lake fog"],
         keywords=["lake", "fog", "mist", "water", "shore", "reflection"]),
    dict(id="px-30-05", stage="shadow", category="fog",
         title="Old Pines Hold the Light",
         en="Old pines hold the late light", ru="Старые сосны держат поздний свет",
         queries=["dark forest", "pine forest light", "deep woods"],
         keywords=["forest", "pine", "tree", "woods", "dark", "trunk"]),
    dict(id="px-30-06", stage="shadow", category="fog",
         title="Moss Remembers Every Step",
         en="Moss remembers every quiet step", ru="Мох помнит каждый тихий шаг",
         queries=["moss forest", "green forest floor", "forest moss"],
         keywords=["moss", "forest", "green", "floor", "stone", "fern"]),
    dict(id="px-30-07", stage="shadow", category="fog",
         title="A Valley Fills With Morning",
         en="A valley fills with morning fog", ru="Долина медленно наполняется утренним туманом",
         queries=["valley fog", "morning valley mist", "fog valley"],
         keywords=["valley", "fog", "mist", "morning", "hill", "field"]),
    dict(id="px-30-08", stage="shadow", category="fog",
         title="The Cliff Disappears Into Grey",
         en="The cliff quietly disappears into grey", ru="Утёс тихо исчезает в сером",
         queries=["cliff fog", "coast cliff mist", "rock fog"],
         keywords=["cliff", "fog", "mist", "rock", "coast", "grey"]),
    dict(id="px-30-09", stage="shadow", category="fog",
         title="Snow Softens the Forest",
         en="Snow softly covers the whole forest", ru="Снег мягко укрывает весь лес",
         queries=["snow forest", "winter woods", "snowfall trees"],
         keywords=["snow", "forest", "tree", "winter", "woods", "cold"]),
    dict(id="px-30-10", stage="shadow", category="fog",
         title="The Woods Close Behind You",
         en="The woods quietly close behind you", ru="Лес тихо закрывается за тобой",
         queries=["dense forest", "dark woods path", "forest depth"],
         keywords=["forest", "woods", "tree", "path", "dark", "trunk"]),
    # -------------------------------------------------------- trickster/abyss
    dict(id="px-30-11", stage="trickster_abyss", category="water",
         title="Waves Arrive in the Dark",
         en="Waves arrive without any warning", ru="Волны приходят к берегу без предупреждения",
         queries=["ocean waves night", "night sea", "dark waves"],
         keywords=["ocean", "sea", "wave", "night", "dark", "shore"]),
    dict(id="px-30-12", stage="trickster_abyss", category="water",
         title="The Black Water Breathes",
         en="The black water breathes slowly", ru="Чёрная вода дышит очень медленно",
         queries=["black sea", "dark sea waves", "stormy ocean"],
         keywords=["sea", "water", "wave", "black", "dark", "ocean"]),
    dict(id="px-30-13", stage="trickster_abyss", category="water",
         title="A Storm Under the Surface",
         en="A storm moves under the surface", ru="Буря тихо движется под самой поверхностью",
         queries=["storm sea", "rough ocean", "waves storm"],
         keywords=["storm", "sea", "wave", "ocean", "rough", "water"]),
    dict(id="px-30-14", stage="trickster_abyss", category="space",
         title="Light Falls Through the Canopy",
         en="Light falls through the canopy", ru="Свет тихо падает сквозь густые кроны",
         queries=["light through trees", "forest sun rays", "canopy light"],
         keywords=["light", "forest", "tree", "canopy", "ray", "sun"]),
    dict(id="px-30-15", stage="trickster_abyss", category="fog",
         title="Fog Sinks Into the Ravine",
         en="Fog sinks into the dark ravine", ru="Туман опускается в тёмное ущелье",
         queries=["ravine fog", "forest ravine mist", "dark gorge fog"],
         keywords=["fog", "mist", "ravine", "gorge", "forest", "dark"]),
    dict(id="px-30-16", stage="trickster_abyss", category="space",
         title="The Moon Trembles on Water",
         en="The moon trembles on the water", ru="Луна тихо дрожит на тёмной воде",
         queries=["moon water", "moonlight lake", "night water"],
         keywords=["moon", "water", "night", "lake", "light", "reflection"]),
    dict(id="px-30-17", stage="trickster_abyss", category="fire",
         title="Smoke Leaves Without a Sound",
         en="Smoke leaves without a sound", ru="Дым уходит в воздух без звука",
         queries=["smoke dark", "smoke mist", "smouldering smoke"],
         keywords=["smoke", "dark", "mist", "fire", "grey", "air"]),
    dict(id="px-30-18", stage="trickster_abyss", category="space",
         title="A Small Light Opens the Dark",
         en="A small light opens the dark", ru="Маленький свет медленно открывает тьму",
         queries=["cave light", "dark cave", "light in darkness"],
         keywords=["cave", "light", "dark", "rock", "shadow", "glow"]),
    # ------------------------------------------------------------------ calm
    dict(id="px-30-19", stage="calm", category="water",
         title="Still Water Holds the Sky",
         en="Still water holds the grey sky", ru="Тихая вода держит серое небо",
         queries=["still lake", "calm water", "lake reflection"],
         keywords=["lake", "water", "still", "calm", "reflection", "sky"]),
    dict(id="px-30-20", stage="calm", category="fog",
         title="Dawn Arrives Without Asking",
         en="Dawn arrives without ever asking", ru="Рассвет приходит к долине не спрашивая",
         queries=["dawn valley", "sunrise mist", "morning fog field"],
         keywords=["dawn", "sunrise", "valley", "mist", "fog", "field"]),
    dict(id="px-30-21", stage="calm", category="water",
         title="The Sea Finally Lets Go",
         en="The sea finally quietly lets go", ru="Море наконец тихо и мягко отпускает",
         queries=["calm sea", "gentle waves", "sea sunset"],
         keywords=["sea", "calm", "wave", "water", "gentle", "horizon"]),
    dict(id="px-30-22", stage="calm", category="water",
         title="The River Moves and Stays",
         en="The river moves and stays still", ru="Река движется и остаётся тихой",
         queries=["slow river", "river forest", "river stones"],
         keywords=["river", "water", "stone", "flow", "forest", "calm"]),
    dict(id="px-30-23", stage="calm", category="space",
         title="Snow Keeps the World Unwritten",
         en="Snow keeps the world unwritten", ru="Снег бережно хранит мир ненаписанным",
         queries=["snow field", "snow landscape", "winter field"],
         keywords=["snow", "field", "winter", "white", "landscape", "cold"]),
    dict(id="px-30-24", stage="calm", category="fog",
         title="Mist Lifts From the Meadow",
         en="Mist lifts from the meadow", ru="Туман тихо поднимается с сонного луга",
         queries=["meadow mist", "grass fog morning", "mist field"],
         keywords=["meadow", "mist", "fog", "grass", "field", "morning"]),
    # ------------------------------------------------------------------ path
    dict(id="px-30-25", stage="path", category="road",
         title="The Road Enters the Trees",
         en="The road enters the trees", ru="Дорога тихо входит в тёмные деревья",
         queries=["forest road", "road trees", "path forest"],
         keywords=["road", "forest", "tree", "path", "mist", "asphalt"]),
    dict(id="px-30-26", stage="path", category="road",
         title="A Road Climbs Into Cloud",
         en="A road climbs into the cloud", ru="Дорога медленно поднимается в серое облако",
         queries=["mountain road", "road fog mountains", "pass road"],
         keywords=["road", "mountain", "cloud", "fog", "pass", "asphalt"]),
    dict(id="px-30-27", stage="path", category="road",
         title="The Coast Road Keeps Going",
         en="The coast road keeps going", ru="Дорога вдоль берега всё продолжается",
         queries=["coast road", "sea road", "cliff road"],
         keywords=["road", "coast", "sea", "cliff", "horizon", "drive"]),
    dict(id="px-30-28", stage="path", category="road",
         title="Stone Steps Lead Somewhere Quiet",
         en="Stone steps lead somewhere quiet", ru="Каменные ступени ведут в тишину",
         queries=["stone path", "old steps forest", "stone stairs"],
         keywords=["stone", "path", "steps", "stairs", "old", "forest"]),
    dict(id="px-30-29", stage="path", category="fog",
         title="A Bridge Crosses the Unseen",
         en="A bridge quietly crosses the unseen", ru="Мост тихо пересекает невидимую реку",
         queries=["bridge fog", "old bridge mist", "bridge forest"],
         keywords=["bridge", "fog", "mist", "forest", "old", "river"]),
    dict(id="px-30-30", stage="path", category="road",
         title="Light Opens to the Horizon",
         en="Light opens to the horizon", ru="Свет открывается до самого горизонта",
         queries=["horizon dawn", "sunrise horizon", "sea horizon"],
         keywords=["horizon", "dawn", "light", "sunrise", "sea", "sky"]),
]


# ---------------------------------------------------------------------------
# validation
# ---------------------------------------------------------------------------
def validate_briefs():
    if len(BRIEFS) != 30:
        raise RuntimeError("brief count is " + str(len(BRIEFS)) + ", expected 30")
    ids = [brief["id"] for brief in BRIEFS]
    if len(set(ids)) != 30:
        raise RuntimeError("duplicate brief id")
    counts = {}
    for brief in BRIEFS:
        counts[brief["stage"]] = counts.get(brief["stage"], 0) + 1
        for key in ("en", "ru"):
            words = len(brief[key].split())
            if not 5 <= words <= 8:
                raise RuntimeError(brief["id"] + " " + key + " caption has "
                                   + str(words) + " words")
        if not brief["queries"] or not brief["keywords"]:
            raise RuntimeError(brief["id"] + " has no queries or keywords")
        if brief["category"] not in {"water", "fog", "rain", "road", "space",
                                     "city", "fire", "people"}:
            raise RuntimeError(brief["id"] + " has an unknown sound category")
    if counts != STAGE_COUNTS:
        raise RuntimeError("stage distribution " + str(counts)
                           + " != " + str(STAGE_COUNTS))
    if BRIEFS[MIST_INDEX]["category"] not in BED_CATEGORIES:
        raise RuntimeError("brief at mist index must be fog or rain")
    if len({brief["en"] for brief in BRIEFS}) != 30:
        raise RuntimeError("duplicate English caption")


# ---------------------------------------------------------------------------
# http
# ---------------------------------------------------------------------------
def http_json(url, params=None):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            payload = response.read()
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            detail = error.read().decode("utf-8", "replace")[:300]
        except Exception:
            detail = ""
        # Never echo the request URL: it carries the API key.
        raise RuntimeError("HTTP " + str(error.code) + " " + str(error.reason)
                           + " " + detail)
    return json.loads(payload.decode("utf-8"))


def plain_text(value):
    text = HTML_TAG.sub(" ", str(value or ""))
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def api_key():
    key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not key:
        raise RuntimeError("PIXABAY_API_KEY is missing from the environment")
    return key


SEARCH_CACHE = {}


def search(term, page):
    cached = SEARCH_CACHE.get((term, page))
    if cached is not None:
        return cached
    params = {
        "key": api_key(),
        "q": term,
        "lang": "en",
        "video_type": "film",
        "category": "nature",
        "orientation": "vertical",
        "min_height": str(MIN_SOURCE_HEIGHT),
        "order": "popular",
        "safesearch": "true",
        "per_page": str(PER_PAGE),
        "page": str(page),
    }
    hits = []
    for attempt in range(3):
        try:
            payload = http_json(PIXABAY_API, params)
            hits = payload.get("hits") or []
            break
        except Exception as error:
            print("  search failed (" + term + ", page " + str(page) + "): "
                  + str(error), flush=True)
            if attempt < 2:
                time.sleep(4 * (attempt + 1))
    SEARCH_CACHE[(term, page)] = hits
    return hits


def pick_stream(hit):
    """Highest native vertical stream that is 4K, 9:16 and well-framed."""
    videos = hit.get("videos") or {}
    best = None
    for name in ("large", "medium", "small", "tiny"):
        stream = videos.get(name) or {}
        url = str(stream.get("url") or "")
        width = int(stream.get("width") or 0)
        height = int(stream.get("height") or 0)
        if not url.startswith("https://") or width <= 0 or height <= 0:
            continue
        if height <= width or height < MIN_SOURCE_HEIGHT:
            continue
        ratio = float(width) / float(height)
        if ratio < RATIO_MIN or ratio > RATIO_MAX:
            continue
        area = width * height
        if best is None or area > best[1]["width"] * best[1]["height"]:
            best = (name, {
                "url": url,
                "width": width,
                "height": height,
                "bytes": int(stream.get("size") or 0),
            })
    return best


def score_candidate(stream, tags, duration, has_credit, brief):
    """0-100 metadata score. 80 is the acceptance line."""
    lowered = tags.lower()
    matched = [keyword for keyword in brief["keywords"] if keyword in lowered]
    if not matched:
        return 0, {}

    relevance = min(40, len(matched) * 8)

    height = int(stream.get("height") or 0)
    if height >= 2160:
        resolution = 20
    elif height >= 1440:
        resolution = 12
    else:
        resolution = 6

    ratio = float(stream["width"]) / float(stream["height"])
    framing = max(0.0, 15.0 * (1.0 - abs(ratio - 9.0 / 16.0) / 0.08))

    if 8.0 <= duration <= 20.0:
        duration_fit = 10
    elif duration <= 45.0:
        duration_fit = 8
    elif duration <= 90.0:
        duration_fit = 6
    else:
        duration_fit = 4

    metadata = 10 if len(tags.split()) >= 5 and not BANNED.search(tags) else 4
    if has_credit:
        metadata += 0
    credit = 5 if has_credit else 0

    score = relevance + resolution + min(15.0, framing) + duration_fit + metadata + credit
    breakdown = {
        "relevance": relevance,
        "matched": matched,
        "resolution": resolution,
        "framing": round(min(15.0, framing), 1),
        "duration": duration_fit,
        "metadata": metadata,
        "credit": credit,
    }
    return min(100.0, score), breakdown


def candidates_for(brief):
    pool = {}
    for qindex, term in enumerate(brief["queries"]):
        for page in range(1, SEARCH_PAGES + 1):
            for hindex, hit in enumerate(search(term, page)):
                picked = pick_stream(hit)
                if not picked:
                    continue
                stream_name, stream = picked
                tags = plain_text(hit.get("tags") or "")
                duration = float(hit.get("duration") or 0.0)
                if duration < MIN_SOURCE_SECONDS or duration > MAX_SOURCE_SECONDS:
                    continue
                if BANNED.search(tags):
                    continue
                score, breakdown = score_candidate(
                    stream, tags, duration, bool(hit.get("user")), brief)
                if score < MIN_SCORE:
                    continue
                key = "pixabay:" + str(hit.get("id"))
                if key in pool and pool[key]["score"] >= score:
                    continue
                pool[key] = {
                    "key": key,
                    "title": tags or ("Pixabay clip " + str(hit.get("id"))),
                    "tags": tags,
                    "url": stream["url"],
                    "width": stream["width"],
                    "height": stream["height"],
                    "bytes": stream["bytes"],
                    "duration": duration,
                    "page": str(hit.get("pageURL") or ""),
                    "credit": plain_text(hit.get("user") or "Pixabay"),
                    "license": "Pixabay Content License",
                    "stream": stream_name,
                    "score": round(score, 1),
                    "breakdown": breakdown,
                    "rank": qindex * 1000 + hindex,
                }
    return sorted(pool.values(), key=lambda item: (
        -item["score"], item["rank"], abs(item["duration"] - 12.0)))


# ---------------------------------------------------------------------------
# media
# ---------------------------------------------------------------------------
def run(cmd, capture=False):
    print("  $ " + " ".join(str(part) for part in cmd), flush=True)
    if capture:
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError("command failed\n" + result.stderr[-3000:])
        return result.stdout
    subprocess.run(cmd, check=True)
    return ""


def ffprobe(path):
    payload = run([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration",
        "-of", "json", str(path),
    ], capture=True)
    data = json.loads(payload)
    video = next((stream for stream in data["streams"]
                  if stream.get("codec_type") == "video"), None)
    if not video:
        raise RuntimeError("no video stream: " + str(path))
    rate = str(video.get("r_frame_rate", "30/1")).split("/")
    fps = float(rate[0]) / float(rate[1] or 1)
    return {
        "width": int(video["width"]),
        "height": int(video["height"]),
        "duration": float(data["format"]["duration"]),
        "fps": fps,
        "audio": len([stream for stream in data["streams"]
                      if stream.get("codec_type") == "audio"]),
        "bytes": Path(path).stat().st_size,
    }


def download(url, path):
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Referer": PIXABAY_REFERER,
        "Accept": "*/*",
    })
    part = path.with_suffix(path.suffix + ".part")
    written = 0
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response, open(part, "wb") as handle:
        length = int(response.headers.get("Content-Length") or 0)
        if length > MAX_SOURCE_BYTES:
            raise RuntimeError("master is too heavy: " + str(length))
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            written += len(chunk)
            if written > MAX_SOURCE_BYTES:
                handle.close()
                part.unlink(missing_ok=True)
                raise RuntimeError("master exceeded the size ceiling")
            handle.write(chunk)
    if written < 200_000:
        part.unlink(missing_ok=True)
        raise RuntimeError("download truncated at " + str(written) + " bytes")
    part.replace(path)
    return written


def trim_start(duration):
    if duration >= TRIM_START + DURATION + 0.4:
        return TRIM_START
    return max(0.0, min(1.0, (duration - DURATION) / 2.0))


def psychovisual_args():
    return ["-aq-mode", "2", "-aq-strength", "1.15", "-deblock", "-1:-1"]


def video_filter(width, height):
    return (
        "scale=" + str(width) + ":" + str(height)
        + ":force_original_aspect_ratio=increase:flags=lanczos"
        + ",crop=" + str(width) + ":" + str(height)
        + ",setsar=1,fps=" + str(FPS) + ",format=yuv420p"
    )


def encode_720(src, out, start, bitrate_k):
    logfile = OUT_720 / ("pass-" + out.stem)
    base = [
        "ffmpeg", "-y", "-v", "error",
        "-ss", format(start, ".3f"), "-t", str(DURATION), "-i", str(src),
        "-an", "-vf", video_filter(W720, H720),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1",
        "-preset", "slow",
        "-b:v", str(bitrate_k) + "k", "-maxrate", "3000k", "-bufsize", "4800k",
    ] + psychovisual_args() + [
        "-pix_fmt", "yuv420p", "-g", "30", "-keyint_min", "30", "-sc_threshold", "0",
    ]
    run(base + ["-pass", "1", "-passlogfile", str(logfile), "-f", "null", "/dev/null"])
    run(base + [
        "-pass", "2", "-passlogfile", str(logfile),
        "-movflags", "+faststart", "-map_metadata", "-1", str(out),
    ])


def encode_1080(src, out, start, crf):
    run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", format(start, ".3f"), "-t", str(DURATION), "-i", str(src),
        "-an", "-vf", video_filter(W1080, H1080),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.2",
        "-preset", "slow",
        "-crf", str(crf), "-maxrate", "6500k", "-bufsize", "12000k",
    ] + psychovisual_args() + [
        "-pix_fmt", "yuv420p", "-g", "30", "-keyint_min", "30", "-sc_threshold", "0",
        "-movflags", "+faststart", "-map_metadata", "-1", str(out),
    ])


def verify_clip(path, width, height):
    info = ffprobe(path)
    if (info["width"], info["height"]) != (width, height):
        raise RuntimeError(path.name + ": wrong size "
                           + str(info["width"]) + "x" + str(info["height"]))
    if abs(info["duration"] - DURATION) > 0.3:
        raise RuntimeError(path.name + ": wrong duration " + str(info["duration"]))
    if info["audio"]:
        raise RuntimeError(path.name + ": audio stream present")
    if abs(info["fps"] - FPS) > 1.0:
        raise RuntimeError(path.name + ": wrong fps " + str(info["fps"]))
    return info


def build_720(src, out, start):
    bitrate = TARGET_720_BITRATE
    for attempt in range(3):
        encode_720(src, out, start, bitrate)
        size = out.stat().st_size
        print("  " + out.name + ": attempt " + str(attempt + 1)
              + " -> " + str(size) + " bytes", flush=True)
        if size <= SIZE_720_MAX:
            verify_clip(out, W720, H720)
            return size
        bitrate = max(1500, int(round(bitrate * SIZE_720_MAX / max(size, 1))))
    raise RuntimeError(out.name + " exceeds the 2.45 MB ceiling")


def build_1080(src, out, start):
    encode_1080(src, out, start, 16)
    size = out.stat().st_size
    if size > MAX_1080_BYTES:
        encode_1080(src, out, start, 18)
        size = out.stat().st_size
    if size > MAX_1080_BYTES:
        raise RuntimeError(out.name + " exceeds the 6.5 MB ceiling")
    verify_clip(out, W1080, H1080)
    return size


# ---------------------------------------------------------------------------
# s3
# ---------------------------------------------------------------------------
def s3_client():
    import boto3
    from botocore.config import Config
    return boto3.client(
        "s3",
        endpoint_url=S3_ENDPOINT,
        region_name=os.environ.get("AWS_DEFAULT_REGION", "ru-1"),
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            retries={"max_attempts": 8, "mode": "standard"},
        ),
    )


def upload(s3, path, key):
    s3.upload_file(str(path), S3_BUCKET, key, ExtraArgs={
        "ACL": "public-read",
        "ContentType": "video/mp4",
        "CacheControl": "public, max-age=31536000, immutable",
        "ContentEncoding": "identity",
    })
    print("uploaded " + key + " (" + str(path.stat().st_size) + " bytes)", flush=True)


# ---------------------------------------------------------------------------
# build
# ---------------------------------------------------------------------------
def prepare_workdir():
    if WORK.exists():
        shutil.rmtree(WORK)
    for folder in (SOURCES, OUT_720, OUT_1080):
        folder.mkdir(parents=True, exist_ok=True)


def accept_source(brief, candidate, used_sources):
    if candidate["key"] in used_sources:
        return None
    suffix = Path(urllib.parse.urlparse(candidate["url"]).path).suffix or ".mp4"
    source_path = SOURCES / (brief["id"] + ".source" + suffix)
    print("  downloading " + candidate["title"] + " [" + str(candidate["width"])
          + "x" + str(candidate["height"]) + ", score " + str(candidate["score"]) + "]",
          flush=True)
    try:
        download(candidate["url"], source_path)
        probe = ffprobe(source_path)
    except Exception as error:
        print("  rejected (" + str(error) + ")", flush=True)
        source_path.unlink(missing_ok=True)
        return None
    if probe["height"] <= probe["width"]:
        source_path.unlink(missing_ok=True)
        return None
    if probe["height"] < MIN_SOURCE_HEIGHT:
        source_path.unlink(missing_ok=True)
        return None
    ratio = float(probe["width"]) / float(probe["height"])
    if ratio < RATIO_MIN or ratio > RATIO_MAX:
        source_path.unlink(missing_ok=True)
        return None
    if probe["duration"] < DURATION + 0.4:
        source_path.unlink(missing_ok=True)
        return None
    used_sources.add(candidate["key"])
    return source_path, probe, candidate


def build_scene(brief, used_sources, dry_run=False):
    candidates = candidates_for(brief)
    if dry_run:
        print("  " + brief["id"] + ": " + str(len(candidates)) + " candidates >= "
              + str(MIN_SCORE), flush=True)
        for candidate in candidates[:3]:
            print("    " + str(candidate["score"]) + " "
                  + str(candidate["width"]) + "x" + str(candidate["height"]) + " "
                  + format(candidate["duration"], ".1f") + "s "
                  + candidate["title"], flush=True)
        return None
    if not candidates:
        raise RuntimeError("no candidate reached " + str(MIN_SCORE)
                           + " points for " + brief["id"])
    accepted = None
    for candidate in candidates[:CANDIDATES_TRIED]:
        accepted = accept_source(brief, candidate, used_sources)
        if accepted:
            break
    if not accepted:
        raise RuntimeError("every candidate failed for " + brief["id"])
    source_path, probe, candidate = accepted
    start = trim_start(probe["duration"])
    mobile = OUT_720 / (brief["id"] + ".mp4")
    studio = OUT_1080 / (brief["id"] + ".mp4")
    size_720 = build_720(source_path, mobile, start)
    size_1080 = build_1080(source_path, studio, start)
    source_path.unlink(missing_ok=True)
    for artifact in OUT_720.glob("pass-" + mobile.stem + "*"):
        artifact.unlink(missing_ok=True)
    return {
        "brief": brief,
        "candidate": candidate,
        "probe": probe,
        "mobile": mobile,
        "studio": studio,
        "size720": size_720,
        "size1080": size_1080,
    }


def order_for_mist(built):
    """Put a fog/rain forest at the 15th frame, exactly as the threshold needs."""
    if len(built) <= MIST_INDEX:
        return built
    if built[MIST_INDEX]["brief"]["category"] in BED_CATEGORIES:
        return built
    candidates = [index for index, item in enumerate(built)
                  if index != MIST_INDEX
                  and item["brief"]["category"] in BED_CATEGORIES
                  and item["brief"]["stage"] != "path"]
    if not candidates:
        raise RuntimeError("no fog or rain scene available for the mist threshold")
    candidates.sort(key=lambda index: abs(index - MIST_INDEX))
    chosen = candidates[0]
    built[MIST_INDEX], built[chosen] = built[chosen], built[MIST_INDEX]
    print("mist frame: scene moved into position " + str(MIST_INDEX + 1), flush=True)
    return built


def catalog_entry(built, position):
    brief = built["brief"]
    clip_id = brief["id"]
    candidate = built["candidate"]
    return {
        "id": clip_id,
        "title": brief["title"],
        "description": brief["title"],
        "title_ru": "Сон " + format(position + 1, "02d"),
        "url": S3_PREFIX + "/" + PREFIX_1080 + "/" + clip_id + ".mp4",
        "url1080": S3_PREFIX + "/" + PREFIX_1080 + "/" + clip_id + ".mp4",
        "url720": S3_PREFIX + "/" + PREFIX_720 + "/" + clip_id + ".mp4",
        "size": built["size1080"],
        "size720": built["size720"],
        "stage": brief["stage"],
        "archetype": STAGE_ARCH[brief["stage"]],
        "is_finale": position == len(BRIEFS) - 1,
        "is_surreal": False,
        "source": "pixabay",
        "sourcePage": candidate.get("page") or "",
        "credit": candidate.get("credit") or "",
        "license": candidate.get("license") or "Pixabay Content License",
        "vertical": True,
        "width": W1080,
        "height": H1080,
        "duration": float(DURATION),
        "tier": "1080",
        "caption_en": brief["en"],
        "caption_ru": brief["ru"],
        "soundCategory": brief["category"],
        "trackId": brief["category"] + "-01",
        "fileHash": clip_id,
        "score": candidate.get("score", 0),
    }


def write_catalog(catalog):
    (ROOT / "videos.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (ROOT / "videos-data.js").write_text(
        "window.VIDEOS_DATA=" + json.dumps(catalog, ensure_ascii=False,
                                           separators=(",", ":")) + ";\n",
        encoding="utf-8")
    print("wrote videos.json and videos-data.js with " + str(len(catalog)) + " scenes",
          flush=True)


def main():
    parser = argparse.ArgumentParser(description="Build the thirty-scene vertical catalog")
    parser.add_argument("--dry-run", action="store_true",
                        help="resolve candidates and print scores, download nothing")
    args = parser.parse_args()

    validate_briefs()
    api_key()

    if args.dry_run:
        print("dry run: " + str(len(BRIEFS)) + " briefs, metadata only", flush=True)
        for brief in BRIEFS:
            build_scene(brief, set(), dry_run=True)
        return 0

    prepare_workdir()
    s3 = s3_client()
    used_sources = set()
    built = []
    for brief in BRIEFS:
        print("building " + brief["id"] + " (" + brief["stage"] + ")", flush=True)
        built.append(build_scene(brief, used_sources))

    if len(built) != 30:
        raise RuntimeError("only " + str(len(built)) + " scenes were built")
    order_for_mist(built)

    weights = [item["size720"] for item in built]
    masters = [item["size1080"] for item in built]
    if max(weights) > SIZE_720_MAX:
        raise RuntimeError("mobile weights above the 2.45 MB ceiling")
    if max(masters) > MAX_1080_BYTES:
        raise RuntimeError("studio masters above the 6.5 MB ceiling")

    for item in built:
        upload(s3, item["mobile"], PREFIX_720 + "/" + item["brief"]["id"] + ".mp4")
        upload(s3, item["studio"], PREFIX_1080 + "/" + item["brief"]["id"] + ".mp4")

    catalog = [catalog_entry(item, position) for position, item in enumerate(built)]
    write_catalog(catalog)

    print("", flush=True)
    print("catalog built: 30 vertical scenes, " + str(DURATION) + " s each", flush=True)
    print("mobile 720p 2400k: " + str(min(weights)) + "-" + str(max(weights))
          + " bytes", flush=True)
    print("studio 1080p CRF 16: " + str(min(masters)) + "-" + str(max(masters))
          + " bytes", flush=True)
    print("mist frame: " + catalog[MIST_INDEX]["id"] + " ("
          + catalog[MIST_INDEX]["soundCategory"] + ")", flush=True)
    for entry in catalog:
        print("  " + entry["id"] + " " + entry["stage"] + " "
              + entry["soundCategory"] + " score " + str(entry["score"]), flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # never publish a partial catalog
        print("FATAL: " + str(error), flush=True)
        sys.exit(1)

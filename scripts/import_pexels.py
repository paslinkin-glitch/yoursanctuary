#!/usr/bin/env python3
"""Cloud-only importer for the owner's thirty selected Pexels scenes.

The workflow `.github/workflows/build.yml` runs this on `ubuntu-latest`.
Nothing is downloaded or encoded on the owner's machine: a non-Linux host
refuses to run unless `--validate-only` is passed.

Pipeline
--------
1. Read the owner's ordered list (01 -> 30) with its stage, sound category and
   poetic captions.
2. Resolve a direct mp4 for every Pexels id without an API key: the public
   video page (JSON-LD and embedded markup), then the public download
   endpoint.
3. Download the master on the runner, verify it with ffprobe, cut a 7.0 s loop
   (2.0 -> 9.0 s when the master is long enough, otherwise 0.0 -> 7.0 s) and
   cover-crop it to vertical 9:16.
4. Encode the two canonical renditions and upload them to the isolated
   `mp4-720-pexels/` and `mp4-1080-pexels/` prefixes.
5. Rewrite `videos-pexels.json` and `videos-pexels.js` in the owner's exact
   order.

Secrets come from the environment only: S3_ACCESS_KEY, S3_SECRET_KEY,
S3_BUCKET, S3_ENDPOINT. They are never printed.

Usage:
  python scripts/import_pexels.py --validate-only   # offline definition check
  python scripts/import_pexels.py --dry-run         # resolve sources only
  python scripts/import_pexels.py                   # full cloud import
"""
from __future__ import annotations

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
WORK = ROOT / "mp4-work-pexels"
SOURCES = WORK / "sources"
OUT_720 = WORK / "720-pexels"
OUT_1080 = WORK / "1080-pexels"

S3_BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru").rstrip("/")
S3_PREFIX = S3_ENDPOINT + "/" + S3_BUCKET
PREFIX_720 = "mp4-720-pexels"
PREFIX_1080 = "mp4-1080-pexels"
STORY_PREFIX_720 = "mp4-720-story14"
STORY_PREFIX_1080 = "mp4-1080-story14"

PAGE_URL = "https://www.pexels.com/video/{vid}/"
DOWNLOAD_URL = "https://www.pexels.com/download/video/{vid}/"

W720, H720 = 720, 1280
W1080, H1080 = 1080, 1920
DURATION = 7.0
START_LONG = 2.0
FPS = 30
TARGET_720_BITRATE = 2400
MAX_SOURCE_BYTES = 2_600_000_000
REQUEST_TIMEOUT = 180
PAGE_LIMIT = 6_000_000
RATE_LIMIT_SECONDS = 1.2
PAGE_BLOCKED = [False]

STAGE_ARCH = {
    "shadow": "Shadow",
    "trickster_abyss": "Trickster",
    "calm": "Calm",
    "path": "Path",
}
VALID_STAGES = set(STAGE_ARCH)
VALID_SOUNDS = {"fog", "rain", "water", "road", "space", "shadow", "city", "fire", "people"}

USER_AGENTS = [
    ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
     "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"),
    ("Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0"),
    ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
     "(KHTML, like Gecko) Version/17.5 Safari/605.1.15"),
]

# The owner's list. Order is the contract: 01 -> 30, never resorted or shuffled.
VIDEOS = [
    {
        "order": 1, "vid": "28716851",
        "title": "Misty forest with lush greenery",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Green mist holds the sleeping forest",
        "caption_ru": "Зелёный туман хранит спящий лес",
    },
    {
        "order": 2, "vid": "38839630",
        "title": "Eerie misty landscape with fog and trees",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Fog erases the edges of trees",
        "caption_ru": "Туман стирает края молчаливых деревьев",
    },
    {
        "order": 3, "vid": "30682768",
        "title": "Raindrops on pine branches in tranquil forest",
        "stage": "shadow", "sound": "rain",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Rain whispers along the ancient pine branches",
        "caption_ru": "Дождь шепчет по древним сосновым ветвям",
    },
    {
        "order": 4, "vid": "28462206",
        "title": "A foggy forest with trees and fog",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The forest breathes slowly under white fog",
        "caption_ru": "Лес медленно дышит под белым туманом",
    },
    {
        "order": 5, "vid": "5873218",
        "title": "A rocky river in a forest",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "A river finds its way through stones",
        "caption_ru": "Река находит дорогу между камнями",
    },
    {
        "order": 6, "vid": "27692774",
        "title": "Power of nature",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": True, "is_finale": False,
        "caption_en": "Something older than the storm awakens",
        "caption_ru": "Что-то древнее просыпается вместе с бурей",
    },
    {
        "order": 7, "vid": "36805605",
        "title": "Misty forest with sunlight filtering through trees",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Light slips through the misty branches",
        "caption_ru": "Свет проскальзывает сквозь туманные ветви",
    },
    {
        "order": 8, "vid": "8859850",
        "title": "Vertical video of a waterfalls",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The waterfall falls without a single pause",
        "caption_ru": "Водопад падает без единой паузы",
    },
    {
        "order": 9, "vid": "28992162",
        "title": "Dynamic ocean waves at sea",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Waves rise and forget their anger",
        "caption_ru": "Волны поднимаются и забывают свой гнев",
    },
    {
        "order": 10, "vid": "38952301",
        "title": "Serene lake at sunrise in tranquil forest",
        "stage": "calm", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The lake holds the first warm light",
        "caption_ru": "Озеро держит первый тёплый свет",
    },
    {
        "order": 11, "vid": "40323728",
        "title": "Serene misty forest view through leaves",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Mist watches us between green leaves",
        "caption_ru": "Туман смотрит на нас сквозь листья",
    },
    {
        "order": 12, "vid": "28903256",
        "title": "Breathtaking misty forest at sunrise",
        "stage": "calm", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Morning fog turns the forest into gold",
        "caption_ru": "Утренний туман превращает лес в золото",
    },
    {
        "order": 13, "vid": "31862745",
        "title": "Autumn forest pathway in tranquil woodland",
        "stage": "path", "sound": "road",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Autumn leaves mark a quiet path",
        "caption_ru": "Осенние листья отмечают тихую тропу",
    },
    {
        "order": 14, "vid": "17701266",
        "title": "The sun is setting over a river and a mountain",
        "stage": "path", "sound": "space",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The sun sinks into the slow river",
        "caption_ru": "Солнце опускается в медленную реку",
    },
    {
        "order": 15, "vid": "36687354",
        "title": "Serene foggy forest path in autumn woods",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Fog keeps the old path secret",
        "caption_ru": "Туман хранит тайну старой тропы",
    },
    {
        "order": 16, "vid": "32039323",
        "title": "Aerial drone footage of misty forest landscape",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The forest becomes an ocean of fog",
        "caption_ru": "Лес становится океаном из тумана",
    },
    {
        "order": 17, "vid": "35319003",
        "title": "Peaceful misty forest in morning light",
        "stage": "calm", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Morning light finds the quiet trees",
        "caption_ru": "Утренний свет находит тихие деревья",
    },
    {
        "order": 18, "vid": "16546157",
        "title": "Waterfall in green forest",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Green water falls into soft silence",
        "caption_ru": "Зелёная вода падает в мягкую тишину",
    },
    {
        "order": 19, "vid": "16193169",
        "title": "The beach is covered in rocks and pebbles",
        "stage": "calm", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Stones hold the memory of waves",
        "caption_ru": "Камни хранят память о волнах",
    },
    {
        "order": 20, "vid": "34461995",
        "title": "Serene autumn forest pathway",
        "stage": "path", "sound": "road",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The autumn path leads nowhere gently",
        "caption_ru": "Осенняя тропа мягко ведёт в никуда",
    },
    {
        "order": 21, "vid": "20545943",
        "title": "Niagara",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": True, "is_finale": False,
        "caption_en": "The great water speaks without words",
        "caption_ru": "Великая вода говорит без слов",
    },
    {
        "order": 22, "vid": "40384693",
        "title": "Aerial view of ocean waves crashing on rocks",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "White waves break against dark stone",
        "caption_ru": "Белые волны разбиваются о тёмный камень",
    },
    {
        "order": 23, "vid": "32995163",
        "title": "Aerial view of serene ocean and beach coastline",
        "stage": "calm", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The shoreline breathes beneath a pale sky",
        "caption_ru": "Берег дышит под бледным небом",
    },
    {
        "order": 24, "vid": "32282066",
        "title": "Dynamic aerial view of ocean waves crashing on rocks",
        "stage": "trickster_abyss", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The sea keeps returning to the rocks",
        "caption_ru": "Море снова и снова возвращается к скалам",
    },
    {
        "order": 25, "vid": "32043628",
        "title": "Breathtaking mountain lake scenic view",
        "stage": "calm", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "A mountain lake mirrors the fog",
        "caption_ru": "Горное озеро тихо отражает белый туман",
    },
    {
        "order": 26, "vid": "40346192",
        "title": "Serene ocean waves along rocky coastline",
        "stage": "calm", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Waves settle along the ancient coastline",
        "caption_ru": "Волны стихают вдоль древней береговой линии",
    },
    {
        "order": 27, "vid": "30830800",
        "title": "Serene ocean sunset with tranquil waves",
        "stage": "path", "sound": "water",
        "is_surreal": False, "is_finale": False,
        "caption_en": "The sea turns gold before night",
        "caption_ru": "Море становится золотым перед ночью",
    },
    {
        "order": 28, "vid": "26974682",
        "title": "A person walking on a trail in the mountains",
        "stage": "path", "sound": "road",
        "is_surreal": False, "is_finale": False,
        "caption_en": "One traveller walks the high trail",
        "caption_ru": "Один путник идёт по высокой тропе",
    },
    {
        "order": 29, "vid": "27977624",
        "title": "A foggy forest with trees and fog",
        "stage": "shadow", "sound": "fog",
        "is_surreal": False, "is_finale": False,
        "caption_en": "Fog closes the forest like a door",
        "caption_ru": "Туман закрывает лес, словно дверь",
    },
    {
        "order": 30, "vid": "38391515",
        "title": "Seagulls soaring over serene ocean waters",
        "stage": "path", "sound": "water",
        "is_surreal": False, "is_finale": True,
        "caption_en": "Seagulls carry the sky toward home",
        "caption_ru": "Чайки уносят небо к дому",
    },
]

# YS-STORY-19: the eight new Pexels shots of the nineteen-scene storyboard.
# Routes 01-04 open the forest, routes 15-18 close on the coast. The other
# eleven shots reuse the existing catalogue objects and are not touched here.
STORY_VIDEOS = [
    {
        "route": 1, "order": 1, "vid": "17360918",
        "title": "Forest seen from a dark cave",
        "stage": "shadow", "sound": "fog",
        "caption_en": "The forest waits beyond the dark cave",
        "caption_ru": "Лес ждёт за тёмной пещерой",
    },
    {
        "route": 2, "order": 2, "vid": "5473790",
        "title": "A trail between a boulder and a leaning trunk",
        "stage": "shadow", "sound": "road",
        "caption_en": "A trail slips between stone and trunk",
        "caption_ru": "Тропа скользит между камнем и стволом",
    },
    {
        "route": 3, "order": 3, "vid": "31808047",
        "title": "Forest trail",
        "stage": "shadow", "sound": "road",
        "caption_en": "The forest path narrows into silence",
        "caption_ru": "Лесная тропа сужается в тишину",
    },
    {
        "route": 4, "order": 4, "vid": "11514997",
        "title": "Dark trail with fog ahead",
        "stage": "shadow", "sound": "fog",
        "caption_en": "Fog waits at the end of the path",
        "caption_ru": "Туман ждёт в конце тропы",
    },
    {
        "route": 15, "order": 5, "vid": "8303295",
        "title": "Caucasus valley",
        "stage": "path", "sound": "space",
        "caption_en": "The Caucasus valley breathes under clouds",
        "caption_ru": "Долина Кавказа дышит под облаками",
    },
    {
        "route": 16, "order": 6, "vid": "40531225",
        "title": "Coastal cliffs under a cloudy sky",
        "stage": "path", "sound": "water",
        "caption_en": "Coastal cliffs hold the cloudy sky",
        "caption_ru": "Береговые скалы держат облачное небо",
    },
    {
        "route": 17, "order": 7, "vid": "16072994",
        "title": "Storm beach from the air",
        "stage": "path", "sound": "water",
        "caption_en": "The storm beach opens from above",
        "caption_ru": "Штормовой пляж открывается с высоты",
    },
    {
        "route": 18, "order": 8, "vid": "20363746",
        "title": "A powerful wave",
        "stage": "path", "sound": "water",
        "caption_en": "A powerful wave gathers and breaks",
        "caption_ru": "Мощная волна собирается и разбивается",
    },
]


MP4_RE = re.compile(r"https?://videos\.pexels\.com/video-files/[^\s\"'<>\\]+?\.mp4", re.I)
OG_VIDEO_RE = re.compile(
    r"<meta[^>]+(?:property|name)=[\"'](?:og:video(?::secure_url)?|twitter:player:stream)[\"']"
    r"[^>]*content=[\"']([^\"']+)[\"']",
    re.I,
)
OG_VIDEO_RE_REVERSED = re.compile(
    r"<meta[^>]+content=[\"']([^\"']+)[\"'][^>]*(?:property|name)="
    r"[\"'](?:og:video(?::secure_url)?|twitter:player:stream)[\"']",
    re.I,
)
DIMS_RE = re.compile(r"(?:^|[-_/])(\d{3,4})[_x](\d{3,4})(?:[_x](\d{1,3})fps)?", re.I)

LAST_REQUEST = [0.0]


# ---------------------------------------------------------------------------
# definitions
# ---------------------------------------------------------------------------
def word_count(value):
    return len([part for part in re.split(r"\s+", str(value or "").strip()) if part])


def clip_id(item):
    return "px-" + format(item["order"], "02d") + "-" + item["vid"]


def validate_definitions():
    if len(VIDEOS) != 30:
        raise RuntimeError("the owner's list must contain exactly 30 videos")
    orders = [item["order"] for item in VIDEOS]
    if orders != list(range(1, 31)):
        raise RuntimeError("the owner's order must stay 01 -> 30, got " + str(orders))
    vids = [item["vid"] for item in VIDEOS]
    if len(set(vids)) != 30:
        raise RuntimeError("duplicate Pexels id in the owner's list")
    finales = 0
    surreals = 0
    for item in VIDEOS:
        if item["stage"] not in VALID_STAGES:
            raise RuntimeError(item["vid"] + ": unknown stage " + str(item["stage"]))
        if item["sound"] not in VALID_SOUNDS:
            raise RuntimeError(item["vid"] + ": unknown sound " + str(item["sound"]))
        for key in ("caption_en", "caption_ru"):
            count = word_count(item[key])
            if count < 5 or count > 8:
                raise RuntimeError(
                    item["vid"] + ": " + key + " must be 5-8 words, got "
                    + str(count) + " (" + str(item[key]) + ")"
                )
        if item.get("is_finale"):
            finales += 1
        if item.get("is_surreal"):
            surreals += 1
    if finales != 1:
        raise RuntimeError("exactly one finale scene is expected, got " + str(finales))
    if surreals != 2:
        raise RuntimeError("exactly two surreal scenes are expected, got " + str(surreals))
    if not str(VIDEOS[14]["vid"]) == "36687354":
        raise RuntimeError("the 15th scene must stay the foggy forest 36687354")
    print("definitions ok: 30 ordered scenes, captions 5-8 words, "
          "mist frame 15 = " + VIDEOS[14]["vid"], flush=True)


def validate_story_definitions():
    if len(STORY_VIDEOS) != 8:
        raise RuntimeError("the storyboard list must contain exactly 8 new videos")
    routes = [item["route"] for item in STORY_VIDEOS]
    if routes != [1, 2, 3, 4, 15, 16, 17, 18]:
        raise RuntimeError("the storyboard routes must stay 01-04 and 15-18, got "
                           + str(routes))
    vids = [item["vid"] for item in STORY_VIDEOS]
    if len(set(vids)) != 8:
        raise RuntimeError("duplicate Pexels id in the storyboard list")
    for item in STORY_VIDEOS:
        if item["sound"] not in VALID_SOUNDS:
            raise RuntimeError(item["vid"] + ": unknown sound " + str(item["sound"]))
        for key in ("caption_en", "caption_ru"):
            count = word_count(item[key])
            if count < 5 or count > 8:
                raise RuntimeError(
                    item["vid"] + ": " + key + " must be 5-8 words, got "
                    + str(count) + " (" + str(item[key]) + ")"
                )
    print("storyboard definitions ok: 8 new Pexels scenes for routes 01-04 and 15-18",
          flush=True)


# ---------------------------------------------------------------------------
# http
# ---------------------------------------------------------------------------
def throttle():
    wait = RATE_LIMIT_SECONDS - (time.monotonic() - LAST_REQUEST[0])
    if wait > 0:
        time.sleep(wait)
    LAST_REQUEST[0] = time.monotonic()


def headers_for(kind):
    headers = {
        "User-Agent": USER_AGENTS[0],
        "Accept-Language": "en-US,en;q=0.9",
        "Accept": "*/*",
        "Referer": "https://www.pexels.com/",
        "Cache-Control": "no-cache",
    }
    if kind == "page":
        headers["Accept"] = (
            "text/html,application/xhtml+xml,application/xml;q=0.9,"
            "image/avif,image/webp,*/*;q=0.8"
        )
        headers["Upgrade-Insecure-Requests"] = "1"
    else:
        headers["Accept"] = "video/mp4,video/*;q=0.9,*/*;q=0.8"
    return headers


def with_retries(label, fn, attempts=3, base=4.0):
    last = None
    for attempt in range(attempts):
        try:
            return fn(attempt)
        except Exception as error:  # noqa: BLE001 - surfaced below with context
            last = error
            if attempt + 1 < attempts:
                pause = base * (2 ** attempt)
                print("  retry " + str(attempt + 1) + "/" + str(attempts - 1)
                      + " for " + label + " in " + str(int(pause)) + "s: "
                      + str(error)[:220], flush=True)
                time.sleep(pause)
    raise RuntimeError(label + " failed: " + str(last))


def http_get(url, limit, kind):
    def attempt(index):
        throttle()
        headers = headers_for(kind)
        headers["User-Agent"] = USER_AGENTS[index % len(USER_AGENTS)]
        request = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
                body = response.read(limit + 1)
                if len(body) > limit:
                    body = body[:limit]
                return {
                    "final_url": response.geturl(),
                    "status": int(getattr(response, "status", 200) or 200),
                    "content_type": response.headers.get("Content-Type") or "",
                    "body": body,
                }
        except urllib.error.HTTPError as error:
            return {
                "final_url": url,
                "status": int(error.code),
                "content_type": error.headers.get("Content-Type") or "",
                "body": error.read(limit) if error.fp else b"",
            }

    return with_retries("GET " + url, attempt)


def fetch_page(vid):
    if PAGE_BLOCKED[0]:
        return "", 403
    result = http_get(PAGE_URL.format(vid=vid), PAGE_LIMIT, "page")
    print("  page " + vid + ": HTTP " + str(result["status"])
          + ", " + str(len(result["body"])) + " bytes", flush=True)
    if result["status"] in (401, 403, 429):
        PAGE_BLOCKED[0] = True
    if result["status"] != 200 or not result["body"]:
        return "", result["status"]
    text = result["body"].decode("utf-8", "ignore")
    if "pexels" not in text.lower() and "<html" not in text.lower():
        return "", result["status"]
    return text, result["status"]


# ---------------------------------------------------------------------------
# source resolution
# ---------------------------------------------------------------------------
def normalize_markup(text):
    text = html.unescape(text)
    return (text.replace("\\/", "/")
                .replace("\\u0026", "&")
                .replace("\\u002F", "/")
                .replace("\\u003D", "=")
                .replace("\\u003d", "="))


def infer_dims(url):
    name = urllib.parse.urlparse(url).path.rsplit("/", 1)[-1]
    match = DIMS_RE.search(name)
    if not match:
        return 0, 0, 0
    width = int(match.group(1))
    height = int(match.group(2))
    fps = int(match.group(3) or 0)
    return width, height, fps


def walk_json(node):
    yield node
    if isinstance(node, dict):
        for value in node.values():
            yield from walk_json(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk_json(value)


def add_candidate(found, url, width=0, height=0, fps=0):
    url = html.unescape(str(url or "")).strip().rstrip("),;")
    if not url or ".mp4" not in url.lower():
        return
    if not url.lower().startswith("http"):
        return
    key = url.split("?", 1)[0]
    guessed_w, guessed_h, guessed_fps = infer_dims(url)
    width = int(width or 0) or guessed_w
    height = int(height or 0) or guessed_h
    fps = int(fps or 0) or guessed_fps
    existing = found.get(key)
    if existing is None or (width * height) > (existing["width"] * existing["height"]):
        found[key] = {
            "url": url,
            "width": width,
            "height": height,
            "fps": fps,
        }


def parse_candidates(text):
    normalized = normalize_markup(text)
    found = {}
    credit = "Pexels"

    for match in re.finditer(
        r"<script[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>",
        normalized,
        re.S | re.I,
    ):
        payload = match.group(1).strip()
        try:
            data = json.loads(payload)
        except Exception:
            continue
        for node in walk_json(data):
            if not isinstance(node, dict):
                continue
            for key in ("contentUrl", "contentURL", "url"):
                value = node.get(key)
                if isinstance(value, str):
                    add_candidate(found, value, node.get("width"), node.get("height"))
                elif isinstance(value, list):
                    for item in value:
                        add_candidate(found, item, node.get("width"), node.get("height"))
            author = node.get("author")
            if isinstance(author, dict) and author.get("name"):
                credit = str(author["name"]).strip() or credit
            elif isinstance(author, str) and author.strip():
                credit = author.strip()

    for match in MP4_RE.finditer(normalized):
        add_candidate(found, match.group(0))
    for regex in (OG_VIDEO_RE, OG_VIDEO_RE_REVERSED):
        for match in regex.finditer(normalized):
            add_candidate(found, match.group(1))

    def rank(item):
        width = item["width"]
        height = item["height"]
        if width and height:
            usable_width = min(width, height * 9.0 / 16.0)
            return (1, round(usable_width, 2), height, item["fps"])
        return (0, 0.0, 0, 0)

    ranked = sorted(found.values(), key=rank, reverse=True)
    return ranked, credit


def download_endpoints(vid):
    base = DOWNLOAD_URL.format(vid=vid)
    return [
        base,
        base + "?fps=30&h=1080&w=1920",
        "https://www.pexels.com/video/" + vid + "/download/",
    ]


def resolve_sources(vid):
    page_url = PAGE_URL.format(vid=vid)
    candidates = []
    credit = "Pexels"
    try:
        text, status = fetch_page(vid)
        if text:
            parsed, parsed_credit = parse_candidates(text)
            if parsed_credit:
                credit = parsed_credit
            candidates.extend(parsed)
            print("  page " + vid + ": " + str(len(parsed))
                  + " mp4 candidates, credit " + credit, flush=True)
        else:
            print("  page " + vid + ": HTTP " + str(status)
                  + ", falling back to the download endpoint", flush=True)
    except Exception as error:  # noqa: BLE001 - the endpoint fallback follows
        print("  page " + vid + " failed: " + str(error)[:300], flush=True)

    seen = {candidate["url"].split("?", 1)[0] for candidate in candidates}
    for url in download_endpoints(vid):
        if url in seen:
            continue
        seen.add(url)
        candidates.append({"url": url, "width": 0, "height": 0, "fps": 0})

    return {"candidates": candidates, "credit": credit, "page_url": page_url}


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
        "-show_entries",
        "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration,size",
        "-of", "json", str(path),
    ], capture=True)
    data = json.loads(payload)
    video = next((stream for stream in data.get("streams", [])
                  if stream.get("codec_type") == "video"), None)
    if not video:
        raise RuntimeError("no video stream: " + str(path))
    rate = str(video.get("r_frame_rate", "0/1")).split("/")
    try:
        fps = float(rate[0]) / float(rate[1] or 1)
    except Exception:
        fps = 0.0
    try:
        duration = float((data.get("format") or {}).get("duration") or 0.0)
    except Exception:
        duration = 0.0
    return {
        "width": int(video.get("width") or 0),
        "height": int(video.get("height") or 0),
        "duration": duration,
        "fps": fps,
        "codec": str(video.get("codec_name") or ""),
        "audio": len([stream for stream in data.get("streams", [])
                      if stream.get("codec_type") == "audio"]),
        "bytes": Path(path).stat().st_size,
    }


def stream_download(url, path):
    part = path.with_suffix(path.suffix + ".part")
    part.unlink(missing_ok=True)
    throttle()
    request = urllib.request.Request(url, headers=headers_for("video"))
    written = 0
    mark = 0
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            content_type = (response.headers.get("Content-Type") or "").lower()
            if "text/html" in content_type or "application/json" in content_type:
                raise RuntimeError("not a video response: " + content_type)
            length = int(response.headers.get("Content-Length") or 0)
            if length > MAX_SOURCE_BYTES:
                raise RuntimeError("master is too heavy: " + str(length))
            with open(part, "wb") as handle:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > MAX_SOURCE_BYTES:
                        raise RuntimeError("master exceeded the size ceiling")
                    handle.write(chunk)
                    if written - mark >= 256 * 1024 * 1024:
                        mark = written
                        print("  ... " + format(written / 1_000_000.0, ".0f")
                              + " MB", flush=True)
    except Exception:
        part.unlink(missing_ok=True)
        raise
    if written < 300_000:
        part.unlink(missing_ok=True)
        raise RuntimeError("download too small: " + str(written) + " bytes")
    with open(part, "rb") as handle:
        head = handle.read(64)
    if b"ftyp" not in head:
        part.unlink(missing_ok=True)
        raise RuntimeError("download is not an mp4 container")
    part.replace(path)
    return written


def loop_plan(duration):
    if duration >= 9.0:
        return START_LONG, False
    if duration >= DURATION - 0.05:
        return 0.0, False
    print("  warning: master is " + format(duration, ".2f")
          + " s, repeating it to fill the 7.0 s loop", flush=True)
    return 0.0, True


def cover_chain(width, height, target_w, target_h):
    parts = []
    ratio = float(width) / float(height)
    target_ratio = 9.0 / 16.0
    if abs(ratio - target_ratio) > 0.004:
        if ratio > target_ratio:
            parts.append("crop=ih*9/16:ih")
        else:
            parts.append("crop=iw:iw*16/9")
    parts.extend([
        "scale=" + str(target_w) + ":" + str(target_h)
        + ":force_original_aspect_ratio=increase:flags=lanczos",
        "crop=" + str(target_w) + ":" + str(target_h),
        "setsar=1",
        "fps=" + str(FPS),
        "format=yuv420p",
    ])
    return ",".join(parts)


def psychovisual_args():
    return ["-aq-mode", "2", "-aq-strength", "1.15", "-deblock", "-1:-1"]


def source_input(src, start, loop):
    args = []
    if loop:
        args.extend(["-stream_loop", "-1"])
    else:
        args.extend(["-ss", format(start, ".3f")])
    args.extend(["-t", format(DURATION, ".3f"), "-i", str(src)])
    return args


def encode_720(src, out, start, width, height, loop=False):
    logfile = OUT_720 / ("pass-" + out.stem)
    maxrate = max(3000, int(TARGET_720_BITRATE * 1.25))
    bufsize = max(4800, int(maxrate * 1.6))
    base = [
        "ffmpeg", "-y", "-v", "error",
    ] + source_input(src, start, loop) + [
        "-an", "-vf", cover_chain(width, height, W720, H720),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1",
        "-preset", "medium",
        "-b:v", str(TARGET_720_BITRATE) + "k",
        "-maxrate", str(maxrate) + "k", "-bufsize", str(bufsize) + "k",
    ] + psychovisual_args() + [
        "-pix_fmt", "yuv420p", "-g", str(FPS), "-keyint_min", str(FPS),
        "-sc_threshold", "0",
    ]
    run(base + ["-pass", "1", "-passlogfile", str(logfile), "-f", "null", "/dev/null"])
    run(base + [
        "-pass", "2", "-passlogfile", str(logfile),
        "-movflags", "+faststart", "-map_metadata", "-1", str(out),
    ])


def encode_1080(src, out, start, width, height, loop=False):
    run([
        "ffmpeg", "-y", "-v", "error",
    ] + source_input(src, start, loop) + [
        "-an", "-vf", cover_chain(width, height, W1080, H1080),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.2",
        "-preset", "medium",
        "-crf", "16", "-maxrate", "6500k", "-bufsize", "12000k",
    ] + psychovisual_args() + [
        "-pix_fmt", "yuv420p", "-g", str(FPS), "-keyint_min", str(FPS),
        "-sc_threshold", "0",
        "-movflags", "+faststart", "-map_metadata", "-1", str(out),
    ])


def verify_output(path, target_w, target_h):
    probe = ffprobe(path)
    if probe["width"] != target_w or probe["height"] != target_h:
        raise RuntimeError("wrong size " + str(probe["width"]) + "x"
                           + str(probe["height"]) + " in " + str(path))
    if probe["audio"] != 0:
        raise RuntimeError("audio stream leaked into " + str(path))
    if probe["duration"] < DURATION - 0.15 or probe["duration"] > DURATION + 0.25:
        raise RuntimeError("wrong duration " + format(probe["duration"], ".3f")
                           + " s in " + str(path))
    if probe["fps"] < FPS - 0.5 or probe["fps"] > FPS + 0.5:
        raise RuntimeError("wrong fps " + format(probe["fps"], ".2f")
                           + " in " + str(path))
    return probe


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
    print("  uploaded " + key + " (" + str(path.stat().st_size) + " bytes)", flush=True)


# ---------------------------------------------------------------------------
# build
# ---------------------------------------------------------------------------
def prepare_workdir():
    if WORK.exists():
        shutil.rmtree(WORK)
    for folder in (SOURCES, OUT_720, OUT_1080):
        folder.mkdir(parents=True, exist_ok=True)


def fetch_source(item, ident=None):
    info = resolve_sources(item["vid"])
    errors = []
    target = SOURCES / ((ident or clip_id(item)) + ".source.mp4")
    for index, candidate in enumerate(info["candidates"], start=1):
        target.unlink(missing_ok=True)
        try:
            print("  candidate " + str(index) + "/" + str(len(info["candidates"]))
                  + ": " + candidate["url"][:180], flush=True)
            written = with_retries(
                "download " + item["vid"],
                lambda _attempt: stream_download(candidate["url"], target),
                attempts=2,
                base=8.0,
            )
            probe = ffprobe(target)
            if probe["duration"] < 1.0:
                raise RuntimeError("master has no usable duration: "
                                   + format(probe["duration"], ".2f") + " s")
            print("  master ok: " + str(probe["width"]) + "x" + str(probe["height"])
                  + ", " + format(probe["duration"], ".2f") + " s, "
                  + format(written / 1_000_000.0, ".1f") + " MB", flush=True)
            return target, probe, candidate["url"], info
        except Exception as error:  # noqa: BLE001 - try the next rendition
            target.unlink(missing_ok=True)
            errors.append(str(error)[:200])
            print("  rejected: " + str(error)[:300], flush=True)
    raise RuntimeError("no usable source for " + item["vid"] + " (order "
                       + format(item["order"], "02d") + "): " + " | ".join(errors))


def catalog_entry(item, probe, used_url, info, size720, size1080):
    ident = clip_id(item)
    return {
        "id": ident,
        "order": item["order"],
        "title": item["title"],
        "description": item["title"],
        "title_ru": "Сон " + format(item["order"], "02d"),
        "url": S3_PREFIX + "/" + PREFIX_1080 + "/" + ident + ".mp4",
        "url1080": S3_PREFIX + "/" + PREFIX_1080 + "/" + ident + ".mp4",
        "url720": S3_PREFIX + "/" + PREFIX_720 + "/" + ident + ".mp4",
        "size": size1080,
        "size720": size720,
        "stage": item["stage"],
        "archetype": STAGE_ARCH[item["stage"]],
        "is_finale": bool(item.get("is_finale")),
        "is_surreal": bool(item.get("is_surreal")),
        "source": "pexels",
        "sourcePage": info.get("page_url") or PAGE_URL.format(vid=item["vid"]),
        "sourceFile": used_url.split("?", 1)[0],
        "credit": info.get("credit") or "Pexels",
        "license": "Pexels License",
        "vertical": True,
        "width": W1080,
        "height": H1080,
        "sourceWidth": int(probe["width"]),
        "sourceHeight": int(probe["height"]),
        "sourceDuration": round(float(probe["duration"]), 2),
        "duration": float(DURATION),
        "tier": "1080",
        "caption_en": item["caption_en"],
        "caption_ru": item["caption_ru"],
        "soundCategory": item["sound"],
        "fileHash": ident,
        "score": 100.0,
    }


def build_scene(item, s3):
    print("\n[" + format(item["order"], "02d") + "/30] " + item["vid"]
          + " — " + item["title"], flush=True)
    source, probe, used_url, info = fetch_source(item)
    start, loop = loop_plan(probe["duration"])
    print("  loop: " + format(start, ".2f") + " -> "
          + format(start + DURATION, ".2f") + " s"
          + (" (repeated master)" if loop else ""), flush=True)
    ident = clip_id(item)
    path720 = OUT_720 / (ident + ".mp4")
    path1080 = OUT_1080 / (ident + ".mp4")
    try:
        encode_720(source, path720, start, probe["width"], probe["height"], loop)
        verify_output(path720, W720, H720)
        print("  720p ok: " + format(path720.stat().st_size / 1_000_000.0, ".2f")
              + " MB", flush=True)
        encode_1080(source, path1080, start, probe["width"], probe["height"], loop)
        verify_output(path1080, W1080, H1080)
        print("  1080p ok: " + format(path1080.stat().st_size / 1_000_000.0, ".2f")
              + " MB", flush=True)
        key720 = PREFIX_720 + "/" + ident + ".mp4"
        key1080 = PREFIX_1080 + "/" + ident + ".mp4"
        upload(s3, path720, key720)
        upload(s3, path1080, key1080)
    finally:
        source.unlink(missing_ok=True)
    size720 = path720.stat().st_size
    size1080 = path1080.stat().st_size
    entry = catalog_entry(item, probe, used_url, info, size720, size1080)
    print("  scene " + format(item["order"], "02d") + " done", flush=True)
    return entry


def story_key(item):
    return "ys14-%02d-%s" % (item["route"], item["vid"])


def object_exists(s3, key):
    from botocore.exceptions import ClientError
    try:
        s3.head_object(Bucket=S3_BUCKET, Key=key)
        return True
    except ClientError as error:
        code = str(((error.response or {}).get("Error") or {}).get("Code") or "")
        if code in ("404", "NoSuchKey", "NotFound"):
            return False
        raise


def build_story_scene(item, s3):
    ident = story_key(item)
    key720 = STORY_PREFIX_720 + "/" + ident + ".mp4"
    key1080 = STORY_PREFIX_1080 + "/" + ident + ".mp4"
    print("\n[route " + format(item["route"], "02d") + "] " + item["vid"]
          + " — " + item["title"], flush=True)

    if object_exists(s3, key720) and object_exists(s3, key1080):
        print("  both test-version objects already exist; keeping them", flush=True)
        return {"route": item["route"], "key720": key720, "key1080": key1080,
                "skipped": True}

    source, probe, used_url, info = fetch_source(item, ident)
    start, loop = loop_plan(probe["duration"])
    print("  loop: " + format(start, ".2f") + " -> "
          + format(start + DURATION, ".2f") + " s"
          + (" (repeated master)" if loop else ""), flush=True)
    path720 = OUT_720 / (ident + ".mp4")
    path1080 = OUT_1080 / (ident + ".mp4")
    try:
        encode_720(source, path720, start, probe["width"], probe["height"], loop)
        probe720 = verify_output(path720, W720, H720)
        print("  720p ok: " + format(path720.stat().st_size / 1_000_000.0, ".2f")
              + " MB", flush=True)
        encode_1080(source, path1080, start, probe["width"], probe["height"], loop)
        probe1080 = verify_output(path1080, W1080, H1080)
        print("  1080p ok: " + format(path1080.stat().st_size / 1_000_000.0, ".2f")
              + " MB", flush=True)
    finally:
        source.unlink(missing_ok=True)

    if object_exists(s3, key720):
        print("  keep existing " + key720, flush=True)
    else:
        upload(s3, path720, key720)
    if object_exists(s3, key1080):
        print("  keep existing " + key1080, flush=True)
    else:
        upload(s3, path1080, key1080)

    return {
        "route": item["route"],
        "key720": key720,
        "key1080": key1080,
        "size720": path720.stat().st_size,
        "size1080": path1080.stat().st_size,
        "width720": probe720["width"],
        "height720": probe720["height"],
        "width1080": probe1080["width"],
        "height1080": probe1080["height"],
        "duration720": probe720["duration"],
        "duration1080": probe1080["duration"],
        "codec720": probe720["codec"],
        "codec1080": probe1080["codec"],
        "audio720": probe720["audio"],
        "audio1080": probe1080["audio"],
        "skipped": False,
    }


def story14_main():
    for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY"):
        if not os.environ.get(name):
            sys.exit("missing environment secret: " + name)
    prepare_workdir()
    client = s3_client()
    results = [build_story_scene(item, client) for item in STORY_VIDEOS]
    print("\n" + "-" * 96, flush=True)
    print(format("route", "<7") + format("Pexels id", "<12") + format("720p", ">15")
          + format("1080p", ">15") + "  key", flush=True)
    print("-" * 96, flush=True)
    for item, result in zip(STORY_VIDEOS, results):
        if result.get("skipped"):
            print(format(format(item["route"], "02d"), "<7")
                  + format(item["vid"], "<12") + format("kept", ">15")
                  + format("kept", ">15") + "  " + result["key1080"], flush=True)
            continue
        print(format(format(item["route"], "02d"), "<7")
              + format(item["vid"], "<12")
              + format(format(result["size720"] / 1_000_000.0, ".2f") + " MB", ">15")
              + format(format(result["size1080"] / 1_000_000.0, ".2f") + " MB", ">15")
              + "  " + result["key1080"], flush=True)
    print("-" * 96, flush=True)
    print("storyboard upload complete: 8 new scenes in "
          + STORY_PREFIX_720 + "/ and " + STORY_PREFIX_1080 + "/", flush=True)


def write_catalog(entries):
    if [entry["order"] for entry in entries] != list(range(1, 31)):
        raise RuntimeError("catalog is out of the owner's order; refusing to write")
    json_path = ROOT / "videos-pexels.json"
    js_path = ROOT / "videos-pexels.js"
    json_tmp = json_path.with_suffix(".json.tmp")
    js_tmp = js_path.with_suffix(".js.tmp")
    json_tmp.write_text(
        json.dumps(entries, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    js_tmp.write_text(
        "window.VIDEOS_PEXELS_DATA="
        + json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    json_tmp.replace(json_path)
    js_tmp.replace(js_path)
    print("\nwrote videos-pexels.json and videos-pexels.js with "
          + str(len(entries)) + " ordered scenes", flush=True)


def print_summary(entries):
    print("\n" + "-" * 96, flush=True)
    print(format("01-30", "<7") + format("Pexels id", "<12") + format("stage", "<18")
          + format("sound", "<8") + format("720p MB", ">9") + format("1080p MB", ">10")
          + "  S3 key", flush=True)
    print("-" * 96, flush=True)
    for entry in entries:
        print(format(format(entry["order"], "02d"), "<7")
              + format(entry["id"].split("-")[-1], "<12")
              + format(entry["stage"], "<18")
              + format(entry["soundCategory"], "<8")
              + format(entry["size720"] / 1_000_000.0, ">9.2f")
              + format(entry["size"] / 1_000_000.0, ">10.2f")
              + "  " + PREFIX_1080 + "/" + entry["id"] + ".mp4", flush=True)
    print("-" * 96, flush=True)
    print("mist threshold: frame 15 = " + entries[14]["id"]
          + " (" + entries[14]["soundCategory"] + ")", flush=True)
    print("finale: " + entries[29]["id"], flush=True)


def dry_run():
    for item in VIDEOS:
        print("\n[" + format(item["order"], "02d") + "/30] " + item["vid"]
              + " — " + item["title"], flush=True)
        info = resolve_sources(item["vid"])
        if not info["candidates"]:
            print("  NO SOURCE FOUND", flush=True)
            continue
        for index, candidate in enumerate(info["candidates"][:5], start=1):
            print("  " + str(index) + ". " + str(candidate["width"]) + "x"
                  + str(candidate["height"]) + " "
                  + (str(candidate["fps"]) + "fps " if candidate["fps"] else "")
                  + candidate["url"][:200], flush=True)


def main():
    parser = argparse.ArgumentParser(description="Cloud-only Pexels importer")
    parser.add_argument("--validate-only", action="store_true",
                        help="check the owner's list offline and exit")
    parser.add_argument("--dry-run", action="store_true",
                        help="resolve source URLs only, never download or upload")
    parser.add_argument("--story14", action="store_true",
                        help="process only the eight new storyboard shots")
    args = parser.parse_args()

    if args.story14:
        validate_story_definitions()
        if args.validate_only:
            for item in STORY_VIDEOS:
                print(format(item["route"], "02d") + "  " + item["vid"] + "  "
                      + format(word_count(item["caption_en"]), "d") + "w  "
                      + item["caption_en"] + "  |  "
                      + format(word_count(item["caption_ru"]), "d") + "w  "
                      + item["caption_ru"], flush=True)
            print("\n" + STORY_PREFIX_720 + "/" + story_key(STORY_VIDEOS[0]) + ".mp4")
            print(STORY_PREFIX_1080 + "/" + story_key(STORY_VIDEOS[0]) + ".mp4")
            return
        if os.name != "posix" or sys.platform != "linux":
            sys.exit("This importer runs only on the GitHub Actions Linux runner. "
                     "Nothing may be downloaded or encoded locally.")
        if args.dry_run:
            for item in STORY_VIDEOS:
                print("\n[route " + format(item["route"], "02d") + "] " + item["vid"]
                      + " — " + item["title"], flush=True)
                info = resolve_sources(item["vid"])
                if not info["candidates"]:
                    print("  NO SOURCE FOUND", flush=True)
                    continue
                for index, candidate in enumerate(info["candidates"][:5], start=1):
                    print("  " + str(index) + ". " + str(candidate["width"]) + "x"
                          + str(candidate["height"]) + " "
                          + (str(candidate["fps"]) + "fps " if candidate["fps"] else "")
                          + candidate["url"][:200], flush=True)
            return
        story14_main()
        return

    validate_definitions()
    if args.validate_only:
        for item in VIDEOS:
            print(format(item["order"], "02d") + "  " + item["vid"] + "  "
                  + format(word_count(item["caption_en"]), "d") + "w  "
                  + item["caption_en"] + "  |  "
                  + format(word_count(item["caption_ru"]), "d") + "w  "
                  + item["caption_ru"], flush=True)
        print("\n" + PREFIX_720 + "/" + clip_id(VIDEOS[0]) + ".mp4")
        print(PREFIX_1080 + "/" + clip_id(VIDEOS[0]) + ".mp4")
        return

    if os.name != "posix" or sys.platform != "linux":
        sys.exit("This importer runs only on the GitHub Actions Linux runner. "
                 "Nothing may be downloaded or encoded locally.")

    if args.dry_run:
        dry_run()
        return

    for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY"):
        if not os.environ.get(name):
            sys.exit("missing environment secret: " + name)

    prepare_workdir()
    client = s3_client()
    entries = []
    for item in VIDEOS:
        entries.append(build_scene(item, client))
    write_catalog(entries)
    print_summary(entries)
    print("\ncloud import complete: 30 ordered scenes in "
          + PREFIX_720 + "/ and " + PREFIX_1080 + "/", flush=True)


if __name__ == "__main__":
    main()

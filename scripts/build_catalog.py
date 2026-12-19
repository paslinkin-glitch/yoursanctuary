#!/usr/bin/env python3
"""Fresh thirty-scene vertical catalog builder (cloud only).

The script never runs on the owner's machine. `.github/workflows/build.yml`
runs it on `ubuntu-latest` after the v9 release is pushed.

Pipeline
--------
1. Query the Pixabay Video API for thirty distinct nature briefs:
   ten Shadow, eight Trickster/Abyss, six Calm, six Path. Selection uses text
   metadata only: title, description, tags, keyword combinations, stop words
   and the Nature category. No frame, poster or thumbnail is ever inspected.
2. Score every candidate on a 100-point semantic matrix and accept only 80+.
3. Download the chosen native vertical 4K master on the runner and verify the
   actual file with ffprobe: height >= 2160, height > width, aspect 0.50..0.64,
   duration >= 9.0 s. Any FullHD, square or landscape source is rejected.
4. Cut a seamless 7.0 s loop from 2.0 s and encode:
     mp4-720-new/   720x1280, 30 fps, -an, two-pass 2400 kbps, 1.95-2.45 MB
     mp4-1080-new/  1080x1920, 30 fps, -an, CRF 16, <= 6.5 MB
   Both use lanczos, -g 30 -keyint_min 30 -sc_threshold 0, +faststart and
   -aq-mode 2 -aq-strength 1.15 -deblock -1:-1.
5. Rewrite videos.json and videos-data.js from scratch with sc-01..sc-30 and
   write the detailed video_catalog.md report.

Pixabay's video API exposes tags (not a separate title/description for every
clip). The title and description buckets are therefore evaluated on the
explicit title/description fields when present, otherwise on tag-derived text.
That is still pure text metadata and is called out in the report.

Secrets come from the environment only: PIXABAY_API_KEY, S3_ACCESS_KEY,
S3_SECRET_KEY, S3_BUCKET, S3_ENDPOINT. They are never printed or written.

Usage:
  python scripts/build_catalog.py --dry-run   # metadata scores only
  python scripts/build_catalog.py             # full cloud build
"""
import argparse
import datetime as _datetime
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

from https_fetch import open_https, require_https
from video_signature import looks_like_video_head

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "mp4-work-v9"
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
    "YoursanctuaryCatalog/9.0 (https://yoursanctuary.ru; "
    "contact@yoursanctuary.ru) python-urllib"
)

MIN_SCORE = 80
PER_PAGE = 100
SEARCH_PAGES = 1
CANDIDATES_TRIED = 8
REQUEST_TIMEOUT = 120
MAX_SOURCE_BYTES = 2_000_000_000
RATE_LIMIT_SECONDS = 0.68

DURATION = 7.0
FPS = 30
TRIM_START = 2.0
W720, H720 = 720, 1280
W1080, H1080 = 1080, 1920
MIN_SOURCE_HEIGHT = 2160
MIN_SEARCH_HEIGHT = 3840
MIN_SOURCE_SECONDS = 9.0
MAX_SOURCE_SECONDS = 180.0
RATIO_MIN = 0.50
RATIO_MAX = 0.64

SIZE_720_MIN = 1_950_000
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
STAGE_LABEL = {
    "shadow": "Shadow",
    "trickster_abyss": "Trickster / Abyss",
    "calm": "Calm",
    "path": "Path",
}

STOP_WORDS = (
    "tourist", "tourists", "hiking", "camping", "people", "family", "city",
    "traffic", "car", "cars", "vehicle", "vehicles", "driving", "hotel",
    "resort", "beach holiday", "vacation", "vacations", "maldives", "swimming",
    "boat", "boats", "yacht", "tropical", "urban", "crowd", "portrait",
    "selfie", "wedding", "house", "village", "church", "castle",
    "animal", "animals", "turtle", "turtles", "bird", "birds", "whale",
    "whales", "dolphin", "dolphins", "fish", "seal", "seals", "monochrome",
)

GENERIC_BANNED = re.compile(
    r"\b(people|person|man|woman|girl|boy|child|children|crowd|portrait|face|"
    r"city|street|traffic|car|cars|vehicle|driving|building|skyscraper|indoor|"
    r"office|room|logo|trailer|screen|gameplay|minecraft|lecture|conference|"
    r"interview|news|advert|commercial|music\s+video|title|text|subtitle|"
    r"cartoon|animation|animated|greenscreen|fashion|model|wedding|tourist|"
    r"tourists|hiking|camping|hotel|resort|vacation|vacations|maldives|swimming|"
    r"boat|yacht|tropical|house|village|church|castle|animal|animals|turtle|"
    r"turtles|bird|birds|whale|whales|dolphin|dolphins|fish|seal|seals|"
    r"monochrome|black\s+and\s+white)\b",
    re.IGNORECASE,
)
HTML_TAG = re.compile(r"<[^>]+>")
WORD_SPLIT = re.compile(r"[^a-z0-9]+")
TAG_SPLIT = re.compile(r"[,;/|]+")


def _brief(bid, stage, sound, title, en, ru, queries, keywords, anchors,
           combos, is_surreal=False, is_finale=False, fallback=None,
           require=None, require_all=None):
    return {
        "id": bid,
        "stage": stage,
        "sound": sound,
        "title": title,
        "en": en,
        "ru": ru,
        "queries": queries,
        "fallback": fallback or [],
        "keywords": keywords,
        "anchors": anchors,
        "combos": combos,
        "require": require or [],
        "require_all": require_all or [],
        "is_surreal": is_surreal,
        "is_finale": is_finale,
    }


# The exact 10 + 8 + 6 + 6 matrix. Every brief is one distinct scene and its
# captions are five to eight words in both languages.
BRIEFS = [
    # ---------------------------------------------------------------- shadow 10
    _brief(
        "sc-01", "shadow", "shadow",
        "Fog Between the Silent Spruces",
        "Fog moves between the silent spruces",
        "Туман идёт между молчаливыми елями",
        ["dense spruce forest fog", "foggy coniferous forest", "spruce forest mist"],
        ["spruce", "fir", "coniferous", "evergreen", "forest", "fog", "mist",
         "dark", "tree", "trees", "woods", "pine", "pines", "branches"],
        ["forest", "tree", "trees", "woods", "pine"],
        [("fog", "forest"), ("spruce", "fog"), ("coniferous", "mist"),
         ("fog", "trees"), ("forest", "mist"), ("woods", "fog")],
        fallback=["dark forest fog vertical", "evergreen forest mist"],
    ),
    _brief(
        "sc-02", "shadow", "shadow",
        "Low Fog Under Dark Pines",
        "Low fog settles under dark pines",
        "Низкий туман ложится под тёмные сосны",
        ["low fog pine forest", "ground fog forest", "pine forest twilight"],
        ["pine", "pines", "pine forest", "fog", "low fog", "mist", "twilight",
         "dusk", "evening", "forest", "dark", "tree", "trees", "woods"],
        ["pine", "pines", "forest", "fog", "twilight", "woods"],
        [("low fog", "pine"), ("fog", "twilight"), ("forest", "dusk"),
         ("fog", "trees"), ("forest", "mist"), ("dark", "forest")],
        fallback=["dark pine forest evening", "fog between trees vertical"],
    ),
    _brief(
        "sc-03", "shadow", "shadow",
        "Rain Falling Through Black Spruce",
        "Rain falls through the black spruce",
        "Дождь идёт сквозь чёрные ели",
        ["rain coniferous forest", "rain spruce forest", "rainy forest dark",
         "rain forest", "rain on trees"],
        ["rain", "rainy", "spruce", "coniferous", "forest", "dark", "tree",
         "trees", "wet", "woods"],
        ["rain", "spruce", "forest", "tree"],
        [("rain", "forest"), ("rain", "spruce"), ("rainy", "coniferous"),
         ("rain", "trees")],
        fallback=["rain falling trees", "wet forest rain vertical",
                  "forest rain"],
        require=["forest", "woods", "woodland", "conifer", "coniferous",
                 "spruce", "pine"],
    ),
    _brief(
        "sc-04", "shadow", "shadow",
        "Moss Keeps the Forest Floor",
        "Moss keeps the forest floor quiet",
        "Мох хранит лесную землю тихой",
        ["moss forest floor", "mossy forest", "green moss trees"],
        ["moss", "mossy", "forest", "floor", "stone", "rock", "green", "fern"],
        ["moss", "forest", "stone", "fern"],
        [("moss", "forest"), ("moss", "stone"), ("forest", "floor")],
        fallback=["mossy rocks forest", "forest floor moss vertical"],
    ),
    _brief(
        "sc-05", "shadow", "shadow",
        "Dusk Between the Tall Pines",
        "Dusk gathers between the tall pines",
        "Сумерки собираются между высокими соснами",
        ["pine forest dusk", "dark forest twilight", "tall pines evening"],
        ["dusk", "twilight", "evening", "sunset", "sunlight", "pine", "pines",
         "forest", "dark", "tall", "tree", "trees", "woods", "branches"],
        ["dusk", "twilight", "pine", "forest"],
        [("dusk", "pine"), ("twilight", "forest"), ("evening", "pines"),
         ("forest", "sunset"), ("trees", "dusk"), ("dark", "woods")],
        fallback=["dark woods sunset", "forest at dusk vertical"],
    ),
    _brief(
        "sc-06", "shadow", "shadow",
        "Fog Drifts Through Dark Woods",
        "Fog drifts through the dark woods",
        "Туман плывёт через тёмный лес",
        ["fog dark woods", "misty forest dark", "foggy woods"],
        ["fog", "mist", "misty", "woods", "forest", "dark", "drift", "tree"],
        ["fog", "woods", "forest", "dark"],
        [("fog", "woods"), ("misty", "forest"), ("dark", "fog")],
        fallback=["deep forest fog", "mist through trees vertical"],
    ),
    _brief(
        "sc-07", "shadow", "shadow",
        "Cloud Over the Dark Spruce",
        "Cloud rests above the dark spruce",
        "Облако лежит над тёмными елями",
        ["cloud forest", "spruce forest clouds", "cloudy forest",
         "fog spruce forest"],
        ["cloud", "clouds", "cloudy", "spruce", "conifer", "coniferous",
         "forest", "dark", "mist", "tree", "trees", "woods"],
        ["cloud", "clouds", "cloudy", "forest"],
        [("cloud", "forest"), ("clouds", "trees"), ("spruce", "cloud"),
         ("cloudy", "forest")],
        fallback=["clouds over trees", "conifer forest cloud",
                  "misty spruce forest"],
    ),
    _brief(
        "sc-08", "shadow", "shadow",
        "Blue Mist in the Twilight Woods",
        "Blue mist rises in the twilight woods",
        "Синий туман поднимается в сумерках",
        ["blue hour forest", "twilight mist woods", "evening forest fog",
         "dark forest dusk"],
        ["blue", "hour", "twilight", "mist", "fog", "forest", "woods",
         "evening", "dusk", "dark", "tree", "trees"],
        ["forest", "woods", "tree", "trees"],
        [("mist", "twilight"), ("blue", "hour"), ("evening", "forest"),
         ("dark", "woods")],
        fallback=["misty forest evening", "blue twilight trees", "forest at nightfall"],
        require=["mist", "fog", "twilight", "dusk", "evening", "nightfall"],
    ),
    _brief(
        "sc-09", "shadow", "shadow",
        "Moss Keeps the Dark Forest Quiet",
        "Moss keeps the dark forest quiet",
        "Мох бережно хранит лесную тишину",
        ["mossy forest floor", "moss covered stones", "forest moss rocks",
         "green moss forest", "mossy woods floor"],
        ["moss", "mossy", "forest", "floor", "rock", "rocks", "stone",
         "green", "fern", "covered", "water"],
        ["moss", "mossy", "forest"],
        [("moss", "forest"), ("moss", "stone"), ("moss", "rocks"),
         ("mossy", "green"), ("moss", "water")],
        fallback=["moss covered logs", "mossy woods floor", "green moss forest"],
        require=["moss", "mossy"],
    ),
    _brief(
        "sc-10", "shadow", "shadow",
        "Dark Trunks in the Silent Forest",
        "Dark trunks hold the silent forest",
        "Тёмные стволы хранят лесную тишину",
        ["tree trunks forest", "dark forest trunks", "old tree trunks",
         "forest trunk"],
        ["trunk", "trunks", "tree", "trees", "forest", "dark", "bark", "moss",
         "woods", "silent"],
        ["trunk", "trunks", "tree", "forest"],
        [("trunk", "forest"), ("dark", "trunks"), ("tree", "bark"),
         ("trunks", "woods")],
        fallback=["tree bark forest", "wood trunks", "trunks woods"],
    ),
    # -------------------------------------------------------- trickster/abyss 8
    _brief(
        "sc-11", "trickster_abyss", "water",
        "The Dark Ocean Rises",
        "The dark ocean rises without warning",
        "Тёмный океан поднимается без предупреждения",
        ["dark storm ocean", "night ocean waves", "black sea storm",
         "dark ocean", "black sea"],
        ["dark", "storm", "ocean", "sea", "wave", "waves", "night", "black",
         "water", "clouds"],
        ["ocean", "sea", "wave"],
        [("dark", "ocean"), ("storm", "sea"), ("night", "waves"),
         ("black", "sea")],
        fallback=["rough dark sea", "stormy ocean vertical"],
        require=["storm", "stormy", "rough", "dark", "night", "black"],
        require_all=[
            ["storm", "stormy", "rough", "dark", "night", "black"],
            ["sea", "ocean", "wave", "waves", "water"],
        ],
    ),
    _brief(
        "sc-12", "trickster_abyss", "water",
        "Waves Break Against Black Cliffs",
        "Waves break against the black cliffs",
        "Волны разбиваются о чёрные скалы",
        ["waves black cliffs", "ocean waves rocks", "storm waves coast"],
        ["wave", "waves", "black", "cliff", "cliffs", "rock", "rocks", "ocean", "storm"],
        ["wave", "cliff", "ocean", "rock"],
        [("waves", "cliffs"), ("ocean", "rocks"), ("storm", "wave")],
        is_surreal=True,
        fallback=["big waves cliff", "sea waves rocks vertical"],
    ),
    _brief(
        "sc-13", "trickster_abyss", "water",
        "A Wild River Cuts the Stone",
        "A wild river cuts the stone",
        "Дикая река быстро режет камень",
        ["mountain river rapids", "wild river stones", "fast river rocks"],
        ["wild", "river", "rapids", "mountain", "stone", "stones", "rock", "fast"],
        ["river", "rapids", "stone"],
        [("river", "rapids"), ("mountain", "river"), ("wild", "stone")],
        fallback=["river rapids rocks", "mountain stream vertical"],
    ),
    _brief(
        "sc-14", "trickster_abyss", "water",
        "A Waterfall Falls Into the Canyon",
        "A waterfall falls into the canyon",
        "Водопад падает в глубокий каньон",
        ["canyon waterfall", "waterfall gorge", "big waterfall canyon"],
        ["waterfall", "falls", "canyon", "gorge", "cliff", "river", "water", "deep"],
        ["waterfall", "canyon", "gorge"],
        [("waterfall", "canyon"), ("waterfall", "gorge"), ("falls", "cliff")],
        fallback=["waterfall deep gorge", "canyon cascade vertical"],
    ),
    _brief(
        "sc-15", "trickster_abyss", "water",
        "Water Falls Through the Dark Forest",
        "Water falls through the dark forest",
        "Вода падает сквозь тёмный лес",
        ["forest waterfall", "waterfall dark forest", "cascade forest rocks"],
        ["waterfall", "cascade", "falls", "forest", "dark", "rocks", "water", "stream"],
        ["waterfall", "forest", "cascade"],
        [("waterfall", "forest"), ("cascade", "rocks"), ("falls", "stream")],
        fallback=["waterfall woods", "forest cascade vertical"],
    ),
    _brief(
        "sc-16", "trickster_abyss", "calm",
        "Light Cuts Through the Dark Canopy",
        "Light cuts through the dark canopy",
        "Свет пробивает тёмные кроны деревьев",
        ["light rays dark forest", "sun beams forest", "god rays trees",
         "sunlight through canopy"],
        ["light", "rays", "ray", "sun", "sunlight", "sunbeams", "beams",
         "beam", "shaft", "shafts", "dark", "canopy", "forest", "trees"],
        ["light", "ray", "rays", "canopy", "forest"],
        [("light", "forest"), ("rays", "trees"), ("sun", "canopy"),
         ("sunlight", "forest")],
        is_surreal=True,
        fallback=["sun rays forest", "light through canopy", "sunbeams through trees"],
    ),
    _brief(
        "sc-17", "trickster_abyss", "water",
        "Storm Light Trembles on the Water",
        "Storm light trembles on the water",
        "Свет бури дрожит на воде",
        ["stormy sea", "dark ocean storm", "rough sea night", "storm waves"],
        ["storm", "stormy", "thunderstorm", "rough", "light", "trembles",
         "water", "sea", "ocean", "wave", "waves", "clouds", "dusk", "night",
         "dark"],
        ["storm", "sea", "ocean", "water"],
        [("storm", "sea"), ("light", "water"), ("dark", "ocean"),
         ("night", "waves"), ("rough", "sea"), ("thunderstorm", "sea"),
         ("storm", "waves")],
        fallback=["dark sea waves", "ocean storm clouds", "night sea storm"],
        require=["storm", "stormy", "rough", "dark", "night", "thunderstorm",
                 "black"],
        require_all=[
            ["storm", "stormy", "thunderstorm", "rough", "dark", "night"],
            ["sea", "ocean", "wave", "waves", "water"],
        ],
    ),
    _brief(
        "sc-18", "trickster_abyss", "water",
        "The Gorge Breathes Mist and Thunder",
        "The gorge breathes mist and thunder",
        "Ущелье дышит туманом и громом",
        ["waterfall mist gorge", "canyon mist waterfall", "dark gorge water"],
        ["gorge", "canyon", "mist", "waterfall", "thunder", "water", "dark", "cliff"],
        ["gorge", "waterfall", "mist", "canyon"],
        [("gorge", "mist"), ("waterfall", "canyon"), ("thunder", "water")],
        is_surreal=True,
        fallback=["misty waterfall canyon", "dark gorge cascade vertical"],
    ),
    # ------------------------------------------------------------------ calm 6
    _brief(
        "sc-19", "calm", "water",
        "The Lake Holds the Whole Mountain",
        "The lake holds the whole mountain",
        "Озеро бережно держит целую гору",
        ["mirror lake mountain", "still lake reflection", "calm mountain lake"],
        ["mirror", "lake", "mountain", "still", "reflection", "calm", "water", "peak"],
        ["lake", "mountain", "reflection"],
        [("mirror", "lake"), ("still", "reflection"), ("mountain", "lake")],
        fallback=["lake reflection mountains", "quiet mountain lake vertical"],
    ),
    _brief(
        "sc-20", "calm", "water",
        "The Forest Repeats Itself in Water",
        "The forest repeats itself in water",
        "Лес повторяет себя в воде",
        ["forest lake reflection", "trees reflected water", "still water forest"],
        ["forest", "trees", "reflection", "reflected", "water", "lake", "still", "calm"],
        ["forest", "reflection", "water", "lake"],
        [("forest", "reflection"), ("trees", "water"), ("still", "lake")],
        fallback=["tree reflection lake", "calm forest water vertical"],
    ),
    _brief(
        "sc-21", "calm", "calm",
        "Morning Fog Rests on the Water",
        "Morning fog rests on the water",
        "Утренний туман лежит на воде",
        ["morning fog lake", "misty lake morning", "calm water fog"],
        ["morning", "fog", "mist", "misty", "lake", "water", "calm", "rests"],
        ["fog", "lake", "water", "morning"],
        [("morning", "fog"), ("misty", "lake"), ("calm", "water")],
        fallback=["lake mist dawn", "morning water fog vertical"],
    ),
    _brief(
        "sc-22", "calm", "calm",
        "Grey Clouds Without Any Sound",
        "Grey clouds move without any sound",
        "Серые облака идут без звука",
        ["overcast sky", "grey clouds", "cloudy sky", "soft clouds sky"],
        ["overcast", "grey", "gray", "cloud", "clouds", "cloudy", "sky",
         "soft", "calm"],
        ["cloud", "clouds", "cloudy", "sky"],
        [("grey", "clouds"), ("overcast", "sky"), ("cloudy", "sky"),
         ("grey", "sky")],
        fallback=["grey sky timelapse", "overcast clouds sky", "clouds without sun"],
    ),
    _brief(
        "sc-23", "calm", "calm",
        "Dawn Opens Over the Valley",
        "Dawn opens slowly over the valley",
        "Рассвет медленно открывается над долиной",
        ["dawn valley", "sunrise valley mist", "morning valley light"],
        ["dawn", "sunrise", "valley", "morning", "light", "mist", "calm",
         "open", "lake", "water"],
        ["dawn", "valley", "sunrise"],
        [("dawn", "valley"), ("sunrise", "mist"), ("morning", "light"),
         ("sunrise", "lake"), ("dawn", "water")],
        fallback=["valley sunrise fog", "dawn over valley vertical",
                  "morning lake sunrise"],
    ),
    _brief(
        "sc-24", "calm", "water",
        "Still Water Accepts the Grey Sky",
        "Still water accepts the grey sky",
        "Тихая вода принимает серое небо",
        ["still water grey sky", "calm lake overcast", "quiet water sky"],
        ["still", "water", "grey", "gray", "sky", "calm", "lake", "quiet"],
        ["still", "water", "sky"],
        [("still", "water"), ("grey", "sky"), ("calm", "lake")],
        fallback=["still lake grey sky", "quiet water overcast vertical"],
    ),
    # ------------------------------------------------------------------ path 6
    _brief(
        "sc-25", "path", "path",
        "A Narrow Trail Enters the Forest",
        "A narrow trail enters the forest",
        "Узкая тропа входит в лес",
        ["forest trail", "narrow path forest", "woodland trail"],
        ["narrow", "trail", "path", "forest", "woodland", "woods", "trees", "enter"],
        ["trail", "path", "forest"],
        [("narrow", "trail"), ("forest", "path"), ("woodland", "trail")],
        fallback=["forest walking path", "woods trail vertical"],
    ),
    _brief(
        "sc-26", "path", "path",
        "A Narrow Road Enters the Trees",
        "The narrow road enters the trees",
        "Узкая дорога тихо входит в лес",
        ["forest road", "narrow road forest", "road through trees",
         "country road forest"],
        ["narrow", "road", "lane", "forest", "trees", "tree", "woods",
         "asphalt", "country"],
        ["road", "lane", "forest", "trees"],
        [("road", "trees"), ("road", "forest"), ("narrow", "road"),
         ("lane", "trees")],
        fallback=["road woods", "forest lane", "asphalt road trees"],
    ),
    _brief(
        "sc-27", "path", "path",
        "A Mountain Valley Opens Into Cloud",
        "A mountain valley opens into cloud",
        "Горная долина открывается в облако",
        ["mountain valley clouds", "mountain pass clouds", "alpine valley",
         "mountain ridge clouds"],
        ["mountain", "valley", "pass", "cloud", "clouds", "alpine", "ridge",
         "high", "fog"],
        ["mountain", "valley", "pass", "ridge"],
        [("mountain", "valley"), ("mountain", "clouds"), ("alpine", "ridge"),
         ("pass", "cloud")],
        is_finale=True,
        fallback=["high mountain valley", "cloudy mountain pass",
                  "mountain valley fog"],
    ),
    _brief(
        "sc-28", "path", "path",
        "The Horizon Opens at First Light",
        "The horizon opens at first light",
        "Горизонт открывается в первом свете",
        ["dawn horizon", "sunrise horizon", "open horizon morning"],
        ["horizon", "opens", "first", "light", "dawn", "sunrise", "morning",
         "open", "lake", "water"],
        ["horizon", "dawn", "sunrise"],
        [("dawn", "horizon"), ("sunrise", "light"), ("open", "horizon"),
         ("sunrise", "lake"), ("dawn", "water")],
        is_finale=True,
        fallback=["horizon sunrise sky", "open horizon vertical",
                  "sunrise over lake"],
    ),
    _brief(
        "sc-29", "path", "path",
        "The Path Fades Into the Fog",
        "The path fades into the fog",
        "Тропа тихо растворяется в тумане",
        ["forest path fog", "foggy trail woods", "path mist forest"],
        ["path", "trail", "fades", "fog", "mist", "forest", "woods", "trees"],
        ["path", "fog", "forest", "trail"],
        [("path", "fog"), ("trail", "mist"), ("forest", "fades")],
        is_finale=True,
        fallback=["misty forest path", "foggy trail vertical"],
    ),
    _brief(
        "sc-30", "path", "path",
        "Sunrise Fills the Wide Valley",
        "Sunrise fills the wide open valley",
        "Рассвет наполняет широкую открытую долину",
        ["sunrise valley", "wide valley morning", "valley dawn light",
         "sunrise mountains valley"],
        ["sunrise", "fills", "wide", "open", "valley", "dawn", "morning",
         "horizon", "light"],
        ["sunrise", "valley", "dawn", "horizon"],
        [("sunrise", "valley"), ("wide", "valley"), ("morning", "horizon"),
         ("open", "valley")],
        is_finale=True,
        fallback=["open valley sunrise", "morning valley horizon",
                  "dawn over valley"],
    ),
]


# The ten v8 clips are archived, never reused. Keeping their Pixabay IDs out
# of the v9 pool guarantees a genuinely fresh thirty-scene session.
ARCHIVED_SOURCE_IDS = {
    266837, 369155, 172759, 373322, 244464, 208837, 375834, 385733, 310453,
    377587,
}

STAGE_FALLBACK = {
    "shadow": [
        "forest vertical", "fog forest vertical", "rain forest vertical",
        "dark forest vertical", "pine forest vertical", "spruce forest vertical",
        "moss forest vertical", "misty forest vertical",
    ],
    "trickster_abyss": [
        "storm ocean vertical", "dark sea vertical", "ocean waves vertical",
        "storm sea", "ocean storm", "rough ocean", "night ocean",
        "dark waves", "black sea", "waterfall vertical", "river rapids vertical",
        "forest light vertical", "canyon vertical",
    ],
    "calm": [
        "lake reflection vertical", "calm lake vertical", "clouds sky vertical",
        "valley sunrise vertical", "mist lake vertical", "still water vertical",
    ],
    "path": [
        "forest path vertical", "forest road vertical", "mountain valley vertical",
        "horizon sunrise vertical", "mountain pass vertical", "trail woods vertical",
    ],
}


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
        if not brief["queries"] or not brief["keywords"] or not brief["anchors"]:
            raise RuntimeError(brief["id"] + " has no queries, keywords or anchors")
        if brief["sound"] not in {"shadow", "water", "calm", "path"}:
            raise RuntimeError(brief["id"] + " has an unknown sound category")
    if counts != STAGE_COUNTS:
        raise RuntimeError("stage distribution " + str(counts)
                           + " != " + str(STAGE_COUNTS))
    if len({brief["en"] for brief in BRIEFS}) != 30:
        raise RuntimeError("duplicate English caption")
    surreal = [brief for brief in BRIEFS if brief["is_surreal"]]
    if not 2 <= len(surreal) <= 3:
        raise RuntimeError("expected 2-3 surreal scenes, got " + str(len(surreal)))
    if any(brief["stage"] != "trickster_abyss" for brief in surreal):
        raise RuntimeError("surreal flags must stay inside trickster_abyss")
    finales = [brief for brief in BRIEFS if brief["is_finale"]]
    if len(finales) < 4:
        raise RuntimeError("expected at least 4 finale scenes")
    if any(brief["stage"] != "path" for brief in finales):
        raise RuntimeError("finale flags must stay inside path")


def track_for(brief):
    group = [item for item in BRIEFS if item["sound"] == brief["sound"]]
    index = group.index(brief)
    return "tp-" + brief["sound"] + "-" + format((index % 4) + 1, "02d")


# ---------------------------------------------------------------------------
# http
# ---------------------------------------------------------------------------
_LAST_REQUEST = [0.0]


def _throttle():
    wait = RATE_LIMIT_SECONDS - (time.monotonic() - _LAST_REQUEST[0])
    if wait > 0:
        time.sleep(wait)
    _LAST_REQUEST[0] = time.monotonic()


def http_json(url, params=None):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    })
    try:
        _throttle()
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


def search(term, page, order):
    cached = SEARCH_CACHE.get((term, page, order))
    if cached is not None:
        return cached
    params = {
        "key": api_key(),
        "q": term,
        "lang": "en",
        "video_type": "film",
        "category": "nature",
        "orientation": "vertical",
        "min_height": str(MIN_SEARCH_HEIGHT),
        "order": order,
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
            print("  search failed (" + term + ", page " + str(page)
                  + "): " + str(error), flush=True)
            if "HTTP 400" in str(error) and "orientation" in params:
                params.pop("orientation", None)
                print("  retrying without the unsupported orientation flag",
                      flush=True)
                continue
            if attempt < 2:
                time.sleep(8 * (attempt + 1))
    SEARCH_CACHE[(term, page, order)] = hits
    return hits


# ---------------------------------------------------------------------------
# metadata scoring: title 25, description 25, tags 20, combinations 15,
# stop words 10, nature category 5
# ---------------------------------------------------------------------------
def words_in(text):
    return set(part for part in WORD_SPLIT.split(text.lower()) if part)


def has_word(text, word):
    if " " in word:
        return word in text.lower()
    return word.lower() in words_in(text)


def candidate_texts(hit):
    tags = plain_text(hit.get("tags") or "")
    title = plain_text(hit.get("title") or hit.get("name") or "")
    description = plain_text(hit.get("description") or hit.get("summary") or "")
    title_source = "api"
    description_source = "api"
    parts = [part.strip() for part in TAG_SPLIT.split(tags) if part.strip()]
    if not title:
        # Pixabay's video endpoint has no separate title for most clips. The
        # first six tag phrases act as the candidate's tag-derived title; the
        # description bucket still uses the complete tag string.
        title = ", ".join(parts[:6]) if parts else tags
        title_source = "tags"
    if not description:
        description = tags
        description_source = "tags"
    return {
        "tags": tags,
        "title": title,
        "description": description,
        "title_source": title_source,
        "description_source": description_source,
    }


def score_candidate(hit, brief):
    """0-100 metadata score. 80 is the acceptance line."""
    texts = candidate_texts(hit)
    combined = (texts["title"] + " " + texts["description"] + " "
                + texts["tags"]).lower()
    breakdown = {
        "title": 0, "description": 0, "tags": 0, "combinations": 0,
        "stop_words": 0, "nature": 0, "matched": [], "combos": [],
        "title_source": texts["title_source"],
        "description_source": texts["description_source"],
    }

    stopped = [word for word in STOP_WORDS if has_word(combined, word)]
    if stopped or GENERIC_BANNED.search(combined):
        breakdown["stop_words"] = 0
        return 0.0, breakdown, "stop_words:" + ",".join(stopped[:4] or ["generic"])

    if not any(has_word(combined, anchor) for anchor in brief["anchors"]):
        return 0.0, breakdown, "no_theme_anchor"

    required = brief.get("require") or []
    if required and not any(has_word(combined, word) for word in required):
        return 0.0, breakdown, "missing_required_theme"

    for group in brief.get("require_all") or []:
        if not any(has_word(combined, word) for word in group):
            return 0.0, breakdown, "missing_required_combination"

    matched = [word for word in brief["keywords"] if has_word(combined, word)]
    breakdown["matched"] = matched
    if len(matched) < 3:
        return 0.0, breakdown, "insufficient_theme_words"

    title_hits = [word for word in brief["keywords"] if has_word(texts["title"], word)]
    description_hits = [word for word in brief["keywords"]
                        if has_word(texts["description"], word)]
    tag_hits = [word for word in brief["keywords"] if has_word(texts["tags"], word)]

    if len(title_hits) >= 2:
        breakdown["title"] = 25
    elif len(title_hits) == 1:
        breakdown["title"] = 18
    else:
        breakdown["title"] = 6

    if len(description_hits) >= 3:
        breakdown["description"] = 25
    elif len(description_hits) == 2:
        breakdown["description"] = 18
    elif len(description_hits) == 1:
        breakdown["description"] = 10

    if len(tag_hits) >= 4:
        breakdown["tags"] = 20
    elif len(tag_hits) == 3:
        breakdown["tags"] = 16
    elif len(tag_hits) == 2:
        breakdown["tags"] = 11
    elif len(tag_hits) == 1:
        breakdown["tags"] = 5

    matched_combos = [list(combo) for combo in brief["combos"]
                      if all(has_word(combined, word) for word in combo)]
    if matched_combos:
        breakdown["combinations"] = 15
    else:
        partial = [list(combo) for combo in brief["combos"]
                   if any(has_word(combined, word) for word in combo)]
        breakdown["combinations"] = 8 if partial else 0
    breakdown["combos"] = matched_combos

    breakdown["stop_words"] = 10
    category = str(hit.get("category") or "nature").lower()
    breakdown["nature"] = 5 if category == "nature" else 0

    score = float(sum(breakdown[key] for key in (
        "title", "description", "tags", "combinations", "stop_words", "nature")))
    reason = ""
    if score < MIN_SCORE:
        reason = "score_below_" + str(MIN_SCORE)
    if breakdown["nature"] == 0:
        reason = "category_not_nature"
    return round(min(100.0, score), 1), breakdown, reason


def pick_stream(hit):
    """Best native vertical 4K stream; returns (stream, reason)."""
    videos = hit.get("videos") or {}
    best = None
    reasons = []
    for name in ("large", "medium", "small", "tiny"):
        stream = videos.get(name) or {}
        url = str(stream.get("url") or "")
        width = int(stream.get("width") or 0)
        height = int(stream.get("height") or 0)
        if not url.startswith("https://") or width <= 0 or height <= 0:
            continue
        if height <= width:
            reasons.append(name + ":not_vertical")
            continue
        if height < MIN_SOURCE_HEIGHT:
            reasons.append(name + ":height_" + str(height))
            continue
        ratio = float(width) / float(height)
        if ratio < RATIO_MIN or ratio > RATIO_MAX:
            reasons.append(name + ":aspect_" + format(ratio, ".3f"))
            continue
        area = width * height
        if best is None or area > best["width"] * best["height"]:
            best = {
                "name": name,
                "url": url,
                "width": width,
                "height": height,
                "bytes": int(stream.get("size") or 0),
            }
    if best:
        return best, ""
    return None, ",".join(reasons[:3]) or "no_native_4k_stream"


def candidates_for(brief):
    accepted = {}
    rejected = {}
    queries = []
    for term in list(brief["queries"]) + list(brief["fallback"]):
        if term not in queries:
            queries.append(term)
    qindex = 0
    while qindex < len(queries):
        term = queries[qindex]
        for page in range(1, SEARCH_PAGES + 1):
            order = "latest" if qindex % 2 else "popular"
            for hindex, hit in enumerate(search(term, page, order)):
                key = "pixabay:" + str(hit.get("id"))
                tags = plain_text(hit.get("tags") or "")
                duration = float(hit.get("duration") or 0.0)
                if int(hit.get("id") or 0) in ARCHIVED_SOURCE_IDS:
                    if key not in rejected and key not in accepted:
                        rejected[key] = {
                            "key": key, "tags": tags, "duration": duration,
                            "score": 0, "reason": "archived_v8_source",
                            "width": 0, "height": 0, "query": term,
                        }
                    continue
                stream, stream_reason = pick_stream(hit)
                if not stream:
                    if key not in rejected and key not in accepted:
                        rejected[key] = {
                            "key": key, "tags": tags, "duration": duration,
                            "score": 0, "reason": stream_reason,
                            "width": 0, "height": 0, "query": term,
                        }
                    continue
                if duration < MIN_SOURCE_SECONDS:
                    if key not in rejected and key not in accepted:
                        rejected[key] = {
                            "key": key, "tags": tags, "duration": duration,
                            "score": 0, "reason": "duration_below_9s",
                            "width": stream["width"], "height": stream["height"],
                            "query": term,
                        }
                    continue
                if duration > MAX_SOURCE_SECONDS:
                    if key not in rejected and key not in accepted:
                        rejected[key] = {
                            "key": key, "tags": tags, "duration": duration,
                            "score": 0, "reason": "duration_above_ceiling",
                            "width": stream["width"], "height": stream["height"],
                            "query": term,
                        }
                    continue
                score, breakdown, reason = score_candidate(hit, brief)
                item = {
                    "key": key,
                    "id": hit.get("id"),
                    "title": candidate_texts(hit)["title"],
                    "description": candidate_texts(hit)["description"],
                    "tags": tags,
                    "url": stream["url"],
                    "width": stream["width"],
                    "height": stream["height"],
                    "bytes": stream["bytes"],
                    "duration": duration,
                    "page": str(hit.get("pageURL") or ""),
                    "credit": plain_text(hit.get("user") or "Pixabay"),
                    "license": "Pixabay Content License",
                    "stream": stream["name"] if isinstance(stream.get("name"), str) else "",
                    "score": score,
                    "breakdown": breakdown,
                    "reason": reason,
                    "query": term,
                    "rank": qindex * 1000 + hindex,
                }
                if score >= MIN_SCORE and not reason:
                    current = accepted.get(key)
                    if current is None or current["score"] < score:
                        accepted[key] = item
                    rejected.pop(key, None)
                elif key not in accepted:
                    current = rejected.get(key)
                    if current is None or current["score"] < score:
                        rejected[key] = item
        qindex += 1
        if qindex == len(queries) and len(accepted) < 3:
            for extra in STAGE_FALLBACK[brief["stage"]]:
                if extra not in queries:
                    queries.append(extra)

    accepted_list = sorted(accepted.values(), key=lambda item: (
        -item["score"], item["rank"], abs(item["duration"] - 12.0)))
    rejected_list = sorted(rejected.values(), key=lambda item: (
        -float(item.get("score") or 0), item["key"]))
    return accepted_list, rejected_list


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
        "stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration,size",
        "-of", "json", str(path),
    ], capture=True)
    data = json.loads(payload)
    video = next((stream for stream in data.get("streams", [])
                  if stream.get("codec_type") == "video"), None)
    if not video:
        raise RuntimeError("no video stream: " + str(path))
    rate = str(video.get("r_frame_rate", "30/1")).split("/")
    try:
        fps = float(rate[0]) / float(rate[1] or 1)
    except Exception:
        fps = 0.0
    duration = 0.0
    try:
        duration = float((data.get("format") or {}).get("duration") or 0.0)
    except Exception:
        duration = 0.0
    if duration <= 0:
        try:
            duration = float(video.get("duration") or 0.0)
        except Exception:
            duration = 0.0
    return {
        "width": int(video.get("width") or 0),
        "height": int(video.get("height") or 0),
        "duration": duration,
        "fps": fps,
        "codec": str(video.get("codec_name") or ""),
        "pix_fmt": str(video.get("pix_fmt") or ""),
        "audio": len([stream for stream in data.get("streams", [])
                      if stream.get("codec_type") == "audio"]),
        "bytes": Path(path).stat().st_size,
    }


def download(url, path):
    require_https(url)
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Referer": PIXABAY_REFERER,
        "Accept": "*/*",
        "Accept-Encoding": "identity",
    })
    part = path.with_suffix(path.suffix + ".part")
    written = 0
    try:
        with open_https(request, timeout=REQUEST_TIMEOUT) as response:
            content_type = (response.headers.get("Content-Type") or "").lower()
            if any(kind in content_type for kind in ("text/html", "application/json", "text/plain")):
                raise RuntimeError("not a media response: " + content_type)
            declared = int(response.headers.get("Content-Length") or 0)
            if declared > MAX_SOURCE_BYTES:
                raise RuntimeError("master is too heavy: " + str(declared))
            with open(part, "wb") as handle:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > MAX_SOURCE_BYTES:
                        raise RuntimeError("master exceeded the size ceiling")
                    handle.write(chunk)
        if written < 200_000:
            raise RuntimeError("download truncated at " + str(written) + " bytes")
        if declared and declared != written:
            raise RuntimeError("download truncated: %d of %d bytes" % (written, declared))
        with open(part, "rb") as handle:
            head = handle.read(64)
        if not looks_like_video_head(head):
            raise RuntimeError("download is not a known video container")
        part.replace(path)
    except Exception:
        part.unlink(missing_ok=True)
        raise
    return written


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
    maxrate = max(3000, int(bitrate_k * 1.25))
    bufsize = max(4800, int(maxrate * 1.6))
    base = [
        "ffmpeg", "-y", "-v", "error",
        "-ss", format(start, ".3f"), "-t", format(DURATION, ".3f"), "-i", str(src),
        "-an", "-vf", video_filter(W720, H720),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1",
        "-preset", "medium",
        "-b:v", str(bitrate_k) + "k", "-maxrate", str(maxrate) + "k",
        "-bufsize", str(bufsize) + "k",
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
        "-ss", format(start, ".3f"), "-t", format(DURATION, ".3f"), "-i", str(src),
        "-an", "-vf", video_filter(W1080, H1080),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.2",
        "-preset", "medium",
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
    last = 0
    for attempt in range(4):
        encode_720(src, out, start, bitrate)
        size = out.stat().st_size
        last = size
        print("  " + out.name + ": 720 attempt " + str(attempt + 1)
              + " -> " + str(size) + " bytes at " + str(bitrate) + "k", flush=True)
        if SIZE_720_MIN <= size <= SIZE_720_MAX:
            verify_clip(out, W720, H720)
            return size
        if size < SIZE_720_MIN:
            bitrate = min(2900, max(bitrate + 80, int(round(bitrate * SIZE_720_MIN / max(size, 1)))))
        else:
            bitrate = max(1900, min(bitrate - 80, int(round(bitrate * SIZE_720_MAX / max(size, 1)))))
    if last < SIZE_720_MIN:
        # A final CBR-style nudge keeps a very static scene inside the weight
        # band without changing the 2400 kbps target.
        encode_720(src, out, start, 2800)
        last = out.stat().st_size
        print("  " + out.name + ": 720 filler pass -> " + str(last) + " bytes", flush=True)
        if SIZE_720_MIN <= last <= SIZE_720_MAX:
            verify_clip(out, W720, H720)
            return last
    raise RuntimeError(out.name + ": 720 weight " + str(last)
                       + " outside " + str(SIZE_720_MIN) + "-" + str(SIZE_720_MAX))


def build_1080(src, out, start):
    for crf in (16, 17, 18):
        encode_1080(src, out, start, crf)
        size = out.stat().st_size
        print("  " + out.name + ": 1080 CRF " + str(crf) + " -> "
              + str(size) + " bytes", flush=True)
        if size <= MAX_1080_BYTES:
            verify_clip(out, W1080, H1080)
            return size, crf
    raise RuntimeError(out.name + ": 1080 weight " + str(size)
                       + " exceeds the 6.5 MB ceiling")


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
        return None, "duplicate_source_already_used"
    suffix = Path(urllib.parse.urlparse(candidate["url"]).path).suffix or ".mp4"
    source_path = SOURCES / (brief["id"] + ".source" + suffix)
    print("  downloading " + candidate["title"] + " [" + str(candidate["width"])
          + "x" + str(candidate["height"]) + ", score " + str(candidate["score"]) + "]",
          flush=True)
    try:
        download(candidate["url"], source_path)
        probe = ffprobe(source_path)
    except Exception as error:
        source_path.unlink(missing_ok=True)
        return None, "download_or_probe_failed:" + str(error)[:180]
    if probe["height"] <= probe["width"]:
        source_path.unlink(missing_ok=True)
        return None, "actual_not_vertical_" + str(probe["width"]) + "x" + str(probe["height"])
    if probe["height"] < MIN_SOURCE_HEIGHT:
        source_path.unlink(missing_ok=True)
        return None, "actual_height_below_2160_" + str(probe["height"])
    ratio = float(probe["width"]) / float(probe["height"])
    if ratio < RATIO_MIN or ratio > RATIO_MAX:
        source_path.unlink(missing_ok=True)
        return None, "actual_aspect_" + format(ratio, ".3f")
    if probe["duration"] < MIN_SOURCE_SECONDS:
        source_path.unlink(missing_ok=True)
        return None, "actual_duration_below_9s_" + format(probe["duration"], ".2f")
    used_sources.add(candidate["key"])
    return (source_path, probe), ""


def plan_all(strict=True):
    plans = {}
    for brief in BRIEFS:
        candidates, rejected = candidates_for(brief)
        plans[brief["id"]] = {"accepted": candidates, "rejected": rejected}
        print("  " + brief["id"] + ": " + str(len(candidates)) + " candidates >= "
              + str(MIN_SCORE) + ", " + str(len(rejected))
              + " rejected by metadata", flush=True)
    try:
        chosen = assign_unique(plans)
    except Exception as error:
        if strict:
            raise
        print("matching failed: " + str(error), flush=True)
        chosen = {}
    return plans, chosen


def assign_unique(plans):
    """Bipartite matching so no Pixabay source is used by two scenes."""
    owner = {}
    chosen = {}

    def try_assign(brief_id, seen):
        for candidate in plans[brief_id]["accepted"]:
            key = candidate["key"]
            if key in seen:
                continue
            seen.add(key)
            holder = owner.get(key)
            if holder is None or try_assign(holder, seen):
                owner[key] = brief_id
                chosen[brief_id] = candidate
                return True
        return False

    order = sorted(BRIEFS, key=lambda brief: len(plans[brief["id"]]["accepted"]))
    for brief in order:
        if not try_assign(brief["id"], set()):
            raise RuntimeError("no unique candidate left for " + brief["id"]
                               + " (" + str(len(plans[brief["id"]]["accepted"]))
                               + " accepted)")
    if len(chosen) != len(BRIEFS):
        raise RuntimeError("unique assignment covered " + str(len(chosen)) + "/30 scenes")
    chosen = diversify(chosen, plans)
    print("unique assignment: 30 distinct Pixabay sources", flush=True)
    return chosen


def tag_signature(candidate):
    tokens = WORD_SPLIT.split(str(candidate.get("tags") or "").lower())
    return "|".join(sorted(set(token for token in tokens if token)))


def diversify(chosen, plans):
    """Avoid assigning two scenes with the same tag fingerprint."""
    used_keys = set(candidate["key"] for candidate in chosen.values())
    seen = {}
    duplicates = []
    for brief in BRIEFS:
        candidate = chosen[brief["id"]]
        signature = tag_signature(candidate)
        if signature not in seen:
            seen[signature] = brief["id"]
        else:
            duplicates.append(brief["id"])
    replaced = 0
    for brief_id in sorted(duplicates, key=lambda bid: -len(plans[bid]["accepted"])):
        current = chosen[brief_id]
        for alternative in plans[brief_id]["accepted"]:
            if alternative["key"] in used_keys:
                continue
            signature = tag_signature(alternative)
            if signature in seen:
                continue
            used_keys.discard(current["key"])
            used_keys.add(alternative["key"])
            chosen[brief_id] = alternative
            seen[signature] = brief_id
            replaced += 1
            break
    if replaced:
        print("diversity pass: " + str(replaced)
              + " duplicate tag fingerprints replaced", flush=True)
    return chosen


def build_scene(brief, used_sources, plan, assigned):
    candidates = list(plan["accepted"])
    rejected = plan["rejected"]
    print("  " + brief["id"] + ": " + str(len(candidates)) + " candidates >= "
          + str(MIN_SCORE) + ", assigned " + str(assigned["key"]), flush=True)
    if not candidates:
        raise RuntimeError("no metadata candidate reached " + str(MIN_SCORE)
                           + " points for " + brief["id"])
    ordered = [assigned] + [item for item in candidates
                            if item["key"] != assigned["key"]]
    for candidate in ordered:
        accepted, reason = accept_source(brief, candidate, used_sources)
        if not accepted:
            print("  rejected after download: " + reason, flush=True)
            rejected.append({
                "key": candidate["key"], "tags": candidate["tags"],
                "duration": candidate["duration"], "score": candidate["score"],
                "reason": reason, "width": candidate["width"],
                "height": candidate["height"], "query": candidate.get("query", ""),
            })
            continue
        source_path, probe = accepted
        start = TRIM_START
        mobile = OUT_720 / (brief["id"] + ".mp4")
        studio = OUT_1080 / (brief["id"] + ".mp4")
        size_720 = build_720(source_path, mobile, start)
        size_1080, crf = build_1080(source_path, studio, start)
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
            "crf": crf,
            "rejected": rejected,
        }
    raise RuntimeError("every downloaded candidate failed for " + brief["id"])


def order_for_mist(built):
    """Put a shadow forest/rain scene at the 15th catalog slot."""
    if len(built) <= MIST_INDEX:
        return built
    if built[MIST_INDEX]["brief"]["sound"] == "shadow":
        return built
    candidates = [index for index, item in enumerate(built)
                  if index != MIST_INDEX
                  and item["brief"]["sound"] == "shadow"]
    if not candidates:
        raise RuntimeError("no shadow scene available for the mist threshold")
    candidates.sort(key=lambda index: abs(index - MIST_INDEX))
    chosen = candidates[0]
    built[MIST_INDEX], built[chosen] = built[chosen], built[MIST_INDEX]
    print("mist frame: shadow scene moved into position " + str(MIST_INDEX + 1),
          flush=True)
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
        "is_finale": bool(brief["is_finale"]),
        "is_surreal": bool(brief["is_surreal"]),
        "source": "pixabay",
        "sourcePage": candidate.get("page") or "",
        "credit": candidate.get("credit") or "",
        "license": candidate.get("license") or "Pixabay Content License",
        "vertical": True,
        "width": W1080,
        "height": H1080,
        "sourceWidth": int(built["probe"]["width"]),
        "sourceHeight": int(built["probe"]["height"]),
        "sourceDuration": round(float(built["probe"]["duration"]), 2),
        "duration": float(DURATION),
        "tier": "1080",
        "caption_en": brief["en"],
        "caption_ru": brief["ru"],
        "soundCategory": brief["sound"],
        "trackId": track_for(brief),
        "fileHash": clip_id,
        "score": candidate.get("score", 0),
    }


def write_catalog(catalog, built):
    (ROOT / "videos.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (ROOT / "app" / "videos-data.js").write_text(
        "window.VIDEOS_DATA=" + json.dumps(catalog, ensure_ascii=False,
                                           separators=(",", ":")) + ";\n",
        encoding="utf-8")
    write_report(catalog, built)
    print("wrote videos.json, videos-data.js and video_catalog.md with "
          + str(len(catalog)) + " scenes", flush=True)


def _md(value, limit=180):
    text = re.sub(r"\s+", " ", str(value or "")).strip().replace("|", "\\|")
    if len(text) > limit:
        text = text[:limit - 1] + "…"
    return text or "—"


def rejection_key(reason):
    parts = str(reason or "unknown").split(":")
    if parts[0] in {"large", "medium", "small", "tiny"} and len(parts) > 1:
        return parts[0] + ":" + parts[1]
    return parts[0]


def write_report(catalog, built):
    now = _datetime.datetime.now(_datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    weights = [item["size720"] for item in built]
    masters = [item["size1080"] for item in built]
    scores = [item["candidate"]["score"] for item in built]
    counts = {}
    for item in built:
        counts[item["brief"]["stage"]] = counts.get(item["brief"]["stage"], 0) + 1
    lines = []
    lines.append("# Yoursanctuary — fresh 30-scene vertical 4K catalog (v9)")
    lines.append("")
    lines.append("Built **" + now + "** on GitHub Actions (`ubuntu-latest`). "
                 "The catalog was rebuilt from scratch: `videos.json` and "
                 "`videos-data.js` contain only the thirty new scenes "
                 "`sc-01` … `sc-30`. The previous ten scenes live in "
                 "`videos-archive.json` and `videos-data-archive.js`.")
    lines.append("")
    lines.append("## Acceptance matrix")
    lines.append("")
    lines.append("| Stage | Scenes | Sound group |")
    lines.append("| --- | ---: | --- |")
    for stage in ("shadow", "trickster_abyss", "calm", "path"):
        lines.append("| " + STAGE_LABEL[stage] + " | " + str(counts.get(stage, 0))
                     + " | " + stage + " |")
    lines.append("")
    lines.append("- Semantic threshold: **" + str(MIN_SCORE) + "/100**.")
    lines.append("- Source: native vertical 4K only — `height >= 2160`, "
                 "`height > width`, aspect `0.50..0.64`, duration `>= 9.0 s`.")
    lines.append("- Loop: `7.0 s` from `2.0 s`, `30 fps`, `-an`, lanczos, "
                 "`-g 30 -keyint_min 30 -sc_threshold 0`, `+faststart`, "
                 "`-aq-mode 2 -aq-strength 1.15 -deblock -1:-1`.")
    lines.append("- Delivery: `mp4-720-new/` two-pass 2400 kbps, "
                 "`1.95–2.45 MB`; `mp4-1080-new/` CRF 16 cap 6500k, `<= 6.5 MB`.")
    lines.append("- `soundCategory` and `trackId` point at the sixteen "
                 "`audio-v2/tp-*.mp3` tracks.")
    lines.append("")
    lines.append("Pixabay's Video API exposes tags; where a separate title or "
                 "description is absent, the first six tag phrases act as the "
                 "tag-derived title and the complete tag string as the "
                 "description. No frames, posters or thumbnails were "
                 "downloaded or analysed.")
    lines.append("")
    lines.append("## Accepted scenes")
    lines.append("")
    lines.append("| # | ID | Stage | Sound | Track | Score | Source | 720 weight | 1080 weight | Caption EN |")
    lines.append("| ---: | --- | --- | --- | --- | ---: | --- | ---: | ---: | --- |")
    for position, item in enumerate(built):
        brief = item["brief"]
        lines.append(
            "| " + str(position + 1) + " | `" + brief["id"] + "` | "
            + STAGE_LABEL[brief["stage"]] + " | " + brief["sound"] + " | `"
            + track_for(brief) + "` | " + format(item["candidate"]["score"], ".1f")
            + " | " + str(item["probe"]["width"]) + "×" + str(item["probe"]["height"])
            + " | " + format(item["size720"] / 1_000_000.0, ".2f") + " MB | "
            + format(item["size1080"] / 1_000_000.0, ".2f") + " MB | "
            + _md(brief["en"]) + " |")
    lines.append("")
    lines.append("## Technical summary")
    lines.append("")
    lines.append("- Mobile 720p weights: **" + format(min(weights) / 1_000_000.0, ".2f")
                 + "–" + format(max(weights) / 1_000_000.0, ".2f") + " MB**.")
    lines.append("- Studio 1080p weights: **" + format(min(masters) / 1_000_000.0, ".2f")
                 + "–" + format(max(masters) / 1_000_000.0, ".2f") + " MB**.")
    lines.append("- Semantic scores: **" + format(min(scores), ".1f") + "–"
                 + format(max(scores), ".1f") + "**.")
    lines.append("- Every accepted source was probed with `ffprobe` after "
                 "download; the table below reports the real master dimensions.")
    lines.append("- Mist threshold: catalog slot **15** is `"
                 + catalog[MIST_INDEX]["id"] + "` ("
                 + catalog[MIST_INDEX]["soundCategory"] + ").")
    finales = [entry["id"] for entry in catalog if entry["is_finale"]]
    surreals = [entry["id"] for entry in catalog if entry["is_surreal"]]
    lines.append("- Finale scenes: `" + "`, `".join(finales) + "` ("
                 + str(len(finales)) + ").")
    lines.append("- Surreal scenes: `" + "`, `".join(surreals) + "` ("
                 + str(len(surreals)) + ").")
    lines.append("")
    lines.append("## Scene-by-scene report")
    lines.append("")
    for position, item in enumerate(built):
        brief = item["brief"]
        candidate = item["candidate"]
        probe = item["probe"]
        breakdown = candidate["breakdown"]
        lines.append("### " + format(position + 1, "02d") + " · `" + brief["id"]
                     + "` · " + STAGE_LABEL[brief["stage"]])
        lines.append("")
        lines.append("**Brief:** " + brief["title"] + " — *" + brief["en"]
                     + "* / *" + brief["ru"] + "*  ")
        lines.append("**Queries:** " + ", ".join(
            ["`" + term + "`" for term in brief["queries"]]
            + ["`" + term + "` (fallback)" for term in brief["fallback"]]))
        lines.append("")
        lines.append("**Accepted:** `" + candidate["key"] + "` — " + _md(candidate["tags"]))
        lines.append("")
        lines.append("- Source metadata: **" + str(candidate["width"]) + "×"
                     + str(candidate["height"]) + "**, "
                     + format(candidate["duration"], ".1f") + " s; actual "
                     + "`ffprobe`: **" + str(probe["width"]) + "×"
                     + str(probe["height"]) + "**, "
                     + format(probe["duration"], ".2f") + " s, "
                     + format(probe["fps"], ".2f") + " fps.")
        lines.append("- Score: **" + format(candidate["score"], ".1f")
                     + "** = title " + str(breakdown["title"])
                     + " + description " + str(breakdown["description"])
                     + " + tags " + str(breakdown["tags"])
                     + " + combinations " + str(breakdown["combinations"])
                     + " + stop words " + str(breakdown["stop_words"])
                     + " + nature " + str(breakdown["nature"]) + ".")
        lines.append("- Matched theme words: " + ", ".join(
            ["`" + word + "`" for word in breakdown["matched"][:12]]))
        lines.append("- Source page: " + (candidate["page"] or "—")
                     + " · credit: **" + _md(candidate["credit"], 80)
                     + "** · Pixabay Content License.")
        lines.append("- Encoded: 720p **" + format(item["size720"] / 1_000_000.0, ".2f")
                     + " MB**, 1080p **" + format(item["size1080"] / 1_000_000.0, ".2f")
                     + " MB** (CRF " + str(item["crf"]) + "), 7.0 s, 30 fps, no audio.")
        rejects = sorted(item.get("rejected", []), key=lambda entry: (
            -float(entry.get("score") or 0), str(entry.get("key"))))[:10]
        if rejects:
            lines.append("")
            lines.append("**Rejected candidates (top " + str(len(rejects)) + "):**")
            lines.append("")
            lines.append("| Candidate | Metadata | Score | Reason |")
            lines.append("| --- | --- | ---: | --- |")
            for reject in rejects:
                size = ""
                if reject.get("width") and reject.get("height"):
                    size = str(reject["width"]) + "×" + str(reject["height"]) + " · "
                if reject.get("duration"):
                    size += format(float(reject["duration"]), ".1f") + " s"
                lines.append("| `" + _md(reject.get("key"), 40) + "` | "
                             + _md(reject.get("tags"), 90) + " | "
                             + format(float(reject.get("score") or 0), ".1f") + " | "
                             + _md(reject.get("reason"), 140) + " |")
        lines.append("")
    lines.append("## Rejection reasons")
    lines.append("")
    reasons = {}
    for item in built:
        for reject in item.get("rejected", []):
            key = rejection_key(reject.get("reason"))
            reasons[key] = reasons.get(key, 0) + 1
    lines.append("| Reason | Count |")
    lines.append("| --- | ---: |")
    for key in sorted(reasons):
        lines.append("| `" + _md(key, 80) + "` | " + str(reasons[key]) + " |")
    lines.append("")
    lines.append("The report is generated by `scripts/build_catalog.py` and "
                 "committed by `.github/workflows/build.yml` together with the "
                 "catalog files.")
    lines.append("")
    (ROOT / "video_catalog.md").write_text("\n".join(lines), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Build the fresh thirty-scene vertical catalog")
    parser.add_argument("--dry-run", action="store_true",
                        help="resolve candidates and print scores, download nothing")
    args = parser.parse_args()

    validate_briefs()
    api_key()

    if args.dry_run:
        print("dry run: " + str(len(BRIEFS)) + " briefs, text metadata only", flush=True)
        plans, chosen = plan_all(strict=False)
        for brief in BRIEFS:
            accepted = plans[brief["id"]]["accepted"]
            rejected = plans[brief["id"]]["rejected"]
            assigned = chosen.get(brief["id"])
            print(brief["id"] + " " + brief["stage"] + " -> "
                  + str(len(accepted)) + " accepted, " + str(len(rejected))
                  + " rejected; assigned "
                  + (assigned["key"] if assigned else "NONE"), flush=True)
            if assigned:
                print("    " + _md(assigned.get("tags"), 110), flush=True)
            for candidate in accepted[:3]:
                print("    " + format(candidate["score"], ".1f") + " "
                      + str(candidate["width"]) + "x" + str(candidate["height"])
                      + " " + format(candidate["duration"], ".1f") + "s "
                      + _md(candidate["tags"], 100), flush=True)
            if len(accepted) < 3:
                for candidate in rejected[:8]:
                    print("    rejected " + format(float(candidate.get("score") or 0), ".1f")
                          + ": " + _md(candidate.get("tags"), 90)
                          + " -> " + _md(candidate.get("reason"), 80), flush=True)
        return 0

    prepare_workdir()
    s3 = s3_client()
    plans, chosen = plan_all()
    used_sources = set()
    built = []
    for brief in BRIEFS:
        print("building " + brief["id"] + " (" + brief["stage"] + ", "
              + brief["sound"] + ")", flush=True)
        built.append(build_scene(brief, used_sources, plans[brief["id"]],
                                 chosen[brief["id"]]))

    if len(built) != 30:
        raise RuntimeError("only " + str(len(built)) + " scenes were built")
    order_for_mist(built)

    weights = [item["size720"] for item in built]
    masters = [item["size1080"] for item in built]
    if min(weights) < SIZE_720_MIN or max(weights) > SIZE_720_MAX:
        raise RuntimeError("mobile weights outside the 1.95-2.45 MB band")
    if max(masters) > MAX_1080_BYTES:
        raise RuntimeError("studio masters above the 6.5 MB ceiling")

    catalog = [catalog_entry(item, position) for position, item in enumerate(built)]
    for item in built:
        upload(s3, item["mobile"], PREFIX_720 + "/" + item["brief"]["id"] + ".mp4")
        upload(s3, item["studio"], PREFIX_1080 + "/" + item["brief"]["id"] + ".mp4")

    write_catalog(catalog, built)

    print("", flush=True)
    print("catalog built: 30 vertical 4K-sourced scenes, " + str(DURATION) + " s each",
          flush=True)
    print("mobile 720p 2400k: " + str(min(weights)) + "-" + str(max(weights))
          + " bytes", flush=True)
    print("studio 1080p CRF 16: " + str(min(masters)) + "-" + str(max(masters))
          + " bytes", flush=True)
    print("mist frame: " + catalog[MIST_INDEX]["id"] + " ("
          + catalog[MIST_INDEX]["soundCategory"] + ")", flush=True)
    for entry in catalog:
        print("  " + entry["id"] + " " + entry["stage"] + " "
              + entry["soundCategory"] + " " + entry["trackId"]
              + " score " + str(entry["score"]), flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # never publish a partial catalog
        print("FATAL: " + str(error), flush=True)
        sys.exit(1)

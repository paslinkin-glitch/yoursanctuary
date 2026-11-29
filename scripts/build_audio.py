#!/usr/bin/env python3
"""Build eight real twin-peaks ambient tracks for audio-v2 (cloud only).

The script runs on `.github/workflows/build-audio.yml` (`ubuntu-latest`) and
never on the owner's machine. It does not generate tones or noise. It finds
real, openly licensed instrumental
recordings through the Wikimedia Commons API and the Internet Archive
advancedsearch API, verifies their licence and metadata, and cuts a 24.0 s
seamless loop from each one.

Selection follows the product concept: instrumental dark jazz / slow northern
ambience without words, in the spirit of Angelo Badalamenti. The curated set
uses warm muted piano, neoclassical ambient, slow jazz, generative drone and
noir piano. Spoken word, vocal, podcast and audiobook material is rejected by
metadata.

Mastering per track:
  highpass=f=150
  lowpass=f=6800
  loudnorm=I=-20:TP=-3:LRA=6
  2.0 s loop crossfade
  128 kbps, 44.1 kHz, stereo MP3

Secrets come from the environment only: S3_ACCESS_KEY, S3_SECRET_KEY,
S3_BUCKET, S3_ENDPOINT. They are never printed.
"""
import json
import math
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
WORK = ROOT / "audio-work-v10"
OPEN_DIR = WORK / "open"
OUT = WORK / "audio-v2"

S3_BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru").rstrip("/")
S3_PREFIX = "audio-v2"

DURATION = 24.0
CROSSFADE = 2.0
SOURCE_WINDOW = DURATION + CROSSFADE
SAMPLE_RATE = 44100
MP3_BITRATE = "128k"
MIN_SOURCE_SECONDS = 45.0
MAX_SOURCE_BYTES = 80_000_000
USER_AGENT = (
    "YoursanctuaryAudio/10.0 (https://yoursanctuary.ru; "
    "contact@yoursanctuary.ru) python-urllib"
)
WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"
ARCHIVE_SEARCH = "https://archive.org/advancedsearch.php"
ARCHIVE_METADATA = "https://archive.org/metadata/"
ARCHIVE_DOWNLOAD = "https://archive.org/download/"

# The eight primary recordings. Each one is a real open instrumental track:
# piano-led ambience, neoclassical piano, slow jazz, generative drone and noir
# piano. The script re-checks licence, duration, MIME type and metadata before
# downloading it.
CURATED = [
    dict(
        id="tp-01", kind="wikimedia",
        title="File:Scott Buckley – The Long Dark (Ambient Neoclassical Piano).ogg",
        display="The Long Dark", artist="Scott Buckley",
        license="CC BY 3.0", start_fraction=0.24,
    ),
    dict(
        id="tp-02", kind="wikimedia",
        title="File:Kai Engel - 02 - Meekness.ogg",
        display="Meekness", artist="Kai Engel",
        license="CC BY 4.0", start_fraction=0.25,
    ),
    dict(
        id="tp-03", kind="wikimedia",
        title="File:Chris Zabriskie - 01 - The Dark Glow of the Mountains.ogg",
        display="The Dark Glow of the Mountains", artist="Chris Zabriskie",
        license="CC BY 4.0", start_fraction=0.30,
    ),
    dict(
        id="tp-04", kind="wikimedia",
        title="File:Spiritual Ambient by MusicLFiles.ogg",
        display="Spiritual Ambient", artist="MusicLFiles",
        license="CC BY 4.0", start_fraction=0.30,
    ),
    dict(
        id="tp-05", kind="wikimedia",
        title="File:Audionautix-com-ccby-standardjazzbars.mp3",
        display="Standard Jazz Bars", artist="Jason Shaw / Audionautix",
        license="CC BY 3.0", start_fraction=0.22,
    ),
    dict(
        id="tp-06", kind="wikimedia",
        title="File:Sidewalk Shade - slower (ISRC USUAN1200104).mp3",
        display="Sidewalk Shade (slower)", artist="Kevin MacLeod",
        license="CC BY 3.0", start_fraction=0.26,
    ),
    dict(
        id="tp-07", kind="archive", identifier="MeridianCall",
        file="Meridian_1.mp3", display="Meridian 1", artist="Thomas Park",
        license="Public Domain Mark 1.0", start_fraction=0.30,
    ),
    dict(
        id="tp-08", kind="archive", identifier="ReturnToCardboardHotel",
        file="Return__1.mp3", display="Return 1", artist="Thomas Park",
        license="Public Domain Mark 1.0", start_fraction=0.32,
    ),
]

# Replacements if a primary file disappears or fails verification. All are
# open instrumental recordings from the same two APIs.
SPARES = [
    dict(
        id="spare-01", kind="wikimedia",
        title="File:Scott Buckley - Sleep (piano-only mix).oga",
        display="Sleep (piano-only mix)", artist="Scott Buckley",
        license="CC BY 4.0", start_fraction=0.30,
    ),
    dict(
        id="spare-02", kind="wikimedia",
        title="File:Scott Buckley - There Is A Place.oga",
        display="There Is A Place", artist="Scott Buckley",
        license="CC BY 4.0", start_fraction=0.26,
    ),
    dict(
        id="spare-03", kind="wikimedia",
        title="File:MusicLFiles - Painful Path to the Light.ogg",
        display="Painful Path to the Light", artist="MusicLFiles",
        license="CC BY 4.0", start_fraction=0.28,
    ),
    dict(
        id="spare-04", kind="wikimedia",
        title="File:Uuriter - 10 - Post Drone.ogg",
        display="Post Drone", artist="Uuriter",
        license="CC BY 4.0", start_fraction=0.30,
    ),
    dict(
        id="spare-05", kind="wikimedia",
        title="File:Horizon Flare by Alexander Nakarada.ogg",
        display="Horizon Flare", artist="Alexander Nakarada",
        license="CC BY 4.0", start_fraction=0.28,
    ),
    dict(
        id="spare-06", kind="wikimedia",
        title="File:Uniq - Art Of Silence V2.ogg",
        display="Art Of Silence V2", artist="Uniq",
        license="CC BY 4.0", start_fraction=0.24,
    ),
    dict(
        id="spare-07", kind="archive", identifier="Stellar_Fugue",
        file="04_Quietly_Walking.mp3", display="Quietly Walking",
        artist="Thomas Park", license="Public Domain Mark 1.0",
        start_fraction=0.35,
    ),
    dict(
        id="spare-08", kind="archive", identifier="TrashEverest",
        file="01_Trash_Everest.mp3", display="Trash Everest",
        artist="Thomas Park", license="Public Domain Mark 1.0",
        start_fraction=0.30,
    ),
]

SEARCH_TERMS = [
    "filetype:audio ambient piano",
    "filetype:audio dark ambient piano",
    "filetype:audio neoclassical piano",
    "filetype:audio slow jazz piano",
    "filetype:audio instrumental ambient",
    "filetype:audio dark jazz",
    "filetype:audio minimal piano",
    "filetype:audio cinematic piano",
    "filetype:audio nordic ambient",
    "filetype:audio electric piano",
]

IA_QUERIES = [
    "mediatype:audio AND collection:netlabels AND "
    "(title:ambient OR subject:ambient OR title:piano OR subject:piano) "
    "AND (licenseurl:*publicdomain* OR licenseurl:*cc0*)",
    "mediatype:audio AND collection:netlabels AND "
    "(title:jazz OR subject:jazz OR title:instrumental OR subject:instrumental) "
    "AND (licenseurl:*publicdomain* OR licenseurl:*cc0*)",
]

VOCAL_WORDS = re.compile(
    r"\b(vocal|vocals|voice|voices|speech|spoken|singer|singing|lyrics|"
    r"choir|chant|opera|rap|podcast|interview|lecture|audiobook|narration|"
    r"narrator|reading|poem|poetry)\b",
    re.IGNORECASE,
)
MUSIC_WORDS = re.compile(
    r"\b(piano|ambient|jazz|instrumental|neoclassical|drone|minimal|"
    r"cinematic|soundtrack|electronic|keyboard|strings|cello|guitar|music|"
    r"composition|nocturne|improvisation|noir|blues)\b",
    re.IGNORECASE,
)
HTML_TAG = re.compile(r"<[^>]+>")


# ---------------------------------------------------------------------------
# HTTP and metadata
# ---------------------------------------------------------------------------
def http_json(url, params=None, timeout=75):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    })
    last_error = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8", "replace"))
        except Exception as error:
            last_error = error
            if attempt < 2:
                time.sleep(4 * (attempt + 1))
    raise RuntimeError(str(last_error))


def plain_text(value):
    text = HTML_TAG.sub(" ", str(value or ""))
    return re.sub(r"\s+", " ", text).strip()


def is_open_license(value):
    low = plain_text(value).lower()
    if not low:
        return False
    if ("noncommercial" in low or "noderiv" in low or "sharealike" in low
            or "-nc" in low or "-nd" in low or "-sa" in low):
        return False
    if "cc0" in low or "publicdomain" in low or "public domain" in low:
        return True
    if "pdm" in low or "public domain mark" in low:
        return True
    if "cc by" in low and "sa" not in low:
        return True
    return False


def is_instrumental(title, description, extra):
    vocal_text = " ".join([title, description, extra]).lower()
    if VOCAL_WORDS.search(vocal_text):
        return False
    music_text = " ".join([title, description, extra]).lower()
    return bool(MUSIC_WORDS.search(music_text))


def wikimedia_search():
    titles = []
    for term in SEARCH_TERMS:
        try:
            data = http_json(WIKIMEDIA_API, {
                "action": "query",
                "list": "search",
                "srnamespace": "6",
                "srlimit": "20",
                "format": "json",
                "srsearch": term,
            })
        except Exception as error:
            print("  wikimedia search failed (" + term + "): " + str(error),
                  flush=True)
            continue
        for item in (data.get("query") or {}).get("search") or []:
            title = str(item.get("title") or "")
            if title and title not in titles:
                titles.append(title)
    print("Wikimedia Commons search: " + str(len(titles)) + " audio titles",
          flush=True)
    return titles


def archive_search():
    identifiers = []
    for query in IA_QUERIES:
        try:
            data = http_json(ARCHIVE_SEARCH, {
                "q": query,
                "fl": "identifier",
                "rows": "30",
                "page": "1",
                "output": "json",
            })
        except Exception as error:
            print("  archive search failed: " + str(error), flush=True)
            continue
        for doc in (data.get("response") or {}).get("docs") or []:
            identifier = str(doc.get("identifier") or "")
            if identifier and identifier not in identifiers:
                identifiers.append(identifier)
    print("Internet Archive search: " + str(len(identifiers)) + " identifiers",
          flush=True)
    return identifiers


def wikimedia_info(title):
    data = http_json(WIKIMEDIA_API, {
        "action": "query",
        "titles": title,
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata|mediatype|metadata",
        "format": "json",
    })
    pages = (data.get("query") or {}).get("pages") or {}
    for page in pages.values():
        if page.get("missing") is not None:
            return None
        info = (page.get("imageinfo") or [None])[0]
        if info:
            return page, info
    return None


def archive_info(identifier):
    data = http_json(ARCHIVE_METADATA + urllib.parse.quote(identifier))
    metadata = data.get("metadata") or {}
    files = data.get("files") or []
    license_url = str(metadata.get("licenseurl") or metadata.get("license") or "")
    return data, metadata, files, license_url


# ---------------------------------------------------------------------------
# Resolve one curated or discovered recording
# ---------------------------------------------------------------------------
def resolve_wikimedia(spec, used_keys):
    title = spec["title"]
    key = "wikimedia:" + title
    if key in used_keys:
        return None
    try:
        page, info = wikimedia_info(title)
    except Exception as error:
        print("  " + title + ": metadata failed: " + str(error), flush=True)
        return None
    if not info:
        print("  " + title + ": missing", flush=True)
        return None
    if str(info.get("mediatype") or "").upper() != "AUDIO":
        print("  " + title + ": not an audio file", flush=True)
        return None
    mime = str(info.get("mime") or "")
    if mime not in {"application/ogg", "audio/ogg", "audio/mpeg", "audio/wav",
                    "audio/x-wav", "audio/flac"}:
        print("  " + title + ": unsupported mime " + mime, flush=True)
        return None
    duration = float(info.get("duration") or 0.0)
    size = int(info.get("size") or 0)
    if duration < MIN_SOURCE_SECONDS:
        print("  " + title + ": too short (" + format(duration, ".1f") + " s)",
              flush=True)
        return None
    if not 300_000 <= size <= MAX_SOURCE_BYTES:
        print("  " + title + ": size outside the ceiling", flush=True)
        return None
    ext = info.get("extmetadata") or {}
    license_name = str((ext.get("LicenseShortName") or {}).get("value")
                       or (ext.get("License") or {}).get("value") or "")
    if not is_open_license(license_name):
        print("  " + title + ": licence " + license_name + " is not open CC0/PD/CC-BY",
              flush=True)
        return None
    description = plain_text((ext.get("ImageDescription") or {}).get("value") or "")
    categories = plain_text((ext.get("Categories") or {}).get("value") or "")
    if not is_instrumental(title, description, categories):
        print("  " + title + ": rejected by instrumental metadata", flush=True)
        return None
    url = str(info.get("url") or "").split("?")[0]
    if not url.startswith("https://"):
        print("  " + title + ": no https url", flush=True)
        return None
    suffix = Path(urllib.parse.urlparse(url).path).suffix or ".ogg"
    source_path = OPEN_DIR / (re.sub(r"[^a-z0-9]+", "-", title.lower())[-60:]
                              + suffix)
    print("  downloading " + title + " (" + format(size / 1_000_000.0, ".1f")
          + " MB, " + format(duration, ".1f") + " s, " + license_name + ")",
          flush=True)
    try:
        download(url, source_path)
        probe = ffprobe(source_path)
    except Exception as error:
        source_path.unlink(missing_ok=True)
        print("  " + title + ": download/probe failed: " + str(error), flush=True)
        return None
    if probe["duration"] < MIN_SOURCE_SECONDS:
        source_path.unlink(missing_ok=True)
        print("  " + title + ": actual duration too short", flush=True)
        return None
    used_keys.add(key)
    return {
        "source_path": source_path,
        "source_kind": "Wikimedia Commons",
        "source_page": str(page.get("title") or title),
        "source_url": str(info.get("descriptionurl") or ""),
        "title": spec.get("display") or title,
        "artist": spec.get("artist") or plain_text(
            (ext.get("Artist") or {}).get("value") or "Unknown"),
        "license": license_name,
        "source_duration": probe["duration"],
        "start_fraction": float(spec.get("start_fraction") or 0.25),
    }


def resolve_archive(spec, used_keys):
    identifier = spec["identifier"]
    key = "archive:" + identifier + ":" + str(spec.get("file") or "")
    if key in used_keys:
        return None
    try:
        data, metadata, files, license_url = archive_info(identifier)
    except Exception as error:
        print("  " + identifier + ": metadata failed: " + str(error), flush=True)
        return None
    if not is_open_license(license_url):
        print("  " + identifier + ": licence " + license_url + " is not open",
              flush=True)
        return None
    title = plain_text(metadata.get("title") or identifier)
    creator = plain_text(metadata.get("creator") or "Unknown")
    subject = plain_text(metadata.get("subject") or "")
    description = plain_text(metadata.get("description") or "")
    if not is_instrumental(title, description, subject):
        print("  " + identifier + ": rejected by instrumental metadata", flush=True)
        return None
    wanted = str(spec.get("file") or "")
    chosen = None
    for item in files:
        name = str(item.get("name") or "")
        if not re.search(r"\.(mp3|ogg|flac|wav)$", name, re.I):
            continue
        if wanted and name != wanted:
            continue
        try:
            size = int(item.get("size") or 0)
        except Exception:
            size = 0
        if not 300_000 <= size <= MAX_SOURCE_BYTES:
            continue
        try:
            duration = float(item.get("length") or 0)
        except Exception:
            duration = 0.0
        if duration < MIN_SOURCE_SECONDS:
            continue
        chosen = item
        if name.lower().endswith(".mp3"):
            break
    if not chosen:
        print("  " + identifier + ": no suitable audio file", flush=True)
        return None
    name = str(chosen.get("name"))
    size = int(chosen.get("size") or 0)
    duration = float(chosen.get("length") or 0)
    url = ARCHIVE_DOWNLOAD + urllib.parse.quote(identifier) + "/" + urllib.parse.quote(name)
    suffix = Path(name).suffix or ".mp3"
    source_path = OPEN_DIR / (re.sub(r"[^a-z0-9]+", "-", identifier.lower())[:50]
                              + suffix)
    print("  downloading " + identifier + "/" + name + " ("
          + format(size / 1_000_000.0, ".1f") + " MB, "
          + format(duration, ".1f") + " s, " + license_url + ")", flush=True)
    try:
        download(url, source_path)
        probe = ffprobe(source_path)
    except Exception as error:
        source_path.unlink(missing_ok=True)
        print("  " + identifier + ": download/probe failed: " + str(error),
              flush=True)
        return None
    if probe["duration"] < MIN_SOURCE_SECONDS:
        source_path.unlink(missing_ok=True)
        print("  " + identifier + ": actual duration too short", flush=True)
        return None
    used_keys.add(key)
    return {
        "source_path": source_path,
        "source_kind": "Internet Archive",
        "source_page": "https://archive.org/details/" + identifier,
        "source_url": "https://archive.org/details/" + identifier,
        "title": spec.get("display") or name,
        "artist": spec.get("artist") or creator,
        "license": spec.get("license") or license_url,
        "source_duration": probe["duration"],
        "start_fraction": float(spec.get("start_fraction") or 0.25),
    }


def resolve_spec(spec, used_keys):
    if spec["kind"] == "wikimedia":
        return resolve_wikimedia(spec, used_keys)
    return resolve_archive(spec, used_keys)


# ---------------------------------------------------------------------------
# Download and FFmpeg mastering
# ---------------------------------------------------------------------------
def download(url, path, max_bytes=MAX_SOURCE_BYTES):
    part = path.with_suffix(path.suffix + ".part")
    last_error = None
    for attempt in range(3):
        written = 0
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT,
                "Accept": "*/*",
            })
            with urllib.request.urlopen(request, timeout=180) as response, open(part, "wb") as handle:
                length = int(response.headers.get("Content-Length") or 0)
                if length > max_bytes:
                    raise RuntimeError("file is too heavy: " + str(length))
                while True:
                    chunk = response.read(512 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > max_bytes:
                        handle.close()
                        part.unlink(missing_ok=True)
                        raise RuntimeError("file exceeded the size ceiling")
                    handle.write(chunk)
            if written < 100_000:
                part.unlink(missing_ok=True)
                raise RuntimeError("download truncated at " + str(written) + " bytes")
            part.replace(path)
            return written
        except Exception as error:
            last_error = error
            part.unlink(missing_ok=True)
            if attempt < 2:
                time.sleep(5 * (attempt + 1))
    raise RuntimeError("download failed: " + str(last_error))


def ffprobe(path):
    result = subprocess.run([
        "ffprobe", "-v", "error",
        "-show_entries",
        "stream=codec_type,codec_name,sample_rate,channels,duration:format=duration,size",
        "-of", "json", str(path),
    ], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("ffprobe failed\n" + result.stderr[-2000:])
    data = json.loads(result.stdout)
    audio = next((stream for stream in data.get("streams", [])
                  if stream.get("codec_type") == "audio"), None)
    if not audio:
        raise RuntimeError("no audio stream: " + str(path))
    duration = 0.0
    try:
        duration = float((data.get("format") or {}).get("duration") or 0.0)
    except Exception:
        duration = 0.0
    if duration <= 0:
        try:
            duration = float(audio.get("duration") or 0.0)
        except Exception:
            duration = 0.0
    return {
        "codec": str(audio.get("codec_name") or ""),
        "sample_rate": int(audio.get("sample_rate") or 0),
        "channels": int(audio.get("channels") or 0),
        "duration": duration,
        "bytes": Path(path).stat().st_size,
    }


def choose_start(duration, fraction):
    start = max(0.0, float(duration) * float(fraction))
    if start + SOURCE_WINDOW + 1.0 > duration:
        start = max(0.0, duration - SOURCE_WINDOW - 1.0)
    return round(start, 3)


def render_loop(source, pre_wav, start):
    graph = (
        "[0:a]asetpts=PTS-STARTPTS,aresample=" + str(SAMPLE_RATE)
        + ",aformat=sample_rates=" + str(SAMPLE_RATE)
        + ":channel_layouts=stereo,asplit=3[a][b][c];"
        "[a]atrim=start=0:end=2,asetpts=PTS-STARTPTS[head];"
        "[b]atrim=start=24:end=26,asetpts=PTS-STARTPTS[tail];"
        "[c]atrim=start=2:end=24,asetpts=PTS-STARTPTS[body];"
        "[tail][head]acrossfade=d=2:c1=tri:c2=tri[xf];"
        "[xf][body]concat=n=2:v=0:a=1[loop];"
        "[loop]highpass=f=150,lowpass=f=6800,"
        "aformat=sample_rates=" + str(SAMPLE_RATE)
        + ":channel_layouts=stereo[out]"
    )
    result = subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", format(start, ".3f"), "-t", str(SOURCE_WINDOW),
        "-i", str(source),
        "-filter_complex", graph,
        "-map", "[out]",
        "-c:a", "pcm_f32le",
        str(pre_wav),
    ], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("loop render failed\n" + result.stderr[-4000:])
    info = ffprobe(pre_wav)
    if abs(info["duration"] - DURATION) > 0.25:
        raise RuntimeError("loop duration " + str(info["duration"]))
    if info["sample_rate"] != SAMPLE_RATE or info["channels"] != 2:
        raise RuntimeError("loop format " + str(info))


def measure_loudness(path):
    result = subprocess.run([
        "ffmpeg", "-v", "info", "-i", str(path),
        "-af", "loudnorm=I=-20:TP=-3:LRA=6:print_format=json",
        "-f", "null", "-",
    ], capture_output=True, text=True)
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", result.stderr, re.S)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
        return {
            "i": float(data.get("input_i")),
            "tp": float(data.get("input_tp")),
            "lra": float(data.get("input_lra")),
            "thresh": float(data.get("input_thresh")),
            "offset": float(data.get("target_offset") or 0.0),
        }
    except Exception:
        return None


def master(pre_wav, out_path, track, measured):
    if measured and all(math.isfinite(measured[key]) for key in
                        ("i", "tp", "lra", "thresh", "offset")):
        norm = (
            "loudnorm=I=-20:TP=-3:LRA=6"
            ":measured_I=" + format(measured["i"], ".2f")
            + ":measured_TP=" + format(measured["tp"], ".2f")
            + ":measured_LRA=" + format(measured["lra"], ".2f")
            + ":measured_thresh=" + format(measured["thresh"], ".2f")
            + ":offset=" + format(measured["offset"], ".2f")
            + ":linear=true"
        )
    else:
        norm = "loudnorm=I=-20:TP=-3:LRA=6"
    result = subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(pre_wav),
        "-af", norm,
        "-ar", str(SAMPLE_RATE),
        "-ac", "2",
        "-c:a", "libmp3lame",
        "-b:a", MP3_BITRATE,
        "-id3v2_version", "3",
        "-metadata", "title=" + track["title"],
        "-metadata", "artist=" + track["artist"],
        "-metadata", "album=Yoursanctuary — Twin Peaks Ambient",
        "-metadata", "comment=Open recording, seamless 24 s loop, audio-v2",
        str(out_path),
    ], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("master failed\n" + result.stderr[-4000:])


def verify_final(path):
    info = ffprobe(path)
    if info["codec"] != "mp3":
        raise RuntimeError(path.name + ": not mp3")
    if info["sample_rate"] != SAMPLE_RATE:
        raise RuntimeError(path.name + ": sample rate " + str(info["sample_rate"]))
    if info["channels"] != 2:
        raise RuntimeError(path.name + ": channels " + str(info["channels"]))
    if abs(info["duration"] - DURATION) > 0.25:
        raise RuntimeError(path.name + ": duration " + str(info["duration"]))
    if not 110_000 <= info["bytes"] * 8 / max(info["duration"], 0.1) <= 145_000:
        raise RuntimeError(path.name + ": bitrate outside 128k")
    loud = measure_loudness(path)
    if loud:
        if loud["tp"] > -1.0:
            raise RuntimeError(path.name + ": true peak " + str(loud["tp"]) + " clips")
        if not -24.0 <= loud["i"] <= -16.0:
            raise RuntimeError(path.name + ": loudness " + str(loud["i"]))
    info["loudness"] = loud
    return info


# ---------------------------------------------------------------------------
# S3 and report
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
        "ContentType": "audio/mpeg",
        "CacheControl": "public, max-age=31536000, immutable",
        "ContentEncoding": "identity",
    })
    print("uploaded " + key + " (" + str(path.stat().st_size) + " bytes)",
          flush=True)


def write_report(rows):
    lines = []
    lines.append("# Yoursanctuary — audio-v2: eight real twin-peaks ambient recordings")
    lines.append("")
    lines.append("Built on GitHub Actions (`ubuntu-latest`) by "
                 "`scripts/build_audio.py`. No synthesizer and no noise "
                 "generator was used. Every track is a real, openly licensed "
                 "instrumental recording, cut to a seamless 24.0 s loop with "
                 "a 2.0 s crossfade, `highpass=150`, `lowpass=6800`, "
                 "`loudnorm=I=-20:TP=-3:LRA=6`, 128 kbps, 44.1 kHz, stereo.")
    lines.append("")
    lines.append("| # | ID | Track | Artist | Licence | Source | Section | Size | LUFS | True peak |")
    lines.append("| ---: | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: |")
    for row in rows:
        track = row["track"]
        info = row["info"]
        loud = info.get("loudness") or {}
        lines.append(
            "| " + str(row["index"]) + " | `" + row["id"] + "` | "
            + track["title"] + " | " + track["artist"] + " | "
            + track["license"] + " | " + track["source_kind"] + " | "
            + format(row["start"], ".1f") + " s | "
            + format(info["bytes"] / 1000.0, ".0f") + " KB | "
            + (format(loud["i"], ".1f") if "i" in loud else "—") + " | "
            + (format(loud["tp"], ".1f") if "tp" in loud else "—") + " |")
    lines.append("")
    lines.append("Sources: " + " · ".join(
        "[" + row["track"]["title"] + "](" + row["track"]["source_url"] + ")"
        for row in rows if row["track"].get("source_url")))
    lines.append("")
    (ROOT / "audio_catalog.md").write_text("\n".join(lines), encoding="utf-8")


def main():
    if len(CURATED) != 8:
        raise RuntimeError("expected 8 curated tracks")
    if WORK.exists():
        shutil.rmtree(WORK)
    OPEN_DIR.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    search_titles = wikimedia_search()
    search_ids = archive_search()

    specs = list(CURATED) + list(SPARES)
    for title in search_titles:
        specs.append(dict(id="discovered", kind="wikimedia", title=title,
                          display=title.replace("File:", ""),
                          artist="", license="", start_fraction=0.25))
    for identifier in search_ids:
        specs.append(dict(id="discovered", kind="archive", identifier=identifier,
                          file="", display=identifier, artist="",
                          license="", start_fraction=0.25))

    used_keys = set()
    rows = []
    for spec in specs:
        if len(rows) >= 8:
            break
        print("resolving " + str(spec.get("title") or spec.get("identifier")),
              flush=True)
        track = resolve_spec(spec, used_keys)
        if not track:
            continue
        index = len(rows) + 1
        out_id = "tp-" + format(index, "02d")
        start = choose_start(track["source_duration"], track["start_fraction"])
        pre_wav = WORK / (out_id + "-pre.wav")
        out_path = OUT / (out_id + ".mp3")
        print("  " + out_id + " <- " + track["title"] + " ("
              + track["source_kind"] + "), start " + format(start, ".1f") + " s",
              flush=True)
        render_loop(track["source_path"], pre_wav, start)
        measured = measure_loudness(pre_wav)
        if measured:
            print("  pre-master: I=" + format(measured["i"], ".1f")
                  + " TP=" + format(measured["tp"], ".1f"), flush=True)
        master(pre_wav, out_path, track, measured)
        info = verify_final(out_path)
        track["source_path"].unlink(missing_ok=True)
        pre_wav.unlink(missing_ok=True)
        rows.append({"index": index, "id": out_id, "track": track,
                     "start": start, "info": info})

    if len(rows) != 8:
        raise RuntimeError("only " + str(len(rows)) + "/8 tracks were built")
    if len(set(row["track"]["source_page"] for row in rows)) != 8:
        raise RuntimeError("duplicate source recording")

    s3 = s3_client()
    for row in rows:
        upload(s3, OUT / (row["id"] + ".mp3"), S3_PREFIX + "/" + row["id"] + ".mp3")
    write_report(rows)

    print("", flush=True)
    print("audio-v2 built: 8 real open recordings, 24.0 s, 128 kbps", flush=True)
    for row in rows:
        info = row["info"]
        print("  " + row["id"] + " " + row["track"]["title"] + " | "
              + row["track"]["license"] + " | "
              + format(info["bytes"] / 1000.0, ".0f") + " KB", flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("FATAL: " + str(error), flush=True)
        sys.exit(1)

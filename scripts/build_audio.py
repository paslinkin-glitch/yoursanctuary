#!/usr/bin/env python3
"""Build the sixteen twin-peaks ambient tracks for audio-v2 (cloud only).

The script runs on `.github/workflows/build-audio.yml` (`ubuntu-latest`) and
never on the owner's machine.

Sound direction from the concept
--------------------------------
Instrumental dark jazz / slow northern ambience without words, in the spirit
of Angelo Badalamenti: warm muted electric piano, deep double bass, velvet
pads and the living noise of ocean, wind and rain.

For every track:
  1. Best effort: find a CC0 / public-domain nature or piano recording on
     Wikimedia Commons or the Internet Archive and use it as a quiet bed.
  2. Always build the musical layers with a multi-layer FFmpeg synthesis:
     slow minor/major seventh chords, a bass line inside 140-220 Hz, pads,
     and organic surf / forest wind / rain.
  3. Cut a seamless 24.0 s loop with a 2.0 s crossfade, then master with
     highpass=135, lowpass=7200 and loudnorm=I=-19:TP=-3:LRA=7.
  4. Encode 192 kbps, 44.1 kHz, stereo MP3 into s3://.../audio-v2/.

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
WORK = ROOT / "audio-work-v9"
OPEN_DIR = WORK / "open"
OUT = WORK / "audio-v2"

S3_BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru").rstrip("/")
S3_PREFIX = "audio-v2"

DURATION = 24.0
CROSSFADE = 2.0
SYNTH_DURATION = DURATION + CROSSFADE
SAMPLE_RATE = 44100
MP3_BITRATE = "192k"
USER_AGENT = (
    "YoursanctuaryAudio/9.0 (https://yoursanctuary.ru; "
    "contact@yoursanctuary.ru) python-urllib"
)
TRY_OPEN_AUDIO = os.environ.get("TRY_OPEN_AUDIO", "1").strip() not in {"0", "false", "no"}

TRACKS = [
    # ------------------------------------------------------------------ shadow
    dict(id="tp-shadow-01", group="shadow", title="Wind Between the Pines",
         bass=146.83, chord=[146.83, 174.61, 220.00, 261.63], pulse=8.0,
         nature="wind_rain", vibes=False, seed=11),
    dict(id="tp-shadow-02", group="shadow", title="Rain on Old Needles",
         bass=220.00, chord=[220.00, 261.63, 329.63, 392.00], pulse=6.0,
         nature="rain_wind", vibes=False, seed=12),
    dict(id="tp-shadow-03", group="shadow", title="Forest Breath",
         bass=174.61, chord=[174.61, 207.65, 261.63, 311.13], pulse=8.0,
         nature="wind", vibes=False, seed=13),
    dict(id="tp-shadow-04", group="shadow", title="Dark Moss Rain",
         bass=164.81, chord=[164.81, 196.00, 246.94, 293.66], pulse=6.0,
         nature="rain", vibes=False, seed=14),
    # ------------------------------------------------------------------- water
    dict(id="tp-water-01", group="water", title="Under the Dark Water",
         bass=146.83, chord=[146.83, 174.61, 220.00, 261.63], pulse=6.0,
         nature="ocean", vibes=False, seed=21),
    dict(id="tp-water-02", group="water", title="River of Stones",
         bass=196.00, chord=[196.00, 233.08, 293.66, 349.23], pulse=8.0,
         nature="river", vibes=False, seed=22),
    dict(id="tp-water-03", group="water", title="Ocean Without Shore",
         bass=220.00, chord=[220.00, 261.63, 329.63, 392.00], pulse=6.0,
         nature="ocean", vibes=False, seed=23),
    dict(id="tp-water-04", group="water", title="Tide in the Gorge",
         bass=164.81, chord=[164.81, 196.00, 246.94, 293.66], pulse=8.0,
         nature="river", vibes=False, seed=24),
    # -------------------------------------------------------------------- calm
    dict(id="tp-calm-01", group="calm", title="Warm Rain on Glass",
         bass=174.61, chord=[174.61, 220.00, 261.63, 329.63], pulse=6.0,
         nature="rain", vibes=False, seed=31),
    dict(id="tp-calm-02", group="calm", title="The Quiet Room",
         bass=196.00, chord=[196.00, 246.94, 293.66, 369.99], pulse=8.0,
         nature="air", vibes=False, seed=32),
    dict(id="tp-calm-03", group="calm", title="Slow Light",
         bass=220.00, chord=[220.00, 261.63, 329.63, 392.00], pulse=6.0,
         nature="air", vibes=False, seed=33),
    dict(id="tp-calm-04", group="calm", title="A Piano in the Fog",
         bass=146.83, chord=[146.83, 174.61, 220.00, 261.63], pulse=8.0,
         nature="rain_air", vibes=False, seed=34),
    # -------------------------------------------------------------------- path
    dict(id="tp-path-01", group="path", title="Open Horizon",
         bass=196.00, chord=[196.00, 246.94, 293.66, 369.99], pulse=6.0,
         nature="air", vibes=True, seed=41),
    dict(id="tp-path-02", group="path", title="Vibraphone Dawn",
         bass=146.83, chord=[146.83, 185.00, 220.00, 277.18], pulse=8.0,
         nature="air", vibes=True, seed=42),
    dict(id="tp-path-03", group="path", title="North Road",
         bass=164.81, chord=[164.81, 196.00, 246.94, 293.66], pulse=6.0,
         nature="wind", vibes=True, seed=43),
    dict(id="tp-path-04", group="path", title="Light Through the Pass",
         bass=220.00, chord=[220.00, 261.63, 329.63, 392.00], pulse=8.0,
         nature="air", vibes=True, seed=44),
]

OPEN_TERMS = {
    "shadow": "forest rain wind ambience",
    "water": "ocean waves river ambience",
    "calm": "rain ambience piano",
    "path": "wind ambience dawn",
}


# ---------------------------------------------------------------------------
# validation
# ---------------------------------------------------------------------------
def validate_tracks():
    if len(TRACKS) != 16:
        raise RuntimeError("track count is " + str(len(TRACKS)) + ", expected 16")
    ids = [track["id"] for track in TRACKS]
    if len(set(ids)) != 16:
        raise RuntimeError("duplicate track id")
    groups = {}
    for track in TRACKS:
        groups[track["group"]] = groups.get(track["group"], 0) + 1
        if not 140.0 <= float(track["bass"]) <= 220.0:
            raise RuntimeError(track["id"] + " bass outside 140-220 Hz")
        if len(track["chord"]) < 3:
            raise RuntimeError(track["id"] + " chord is too thin")
        if DURATION % track["pulse"] != 0:
            raise RuntimeError(track["id"] + " pulse does not divide 24 s")
        if not track["title"]:
            raise RuntimeError(track["id"] + " has no title")
    expected = {"shadow": 4, "water": 4, "calm": 4, "path": 4}
    if groups != expected:
        raise RuntimeError("group distribution " + str(groups) + " != " + str(expected))


# ---------------------------------------------------------------------------
# http and open CC0 beds
# ---------------------------------------------------------------------------
def http_json(url, params=None, timeout=45):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as error:
        raise RuntimeError("HTTP " + str(error.code) + " " + str(error.reason))
    except Exception as error:
        raise RuntimeError(str(error))


def download(url, path, max_bytes=40_000_000, timeout=90):
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "*/*",
    })
    part = path.with_suffix(path.suffix + ".part")
    written = 0
    with urllib.request.urlopen(request, timeout=timeout) as response, open(part, "wb") as handle:
        length = int(response.headers.get("Content-Length") or 0)
        if length > max_bytes:
            raise RuntimeError("open bed is too heavy: " + str(length))
        while True:
            chunk = response.read(512 * 1024)
            if not chunk:
                break
            written += len(chunk)
            if written > max_bytes:
                handle.close()
                part.unlink(missing_ok=True)
                raise RuntimeError("open bed exceeded the ceiling")
            handle.write(chunk)
    if written < 20_000:
        part.unlink(missing_ok=True)
        raise RuntimeError("open bed download truncated")
    part.replace(path)
    return path


def is_free_license(value):
    lowered = str(value or "").lower()
    return ("cc0" in lowered or "public domain" in lowered
            or lowered.strip() in {"pd", "pdm", "publicdomain"})


def wikimedia_bed(term, destination):
    """Search Wikimedia Commons for a CC0 / public-domain audio file."""
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": "filetype:audio " + term,
        "gsrnamespace": "6",
        "gsrlimit": "8",
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
    }
    data = http_json("https://commons.wikimedia.org/w/api.php", params)
    pages = (data.get("query") or {}).get("pages") or {}
    for page in pages.values():
        info = (page.get("imageinfo") or [{}])[0]
        mime = str(info.get("mime") or "")
        size = int(info.get("size") or 0)
        license_name = str(((info.get("extmetadata") or {}).get("LicenseShortName") or {}).get("value") or "")
        if mime not in {"audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav", "audio/flac"}:
            continue
        if size <= 0 or size > 40_000_000:
            continue
        if not is_free_license(license_name):
            continue
        url = str(info.get("url") or "")
        if not url.startswith("https://"):
            continue
        suffix = Path(urllib.parse.urlparse(url).path).suffix or ".ogg"
        try:
            return download(url, destination.with_suffix(suffix)), "wikimedia:" + license_name
        except Exception as error:
            print("  open bed rejected (wikimedia): " + str(error), flush=True)
    return None, ""


def archive_bed(term, destination):
    """Search the Internet Archive for a public-domain / CC0 audio file."""
    query = (
        'mediatype:audio AND collection:field-recordings '
        'AND (licenseurl:*publicdomain* OR licenseurl:*cc0*) '
        'AND (' + term.replace(" ", " OR ") + ")"
    )
    params = {
        "q": query,
        "fl": "identifier",
        "rows": "6",
        "page": "1",
        "output": "json",
    }
    data = http_json("https://archive.org/advancedsearch.php", params)
    docs = ((data.get("response") or {}).get("docs")) or []
    for doc in docs:
        identifier = str(doc.get("identifier") or "")
        if not identifier:
            continue
        try:
            meta = http_json("https://archive.org/metadata/" + urllib.parse.quote(identifier))
        except Exception:
            continue
        for item in meta.get("files") or []:
            name = str(item.get("name") or "")
            fmt = str(item.get("format") or "").lower()
            size = int(item.get("size") or 0)
            if not re.search(r"\.(mp3|ogg|wav|flac)$", name, re.I):
                continue
            if "mp3" not in fmt and "ogg" not in fmt and "wav" not in fmt and "flac" not in fmt:
                continue
            if size <= 0 or size > 40_000_000:
                continue
            url = "https://archive.org/download/" + urllib.parse.quote(identifier) + "/" + urllib.parse.quote(name)
            suffix = Path(name).suffix or ".mp3"
            try:
                return download(url, destination.with_suffix(suffix)), "archive:" + identifier
            except Exception as error:
                print("  open bed rejected (archive): " + str(error), flush=True)
    return None, ""


OPEN_CACHE = {}


def audio_ok(path):
    cmd = [
        "ffprobe", "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_type:format=duration",
        "-of", "json", str(path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        return False
    try:
        data = json.loads(result.stdout)
        if not data.get("streams"):
            return False
        return float((data.get("format") or {}).get("duration") or 0) >= 1.0
    except Exception:
        return False


def find_open_bed(track):
    if not TRY_OPEN_AUDIO:
        return None, "synth"
    group = track["group"]
    if group in OPEN_CACHE:
        cached = OPEN_CACHE[group]
        return cached if cached else (None, "synth")
    term = OPEN_TERMS[group]
    destination = OPEN_DIR / (group + "-bed")
    for finder in (wikimedia_bed, archive_bed):
        try:
            path, source = finder(term, destination)
        except Exception as error:
            print("  open search failed (" + group + "): " + str(error), flush=True)
            continue
        if path and audio_ok(path):
            OPEN_CACHE[group] = (path, source)
            print("  open bed for " + group + ": " + source + " (" + path.name + ")",
                  flush=True)
            return path, source
        if path:
            print("  open bed rejected (no audio stream): " + path.name, flush=True)
            path.unlink(missing_ok=True)
    OPEN_CACHE[group] = None
    return None, "synth"


# ---------------------------------------------------------------------------
# FFmpeg synthesis
# ---------------------------------------------------------------------------
def expr_sum(notes, scale, envelope):
    terms = []
    for index, note in enumerate(notes):
        gain = 1.0 if index == 0 else max(0.32, 0.78 - index * 0.14)
        terms.append(format(gain, ".3f") + "*sin(2*PI*" + format(note, ".2f") + "*t)")
    return "(" + "+".join(terms) + ")*" + format(scale, ".4f") + "*" + envelope


def periodic_envelope(pulse, decay, shift=0.0):
    # No comma in the expression, so it is safe inside -filter_complex.
    p = format(pulse, ".3f")
    clock = "t" if not shift else "(t+" + format(shift, ".3f") + ")"
    return ("exp(-" + format(decay, ".3f") + "*(" + clock + "-" + p
            + "*floor(" + clock + "/" + p + ")))")


def chord_expr(track, offset, scale, decay):
    pulse = float(track["pulse"])
    # The first chord supplies the attack; the second one breathes underneath
    # it half a pulse later, so the loop never lands on a hard downbeat.
    shift = pulse / 2.0 if offset else 0.0
    notes = track["chord"]
    terms = []
    for index, note in enumerate(notes):
        gain = max(0.28, 0.62 - index * 0.12) if offset else max(0.32, 0.78 - index * 0.14)
        terms.append(format(gain, ".3f") + "*sin(2*PI*"
                     + format(note, ".2f") + "*t)")
    return ("(" + "+".join(terms) + ")*" + format(scale, ".4f") + "*"
            + periodic_envelope(pulse, decay, shift))


def pad_expr(track):
    notes = track["chord"]
    terms = []
    for index, note in enumerate(notes):
        terms.append(format(0.8 - index * 0.12, ".3f") + "*sin(2*PI*"
                     + format(note, ".2f") + "*t)")
    return ("(" + "+".join(terms) + ")*0.070*(0.62+0.38*sin(2*PI*t/12))")


def vibes_expr(track):
    notes = [note * 2.0 for note in track["chord"][:3]]
    terms = []
    for index, note in enumerate(notes):
        terms.append(format(0.9 - index * 0.18, ".3f") + "*sin(2*PI*"
                     + format(note, ".2f") + "*t)*exp(-4.2*(t-3*floor(t/3)))")
    return "(" + "+".join(terms) + ")*0.060"


def nature_input(track, offset=0):
    color = "pink"
    amplitude = 0.16
    if track["nature"] in {"ocean"}:
        color = "brown"
        amplitude = 0.22
    return ("anoisesrc=color=" + color + ":amplitude=" + format(amplitude, ".3f")
            + ":sample_rate=" + str(SAMPLE_RATE) + ":d=" + str(SYNTH_DURATION)
            + ":seed=" + str(track["seed"] + offset))


def build_graph(track, open_path):
    """Return (input_args, filter_complex)."""
    inputs = [
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i", nature_input(track)],
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i", nature_input(track, 97)],
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i",
         "aevalsrc=0.160*sin(2*PI*" + format(track["bass"], ".2f")
         + "*t)*(0.55+0.45*sin(2*PI*t/8)):s=" + str(SAMPLE_RATE)
         + ":d=" + str(SYNTH_DURATION)],
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i",
         "aevalsrc=" + chord_expr(track, 0, 0.16, 2.1) + ":s=" + str(SAMPLE_RATE)
         + ":d=" + str(SYNTH_DURATION)],
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i",
         "aevalsrc=" + chord_expr(track, 1, 0.10, 1.8) + ":s=" + str(SAMPLE_RATE)
         + ":d=" + str(SYNTH_DURATION)],
        ["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i",
         "aevalsrc=" + pad_expr(track) + ":s=" + str(SAMPLE_RATE)
         + ":d=" + str(SYNTH_DURATION)],
    ]
    if track["vibes"]:
        inputs.append(["-f", "lavfi", "-t", str(SYNTH_DURATION), "-i",
                       "aevalsrc=" + vibes_expr(track) + ":s=" + str(SAMPLE_RATE)
                       + ":d=" + str(SYNTH_DURATION)])
    if open_path:
        inputs.append(["-stream_loop", "-1", "-t", str(SYNTH_DURATION),
                       "-i", str(open_path)])

    chains = []
    labels = []

    nature = track["nature"]
    first = "[0:a]"
    if nature == "ocean":
        chains.append(first + "highpass=f=120,lowpass=f=900,"
                      "tremolo=f=0.10:d=0.62,volume=0.42[n1]")
    elif nature == "river":
        chains.append(first + "highpass=f=280,lowpass=f=2800,"
                      "tremolo=f=0.16:d=0.22,volume=0.34[n1]")
    elif nature == "wind_rain":
        chains.append(first + "highpass=f=180,lowpass=f=1400,"
                      "tremolo=f=0.10:d=0.52,volume=0.34[n1]")
    elif nature == "rain_wind":
        chains.append(first + "highpass=f=900,lowpass=f=6200,"
                      "tremolo=f=0.12:d=0.18,volume=0.24[n1]")
    elif nature == "rain":
        chains.append(first + "highpass=f=1500,lowpass=f=7600,volume=0.26[n1]")
    elif nature == "rain_air":
        chains.append(first + "highpass=f=1000,lowpass=f=7000,"
                      "tremolo=f=0.10:d=0.18,volume=0.22[n1]")
    else:
        chains.append(first + "highpass=f=220,lowpass=f=2200,"
                      "tremolo=f=0.10:d=0.30,volume=0.20[n1]")
    labels.append("[n1]")

    second = "[1:a]"
    if nature == "ocean":
        chains.append(second + "highpass=f=1800,lowpass=f=7200,"
                      "tremolo=f=0.11:d=0.25,volume=0.10[n2]")
    elif nature == "river":
        chains.append(second + "highpass=f=1200,lowpass=f=7200,volume=0.115[n2]")
    elif nature in {"rain", "rain_wind", "rain_air"}:
        chains.append(second + "highpass=f=2200,lowpass=f=7800,volume=0.095[n2]")
    elif nature == "wind_rain":
        chains.append(second + "highpass=f=2000,lowpass=f=7600,volume=0.075[n2]")
    else:
        chains.append(second + "highpass=f=1200,lowpass=f=6000,"
                      "tremolo=f=0.10:d=0.25,volume=0.075[n2]")
    labels.append("[n2]")

    chains.append("[2:a]highpass=f=140,lowpass=f=260,volume=0.26[bass]")
    labels.append("[bass]")
    chains.append("[3:a]lowpass=f=1400,chorus=0.6:0.9:50|60:0.4|0.32:0.25|0.4:2|1.3,"
                  "volume=0.30[chord1]")
    labels.append("[chord1]")
    chains.append("[4:a]lowpass=f=1100,chorus=0.5:0.9:70|90:0.35|0.28:0.2|0.3:2|1.1,"
                  "volume=0.18[chord2]")
    labels.append("[chord2]")
    chains.append("[5:a]lowpass=f=900,chorus=0.5:0.9:40|55:0.3|0.24:0.15|0.22:2|1.2,"
                  "volume=0.30[pad]")
    labels.append("[pad]")

    next_index = 6
    if track["vibes"]:
        chains.append("[" + str(next_index) + ":a]lowpass=f=3200,"
                      "aecho=0.7:0.6:18|31:0.25|0.18,volume=0.28[vibes]")
        labels.append("[vibes]")
        next_index += 1

    if open_path:
        chains.append("[" + str(next_index) + ":a]atrim=start=0:end="
                      + str(SYNTH_DURATION) + ",asetpts=PTS-STARTPTS,"
                      "aresample=" + str(SAMPLE_RATE) + ","
                      "aformat=sample_rates=" + str(SAMPLE_RATE)
                      + ":channel_layouts=mono,volume=0.14[open]")
        labels.append("[open]")

    chains.append("".join(labels) + "amix=inputs=" + str(len(labels))
                  + ":normalize=0:duration=longest[mix]")
    chains.append("[mix]asplit=3[m1][m2][m3]")
    chains.append("[m1]atrim=start=0:end=2,asetpts=PTS-STARTPTS[head]")
    chains.append("[m2]atrim=start=22:end=24,asetpts=PTS-STARTPTS[tail]")
    chains.append("[m3]atrim=start=2:end=24,asetpts=PTS-STARTPTS[body]")
    chains.append("[tail][head]acrossfade=d=2:c1=tri:c2=tri[xf]")
    chains.append("[xf][body]concat=n=2:v=0:a=1[loop]")
    chains.append("[loop]aformat=sample_fmts=fltp:channel_layouts=stereo,"
                  "stereowiden=delay=20:feedback=0.28:crossfeed=0.28:drymix=0.82,"
                  "highpass=f=135,lowpass=f=7200,"
                  "loudnorm=I=-19:TP=-3:LRA=7[out]")
    return inputs, ";".join(chains)


def render(track, open_path, out_path):
    inputs, graph = build_graph(track, open_path)
    cmd = ["ffmpeg", "-y", "-v", "error"]
    for input_args in inputs:
        cmd += input_args
    cmd += [
        "-filter_complex", graph,
        "-map", "[out]",
        "-t", format(DURATION, ".3f"),
        "-ar", str(SAMPLE_RATE),
        "-ac", "2",
        "-c:a", "libmp3lame",
        "-b:a", MP3_BITRATE,
        "-id3v2_version", "3",
        "-metadata", "title=" + track["title"],
        "-metadata", "artist=Yoursanctuary",
        "-metadata", "album=Twin Peaks Ambient",
        "-metadata", "comment=Instrumental twin-peaks ambient, seamless 24 s loop",
        str(out_path),
    ]
    print("  $ ffmpeg -filter_complex ... -> " + out_path.name, flush=True)
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("ffmpeg failed for " + track["id"] + "\n"
                           + result.stderr[-4000:])


def ffprobe(path):
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate:format=duration,size,bit_rate",
        "-of", "json", str(path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError("ffprobe failed\n" + result.stderr[-2000:])
    data = json.loads(result.stdout)
    stream = next((item for item in data.get("streams", [])
                   if item.get("codec_name") == "mp3"), None)
    if not stream:
        stream = (data.get("streams") or [{}])[0]
    return {
        "codec": str(stream.get("codec_name") or ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "bit_rate": int(stream.get("bit_rate") or (data.get("format") or {}).get("bit_rate") or 0),
        "duration": float((data.get("format") or {}).get("duration") or 0),
        "bytes": int((data.get("format") or {}).get("size") or Path(path).stat().st_size),
    }


def loudness(path):
    cmd = [
        "ffmpeg", "-v", "info", "-i", str(path),
        "-af", "loudnorm=print_format=json", "-f", "null", "-",
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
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
        }
    except Exception:
        return None


def verify(path):
    info = ffprobe(path)
    if info["codec"] != "mp3":
        raise RuntimeError(path.name + ": not mp3")
    if info["sample_rate"] != SAMPLE_RATE:
        raise RuntimeError(path.name + ": sample rate " + str(info["sample_rate"]))
    if info["channels"] != 2:
        raise RuntimeError(path.name + ": channels " + str(info["channels"]))
    if abs(info["duration"] - DURATION) > 0.25:
        raise RuntimeError(path.name + ": duration " + str(info["duration"]))
    if not 170_000 <= info["bit_rate"] <= 215_000:
        raise RuntimeError(path.name + ": bitrate " + str(info["bit_rate"]))
    loud = loudness(path)
    if loud:
        if loud["tp"] > -1.0:
            raise RuntimeError(path.name + ": true peak " + str(loud["tp"]) + " clips")
        if not -24.0 <= loud["i"] <= -14.0:
            raise RuntimeError(path.name + ": loudness " + str(loud["i"]) + " outside target")
    info["loudness"] = loud
    return info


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
        "ContentType": "audio/mpeg",
        "CacheControl": "public, max-age=31536000, immutable",
        "ContentEncoding": "identity",
    })
    print("uploaded " + key + " (" + str(path.stat().st_size) + " bytes)", flush=True)


# ---------------------------------------------------------------------------
# report and main
# ---------------------------------------------------------------------------
def write_report(rows):
    lines = []
    lines.append("# Yoursanctuary вЂ” audio-v2: sixteen twin-peaks ambient tracks")
    lines.append("")
    lines.append("Built on GitHub Actions (`ubuntu-latest`) by "
                 "`scripts/build_audio.py`. Every file is a seamless 24.0 s loop, "
                 "192 kbps, 44.1 kHz, stereo MP3 with a 2.0 s crossfade, "
                 "`highpass=135`, `lowpass=7200` and "
                 "`loudnorm=I=-19:TP=-3:LRA=7`.")
    lines.append("")
    lines.append("| Track | Group | Title | Source | Duration | Bitrate | LUFS | True peak | Size |")
    lines.append("| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |")
    for row in rows:
        loud = row["info"].get("loudness") or {}
        lines.append("| `" + row["track"]["id"] + "` | " + row["track"]["group"]
                     + " | " + row["track"]["title"] + " | " + row["source"]
                     + " | " + format(row["info"]["duration"], ".2f") + " s | "
                     + str(round(row["info"]["bit_rate"] / 1000.0)) + " kbps | "
                     + (format(loud["i"], ".1f") if "i" in loud else "вЂ”") + " | "
                     + (format(loud["tp"], ".1f") if "tp" in loud else "вЂ”") + " | "
                     + format(row["info"]["bytes"] / 1_000_000.0, ".2f") + " MB |")
    lines.append("")
    lines.append("Nature and piano beds are used only when a CC0 or public-domain "
                 "recording was found on Wikimedia Commons or the Internet "
                 "Archive; the rest is the layered FFmpeg synthesis (slow "
                 "seventh chords, warm electric piano, 140вЂ“220 Hz double bass, "
                 "velvet pads, surf, wind and rain).")
    lines.append("")
    (ROOT / "audio_catalog.md").write_text("\n".join(lines), encoding="utf-8")


def main():
    validate_tracks()
    if WORK.exists():
        shutil.rmtree(WORK)
    OPEN_DIR.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    s3 = s3_client()
    rows = []
    for track in TRACKS:
        print("building " + track["id"] + " (" + track["group"] + ")", flush=True)
        open_path, source = find_open_bed(track)
        out_path = OUT / (track["id"] + ".mp3")
        render(track, open_path, out_path)
        info = verify(out_path)
        rows.append({"track": track, "source": source, "info": info})
        print("  " + track["id"] + ": " + format(info["duration"], ".2f") + " s, "
              + str(info["channels"]) + " ch, " + str(info["sample_rate"]) + " Hz, "
              + str(round(info["bit_rate"] / 1000.0)) + " kbps, "
              + format(info["bytes"] / 1_000_000.0, ".2f") + " MB", flush=True)

    for row in rows:
        upload(s3, OUT / (row["track"]["id"] + ".mp3"),
               S3_PREFIX + "/" + row["track"]["id"] + ".mp3")
    write_report(rows)
    print("", flush=True)
    print("audio-v2 built: 16 seamless tracks, " + str(DURATION) + " s each",
          flush=True)
    for row in rows:
        print("  " + row["track"]["id"] + " " + row["source"], flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("FATAL: " + str(error), flush=True)
        sys.exit(1)

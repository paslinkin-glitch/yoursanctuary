#!/usr/bin/env python3
"""Encode the v2 music and ambience beds in the cloud and publish them to S3.

Cloud-only, GitHub Actions (`ubuntu-latest`): the raw 256 kbps sources live in
`s3://digital-sanctuary/source-audio-v2/`, the runner reads them there, renders
seamless AAC-LC loops with FFmpeg and writes the public release keys:

    audio-v2/music/<name>.m4a   160 kbps, -16 LUFS
    audio-v2/amb/<name>.m4a     128 kbps, -16 LUFS   (the engine holds it 14 dB down)

Every master is a click-free loop: the tail is crossfaded onto the head, so the
end of the file continues into its own beginning. Every rendered file is then
measured again: it must land on -16 LUFS (EBU R128) within 0.8 LU and keep a
true peak at or below -1 dBTP. Sizes, codecs, durations, public HEAD, MIME and
CORS are verified in the runner before the report is written. Nothing outside
`audio-v2/` is touched and nothing is deleted.

`--verify-only` downloads the fourteen published masters and checks the same
loudness and peak limits without re-encoding anything.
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


BUCKET = "digital-sanctuary"
ENDPOINT = "https://s3.twcstorage.ru"
REGION = "ru-1"
PUBLIC_BASE = ENDPOINT + "/" + BUCKET + "/"
SOURCE_PREFIX = "source-audio-v2/"
CACHE_CONTROL = "public, max-age=31536000, immutable"
ORIGIN = "https://yoursanctuary.ru"
USER_AGENT = "YoursanctuaryAudioBot/v2 (+https://yoursanctuary.ru; cloud audio renderer)"
SAMPLE_RATE = 44100
CHANNELS = 2
TARGET_PEAK = -2.0
MUSIC_LOUDNESS = -16.0
AMB_LOUDNESS = -16.0
MUSIC_BITRATE = "160k"
AMB_BITRATE = "128k"
TARGET_LUFS_TOLERANCE = 0.8
TARGET_TP_CEILING = -1.0
MAX_NORMALISE_PASSES = 8

# name, kind, source object, crossfade seconds. The crossfade is the seam: the
# last `loop` seconds of the take fade into its first `loop` seconds.
MUSIC = [
    ("journey", "music/journey.mp3", 4.0),
    ("tension", "music/tension.mp3", 4.0),
    ("abyss", "music/abyss.mp3", 4.0),
    ("stars_dark", "music/stars_dark.mp3", 4.0),
    ("stars_rise", "music/stars_rise.mp3", 4.0),
    ("stars_light", "music/stars_light.mp3", 4.0),
    ("hope", "music/hope.mp3", 4.0),
]

AMBIENCE = [
    ("wind", "amb/wind.mp3", 2.0),
    ("rain", "amb/rain.mp3", 2.0),
    ("river", "amb/river.mp3", 2.0),
    ("ocean", "amb/ocean.mp3", 2.0),
    ("fire", "amb/fire.mp3", 2.0),
    ("night", "amb/night.mp3", 2.0),
    ("space", "amb/space.mp3", 2.0),
]

MIN_SIZE = {"music": 180_000, "amb": 24_000}


class BuildError(RuntimeError):
    pass


def log(message):
    print(message, flush=True)


def run(command, capture=True):
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
        check=False,
    )
    if result.returncode != 0:
        tail = (result.stderr or b"").decode("utf-8", "replace")[-1200:]
        raise BuildError("command failed (%s): %s" % (result.returncode, tail))
    return (result.stdout or b"").decode("utf-8", "replace"), (result.stderr or b"").decode("utf-8", "replace")


def probe(path):
    out, _ = run([
        "ffprobe", "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate",
        "-show_entries", "format=duration,bit_rate,size",
        "-of", "json", str(path),
    ])
    data = json.loads(out or "{}")
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    return {
        "codec": stream.get("codec_name", ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "bit_rate": int(stream.get("bit_rate") or fmt.get("bit_rate") or 0),
        "duration": float(fmt.get("duration") or 0.0),
        "size": int(fmt.get("size") or 0),
    }


def measure_loudness(path, loudness):
    _, err = run([
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
        "-af", "loudnorm=I=%s:TP=%s:LRA=11:print_format=json" % (loudness, TARGET_PEAK),
        "-f", "null", "-",
    ])
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
    if not match:
        raise BuildError("loudness measurement failed for " + str(path))
    return json.loads(match.group(0))


def norm_chain(loudness, measured):
    """Two-pass loudnorm: a transparent linear gain from the measured take."""
    return (
        "loudnorm=I={loud}:TP={tp}:LRA=11:measured_I={mi}:measured_LRA={mlra}:"
        "measured_TP={mtp}:measured_thresh={mth}:offset={offset}:linear=true,"
        "aresample={rate}"
    ).format(
        loud=loudness,
        tp=TARGET_PEAK,
        mi=measured.get("input_i", loudness),
        mlra=measured.get("input_lra", "7.0"),
        mtp=measured.get("input_tp", "-1.0"),
        mth=measured.get("input_thresh", "-40.0"),
        offset=measured.get("target_offset", "0.0"),
        rate=SAMPLE_RATE,
    )


def output_levels(path, expected, label):
    """Measure a finished file with EBU R128; return (LUFS, dBTP)."""
    measured = measure_loudness(path, expected)
    try:
        return float(measured.get("input_i")), float(measured.get("input_tp"))
    except (TypeError, ValueError):
        raise BuildError("unreadable loudness for " + label)


def check_loudness(path, expected, label):
    """Enforce the release limits on a published master."""
    level, peak = output_levels(path, expected, label)
    if abs(level - expected) > TARGET_LUFS_TOLERANCE:
        raise BuildError("%s is %.2f LUFS, expected %.1f +/- %.1f" % (
            label, level, expected, TARGET_LUFS_TOLERANCE))
    if peak > TARGET_TP_CEILING:
        raise BuildError("%s true peak %.2f dBTP, above %.1f" % (
            label, peak, TARGET_TP_CEILING))
    return {"lufs": round(level, 2), "true_peak": round(peak, 2)}


def encode(source, target, kind, cross, info, measured, loudness, gain_db=0.0, limit_db=-3.0, guard=False):
    """Encode one candidate loop at the given correction gain and ceiling."""
    duration = info["duration"]
    bitrate = MUSIC_BITRATE if kind == "music" else AMB_BITRATE
    seam = min(cross, max(1.0, duration / 6.0))
    normalise = norm_chain(loudness, measured)
    if guard:
        # Corrective gain into a fast limiter: this is what lets a hot field
        # recording reach -16 LUFS without a single sample crossing -1 dB. The
        # ceiling moves with the measured true peak, because AAC overshoots a
        # sample ceiling on sharp transients.
        level = 10 ** (limit_db / 20.0)
        normalise += ",volume=%.2fdB,alimiter=limit=%.5f:attack=5:release=150:level=false" % (
            gain_db, level)
    elif abs(gain_db) > 0.05:
        normalise += ",volume=%.2fdB" % gain_db
    if duration < seam * 4:
        # Too short to fold: keep the whole take and feather both edges so a
        # native loop can never click.
        graph = (
            "[0:a]{normalise}[norm];"
            "[norm]afade=t=in:st=0:d=1.2,"
            "afade=t=out:st={out}:d=1.2[out]"
        ).format(out="%.3f" % max(0.0, duration - 1.2), normalise=normalise)
        expected = duration
    else:
        c = seam
        head_end = c
        body_end = duration - c
        # Normalise (and limit) before the fold. Both ends of the finished loop
        # are then the same processed sample at source time c, so the seam
        # stays continuous even after the corrective limiter.
        graph = (
            "[0:a]{normalise}[norm];"
            "[norm]asplit=3[nhead][ntail][nbody];"
            "[nhead]atrim=start=0:end={head_end},asetpts=PTS-STARTPTS[head];"
            "[ntail]atrim=start={body_end}:end={duration},asetpts=PTS-STARTPTS[tail];"
            "[nbody]atrim=start={c}:end={body_end},asetpts=PTS-STARTPTS[body];"
            "[tail][head]acrossfade=d={c}:c1=tri:c2=tri[xf];"
            "[body][xf]concat=n=2:v=0:a=1[out]"
        ).format(
            head_end="%.3f" % head_end,
            body_end="%.3f" % body_end,
            duration="%.3f" % duration,
            c="%.3f" % c,
            normalise=normalise,
        )
        expected = duration - c

    command = [
        "ffmpeg", "-hide_banner", "-nostats", "-y", "-i", str(source),
        "-filter_complex", graph, "-map", "[out]",
        "-c:a", "aac", "-profile:a", "aac_low", "-b:a", bitrate,
        "-ac", str(CHANNELS), "-ar", str(SAMPLE_RATE),
        "-movflags", "+faststart", str(target),
    ]
    run(command)
    result = probe(target)
    if result["codec"] != "aac":
        raise BuildError("codec %s in %s" % (result["codec"], target.name))
    if result["sample_rate"] != SAMPLE_RATE or result["channels"] != CHANNELS:
        raise BuildError("unexpected stream %s Hz / %s ch in %s" % (
            result["sample_rate"], result["channels"], target.name))
    if abs(result["duration"] - expected) > 0.35:
        raise BuildError("duration %.2f s, expected %.2f s in %s" % (
            result["duration"], expected, target.name))
    if result["size"] < MIN_SIZE[kind]:
        raise BuildError("%s is only %d bytes" % (target.name, result["size"]))
    return {
        "duration": round(result["duration"], 3),
        "bit_rate": result["bit_rate"],
        "size": result["size"],
        "seam": round(seam, 3) if duration >= seam * 4 else 0.0,
        "source_duration": round(duration, 3),
    }


def render(source, target, kind, cross):
    """Render one seamless loop and close the loudness loop on the result.

    Linear loudnorm is the first pass. A take whose crest factor leaves no
    headroom lands short of the target, so the renderer measures the file,
    adds exactly the missing gain into a limiter and re-measures. When AAC
    overshoots the sample ceiling, the ceiling itself is lowered. Up to eight
    passes guarantee the published master is -16 LUFS at <= -1 dBTP.
    """
    info = probe(source)
    duration = info["duration"]
    if duration <= 0:
        raise BuildError("no duration: " + str(source))
    loudness = MUSIC_LOUDNESS if kind == "music" else AMB_LOUDNESS
    measured = measure_loudness(source, loudness)
    if os.environ.get("GITHUB_ACTIONS") == "true":
        print("::notice title=Audio source::%s duration=%.1f s input=%s LUFS tp=%s lra=%s" % (
            target.name, duration, measured.get("input_i"), measured.get("input_tp"),
            measured.get("input_lra")), flush=True)

    gain = 0.0
    limit_db = -3.0
    guard = False
    last_level = 0.0
    last_peak = 0.0
    for attempt in range(1, MAX_NORMALISE_PASSES + 1):
        stats = encode(source, target, kind, cross, info, measured, loudness,
                       gain, limit_db, guard)
        last_level, last_peak = output_levels(target, loudness, target.name)
        log("%s pass %d gain %+.2f dB ceiling %.2f dB -> %.2f LUFS, %.2f dBTP" % (
            target.name, attempt, gain, limit_db, last_level, last_peak))
        if os.environ.get("GITHUB_ACTIONS") == "true":
            print("::notice title=Audio pass::%s pass %d gain %+.2f dB ceiling %.2f dB -> %.2f LUFS, %.2f dBTP" % (
                target.name, attempt, gain, limit_db, last_level, last_peak), flush=True)
        if abs(last_level - loudness) <= 0.6 and last_peak <= TARGET_TP_CEILING:
            return {
                **stats,
                "loudness": loudness,
                "gain_db": round(gain, 2),
                "limit_db": round(limit_db, 2),
                "passes": attempt,
                "emitted_lufs": round(last_level, 2),
                "emitted_tp": round(last_peak, 2),
            }
        if last_peak > TARGET_TP_CEILING:
            limit_db = max(-12.0, limit_db - (last_peak - TARGET_TP_CEILING) - 1.0)
        delta = loudness - last_level
        if delta > 0 or last_peak <= TARGET_TP_CEILING:
            gain = max(-12.0, min(24.0, gain + delta))
        guard = True
    raise BuildError("%s reached %.2f LUFS / %.2f dBTP after %d passes, target %.1f" % (
        target.name, last_level, last_peak, MAX_NORMALISE_PASSES, loudness))


def client():
    access = os.environ.get("S3_ACCESS_KEY", "").strip()
    secret = os.environ.get("S3_SECRET_KEY", "").strip()
    endpoint = (os.environ.get("S3_ENDPOINT", ENDPOINT).strip() or ENDPOINT).rstrip("/")
    region = os.environ.get("S3_REGION", REGION).strip() or REGION
    bucket = os.environ.get("S3_BUCKET", BUCKET).strip() or BUCKET
    missing = [name for name, value in (
        ("S3_ACCESS_KEY", access), ("S3_SECRET_KEY", secret)) if not value]
    if missing:
        raise BuildError("missing " + ", ".join(missing))
    if boto3 is None:
        raise BuildError("boto3 is not installed")
    session = boto3.session.Session()
    options = {
        "signature_version": "s3v4",
        "retries": {"max_attempts": 5, "mode": "standard"},
        # A plain PUT keeps the object free of the `aws-chunked` content
        # encoding the newest SDK adds to streamed checksum uploads: a browser
        # must receive an ordinary audio/mp4 body.
        "request_checksum_calculation": "when_required",
        "response_checksum_validation": "when_required",
    }
    try:
        config = Config(**options)
    except TypeError:  # older botocore has no checksum switches
        options.pop("request_checksum_calculation", None)
        options.pop("response_checksum_validation", None)
        config = Config(**options)
    return session.client(
        "s3",
        endpoint_url=endpoint,
        region_name=region,
        aws_access_key_id=access,
        aws_secret_access_key=secret,
        config=config,
    ), bucket


def download(s3_client, bucket, key, target):
    try:
        s3_client.download_file(bucket, SOURCE_PREFIX + key, str(target))
    except (BotoCoreError, ClientError) as error:
        raise BuildError("source s3://%s/%s%s missing: %s" % (bucket, SOURCE_PREFIX, key, error))


def upload(s3_client, bucket, key, path):
    """One plain PutObject: no multipart, no aws-chunked, no extra metadata."""
    body = Path(path).read_bytes()
    s3_client.put_object(
        Bucket=bucket,
        Key=key,
        Body=body,
        ContentLength=len(body),
        ContentType="audio/mp4",
        CacheControl=CACHE_CONTROL,
    )


def public_head(url):
    last = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, method="HEAD", headers={
                "User-Agent": USER_AGENT,
                "Origin": ORIGIN,
            })
            with urllib.request.urlopen(request, timeout=20) as response:
                return {
                    "status": response.status,
                    "length": int(response.headers.get("Content-Length") or 0),
                    "type": response.headers.get("Content-Type") or "",
                    "cors": response.headers.get("Access-Control-Allow-Origin") or "",
                    "encoding": response.headers.get("Content-Encoding") or "",
                }
        except urllib.error.HTTPError as error:
            last = error
        except Exception as error:  # noqa: BLE001 - network retry
            last = error
        if attempt < 2:
            time.sleep(1.5 * (attempt + 1))
    raise BuildError("HEAD failed for %s: %s" % (url, last))


def public_range(url):
    request = urllib.request.Request(url, headers={"Range": "bytes=0-0", "Origin": ORIGIN,
                                                  "User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=20) as response:
        body = response.read(1)
        return {
            "status": response.status,
            "range": response.headers.get("Content-Range") or "",
            "cors": response.headers.get("Access-Control-Allow-Origin") or "",
            "byte": body[:1],
        }


def public_download(url, target):
    """Fetch one published master into the runner's temp directory."""
    last = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT,
                "Origin": ORIGIN,
            })
            with urllib.request.urlopen(request, timeout=90) as response:
                if response.status != 200:
                    raise BuildError("GET %s for %s" % (response.status, url))
                body = response.read()
                if not body:
                    raise BuildError("empty body for " + url)
                Path(target).write_bytes(body)
                return len(body)
        except (urllib.error.HTTPError, urllib.error.URLError, OSError, BuildError) as error:
            last = error
        if attempt < 2:
            time.sleep(1.5 * (attempt + 1))
    raise BuildError("download failed for %s: %s" % (url, last))


def verify_release(plan, report_path):
    """Measure the fourteen published masters without re-encoding them."""
    workdir = Path(tempfile.mkdtemp(prefix="ys-audio-check-"))
    rows = []
    failures = []
    try:
        for kind, name, _source, _cross in plan:
            key = "audio-v2/%s/%s.m4a" % (kind, name)
            url = PUBLIC_BASE + key
            target = workdir / (kind + "-" + name + ".m4a")
            expected = MUSIC_LOUDNESS if kind == "music" else AMB_LOUDNESS
            try:
                size = public_download(url, target)
                info = probe(target)
                emitted = check_loudness(target, expected, name)
                rows.append({
                    "name": name, "kind": kind, "key": key, "url": url,
                    "size": size, "duration": info["duration"],
                    "lufs": emitted["lufs"], "true_peak": emitted["true_peak"],
                    "status": "ok",
                })
                log("%-12s %-5s %6.2f LUFS  %6.2f dBTP  %7.1f KB  %s" % (
                    name, kind, emitted["lufs"], emitted["true_peak"],
                    size / 1024.0, url))
            except (BuildError, BotoCoreError, ClientError, OSError) as error:
                text = str(error)
                failures.append("%s/%s: %s" % (kind, name, text))
                log("FAILED %s/%s: %s" % (kind, name, text))
                if os.environ.get("GITHUB_ACTIONS") == "true":
                    print("::error title=Audio level::" + text.replace("%", "%25").replace(
                        "\r", "").replace("\n", "%0A"), flush=True)
                rows.append({"name": name, "kind": kind, "key": key, "url": url,
                             "status": "failed", "error": text})
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    lines = [
        "# Yoursanctuary audio levels — " + stamp,
        "",
        "EBU R128 check of the fourteen published masters. Music and ambience are "
        "both rendered to %.1f LUFS; the engine holds the ambience 14 dB lower, so "
        "the bed sits at -30 LUFS in the mix. Target: %.1f LUFS +/- %.1f LU, true "
        "peak <= %.1f dBTP." % (MUSIC_LOUDNESS, MUSIC_LOUDNESS,
                                TARGET_LUFS_TOLERANCE, TARGET_TP_CEILING),
        "",
        "| Track | Kind | LUFS | True peak | Size | URL |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        if row.get("status") != "ok":
            lines.append("| `%s` | %s | failed | — | — | %s |" % (
                row["name"], row["kind"], row.get("error", "")))
            continue
        lines.append("| `%s` | %s | %.2f | %.2f dBTP | %.1f KB | %s |" % (
            row["name"], row["kind"], row["lufs"], row["true_peak"],
            row["size"] / 1024.0, row["url"]))
    lines += [
        "",
        "FAILURES: " + (", ".join(failures) if failures else "none"),
        "",
    ]
    Path(report_path).write_text("\n".join(lines), encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
    log("\n".join(lines[-4:]))
    if failures:
        raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="render only, never touch the release prefix")
    parser.add_argument("--only", default="", help="comma separated names to render")
    parser.add_argument("--report", default="audio-v2-report.md")
    parser.add_argument("--verify-only", action="store_true",
                        help="measure the published masters without re-encoding")
    parser.add_argument("--verify-report", default="audio-levels-report.md")
    args = parser.parse_args()

    wanted = {name.strip() for name in args.only.split(",") if name.strip()}
    plan = [("music", name, source, cross) for name, source, cross in MUSIC]
    plan += [("amb", name, source, cross) for name, source, cross in AMBIENCE]
    if wanted:
        plan = [item for item in plan if item[1] in wanted]

    if args.verify_only:
        verify_release(plan, args.verify_report)
        return

    workdir = Path(tempfile.mkdtemp(prefix="ys-audio-v2-"))
    s3_client = None
    bucket = BUCKET
    if not args.dry_run:
        s3_client, bucket = client()

    rows = []
    failures = []
    try:
        for kind, name, source_key, cross in plan:
            target = workdir / (name + ".m4a")
            source = workdir / ("source-" + name + ".mp3")
            key = "audio-v2/%s/%s.m4a" % (kind, name)
            url = PUBLIC_BASE + key
            try:
                if s3_client is None:
                    log("dry run: %s/%s would be rendered from %s" % (kind, name, source_key))
                    rows.append({"name": name, "kind": kind, "key": key, "url": url, "status": "dry"})
                    continue
                download(s3_client, bucket, source_key, source)
                stats = render(source, target, kind, cross)
                upload(s3_client, bucket, key, target)
                head = public_head(url)
                if head["status"] != 200:
                    raise BuildError("HEAD %s for %s" % (head["status"], url))
                if head["length"] != stats["size"]:
                    raise BuildError("HEAD size %s != %s for %s" % (head["length"], stats["size"], url))
                if "audio/mp4" not in head["type"]:
                    raise BuildError("MIME %s for %s" % (head["type"], url))
                if head["cors"] not in ("*", ORIGIN):
                    raise BuildError("CORS %s for %s" % (head["cors"], url))
                if head["encoding"]:
                    raise BuildError("unexpected content encoding %s for %s" % (head["encoding"], url))
                ranged = public_range(url)
                if ranged["status"] != 206 or not ranged["range"].startswith("bytes 0-0/"):
                    raise BuildError("Range %s for %s" % (ranged["status"], url))
                if ranged["cors"] not in ("*", ORIGIN):
                    raise BuildError("Range CORS %s for %s" % (ranged["cors"], url))
                rows.append({
                    "name": name, "kind": kind, "key": key, "url": url,
                    "size": stats["size"], "duration": stats["duration"],
                    "bit_rate": stats["bit_rate"], "loudness": stats["loudness"],
                    "emitted_lufs": stats["emitted_lufs"], "emitted_tp": stats["emitted_tp"],
                    "gain": stats["gain_db"],
                    "source_duration": stats["source_duration"], "seam": stats["seam"],
                    "status": "ok",
                })
                log("%-12s %-5s %7.1f s  %6.0f kbps  %7.1f KB  %+6.2f dB  %.2f LUFS  %s" % (
                    name, kind, stats["duration"], stats["bit_rate"] / 1000.0,
                    stats["size"] / 1024.0, stats["gain_db"], stats["emitted_lufs"], url))
            except (BuildError, BotoCoreError, ClientError, OSError) as error:
                text = str(error)
                failures.append("%s/%s: %s" % (kind, name, text))
                log("FAILED %s/%s: %s" % (kind, name, text))
                if os.environ.get("GITHUB_ACTIONS") == "true":
                    print("::error title=Audio render::" + text.replace("%", "%25").replace(
                        "\r", "").replace("\n", "%0A"), flush=True)
                rows.append({"name": name, "kind": kind, "key": key, "url": url, "status": "failed",
                             "error": text})
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    music = [row for row in rows if row["kind"] == "music"]
    amb = [row for row in rows if row["kind"] == "amb"]
    lines = [
        "# Yoursanctuary audio v2 — " + stamp,
        "",
        "Music: AAC-LC `%s`, %.0f LUFS measured after encoding, seamless loop. "
        "Ambience: AAC-LC `%s`, %.0f LUFS measured after encoding, seamless loop, "
        "held 14 dB under the music bus by the engine. Every file keeps a true "
        "peak <= %.1f dBTP." % (MUSIC_BITRATE, MUSIC_LOUDNESS, AMB_BITRATE,
                                AMB_LOUDNESS, TARGET_TP_CEILING),
        "",
        "| Track | Kind | Duration | Bitrate | Size | Gain | LUFS | dBTP | URL |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in music + amb:
        if row.get("status") != "ok":
            lines.append("| `%s` | %s | failed | — | — | — | — | — | %s |" % (
                row["name"], row["kind"], row.get("error", "")))
            continue
        lines.append("| `%s` | %s | %.1f s | %.0f kbps | %.1f KB | %+.2f dB | %.2f | %.2f | %s |" % (
            row["name"], row["kind"], row["duration"], row["bit_rate"] / 1000.0,
            row["size"] / 1024.0, row["gain"], row["emitted_lufs"], row["emitted_tp"], row["url"]))
    lines += [
        "",
        "Sources were read from `s3://%s/%s` and nothing was deleted." % (bucket, SOURCE_PREFIX),
        "",
        "FAILURES: " + (", ".join(failures) if failures else "none"),
        "",
    ]
    Path(args.report).write_text("\n".join(lines), encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
    log("\n".join(lines[-6:]))
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

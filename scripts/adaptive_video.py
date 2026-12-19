#!/usr/bin/env python3
"""Build the 720p/1080p ladder for the published scenes and upload it to S3.

The script is invoked only from GitHub Actions. It never touches the local
media folders and it is safe to rerun: an output that already exists on S3 with
a plausible size is reused.
"""

import argparse
import concurrent.futures
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "scripts" / "adaptive-sources.json"
REPORT = ROOT / "adaptive-report.json"

ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru").rstrip("/")
if not ENDPOINT.startswith(("http://", "https://")):
    ENDPOINT = "https://" + ENDPOINT
BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
WORKERS = max(1, int(os.environ.get("ADAPTIVE_WORKERS", "3")))
PRINT_LOCK = threading.Lock()

LADDER = (
    {"name": "720", "width": 720, "height": 1280, "crf": 22, "level": "4.0",
     "ratio": 0.70, "cap_max": 2400, "cap_min": 450},
    {"name": "1080", "width": 1080, "height": 1920, "crf": 18, "level": "4.2",
     "ratio": 1.05, "cap_max": 6500, "cap_min": 800},
)


def log(message):
    with PRINT_LOCK:
        print(message, flush=True)


def load_jobs(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, list) or not data:
        raise SystemExit("empty adaptive source manifest")
    for item in data:
        for key in ("id", "url", "key", "url720", "url1080"):
            if not item.get(key):
                raise SystemExit("manifest item misses %s: %r" % (key, item))
    return data


def public_url(key):
    return ENDPOINT + "/" + BUCKET + "/" + urllib.parse.quote(key)


def s3_client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=ENDPOINT,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name=os.environ.get("S3_REGION", "ru-1"),
        config=Config(retries={"max_attempts": 5, "mode": "standard"}, max_pool_connections=16),
    )


def head_size(client, key):
    try:
        return int(client.head_object(Bucket=BUCKET, Key=key)["ContentLength"])
    except Exception:
        return 0


def download(url, target, attempts=4):
    last = None
    for attempt in range(1, attempts + 1):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "yoursanctuary-adaptive/161"})
            with urllib.request.urlopen(request, timeout=120) as response, open(target, "wb") as handle:
                if response.status != 200:
                    raise RuntimeError("HTTP %s" % response.status)
                while True:
                    chunk = response.read(1024 * 256)
                    if not chunk:
                        break
                    handle.write(chunk)
            if target.stat().st_size < 50000:
                raise RuntimeError("source is too small: %d bytes" % target.stat().st_size)
            return
        except Exception as error:
            last = error
            target.unlink(missing_ok=True)
            if attempt < attempts:
                time.sleep(3 * attempt)
    raise RuntimeError("download failed for %s: %s" % (url, last))


def ffprobe(path):
    command = [
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,duration",
        "-of", "json", str(path),
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        raise RuntimeError("ffprobe failed: %s" % result.stderr.strip()[-400:])
    streams = json.loads(result.stdout).get("streams") or []
    if not streams:
        raise RuntimeError("no video stream")
    stream = streams[0]
    return {
        "width": int(stream.get("width") or 0),
        "height": int(stream.get("height") or 0),
        "duration": round(float(stream.get("duration") or 0), 3),
    }


def ladder_kbps(spec, source_bytes, duration):
    source_kbps = (source_bytes * 8.0) / max(1.0, duration) / 1000.0
    return int(min(spec["cap_max"], max(spec["cap_min"], source_kbps * spec["ratio"])))


def cap_bytes(spec, source_bytes, duration):
    return int(ladder_kbps(spec, source_bytes, duration) * 125 * duration)


def remote_size(url, attempts=4):
    last = None
    for attempt in range(1, attempts + 1):
        try:
            request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "yoursanctuary-adaptive/161"})
            with urllib.request.urlopen(request, timeout=60) as response:
                if response.status != 200:
                    raise RuntimeError("HTTP %s" % response.status)
                return int(response.headers.get("Content-Length") or 0)
        except Exception as error:
            last = error
            if attempt < attempts:
                time.sleep(2 * attempt)
    raise RuntimeError("HEAD failed for %s: %s" % (url, last))


def encode(source, target, spec, kbps):
    width = spec["width"]
    height = spec["height"]
    video_filter = (
        "scale=%d:%d:force_original_aspect_ratio=decrease,"
        "pad=%d:%d:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30"
        % (width, height, width, height)
    )
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-i", str(source),
        "-map", "0:v:0", "-an",
        "-vf", video_filter,
        "-c:v", "libx264", "-preset", "medium",
        "-crf", str(spec["crf"]),
        "-maxrate", "%dk" % kbps, "-bufsize", "%dk" % (kbps * 2),
        "-pix_fmt", "yuv420p",
        "-profile:v", "high", "-level", spec["level"],
        "-g", "30", "-keyint_min", "30", "-sc_threshold", "0",
        "-movflags", "+faststart",
        "-max_muxing_queue_size", "1024",
        "-t", "7",
        str(target),
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=1200)
    if result.returncode != 0:
        raise RuntimeError("ffmpeg failed: %s" % result.stderr.strip()[-800:])
    if target.stat().st_size < 20000:
        raise RuntimeError("encoded file is too small: %d bytes" % target.stat().st_size)


def verify_public(url, expected):
    request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "yoursanctuary-adaptive/161"})
    with urllib.request.urlopen(request, timeout=60) as response:
        length = int(response.headers.get("Content-Length") or 0)
        if response.status != 200 or length != expected:
            raise RuntimeError("public HEAD %s, %d bytes (expected %d)" % (response.status, length, expected))


def process(item, force):
    client = s3_client()
    started = time.time()
    source_key = item["key"]
    stem = source_key[:-4] if source_key.endswith(".mp4") else source_key
    duration = float(item.get("duration") or 7.0)
    source_size = remote_size(item["url"])
    if source_size < 50000:
        raise RuntimeError("source is too small: %d bytes" % source_size)
    outputs = {}
    missing = []
    for spec in LADDER:
        key = stem + "-" + spec["name"] + ".mp4"
        size = head_size(client, key)
        limit = cap_bytes(spec, source_size, duration)
        if size > 20000 and not force and size <= int(limit * 1.03):
            outputs[spec["name"]] = {"key": key, "bytes": size, "reused": True}
        else:
            missing.append((spec, key))
    if not missing:
        elapsed = round(time.time() - started, 1)
        log("[skip] %-40s both formats already within budget (%.1fs)" % (item["id"], elapsed))
        return {"id": item["id"], "group": item["group"], "source": item["key"],
                "source_bytes": source_size, "seconds": elapsed, "outputs": outputs}

    with tempfile.TemporaryDirectory(prefix="adaptive-") as folder:
        folder = Path(folder)
        source = folder / "source.mp4"
        download(item["url"], source)
        downloaded = source.stat().st_size
        info = ffprobe(source)
        actual_duration = info["duration"] or duration
        for spec, key in missing:
            target = folder / ("out-%s.mp4" % spec["name"])
            kbps = ladder_kbps(spec, downloaded, actual_duration)
            encode(source, target, spec, kbps)
            encoded = ffprobe(target)
            client.upload_file(
                str(target), BUCKET, key,
                ExtraArgs={
                    "ContentType": "video/mp4",
                    "CacheControl": "public, max-age=31536000, immutable",
                    "ContentEncoding": "identity",
                },
            )
            size = target.stat().st_size
            stored = head_size(client, key)
            if stored != size:
                raise RuntimeError("S3 size mismatch for %s: %d != %d" % (key, stored, size))
            verify_public(public_url(key), size)
            outputs[spec["name"]] = {
                "key": key,
                "url": public_url(key),
                "bytes": size,
                "kbps": kbps,
                "width": encoded["width"],
                "height": encoded["height"],
                "duration": encoded["duration"],
            }
    elapsed = round(time.time() - started, 1)
    log("[done] %-40s %s -> %s (%.1fs)" % (
        item["id"], "%dx%d" % (info["width"], info["height"]),
        " ".join("%s:%dKB" % (name, outputs[name]["bytes"] // 1024) for name in outputs),
        elapsed))
    return {"id": item["id"], "group": item["group"], "source": item["key"],
            "source_bytes": downloaded, "seconds": elapsed, "outputs": outputs}


def select_jobs(jobs, only):
    if not only:
        return jobs
    wanted = set()
    for value in only:
        for token in str(value).split(","):
            token = token.strip()
            if token:
                wanted.add(token)
    return [item for item in jobs if item.get("id") in wanted or item.get("key") in wanted]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default=str(MANIFEST))
    parser.add_argument("--workers", type=int, default=WORKERS)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--plan", action="store_true")
    parser.add_argument("--only", action="append", default=[],
                        help="only these item ids or S3 keys; repeatable or comma-separated")
    parser.add_argument("--cap-720", type=int, default=0, help="override the 720p kbps cap")
    parser.add_argument("--cap-1080", type=int, default=0, help="override the 1080p kbps cap")
    args = parser.parse_args()

    initial = load_jobs(args.manifest)
    jobs = select_jobs(initial, args.only)
    if args.limit:
        jobs = jobs[: args.limit]
    if args.cap_720 or args.cap_1080:
        for spec in LADDER:
            override = args.cap_720 if spec["name"] == "720" else args.cap_1080
            if override:
                spec["cap_max"] = int(override)
    if args.plan:
        for item in jobs:
            print("%-12s %-8s %s" % (item["id"], item["group"], item["key"]))
        print("selected: %d of %d, outputs: %d, caps: %s" % (
            len(jobs), len(initial), len(jobs) * len(LADDER),
            ", ".join("%s=%dk" % (spec["name"], spec["cap_max"]) for spec in LADDER)))
        return

    started = time.time()
    results = []
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        future_map = {pool.submit(process, item, args.force): item for item in jobs}
        for position, future in enumerate(concurrent.futures.as_completed(future_map), 1):
            item = future_map[future]
            try:
                results.append(future.result())
            except Exception as error:
                failures.append({"id": item["id"], "source": item["key"], "error": str(error)[-800:]})
                log("[fail] %-40s %s" % (item["id"], str(error)[-300:]))
            log("progress %d/%d, failures %d" % (position, len(jobs), len(failures)))

    payload = {
        "version": "v161",
        "started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(started)),
        "seconds": round(time.time() - started, 1),
        "jobs": len(jobs),
        "outputs": len(jobs) * len(LADDER),
        "failed": failures,
        "items": sorted(results, key=lambda item: item["id"]),
    }
    REPORT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    log("report: %s" % REPORT)
    log("done: %d sources, %d failures, %.1fs" % (len(results), len(failures), payload["seconds"]))
    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()

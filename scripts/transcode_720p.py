#!/usr/bin/env python3
"""Transcode the one hundred new_relise masters to 720p and stage ready_720p/."""

import concurrent.futures
import json
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import boto3
from botocore.config import Config

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "ready_720p"
WORK = ROOT / ".transcode-work"
REPORT = ROOT / "transcode-report.json"
V2_ROOT = "https://s3.twcstorage.ru/digital-sanctuary/videos/v2/"

ENDPOINT = os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru")
if not ENDPOINT.startswith(("http://", "https://")):
    ENDPOINT = "https://" + ENDPOINT
BUCKET = os.environ.get("S3_BUCKET", "digital-sanctuary")
PREFIX = "new_relise/"
WORKERS = max(1, int(os.environ.get("TRANSCODE_WORKERS", "2")))

STORY_ONE = re.compile(r"^new_relise/story 1/1-(\d{2})\.mp4$")
STORY_TWO = re.compile(r"^new_relise/story 2/2-(\d{2})\.mp4$")
RANDOM_SC = re.compile(r"^new_relise/random/sc-(\d{2})\.mp4$")
RANDOM_PX = re.compile(r"^new_relise/random/px-(\d{2})-(\d+)\.mp4$")

EXPECTED = {"story1": 20, "story2": 20, "sc": 30, "px": 30}
PRINT_LOCK = threading.Lock()


def classify(key):
    match = STORY_ONE.match(key)
    if match:
        return {"group": "story1", "order": 0, "index": int(match.group(1)), "output": "1-%s.mp4" % match.group(1)}
    match = STORY_TWO.match(key)
    if match:
        return {"group": "story2", "order": 1, "index": int(match.group(1)), "output": "2-%s.mp4" % match.group(1)}
    match = RANDOM_SC.match(key)
    if match:
        return {"group": "sc", "order": 2, "index": int(match.group(1)), "output": "sc-%s.mp4" % match.group(1)}
    match = RANDOM_PX.match(key)
    if match:
        return {
            "group": "px",
            "order": 3,
            "index": int(match.group(1)),
            "extra": int(match.group(2)),
            "output": "px-%s-%s.mp4" % (match.group(1), match.group(2)),
        }
    return None


def s3_client():
    return boto3.client(
        "s3",
        endpoint_url=ENDPOINT,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        region_name=os.environ.get("AWS_DEFAULT_REGION", "ru-1"),
        config=Config(retries={"max_attempts": 5, "mode": "standard"}, max_pool_connections=16),
    )


def list_sources(client):
    found = []
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=BUCKET, Prefix=PREFIX):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            if key.endswith("/"):
                continue
            meta = classify(key)
            if not meta:
                continue
            meta["key"] = key
            meta["source_bytes"] = obj["Size"]
            found.append(meta)

    counts = {name: 0 for name in EXPECTED}
    for item in found:
        counts[item["group"]] += 1
    if counts != EXPECTED or len(found) != 100:
        raise RuntimeError("Unexpected new_relise inventory: %s (total %d)" % (counts, len(found)))

    found.sort(key=lambda item: (item["order"], item["index"], item.get("extra", 0)))
    return found


def log(message):
    with PRINT_LOCK:
        print(message, flush=True)


def transcode(source, target):
    command = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-nostdin",
        "-y",
        "-i", str(source),
        "-map", "0:v:0",
        "-vf", "scale=-2:720:flags=lanczos",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "21",
        "-pix_fmt", "yuv420p",
        "-an",
        "-movflags", "+faststart",
        str(target),
    ]
    result = subprocess.run(command, capture_output=True, text=True, timeout=1200)
    if result.returncode != 0:
        raise RuntimeError("ffmpeg failed for %s: %s" % (source.name, result.stderr.strip()[-800:]))


def process(item, client, position):
    source = WORK / ("%03d-source.mp4" % position)
    target = DEST / item["output"]
    started = time.time()
    for attempt in range(1, 3):
        try:
            client.download_file(BUCKET, item["key"], str(source))
            transcode(source, target)
            break
        except Exception:
            if target.exists():
                target.unlink()
            if attempt == 2:
                raise
            time.sleep(3)
    source.unlink(missing_ok=True)
    size = target.stat().st_size
    if size < 50000:
        raise RuntimeError("Output too small: %s (%d bytes)" % (target.name, size))
    elapsed = round(time.time() - started, 1)
    log("[%02d/%d] %-40s -> %-28s %8.2f MB  %5.1fs" % (position, 100, item["key"], item["output"], size / 1048576.0, elapsed))
    return {
        "source": item["key"],
        "output": item["output"],
        "bytes": size,
        "seconds": elapsed,
        "source_bytes": item["source_bytes"],
    }


def main():
    if DEST.exists():
        for path in DEST.glob("*.mp4"):
            path.unlink()
    DEST.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    for path in WORK.glob("*"):
        if path.is_file():
            path.unlink()

    client = s3_client()
    items = list_sources(client)
    log("Sources: %d, total %.2f MB, workers: %d" % (len(items), sum(i["source_bytes"] for i in items) / 1048576.0, WORKERS))

    started = time.time()
    results = []
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = {
            pool.submit(process, item, client, position): item
            for position, item in enumerate(items, start=1)
        }
        for future in concurrent.futures.as_completed(futures):
            item = futures[future]
            try:
                results.append(future.result())
            except Exception as error:
                failures.append({"source": item["key"], "error": str(error)})
                log("FAILED %s: %s" % (item["key"], error))

    if failures:
        raise RuntimeError("%d transcode failures: %s" % (len(failures), json.dumps(failures, ensure_ascii=False)))

    expected_names = {item["output"] for item in items}
    actual_names = {path.name for path in DEST.glob("*.mp4")}
    if actual_names != expected_names:
        raise RuntimeError("Output set mismatch: missing %s, extra %s" % (expected_names - actual_names, actual_names - expected_names))

    total_bytes = sum(result["bytes"] for result in results)
    report = {
        "count": len(results),
        "total_bytes": total_bytes,
        "source_bytes": sum(result["source_bytes"] for result in results),
        "elapsed_seconds": round(time.time() - started, 1),
        "v2_root": V2_ROOT,
        "files": sorted(results, key=lambda row: row["output"]),
    }
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    log("Done: %d files, %.2f MB -> %.2f MB in %.1fs" % (len(results), report["source_bytes"] / 1048576.0, total_bytes / 1048576.0, report["elapsed_seconds"]))
    log("S3 target: s3://%s/videos/v2/" % BUCKET)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("ERROR: %s" % error, file=sys.stderr, flush=True)
        sys.exit(1)

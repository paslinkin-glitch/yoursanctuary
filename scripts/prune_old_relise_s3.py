#!/usr/bin/env python3
"""Prune the superseded S3 media and keep only the routes the PWA loads.

Kept prefixes (2026-12 release):
  new_relise_v2/                       current 720p video folders
  releases/ys-stars/                   To the Stars video + audio
  releases/ys-prod-02/audio/           production score
  releases/ys-review-v75/audio/        aurora intro
  archive/ys-prod-02/audio-dreampop/   Fate score
  audio-score-v1/                      fallback score
  audio-session-v2/                    fallback ambience

Everything else is removed: the old new_relise/ masters, the flat mp4-*/
transcodes, colour-synced 4K sources, previews, backups, and the old
releases/ys-prod-02/video/ route.

Dry run by default; deletion requires --execute. Before deleting it writes
CSV/JSON manifests under reports/ (gitignored) and refuses to run when the
current video tree is not the expected hundred files.
"""

import argparse
import csv
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import boto3

ROOT = Path(__file__).resolve().parent.parent
BUCKET = "digital-sanctuary"
BATCH = 1000

KEEP_PREFIXES = (
    "new_relise_v2/",
    "releases/ys-stars/",
    "releases/ys-prod-02/audio/",
    "releases/ys-review-v75/audio/",
    "archive/ys-prod-02/audio-dreampop/",
    "audio-score-v1/",
    "audio-session-v2/",
)

MIN_KEEP_OBJECTS = 200
MIN_KEEP_VIDEO_FILES = 100


def load_env(path):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def client():
    load_env(ROOT / "timeweb.env")
    load_env(ROOT / ".env")
    endpoint = os.environ.get("S3_ENDPOINT") or "https://s3.twcstorage.ru"
    region = os.environ.get("S3_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "ru-1"
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name=region,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
    )


def list_objects(s3):
    objects = []
    paginator = s3.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=BUCKET):
        for item in page.get("Contents", []):
            objects.append({"key": item["Key"], "size": item["Size"]})
    return objects


def is_kept(key):
    return any(key.startswith(prefix) for prefix in KEEP_PREFIXES)


def video_count(objects):
    return sum(
        1
        for item in objects
        if item["key"].startswith("new_relise_v2/")
        and item["key"].endswith(".mp4")
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()

    s3 = client()
    before = list_objects(s3)
    kept = [item for item in before if is_kept(item["key"])]
    doomed = [item for item in before if not is_kept(item["key"])]

    if len(kept) < MIN_KEEP_OBJECTS:
        raise SystemExit("Refusing: only %d kept objects" % len(kept))
    if video_count(before) < MIN_KEEP_VIDEO_FILES:
        raise SystemExit("Refusing: new_relise_v2 has %d videos" % video_count(before))
    if any(item["key"].startswith("new_relise_v2/") for item in doomed):
        raise SystemExit("Refusing: a new_relise_v2 key landed in the delete set")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report_dir = ROOT / "reports" / ("s3-prune-" + stamp)
    report_dir.mkdir(parents=True, exist_ok=True)

    (report_dir / "before.json").write_text(
        json.dumps(before, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    with (report_dir / "keep.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["key", "size"])
        writer.writerows((item["key"], item["size"]) for item in kept)
    with (report_dir / "delete.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["key", "size"])
        writer.writerows((item["key"], item["size"]) for item in doomed)

    print("bucket objects: %d (%d bytes)" % (len(before), sum(i["size"] for i in before)))
    print("keep: %d objects, %d bytes" % (len(kept), sum(i["size"] for i in kept)))
    print("delete: %d objects, %d bytes" % (len(doomed), sum(i["size"] for i in doomed)))
    print("report:", report_dir)
    for prefix in KEEP_PREFIXES:
        count = sum(1 for item in kept if item["key"].startswith(prefix))
        print("  keep %-42s %d" % (prefix, count))

    if not args.execute:
        print("DRY RUN — pass --execute to delete")
        return

    removed = 0
    for start in range(0, len(doomed), BATCH):
        chunk = doomed[start:start + BATCH]
        s3.delete_objects(
            Bucket=BUCKET,
            Delete={"Objects": [{"Key": item["key"]} for item in chunk], "Quiet": True},
        )
        removed += len(chunk)
        print("deleted %d/%d" % (removed, len(doomed)), flush=True)

    after = list_objects(s3)
    (report_dir / "after.json").write_text(
        json.dumps(after, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    remaining_wrong = [item for item in after if not is_kept(item["key"])]
    print("after: %d objects, %d bytes" % (len(after), sum(i["size"] for i in after)))
    print("videos in new_relise_v2: %d" % video_count(after))
    if remaining_wrong:
        print("WARNING: %d unexpected keys remain" % len(remaining_wrong))
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())

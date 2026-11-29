#!/usr/bin/env python3
"""Inventory and safe cleanup of unused objects in the Timeweb S3 bucket.

The whitelist (KEEP) is built from:
  * videos.json              (V1 catalog, url / url1080 / url720)
  * videos-pexels.json       (Pexels catalog, url / url1080 / url720)
  * the production catalog of paslinkin-glitch/digital-sanctuary
  * the fixed registry of 30 audio tracks in audio/

Every other object is DELETE. The script is dry-run by default and only
removes objects with --execute. It refuses to run at all when the production
catalog cannot be fetched or when the whitelist is implausibly small.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from urllib.parse import unquote, urlparse

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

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

AUDIO_REGISTRY = {
    "city": 4,
    "fire": 3,
    "fog": 5,
    "people": 3,
    "rain": 4,
    "road": 4,
    "space": 3,
    "water": 4,
}

# A non-media object in the bucket is almost certainly something the live site
# still needs, so an unexpected one stops the run instead of being deleted.
PROTECTED_SUFFIXES = (".html", ".css", ".js", ".json", ".webmanifest", ".xml")
MEDIA_SUFFIXES = (".mp4", ".mp3", ".m3u8", ".ts", ".jpg", ".jpeg", ".png", ".webp", ".m4a", ".aac")

HEAD_PREFIXES = (
    "mp4-720-new/",
    "mp4-1080-new/",
    "mp4-720-pexels/",
    "mp4-1080-pexels/",
    "mp4-720-px/",
    "mp4-1080-px/",
    "audio/",
)


def log(message: str) -> None:
    print(message, flush=True)


def fail(message: str) -> "NoReturn":
    log(f"FATAL: {message}")
    log("Aborting without deleting a single object.")
    sys.exit(2)


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if not value:
        fail(f"environment variable {name} is not set")
    return value


def normalize_key(url: str, bucket: str) -> str | None:
    """Turn a catalog URL (or a relative key) into an S3 object key."""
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
                # An HLS playlist owns its segment directory: protect all of it.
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
        fail(f"{path} contains {len(scenes) if isinstance(scenes, list) else 0} scenes, expected >= {MIN_LOCAL_SCENES}")
    return scenes


def fetch_production_catalog() -> tuple[list[dict], str]:
    headers = {"User-Agent": "yoursanctuary-s3-cleanup/1.0", "Cache-Control": "no-cache"}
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
            except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError, json.JSONDecodeError) as exc:
                last_error = f"{url}: {exc}"
                log(f"Production catalog attempt {attempt} failed: {last_error}")
                time.sleep(2 * attempt)
    fail(f"production videos.json could not be downloaded ({last_error})")


def build_audio_registry() -> set[str]:
    return {
        f"audio/{family}-{index:02d}.mp3"
        for family, count in AUDIO_REGISTRY.items()
        for index in range(1, count + 1)
    }


def list_objects(client, bucket: str) -> dict[str, int]:
    objects: dict[str, int] = {}
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for item in page.get("Contents", []):
            objects[item["Key"]] = int(item.get("Size", 0))
    return objects


def prefix_of(key: str) -> str:
    return key.split("/", 1)[0] + "/" if "/" in key else "(root)"


def summarize(objects: dict[str, int]) -> dict[str, dict[str, float]]:
    stats: dict[str, dict[str, float]] = defaultdict(lambda: {"files": 0, "bytes": 0})
    for key, size in objects.items():
        bucket = prefix_of(key)
        stats[bucket]["files"] += 1
        stats[bucket]["bytes"] += size
    return stats


def mb(value: float) -> float:
    return round(value / (1024 * 1024), 2)


def head_check(client, bucket: str, keep: set[str]) -> dict[str, str]:
    """HEAD one surviving object per kept prefix and report the HTTP status."""
    results: dict[str, str] = {}
    media = [k for k in keep if not k.endswith("/")]
    for prefix in HEAD_PREFIXES:
        candidates = sorted(k for k in media if k.startswith(prefix))
        if not candidates:
            results[prefix] = "n/a"
            continue
        sample = candidates[0]
        try:
            response = client.head_object(Bucket=bucket, Key=sample)
            status = int(response["ResponseMetadata"]["HTTPStatusCode"])
            size = int(response.get("ContentLength", 0))
            results[prefix] = f"{status} OK ({size} B)" if status == 200 and size > 0 else f"{status} EMPTY"
        except (ClientError, BotoCoreError) as exc:
            results[prefix] = f"ERROR {exc}"
        log(f"HEAD {sample}: {results[prefix]}")
    return results


def print_report(before: dict, deleted_keys: set[str], after: dict, heads: dict[str, str]) -> None:
    before_stats = summarize(before)
    after_stats = summarize(after)
    prefixes = sorted(set(before_stats) | set(after_stats))

    log("")
    log("| Prefix | Files before (MB) | Deleted (MB) | Remaining (MB) | HTTP 200 |")
    log("| --- | --- | --- | --- | --- |")
    for prefix in prefixes:
        b = before_stats.get(prefix, {"files": 0, "bytes": 0})
        a = after_stats.get(prefix, {"files": 0, "bytes": 0})
        deleted_here = {k for k in deleted_keys if prefix_of(k) == prefix}
        deleted_bytes = sum(before[k] for k in deleted_here)
        status = heads.get(prefix if prefix.endswith("/") else prefix + "/", "—")
        log(
            f"| {prefix} | {b['files']} ({mb(b['bytes'])}) | "
            f"{len(deleted_here)} ({mb(deleted_bytes)}) | {a['files']} ({mb(a['bytes'])}) | {status} |"
        )
    log("")


def write_json_report(path: str, payload: dict) -> None:
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
    log(f"Machine-readable report written to {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Safely remove unused Timeweb S3 objects.")
    parser.add_argument("--execute", action="store_true", help="actually delete objects (default: dry-run)")
    args = parser.parse_args()

    bucket = env("S3_BUCKET")
    endpoint = env("S3_ENDPOINT")
    access_key = env("S3_ACCESS_KEY")
    secret_key = env("S3_SECRET_KEY")
    region = os.environ.get("S3_REGION", "ru-1")

    log(f"Bucket: {bucket} @ {endpoint} | mode: {'EXECUTE' if args.execute else 'DRY-RUN'}")

    keep: set[str] = set()
    for path in LOCAL_CATALOGS:
        scenes = load_local_catalog(path)
        keys = keys_from_items(scenes, bucket)
        log(f"{path}: {len(scenes)} scenes, {len(keys)} unique keys")
        keep |= keys

    production_scenes, production_url = fetch_production_catalog()
    production_keys = keys_from_items(production_scenes, bucket)
    log(f"Production catalog: {len(production_scenes)} scenes, {len(production_keys)} unique keys")
    keep |= production_keys

    audio_keys = build_audio_registry()
    log(f"audio/: {len(audio_keys)} registry tracks")
    keep |= audio_keys

    if len(keep) < MIN_KEEP:
        fail(f"whitelist contains {len(keep)} objects, safety floor is {MIN_KEEP}")

    protect_prefixes = {k for k in keep if k.endswith("/")}
    keep_exact = {k for k in keep if not k.endswith("/")}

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

    try:
        before = list_objects(client, bucket)
    except (ClientError, BotoCoreError) as exc:
        fail(f"cannot list bucket: {exc}")

    log(f"Bucket inventory: {len(before)} objects, {mb(sum(before.values()))} MB")
    log(f"Whitelist: {len(keep_exact)} object keys (+{len(protect_prefixes)} protected prefixes)")

    missing = sorted(keep_exact - set(before))
    if missing:
        log(f"WARNING: {len(missing)} whitelisted keys are absent from the bucket:")
        for key in missing[:20]:
            log(f"  missing {key}")

    delete_keys: set[str] = set()
    for key in before:
        if key in keep_exact:
            continue
        if any(key.startswith(prefix) for prefix in protect_prefixes):
            continue
        delete_keys.add(key)

    unsafe = sorted(k for k in delete_keys if k.lower().endswith(PROTECTED_SUFFIXES))
    if unsafe:
        fail(f"refusing to delete non-media objects: {unsafe[:10]}")
    unknown = sorted(k for k in delete_keys if not k.lower().endswith(MEDIA_SUFFIXES))
    if unknown:
        fail(f"refusing to delete objects with an unknown media type: {unknown[:10]}")

    collision = delete_keys & keep_exact
    if collision:
        fail(f"internal error, whitelisted keys marked for deletion: {sorted(collision)[:10]}")

    delete_bytes = sum(before[k] for k in delete_keys)
    log(f"Plan: KEEP {len(keep_exact)} | DELETE {len(delete_keys)} objects, {mb(delete_bytes)} MB")

    for key in sorted(delete_keys):
        log(f"DELETE {key} ({before[key]} B)")

    deleted: set[str] = set()
    if args.execute and delete_keys:
        ordered = sorted(delete_keys)
        for start in range(0, len(ordered), DELETE_BATCH):
            batch = ordered[start:start + DELETE_BATCH]
            try:
                response = client.delete_objects(
                    Bucket=bucket,
                    Delete={"Objects": [{"Key": k} for k in batch], "Quiet": False},
                )
            except (ClientError, BotoCoreError) as exc:
                fail(f"delete_objects failed on batch at {start}: {exc}")
            errors = response.get("Errors", [])
            if errors:
                fail(f"delete_objects returned {len(errors)} errors, first: {errors[0]}")
            removed = {item["Key"] for item in response.get("Deleted", [])}
            deleted |= removed or set(batch)
            log(f"Deleted batch {start // DELETE_BATCH + 1}: {len(batch)} objects")
    elif args.execute:
        log("Nothing to delete.")

    after = before
    if args.execute:
        time.sleep(3)
        try:
            after = list_objects(client, bucket)
        except (ClientError, BotoCoreError) as exc:
            log(f"WARNING: cannot re-list bucket after deletion: {exc}")
        remaining_deleted = sorted(set(before) - set(after))
        if set(delete_keys) - set(remaining_deleted):
            log("WARNING: some planned keys are still listed after deletion.")

    heads = head_check(client, bucket, keep_exact) if args.execute else {}
    print_report(before, deleted if args.execute else set(), after, heads)

    write_json_report(
        "cleanup-report.json",
        {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "bucket": bucket,
            "endpoint": endpoint,
            "mode": "execute" if args.execute else "dry-run",
            "production_catalog_url": production_url,
            "production_scenes": len(production_scenes),
            "keep_objects": len(keep_exact),
            "delete_objects": len(delete_keys),
            "delete_bytes": delete_bytes,
            "before_objects": len(before),
            "after_objects": len(after),
            "heads": heads,
            "delete_keys": sorted(delete_keys),
        },
    )

    log(f"Done. KEEP={len(keep_exact)} DELETE={len(delete_keys)} mode={'execute' if args.execute else 'dry-run'}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)

#!/usr/bin/env python3
"""Audit and optionally repair media headers in the Timeweb S3 bucket.

The default mode is a read-only dry run. ``--apply`` performs CopyObject on the
affected keys with MetadataDirective=REPLACE. The normal production workflow
must run this only after the owner has reviewed the dry-run report.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

EXPECTED_CONTENT_TYPE = "video/mp4"
EXPECTED_CACHE_CONTROL = "public, max-age=31536000, immutable"
VIDEO_EXTENSIONS = (".mp4", ".m4v", ".mov", ".webm", ".mkv")


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def issues_for_head(head: dict) -> list[str]:
    issues = []
    encoding = str(head.get("ContentEncoding") or "")
    if encoding and encoding.lower() != "identity":
        issues.append("content_encoding:" + encoding)
    cache = str(head.get("CacheControl") or "")
    if cache != EXPECTED_CACHE_CONTROL:
        issues.append("cache_control:" + (cache or "missing"))
    content_type = str(head.get("ContentType") or "")
    if content_type != EXPECTED_CONTENT_TYPE:
        issues.append("content_type:" + (content_type or "missing"))
    return issues


def build_copy_request(bucket: str, key: str, head: dict, acl: str = "public-read") -> dict:
    params = {
        "Bucket": bucket,
        "Key": key,
        "CopySource": {"Bucket": bucket, "Key": key},
        "MetadataDirective": "REPLACE",
        "Metadata": dict(head.get("Metadata") or {}),
        "ContentType": EXPECTED_CONTENT_TYPE,
        "CacheControl": EXPECTED_CACHE_CONTROL,
        "ContentEncoding": "identity",
    }
    if acl:
        params["ACL"] = acl
    for field in ("ContentDisposition", "ContentLanguage"):
        if head.get(field):
            params[field] = head[field]
    return params


def iter_video_keys(client, bucket: str, prefixes: list[str]):
    seen = set()
    for prefix in prefixes:
        paginator = client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                key = item.get("Key", "")
                if not key.lower().endswith(VIDEO_EXTENSIONS) or key in seen:
                    continue
                seen.add(key)
                yield key


def make_client(args):
    import boto3
    from botocore.config import Config

    missing = [name for name in ("S3_ACCESS_KEY", "S3_SECRET_KEY") if not os.environ.get(name)]
    if missing:
        raise SystemExit("missing S3 credentials in environment: " + ", ".join(missing))
    return boto3.client(
        "s3",
        endpoint_url=args.endpoint,
        region_name=args.region,
        aws_access_key_id=os.environ["S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["S3_SECRET_KEY"],
        config=Config(retries={"max_attempts": 5, "mode": "standard"}, max_pool_connections=16),
    )


def scan(client, bucket: str, prefixes: list[str], limit: int = 0):
    rows = []
    keys = list(iter_video_keys(client, bucket, prefixes))
    if limit:
        keys = keys[:limit]
    for index, key in enumerate(keys, 1):
        head = client.head_object(Bucket=bucket, Key=key)
        issues = issues_for_head(head)
        rows.append({
            "key": key,
            "size": int(head.get("ContentLength") or 0),
            "content_type": str(head.get("ContentType") or ""),
            "content_encoding": str(head.get("ContentEncoding") or ""),
            "cache_control": str(head.get("CacheControl") or ""),
            "issues": issues,
            "action": "would_repair" if issues else "ok",
            "after_issues": [],
            "head": head,
        })
        if index % 100 == 0:
            print("scanned", index, "of", len(keys), flush=True)
    return rows


def summary_for(rows: list[dict]) -> dict:
    problems = [row for row in rows if row["issues"]]
    return {
        "scanned": len(rows),
        "clean": len(rows) - len(problems),
        "problems": len(problems),
        "aws_chunked": sum(
            1 for row in rows if "content_encoding:aws-chunked" in row["issues"]
        ),
        "cache_control_wrong": sum(
            1 for row in rows for issue in row["issues"] if issue.startswith("cache_control:")
        ),
        "content_type_wrong": sum(
            1 for row in rows for issue in row["issues"] if issue.startswith("content_type:")
        ),
        "repaired": sum(1 for row in rows if row["action"] == "repaired"),
        "failed": sum(1 for row in rows if row["action"] == "failed"),
    }


def write_report(report: dict, rows: list[dict], path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    public_rows = []
    for row in rows:
        public_rows.append({key: value for key, value in row.items() if key != "head"})
    payload = dict(report)
    payload["rows"] = public_rows
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    csv_path = path.with_suffix(".csv")
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=[
                "key", "size", "content_type", "content_encoding",
                "cache_control", "issues", "action", "after_issues",
            ],
        )
        writer.writeheader()
        for row in public_rows:
            line = dict(row)
            line["issues"] = "; ".join(row["issues"])
            line["after_issues"] = "; ".join(row["after_issues"])
            writer.writerow(line)
    return path


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", default=os.environ.get("S3_BUCKET", "digital-sanctuary"))
    parser.add_argument("--endpoint", default=os.environ.get("S3_ENDPOINT", "https://s3.twcstorage.ru"))
    parser.add_argument("--region", default=os.environ.get("S3_REGION", "ru-1"))
    parser.add_argument("--prefix", action="append", default=[],
                        help="bucket prefix (default: new_relise_v2/); repeatable")
    parser.add_argument("--limit", type=int, default=0, help="canary: inspect only the first N keys")
    parser.add_argument("--acl", default="public-read",
                        help="ACL for copied objects; pass an empty string to omit")
    parser.add_argument("--sleep", type=float, default=0.05,
                        help="pause between CopyObject calls in --apply mode")
    parser.add_argument("--apply", action="store_true",
                        help="perform CopyObject metadata repair; default is read-only")
    parser.add_argument("--dry-run", action="store_true", help="explicit dry run (the default)")
    parser.add_argument("--report", default="", help="JSON report path")
    args = parser.parse_args(argv)

    if args.apply and args.dry_run:
        parser.error("--apply and --dry-run are mutually exclusive")
    prefixes = args.prefix or ["new_relise_v2/"]
    report_path = Path(args.report or ("reports/feed-s3-headers-"
                                       + datetime.now(timezone.utc).strftime("%Y%m%d") + ".json"))

    client = make_client(args)
    rows = scan(client, args.bucket, prefixes, args.limit)
    if args.apply:
        for row in rows:
            if not row["issues"]:
                continue
            key = row["key"]
            try:
                client.copy_object(**build_copy_request(args.bucket, key, row["head"], args.acl))
                after = client.head_object(Bucket=args.bucket, Key=key)
                row["after_issues"] = issues_for_head(after)
                row["action"] = "repaired" if not row["after_issues"] else "failed"
            except Exception as error:  # noqa: BLE001 - report every key, continue
                row["after_issues"] = [str(error)[:300]]
                row["action"] = "failed"
            if args.sleep:
                time.sleep(args.sleep)

    report = {
        "generatedAt": utc_now(),
        "mode": "apply" if args.apply else "dry-run",
        "bucket": args.bucket,
        "endpoint": args.endpoint,
        "prefixes": prefixes,
        "cacheControlExpected": EXPECTED_CACHE_CONTROL,
        "contentTypeExpected": EXPECTED_CONTENT_TYPE,
        "summary": summary_for(rows),
    }
    written = write_report(report, rows, report_path)
    print(json.dumps(report["summary"], ensure_ascii=False))
    print("report:", written)
    print("csv:", written.with_suffix(".csv"))
    return 0 if not args.apply or not report["summary"]["failed"] else 1


if __name__ == "__main__":
    sys.exit(main())

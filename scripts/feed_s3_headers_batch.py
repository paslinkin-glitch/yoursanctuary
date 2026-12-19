#!/usr/bin/env python3
"""Safe batched apply/restore helper for the feed S3 header migration.

The policy for Content-Encoding and Cache-Control is taken from
feed_s3_headers.py. This helper adds the operational safety required for the
production run: a full backup, per-object ACL preservation, batches that stop
at the first error, per-key logging, and a verified restore from the backup.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import feed_s3_headers as fsh  # noqa: E402

EXPECTED_CONTENT_TYPE = fsh.EXPECTED_CONTENT_TYPE
EXPECTED_CACHE_CONTROL = fsh.EXPECTED_CACHE_CONTROL
EXPECTED_CONTENT_ENCODING = "identity"
DEFAULT_BUCKET = "digital-sanctuary"
DEFAULT_ENDPOINT = "https://s3.twcstorage.ru"
DEFAULT_REGION = "ru-1"
DEFAULT_PREFIXES = ["new_relise_v2/"]

BACKUP_FIELDS = [
    "key", "content_length", "content_type", "content_encoding", "cache_control",
    "content_disposition", "content_language", "metadata_json", "etag",
    "acl_state", "acl_sha256", "issues",
]

# Fields that CopyObject with MetadataDirective=REPLACE would not preserve.
# The current inventory has none of them; refuse to run if that changes.
UNSUPPORTED_HEAD_FIELDS = (
    "Expires", "WebsiteRedirectLocation", "ServerSideEncryption",
    "SSECustomerAlgorithm", "SSECustomerKeyMD5", "ObjectLockMode",
    "ObjectLockRetainUntilDate", "ObjectLockLegalHoldStatus",
)


class MigrationError(RuntimeError):
    """A failed precondition or a failed before/after verification."""


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def local_date() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def load_env_file(path: str | None) -> None:
    if not path:
        return
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        name, value = stripped.split("=", 1)
        name = name.strip()
        value = value.strip().strip('"').strip("'")
        if name:
            os.environ.setdefault(name, value)


def make_client(args):
    load_env_file(getattr(args, "env_file", None))
    return fsh.make_client(args)


def metadata_json(head: dict) -> str:
    return json.dumps(head.get("Metadata") or {}, ensure_ascii=False, sort_keys=True)


def header_snapshot(head: dict) -> dict:
    return {
        "content_length": int(head.get("ContentLength") or 0),
        "content_type": str(head.get("ContentType") or ""),
        "content_encoding": str(head.get("ContentEncoding") or ""),
        "cache_control": str(head.get("CacheControl") or ""),
        "content_disposition": str(head.get("ContentDisposition") or ""),
        "content_language": str(head.get("ContentLanguage") or ""),
        "metadata_json": metadata_json(head),
        "etag": str(head.get("ETag") or ""),
    }


def check_unsupported_fields(head: dict) -> None:
    found = []
    for field in UNSUPPORTED_HEAD_FIELDS:
        if head.get(field) not in (None, "", False):
            found.append(field)
    tag_count = head.get("TagCount")
    if tag_count not in (None, 0, "0"):
        found.append("TagCount")
    storage_class = head.get("StorageClass")
    if storage_class not in (None, "", "STANDARD"):
        found.append("StorageClass")
    if head.get("MissingMeta"):
        found.append("MissingMeta")
    if found:
        raise MigrationError("unsupported object fields present: " + ", ".join(found))


def _grants(acl: dict) -> tuple:
    owner_id = str((acl.get("Owner") or {}).get("ID") or "")
    normalized = []
    for grant in acl.get("Grants", []):
        grantee = grant.get("Grantee") or {}
        normalized.append((
            str(grantee.get("Type") or ""),
            str(grantee.get("ID") or ""),
            str(grantee.get("URI") or ""),
            str(grantee.get("EmailAddress") or ""),
            str(grant.get("Permission") or ""),
        ))
    return owner_id, tuple(sorted(normalized))


def acl_state(acl: dict) -> tuple[str, str]:
    owner_id, grants = _grants(acl)
    public_read = False
    unknown = False
    for grant_type, grant_id, grant_uri, _email, permission in grants:
        if grant_type == "Group" and grant_uri.endswith("/global/AllUsers") and permission == "READ":
            public_read = True
            continue
        if grant_type == "CanonicalUser" and grant_id == owner_id and permission == "FULL_CONTROL":
            continue
        unknown = True
    if unknown:
        return "unknown", "unknown"
    if public_read:
        return "public-read", "public-read"
    return "private", ""


def acl_sha256(acl: dict) -> str:
    owner_id, grants = _grants(acl)
    payload = json.dumps({"owner": owner_id, "grants": grants}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build_params(
    bucket: str,
    key: str,
    head: dict,
    state: str,
    content_encoding: str | None,
    cache_control: str,
    content_type: str,
) -> dict:
    params = {
        "Bucket": bucket,
        "Key": key,
        "CopySource": {"Bucket": bucket, "Key": key},
        "MetadataDirective": "REPLACE",
        "Metadata": dict(head.get("Metadata") or {}),
        "ContentType": content_type,
        "CacheControl": cache_control,
    }
    if content_encoding is not None:
        params["ContentEncoding"] = content_encoding
    for field in ("ContentDisposition", "ContentLanguage"):
        if head.get(field):
            params[field] = head[field]
    if state == "public-read":
        params["ACL"] = "public-read"
    elif state != "private":
        raise MigrationError("unknown ACL state: " + state)
    return params


def scan_row(client, bucket: str, key: str) -> dict:
    head = client.head_object(Bucket=bucket, Key=key)
    check_unsupported_fields(head)
    acl = client.get_object_acl(Bucket=bucket, Key=key)
    state, _ = acl_state(acl)
    snapshot = header_snapshot(head)
    issues = fsh.issues_for_head(head)
    return {
        "key": key,
        **snapshot,
        "acl_state": state,
        "acl_sha256": acl_sha256(acl),
        "issues": "; ".join(issues),
        "issues_list": issues,
    }


def write_backup(path: Path, rows: list[dict], summary: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=BACKUP_FIELDS)
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row.get(field, "") for field in BACKUP_FIELDS})
    json_path = path.with_suffix(".json")
    payload = {
        "generated_at": utc_now(),
        "summary": summary,
        "rows": [
            {field: row.get(field, "") for field in BACKUP_FIELDS}
            for row in rows
        ],
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_backup(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        raise MigrationError("backup is empty: " + str(path))
    missing = [field for field in ("key", "content_length", "content_type",
                                   "content_encoding", "cache_control") if field not in rows[0]]
    if missing:
        raise MigrationError("backup is missing columns: " + ", ".join(missing))
    return rows


def compare_with_baseline(rows: list[dict], baseline_path: Path) -> list[str]:
    with baseline_path.open(encoding="utf-8", newline="") as handle:
        baseline_rows = list(csv.DictReader(handle))
    baseline = {row["key"]: row for row in baseline_rows}
    current = {row["key"]: row for row in rows}
    problems = []
    if set(baseline) != set(current):
        problems.append(
            f"key set differs: baseline={len(baseline)} current={len(current)} "
            f"baseline-only={len(set(baseline) - set(current))} current-only={len(set(current) - set(baseline))}"
        )
    for key in sorted(set(baseline) & set(current)):
        old = baseline[key]
        new = current[key]
        checks = {
            "size": (old.get("size"), str(new.get("content_length"))),
            "content_type": (old.get("content_type"), new.get("content_type")),
            "content_encoding": (old.get("content_encoding"), new.get("content_encoding")),
            "cache_control": (old.get("cache_control"), new.get("cache_control")),
        }
        for name, (left, right) in checks.items():
            if str(left or "") != str(right or ""):
                problems.append(f"{key}: {name} baseline={left!r} current={right!r}")
    old_problem_keys = {row["key"] for row in baseline_rows if row.get("issues")}
    new_problem_keys = {row["key"] for row in rows if row.get("issues")}
    if old_problem_keys != new_problem_keys:
        problems.append(
            f"problem key set differs: baseline={len(old_problem_keys)} current={len(new_problem_keys)}"
        )
    return problems


def cmd_backup(args) -> int:
    client = make_client(args)
    keys = list(fsh.iter_video_keys(client, args.bucket, args.prefix))

    def one(key: str) -> dict:
        return scan_row(client, args.bucket, key)

    rows = []
    if args.workers > 1:
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            for index, row in enumerate(pool.map(one, keys), 1):
                rows.append(row)
                if index % 100 == 0:
                    print("scanned", index, "of", len(keys), flush=True)
    else:
        for index, key in enumerate(keys, 1):
            rows.append(one(key))
            if index % 100 == 0:
                print("scanned", index, "of", len(keys), flush=True)

    summary = {
        "scanned": len(rows),
        "clean": sum(1 for row in rows if not row["issues_list"]),
        "problems": sum(1 for row in rows if row["issues_list"]),
        "aws_chunked": sum(1 for row in rows if "content_encoding:aws-chunked" in row["issues_list"]),
        "cache_control_wrong": sum(1 for row in rows if any(
            issue.startswith("cache_control:") for issue in row["issues_list"])),
        "content_type_wrong": sum(1 for row in rows if any(
            issue.startswith("content_type:") for issue in row["issues_list"])),
        "acl_states": {
            state: sum(1 for row in rows if row["acl_state"] == state)
            for state in sorted({row["acl_state"] for row in rows})
        },
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    unknown_acl = [row["key"] for row in rows if row["acl_state"] == "unknown"]
    if unknown_acl:
        print("ERROR: objects with an ACL state that cannot be preserved:", unknown_acl[:20])
        return 2

    if args.baseline:
        problems = compare_with_baseline(rows, Path(args.baseline))
        if problems:
            print("ERROR: current headers differ from the baseline:")
            for problem in problems[:50]:
                print(" ", problem)
            return 2
        print("baseline comparison: OK")

    target = Path(args.out or (Path("docs") / f"feed-s3-headers-before-{local_date()}.csv"))
    write_backup(target, rows, summary)
    print("backup csv:", target)
    print("backup json:", target.with_suffix(".json"))
    return 0


def log_event(jsonl_path: Path, text_path: Path, event: dict, text: str) -> None:
    with jsonl_path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(event, ensure_ascii=False) + "\n")
    with text_path.open("a", encoding="utf-8") as handle:
        handle.write(text + "\n")


def compare_snapshot(before: dict, after: dict, fields: list[str]) -> list[str]:
    problems = []
    for field in fields:
        left = "" if before.get(field) is None else str(before.get(field))
        right = "" if after.get(field) is None else str(after.get(field))
        if left != right:
            problems.append(f"{field}: {left!r} -> {right!r}")
    return problems


def ids_for(args) -> list[str] | None:
    keys = []
    if getattr(args, "key", None):
        keys.extend(args.key)
    if getattr(args, "keys_file", None):
        for line in Path(args.keys_file).read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#"):
                keys.append(stripped)
    return keys or None


def require_backup_row(backup: dict[str, dict], key: str) -> dict:
    try:
        return backup[key]
    except KeyError as error:
        raise MigrationError(f"key is not in the backup: {key}") from error


def preflight_apply(client, bucket: str, rows: list[dict], backup: dict[str, dict], resume: bool) -> None:
    for row in rows:
        key = row["key"]
        before = require_backup_row(backup, key)
        head = client.head_object(Bucket=bucket, Key=key)
        check_unsupported_fields(head)
        current = header_snapshot(head)
        problems = compare_snapshot(before, current, [
            "content_length", "content_type", "content_encoding", "cache_control",
            "content_disposition", "content_language", "metadata_json", "etag",
        ])
        already_target = False
        if problems:
            if resume:
                non_target = [item for item in problems
                              if not (item.startswith("content_encoding:")
                                      or item.startswith("cache_control:"))]
                target_ok = (
                    current["content_type"] == EXPECTED_CONTENT_TYPE
                    and current["cache_control"] == EXPECTED_CACHE_CONTROL
                    and current["content_encoding"] in ("", EXPECTED_CONTENT_ENCODING)
                )
                if not non_target and target_ok:
                    already_target = True
            if not already_target:
                raise MigrationError(f"preflight mismatch for {key}: " + "; ".join(problems))
        row_issues = row.get("issues_list")
        if row_issues is None:
            row_issues = [item for item in str(row.get("issues") or "").split("; ") if item]
        if not row_issues and not already_target:
            raise MigrationError(f"backup says the key has no issues: {key}")
        acl = client.get_object_acl(Bucket=bucket, Key=key)
        state, _ = acl_state(acl)
        if state != before["acl_state"]:
            raise MigrationError(f"ACL state changed for {key}: {before['acl_state']} -> {state}")
        if acl_sha256(acl) != before.get("acl_sha256", ""):
            raise MigrationError(f"ACL grants changed for {key}")


def cmd_apply(args) -> int:
    client = make_client(args)
    backup_rows = read_backup(Path(args.backup))
    backup = {row["key"]: row for row in backup_rows}
    all_problem_rows = [row for row in backup_rows if row.get("issues")]
    selected = ids_for(args)
    if selected:
        rows = [require_backup_row(backup, key) for key in selected]
    else:
        rows = all_problem_rows
    if not rows:
        print("no problem keys selected")
        return 1

    day = local_date()
    log_path = Path(args.log or f"reports/feed-s3-headers-apply-{day}.log")
    jsonl_path = Path(args.jsonl or f"reports/feed-s3-headers-apply-{day}.jsonl")
    report_path = Path(args.report or f"reports/feed-s3-headers-apply-{day}.json")
    for path in (log_path, jsonl_path, report_path):
        path.parent.mkdir(parents=True, exist_ok=True)
    log_path.write_text("", encoding="utf-8")
    jsonl_path.write_text("", encoding="utf-8")

    batch_size = max(1, args.batch_size)
    batches = [rows[i:i + batch_size] for i in range(0, len(rows), batch_size)]
    log_event(jsonl_path, log_path, {
        "event": "start", "time": utc_now(), "bucket": args.bucket,
        "selected": len(rows), "batch_size": batch_size, "batches": len(batches),
        "dry_run": bool(args.dry_run), "resume": bool(args.resume),
    }, f"START {utc_now()} selected={len(rows)} batches={len(batches)} batch_size={batch_size} dry_run={args.dry_run}")

    if args.dry_run:
        for number, batch in enumerate(batches, 1):
            log_event(jsonl_path, log_path, {
                "event": "plan", "batch": number, "keys": [row["key"] for row in batch],
            }, f"PLAN batch {number}/{len(batches)}: {len(batch)} keys ({batch[0]['key']} .. {batch[-1]['key']})")
        print(f"dry run: {len(rows)} keys in {len(batches)} batches")
        print("log:", log_path)
        return 0

    try:
        preflight_apply(client, args.bucket, rows, backup, args.resume)
    except Exception as error:
        event = {"event": "error", "time": utc_now(), "stage": "preflight", "error": str(error)}
        log_event(jsonl_path, log_path, event, f"ERROR preflight: {error}")
        print("ERROR preflight:", error)
        return 1
    log_event(jsonl_path, log_path, {
        "event": "preflight_ok", "time": utc_now(), "keys": len(rows),
    }, f"PREFLIGHT OK {len(rows)} keys")

    processed = []
    skipped = []
    failed = None
    started = time.time()
    try:
        for number, batch in enumerate(batches, 1):
            log_event(jsonl_path, log_path, {
                "event": "batch_start", "batch": number, "size": len(batch),
            }, f"BATCH {number}/{len(batches)} START size={len(batch)}")
            for index, row in enumerate(batch, 1):
                key = row["key"]
                key_started = time.time()
                before = backup[key]
                try:
                    head = client.head_object(Bucket=args.bucket, Key=key)
                    check_unsupported_fields(head)
                    current = header_snapshot(head)
                    problems = compare_snapshot(before, current, [
                        "content_length", "content_type", "content_encoding", "cache_control",
                        "content_disposition", "content_language", "metadata_json", "etag",
                    ])
                    acl = client.get_object_acl(Bucket=args.bucket, Key=key)
                    state, _ = acl_state(acl)
                    if state != before["acl_state"]:
                        raise MigrationError(f"ACL state changed: {before['acl_state']} -> {state}")
                    if acl_sha256(acl) != before["acl_sha256"]:
                        raise MigrationError("ACL grants changed")
                    if problems:
                        if args.resume:
                            non_target = [item for item in problems
                                          if not (item.startswith("content_encoding:")
                                                  or item.startswith("cache_control:"))]
                            target_ok = (
                                current["content_type"] == EXPECTED_CONTENT_TYPE
                                and current["cache_control"] == EXPECTED_CACHE_CONTROL
                                and current["content_encoding"] in ("", EXPECTED_CONTENT_ENCODING)
                            )
                            if not non_target and target_ok:
                                skipped.append(key)
                                log_event(jsonl_path, log_path, {
                                    "event": "key", "time": utc_now(), "batch": number,
                                    "index": index, "key": key, "status": "already_applied",
                                }, f"SKIP already applied batch={number} {key}")
                                continue
                        raise MigrationError("before-copy mismatch: " + "; ".join(problems))
                    params = build_params(
                        args.bucket, key, head, state, EXPECTED_CONTENT_ENCODING,
                        EXPECTED_CACHE_CONTROL, EXPECTED_CONTENT_TYPE,
                    )
                    client.copy_object(**params)
                    after = None
                    after_problems = []
                    for attempt in range(4):
                        after = client.head_object(Bucket=args.bucket, Key=key)
                        after_problems = []
                        after_issues = fsh.issues_for_head(after)
                        if after_issues:
                            after_problems.append("issues: " + "; ".join(after_issues))
                        if str(after.get("ContentEncoding") or "") not in ("", EXPECTED_CONTENT_ENCODING):
                            after_problems.append("content_encoding: " + str(after.get("ContentEncoding") or ""))
                        if str(after.get("CacheControl") or "") != EXPECTED_CACHE_CONTROL:
                            after_problems.append("cache_control: " + str(after.get("CacheControl") or ""))
                        if str(after.get("ContentType") or "") != EXPECTED_CONTENT_TYPE:
                            after_problems.append("content_type: " + str(after.get("ContentType") or ""))
                        after_snapshot = header_snapshot(after)
                        after_problems.extend(compare_snapshot(before, after_snapshot, [
                            "content_length", "content_disposition", "content_language",
                            "metadata_json", "etag",
                        ]))
                        after_acl = client.get_object_acl(Bucket=args.bucket, Key=key)
                        if acl_state(after_acl)[0] != before["acl_state"]:
                            after_problems.append(
                                f"ACL state: {before['acl_state']} -> {acl_state(after_acl)[0]}")
                        if acl_sha256(after_acl) != before["acl_sha256"]:
                            after_problems.append("ACL grants changed")
                        if not after_problems:
                            break
                        if attempt < 3:
                            time.sleep(0.25)
                    if after_problems:
                        raise MigrationError("after-copy verification: " + "; ".join(after_problems))
                    elapsed = time.time() - key_started
                    event = {
                        "event": "key", "time": utc_now(), "batch": number,
                        "index": index, "key": key, "status": "ok",
                        "before": {k: before[k] for k in (
                            "content_length", "content_type", "content_encoding", "cache_control",
                            "content_disposition", "content_language", "metadata_json", "etag",
                            "acl_state", "acl_sha256")},
                        "after": after_snapshot | {
                            "acl_state": acl_state(after_acl)[0],
                            "acl_sha256": acl_sha256(after_acl),
                        },
                        "elapsed_s": round(elapsed, 3),
                    }
                    processed.append(key)
                    log_event(jsonl_path, log_path, event,
                              f"OK batch={number} {index}/{len(batch)} {key} "
                              f"CE={before['content_encoding'] or '-'}->{after_snapshot['content_encoding'] or '-'} "
                              f"CC={before['cache_control'] or '-'}->{after_snapshot['cache_control'] or '-'} "
                              f"size={before['content_length']} acl={before['acl_state']} "
                              f"etag_same={before['etag'] == after_snapshot['etag']} {elapsed:.2f}s")
                except Exception as error:  # noqa: BLE001 - stop at first error
                    failed = {
                        "key": key, "batch": number, "stage": "apply",
                        "error": str(error)[:1000],
                        "processed_before": len(processed),
                    }
                    event = {
                        "event": "error", "time": utc_now(), "key": key,
                        "batch": number, "error": str(error)[:1000],
                    }
                    log_event(jsonl_path, log_path, event,
                              f"ERROR batch={number} key={key}: {str(error)[:1000]}")
                    raise
                if args.pause:
                    time.sleep(args.pause)
            log_event(jsonl_path, log_path, {
                "event": "batch_done", "batch": number, "processed": len(processed),
            }, f"BATCH {number}/{len(batches)} DONE processed={len(processed)}")
            if args.batch_pause:
                time.sleep(args.batch_pause)
    except Exception as error:
        if failed is None:
            failed = {"key": None, "stage": "apply", "error": str(error)[:1000]}
    elapsed = time.time() - started
    report = {
        "mode": "apply", "bucket": args.bucket, "time": utc_now(),
        "selected": len(rows), "processed": len(processed),
        "skipped": len(skipped), "ok": len(processed), "failed": failed is not None,
        "failed_key": failed.get("key") if failed else None,
        "error": failed.get("error") if failed else None,
        "batches": len(batches), "batch_size": batch_size,
        "elapsed_s": round(elapsed, 3),
        "log": str(log_path), "jsonl": str(jsonl_path),
        "backup": str(args.backup),
    }
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log_event(jsonl_path, log_path, {"event": "finish", **report},
              f"FINISH processed={len(processed)}/{len(rows)} skipped={len(skipped)} failed={failed is not None} elapsed={elapsed:.1f}s")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("log:", log_path)
    print("report:", report_path)
    return 1 if failed else 0


def keys_from_apply_log(path: Path) -> list[str]:
    keys = []
    seen = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if event.get("event") in ("key", "error") and event.get("key") and event["key"] not in seen:
            seen.add(event["key"])
            keys.append(event["key"])
    return keys


def cmd_restore(args) -> int:
    client = make_client(args)
    backup_rows = read_backup(Path(args.backup))
    backup = {row["key"]: row for row in backup_rows}
    selected = ids_for(args)
    if not selected and args.apply_log:
        selected = keys_from_apply_log(Path(args.apply_log))
    if selected:
        rows = [require_backup_row(backup, key) for key in selected]
    else:
        rows = [row for row in backup_rows if row.get("issues")]
    if not rows:
        print("no keys selected for restore")
        return 1

    day = local_date()
    log_path = Path(args.log or f"reports/feed-s3-headers-restore-{day}.log")
    jsonl_path = Path(args.jsonl or f"reports/feed-s3-headers-restore-{day}.jsonl")
    report_path = Path(args.report or f"reports/feed-s3-headers-restore-{day}.json")
    for path in (log_path, jsonl_path, report_path):
        path.parent.mkdir(parents=True, exist_ok=True)
    log_path.write_text("", encoding="utf-8")
    jsonl_path.write_text("", encoding="utf-8")

    batch_size = max(1, args.batch_size)
    batches = [rows[i:i + batch_size] for i in range(0, len(rows), batch_size)]
    log_event(jsonl_path, log_path, {
        "event": "start", "time": utc_now(), "bucket": args.bucket,
        "selected": len(rows), "batch_size": batch_size, "dry_run": bool(args.dry_run),
    }, f"RESTORE START {utc_now()} selected={len(rows)} batches={len(batches)} dry_run={args.dry_run}")

    if args.dry_run:
        for number, batch in enumerate(batches, 1):
            log_event(jsonl_path, log_path, {
                "event": "plan", "batch": number, "keys": [row["key"] for row in batch],
            }, f"RESTORE PLAN batch {number}/{len(batches)}: {len(batch)} keys")
        print(f"restore dry run: {len(rows)} keys in {len(batches)} batches")
        return 0

    processed = []
    skipped = []
    failed = None
    started = time.time()
    try:
        for number, batch in enumerate(batches, 1):
            log_event(jsonl_path, log_path, {
                "event": "batch_start", "batch": number, "size": len(batch),
            }, f"RESTORE BATCH {number}/{len(batches)} START size={len(batch)}")
            for index, row in enumerate(batch, 1):
                key = row["key"]
                key_started = time.time()
                original = backup[key]
                target = {
                    "content_type": original["content_type"],
                    "content_encoding": original["content_encoding"],
                    "cache_control": original["cache_control"],
                }
                try:
                    head = client.head_object(Bucket=args.bucket, Key=key)
                    check_unsupported_fields(head)
                    current = header_snapshot(head)
                    # Content bytes and all non-target metadata must be unchanged.
                    problems = compare_snapshot(original, current, [
                        "content_length", "content_disposition", "content_language",
                        "metadata_json", "etag",
                    ])
                    if problems:
                        raise MigrationError("current object differs from backup: " + "; ".join(problems))
                    acl = client.get_object_acl(Bucket=args.bucket, Key=key)
                    state, _ = acl_state(acl)
                    if state != original["acl_state"]:
                        raise MigrationError(f"ACL state changed: {original['acl_state']} -> {state}")
                    if acl_sha256(acl) != original["acl_sha256"]:
                        raise MigrationError("ACL grants changed")
                    already = (
                        current["content_type"] == original["content_type"]
                        and current["content_encoding"] == original["content_encoding"]
                        and current["cache_control"] == original["cache_control"]
                    )
                    if already:
                        skipped.append(key)
                        event = {
                            "event": "key", "time": utc_now(), "batch": number,
                            "key": key, "status": "already_original",
                        }
                        log_event(jsonl_path, log_path, event,
                                  f"RESTORE SKIP already original batch={number} {key}")
                        continue
                    params = build_params(
                        args.bucket, key, head, state,
                        original["content_encoding"] or None,
                        original["cache_control"], original["content_type"],
                    )
                    client.copy_object(**params)
                    after_problems = []
                    after = None
                    for attempt in range(4):
                        after = client.head_object(Bucket=args.bucket, Key=key)
                        after_problems = []
                        after_snapshot = header_snapshot(after)
                        after_problems.extend(compare_snapshot(original, after_snapshot, [
                            "content_length", "content_type", "content_encoding", "cache_control",
                            "content_disposition", "content_language", "metadata_json", "etag",
                        ]))
                        after_acl = client.get_object_acl(Bucket=args.bucket, Key=key)
                        if acl_state(after_acl)[0] != original["acl_state"]:
                            after_problems.append(
                                f"ACL state: {original['acl_state']} -> {acl_state(after_acl)[0]}")
                        if acl_sha256(after_acl) != original["acl_sha256"]:
                            after_problems.append("ACL grants changed")
                        if not after_problems:
                            break
                        if attempt < 3:
                            time.sleep(0.25)
                    if after_problems:
                        raise MigrationError("after-restore verification: " + "; ".join(after_problems))
                    elapsed = time.time() - key_started
                    processed.append(key)
                    event = {
                        "event": "key", "time": utc_now(), "batch": number,
                        "key": key, "status": "restored",
                        "before": current,
                        "after": header_snapshot(after),
                        "elapsed_s": round(elapsed, 3),
                    }
                    log_event(jsonl_path, log_path, event,
                              f"RESTORE OK batch={number} {index}/{len(batch)} {key} "
                              f"CE={current['content_encoding'] or '-'}->{original['content_encoding'] or '-'} "
                              f"CC={current['cache_control'] or '-'}->{original['cache_control'] or '-'} "
                              f"{elapsed:.2f}s")
                except Exception as error:  # noqa: BLE001 - stop at first error
                    failed = {
                        "key": key, "batch": number, "stage": "restore",
                        "error": str(error)[:1000],
                    }
                    log_event(jsonl_path, log_path, {
                        "event": "error", "time": utc_now(), "key": key,
                        "batch": number, "error": str(error)[:1000],
                    }, f"RESTORE ERROR batch={number} key={key}: {str(error)[:1000]}")
                    raise
                if args.pause:
                    time.sleep(args.pause)
            log_event(jsonl_path, log_path, {
                "event": "batch_done", "batch": number,
                "restored": len(processed), "skipped": len(skipped),
            }, f"RESTORE BATCH {number}/{len(batches)} DONE restored={len(processed)} skipped={len(skipped)}")
            if args.batch_pause:
                time.sleep(args.batch_pause)
    except Exception as error:
        if failed is None:
            failed = {"key": None, "stage": "restore", "error": str(error)[:1000]}
    elapsed = time.time() - started
    report = {
        "mode": "restore", "bucket": args.bucket, "time": utc_now(),
        "selected": len(rows), "restored": len(processed), "skipped": len(skipped),
        "failed": failed is not None,
        "failed_key": failed.get("key") if failed else None,
        "error": failed.get("error") if failed else None,
        "batches": len(batches), "batch_size": batch_size,
        "elapsed_s": round(elapsed, 3),
        "log": str(log_path), "jsonl": str(jsonl_path),
        "backup": str(args.backup),
    }
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log_event(jsonl_path, log_path, {"event": "finish", **report},
              f"RESTORE FINISH restored={len(processed)} skipped={len(skipped)} failed={failed is not None} elapsed={elapsed:.1f}s")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("log:", log_path)
    print("report:", report_path)
    return 1 if failed else 0


def add_common(parser) -> None:
    parser.add_argument("--bucket", default=os.environ.get("S3_BUCKET", DEFAULT_BUCKET))
    parser.add_argument("--endpoint", default=os.environ.get("S3_ENDPOINT", DEFAULT_ENDPOINT))
    parser.add_argument("--region", default=os.environ.get("S3_REGION", DEFAULT_REGION))
    parser.add_argument("--env-file", default=None, help="optional env file with S3_ACCESS_KEY/S3_SECRET_KEY")
    parser.add_argument("--prefix", action="append", default=[])
    parser.add_argument("--key", action="append", default=[], help="limit to this key; repeatable")
    parser.add_argument("--keys-file", default="", help="limit to keys listed one per line")
    parser.add_argument("--pause", type=float, default=0.05, help="pause after each CopyObject")
    parser.add_argument("--batch-pause", type=float, default=1.0, help="pause between batches")
    parser.add_argument("--batch-size", type=int, default=50)
    parser.add_argument("--dry-run", action="store_true")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_backup = sub.add_parser("backup", help="read-only full scan and backup")
    add_common(p_backup)
    p_backup.add_argument("--out", default="")
    p_backup.add_argument("--baseline", default="", help="CSV to compare the current state against")
    p_backup.add_argument("--workers", type=int, default=8)
    p_backup.set_defaults(func=cmd_backup)

    p_apply = sub.add_parser("apply", help="apply the header migration in verified batches")
    add_common(p_apply)
    p_apply.add_argument("--backup", required=True)
    p_apply.add_argument("--resume", action="store_true")
    p_apply.add_argument("--log", default="")
    p_apply.add_argument("--jsonl", default="")
    p_apply.add_argument("--report", default="")
    p_apply.set_defaults(func=cmd_apply)

    p_restore = sub.add_parser("restore", help="restore headers from the backup")
    add_common(p_restore)
    p_restore.add_argument("--backup", required=True)
    p_restore.add_argument("--apply-log", default="", help="restore only keys present in this apply JSONL log")
    p_restore.add_argument("--log", default="")
    p_restore.add_argument("--jsonl", default="")
    p_restore.add_argument("--report", default="")
    p_restore.set_defaults(func=cmd_restore)

    args = parser.parse_args(argv)
    if args.command == "backup" and not args.prefix:
        args.prefix = list(DEFAULT_PREFIXES)
    try:
        return args.func(args)
    except MigrationError as error:
        print("ERROR:", error)
        return 1


if __name__ == "__main__":
    sys.exit(main())

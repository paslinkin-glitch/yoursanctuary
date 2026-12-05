"""Command line orchestration for the RuStore release pipeline.

The module is intentionally runnable as ``python -m scripts.rustore.release``
from the repository root and has no third-party dependencies at import time.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
import os
import sys
import time
import traceback
import uuid
from pathlib import Path
from typing import Any, Mapping, Sequence

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.rustore import notify  # noqa: E402
from scripts.rustore.planner import ReleasePlan, latest_active_code, plan_release  # noqa: E402
from scripts.rustore.rustore_api import (  # noqa: E402
    DEFAULT_BASE_URL,
    DEFAULT_PACKAGE,
    AppSummary,
    RuStoreAPIError,
    RuStoreClient,
    RuStoreConfigurationError,
    VersionSummary,
    client_from_env,
    redact,
)
from scripts.rustore.versioning import (  # noqa: E402
    VersionError,
    compute_version_code,
    normalize_version_name,
)

TERMINAL_REJECTED = {"REJECTED_BY_MODERATOR", "REJECTED_BY_SECURITY", "AUTO_CHECK_FAILED"}


def utc_now() -> str:
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="seconds")


def write_json(path: str | Path | None, payload: Mapping[str, Any]) -> None:
    if not path:
        return
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def set_output(key: str, value: Any) -> None:
    path = os.environ.get("GITHUB_OUTPUT")
    if not path:
        return
    text = str(value)
    with open(path, "a", encoding="utf-8") as stream:
        if "\n" in text:
            delimiter = f"EOF_{uuid.uuid4().hex}"
            stream.write(f"{key}<<{delimiter}\n{text}\n{delimiter}\n")
        else:
            stream.write(f"{key}={text}\n")


def append_summary(markdown: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    with open(path, "a", encoding="utf-8") as stream:
        stream.write(markdown.rstrip() + "\n\n")


def summary_table(title: str, rows: Sequence[tuple[str, Any]]) -> str:
    lines = [f"## {title}", "", "| Field | Value |", "| --- | --- |"]
    for key, value in rows:
        lines.append(f"| {key} | {str(value).replace('|', '\\|')} |")
    return "\n".join(lines)


def app_to_dict(app: AppSummary | None) -> dict[str, Any] | None:
    return app.as_dict() if app else None


def find_app(client: RuStoreClient, package: str) -> tuple[AppSummary | None, list[AppSummary]]:
    apps = client.get_apps(package)
    for app in apps:
        if app.package_name == package:
            return app, apps
    if apps:
        return apps[0], apps
    apps = client.get_apps()
    for app in apps:
        if app.package_name == package:
            return app, apps
    for app in apps:
        if "sanctuary" in app.app_name.lower():
            return app, apps
    return None, apps


def describe_versions(versions: Sequence[VersionSummary]) -> dict[str, Any]:
    active = [version for version in versions if version.is_active]
    drafts = [version for version in versions if version.is_draft]
    review = [version for version in versions if version.is_in_review]
    ready = [version for version in versions if version.is_ready]
    rejected = [version for version in versions if version.is_rejected]
    return {
        "total": len(versions),
        "active": [version.as_dict() for version in active],
        "ready": [version.as_dict() for version in ready],
        "drafts": [version.as_dict() for version in drafts],
        "inReview": [version.as_dict() for version in review],
        "rejected": [version.as_dict() for version in rejected],
        "latest": [version.as_dict() for version in versions[:5]],
    }


def auth_check(args: argparse.Namespace) -> int:
    report: dict[str, Any] = {
        "checkedAt": utc_now(),
        "apiBase": os.environ.get("RUSTORE_API_BASE", DEFAULT_BASE_URL),
        "package": args.package,
        "auth": "failed",
        "apps": [],
        "app": None,
        "versions": None,
        "blockers": [],
    }
    try:
        client = client_from_env(base_url=args.api_base)
        client.authenticate()
        report["auth"] = "ok"
    except (RuStoreConfigurationError, RuStoreAPIError, ValueError) as exc:
        report["error"] = redact(str(exc), [os.environ.get("RUSTORE_KEY_ID", "")])
        report["blockers"] = ["AUTH_FAILED"]
        write_json(args.report, report)
        print(f"AUTH=FAILED reason={report['error']}")
        append_summary(summary_table("RuStore API check", [("Auth", "FAILED"), ("Reason", report["error"])]))
        notify.notify("check", {"status": "FAILED", "message": report["error"]})
        return 1

    try:
        app, apps = find_app(client, args.package)
        report["apps"] = [item.as_dict() for item in apps[:20]]
        report["app"] = app_to_dict(app)
        if app is None:
            report["blockers"].append("APP_NOT_FOUND")
        elif not app.package_name:
            report["package"] = args.package
            report["packageAssigned"] = False
            report["blockers"].extend(["PACKAGE_NOT_ASSIGNED", "NO_ACTIVE_VERSION"])
        else:
            report["package"] = app.package_name
            report["packageAssigned"] = True
            try:
                versions = client.get_versions(app.package_name)
                report["versions"] = describe_versions(versions)
                active_code = latest_active_code(versions)
                report["activeVersionCode"] = active_code
                if active_code is None:
                    report["blockers"].append("NO_ACTIVE_VERSION")
            except RuStoreAPIError as exc:
                report["versionsError"] = exc.as_dict()
                report["blockers"].append("VERSIONS_READ_FAILED")
    except RuStoreAPIError as exc:
        report["error"] = exc.as_dict()
        report["blockers"].append("APP_LIST_FAILED")

    write_json(args.report, report)
    rows: list[tuple[str, Any]] = [
        ("Auth", report["auth"].upper()),
        ("Package", report["package"]),
        ("Package assigned", "yes" if report.get("packageAssigned") else "no"),
        ("App found", "yes" if report["app"] else "no"),
        ("App status", (report.get("app") or {}).get("appStatus", "n/a")),
        ("Active versionCode", report.get("activeVersionCode", "n/a")),
        ("Blockers", ", ".join(report["blockers"]) or "none"),
    ]
    if report.get("app"):
        rows.append(("App name", report["app"].get("appName")))
        rows.append(("App id", report["app"].get("appId")))
    append_summary(summary_table("RuStore API check", rows))
    print(f"AUTH={report['auth'].upper()}")
    print(f"APP_FOUND={'YES' if report['app'] else 'NO'}")
    print(f"PACKAGE={report['package']}")
    print(f"PACKAGE_ASSIGNED={'YES' if report.get('packageAssigned') else 'NO'}")
    if report.get("app"):
        print(f"APP_ID={report['app'].get('appId')}")
        print(f"APP_STATUS={report['app'].get('appStatus')}")
    if report.get("activeVersionCode") is not None:
        print(f"ACTIVE_VERSION_CODE={report['activeVersionCode']}")
    print(f"BLOCKERS={','.join(report['blockers']) or 'none'}")
    if app is None:
        available = ", ".join(f"{item.package_name} ({item.app_name})" for item in apps[:10])
        print(f"AVAILABLE_APPS={available or 'none'}")
    notify.notify(
        "check",
        {
            "status": "OK" if report["auth"] == "ok" else "FAILED",
            "version_code": report.get("activeVersionCode", "n/a"),
            "message": f"Package {report['package']}; blockers: {', '.join(report['blockers']) or 'none'}",
        },
    )
    if args.strict and report["blockers"]:
        return 2
    return 0


def resolve_version(args: argparse.Namespace) -> tuple[int, str]:
    if args.version_code:
        code = int(args.version_code)
    elif args.run_number:
        code = compute_version_code(
            int(args.run_number),
            base=int(args.version_base),
            offset=int(args.version_offset),
        )
    else:
        raise VersionError("pass --version-code or --run-number")
    name = normalize_version_name(args.version_name, fallback=f"0.2.{code % 1000}")
    return code, name


def preflight_context(
    client: RuStoreClient,
    package: str,
    *,
    version_code: int,
    testing_type: str | None,
    publish_when_ready: bool,
) -> tuple[AppSummary | None, list[VersionSummary], ReleasePlan]:
    app, _apps = find_app(client, package)
    if app is None:
        plan = ReleasePlan(
            action="blocked",
            reason=f"Application {package} is not visible to this API key.",
            blockers=["APP_NOT_FOUND"],
        )
        return None, [], plan
    if not app.package_name:
        plan = ReleasePlan(
            action="blocked",
            reason=(
                "RuStore knows the application card but has no package name or active version yet. "
                "Publish the first version once through RuStore Console; after that the Public API "
                "can update the application."
            ),
            blockers=["PACKAGE_NOT_ASSIGNED", "NO_ACTIVE_VERSION"],
        )
        return app, [], plan
    versions = client.get_versions(app.package_name)
    plan = plan_release(
        versions,
        version_code,
        testing_type=testing_type,
        publish_when_ready=publish_when_ready,
    )
    return app, versions, plan


def print_plan(plan: ReleasePlan, code: int, name: str) -> None:
    print(f"PLAN_ACTION={plan.action}")
    print(f"PLAN_REASON={plan.reason}")
    print(f"TARGET_VERSION_CODE={code}")
    print(f"TARGET_VERSION_NAME={name}")
    print(f"ACTIVE_VERSION_CODE={plan.active_version_code if plan.active_version_code is not None else 'none'}")
    print(f"VERSION_ID={plan.version_id if plan.version_id is not None else 'none'}")
    print(f"CAN_SUBMIT={'YES' if plan.can_submit else 'NO'}")
    print(f"BLOCKERS={','.join(plan.blockers) or 'none'}")


def preflight(args: argparse.Namespace) -> int:
    code, name = resolve_version(args)
    set_output("version_code", code)
    set_output("version_name", name)
    report: dict[str, Any] = {
        "checkedAt": utc_now(),
        "package": args.package,
        "targetVersionCode": code,
        "targetVersionName": name,
        "blockers": [],
    }
    try:
        client = client_from_env(base_url=args.api_base)
        app, versions, plan = preflight_context(
            client,
            args.package,
            version_code=code,
            testing_type=args.testing_type if args.testing_type != "release" else None,
            publish_when_ready=args.publish_when_ready,
        )
        report.update(
            {
                "app": app_to_dict(app),
                "versions": describe_versions(versions),
                "plan": {
                    "action": plan.action,
                    "reason": plan.reason,
                    "versionId": plan.version_id,
                    "status": plan.status,
                    "canSubmit": plan.can_submit,
                    "blockers": plan.blockers,
                },
                "activeVersionCode": plan.active_version_code,
                "blockers": plan.blockers,
            }
        )
        print_plan(plan, code, name)
        for key, value in (
            ("version_code", code),
            ("version_name", name),
            ("plan_action", plan.action),
            ("version_id", plan.version_id or ""),
            ("active_version_code", plan.active_version_code if plan.active_version_code is not None else ""),
            ("can_submit", "true" if plan.can_submit else "false"),
            ("blockers", ",".join(plan.blockers)),
        ):
            set_output(key, value)
        append_summary(
            summary_table(
                "RuStore preflight",
                [
                    ("Application", (app.package_name if app else "not found")),
                    ("Target version", f"{name} ({code})"),
                    ("Active versionCode", plan.active_version_code if plan.active_version_code is not None else "none"),
                    ("Plan", plan.action),
                    ("Reason", plan.reason),
                    ("Blockers", ", ".join(plan.blockers) or "none"),
                ],
            )
        )
    except (RuStoreConfigurationError, RuStoreAPIError, VersionError, ValueError) as exc:
        report["error"] = redact(str(exc), [os.environ.get("RUSTORE_KEY_ID", "")])
        report["blockers"] = ["PREFLIGHT_FAILED"]
        print(f"PREFLIGHT=FAILED reason={report['error']}")
        set_output("can_submit", "false")
        set_output("blockers", "PREFLIGHT_FAILED")
    write_json(args.report, report)
    if args.fail_on_blocked and report["blockers"]:
        return 3
    return 0


def file_sha256(path: str) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    with open(path, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
            size += len(chunk)
    return digest.hexdigest(), size


def poll_version(
    client: RuStoreClient,
    package: str,
    version_id: int,
    *,
    wait_minutes: float,
    poll_seconds: float,
    publish_when_ready: bool,
    publish_type: str,
) -> tuple[VersionSummary | None, list[str]]:
    actions: list[str] = []
    deadline = time.monotonic() + max(0.0, wait_minutes) * 60
    last_status: str | None = None
    while True:
        versions = client.get_versions(package, version_ids=[version_id])
        current = versions[0] if versions else None
        if current is not None and current.status != last_status:
            actions.append(f"status={current.status}")
            print(f"VERSION_STATUS={current.status}")
            last_status = current.status
        if current is not None:
            if current.is_ready:
                if publish_type.lower() == "manual" and publish_when_ready:
                    client.publish_version(package, version_id)
                    actions.append("published")
                    print("PUBLISHED=YES")
                return current, actions
            if current.is_active:
                actions.append("active")
                return current, actions
            if current.status in TERMINAL_REJECTED:
                actions.append("rejected")
                return current, actions
        if time.monotonic() >= deadline:
            return current, actions
        time.sleep(max(5.0, poll_seconds))


def submit(args: argparse.Namespace) -> int:
    code, name = resolve_version(args)
    started = time.monotonic()
    report: dict[str, Any] = {
        "startedAt": utc_now(),
        "package": args.package,
        "targetVersionCode": code,
        "targetVersionName": name,
        "apk": args.apk,
        "publishType": args.publish_type.upper(),
        "testingType": args.testing_type,
        "dryRun": bool(args.dry_run),
        "actions": [],
        "blockers": [],
    }
    try:
        digest, size = file_sha256(args.apk)
        report["apkSha256"] = digest
        report["apkSizeBytes"] = size
        print(f"APK_SHA256={digest}")
        print(f"APK_SIZE_BYTES={size}")
    except OSError as exc:
        report["error"] = f"APK is not readable: {exc}"
        report["blockers"] = ["APK_MISSING"]
        write_json(args.report, report)
        print("SUBMIT=FAILED reason=APK_MISSING")
        return 1

    try:
        client = client_from_env(base_url=args.api_base)
        app, versions, plan = preflight_context(
            client,
            args.package,
            version_code=code,
            testing_type=args.testing_type if args.testing_type != "release" else None,
            publish_when_ready=args.publish_when_ready,
        )
        report["app"] = app_to_dict(app)
        report["activeVersionCode"] = plan.active_version_code
        report["plan"] = {
            "action": plan.action,
            "reason": plan.reason,
            "versionId": plan.version_id,
            "status": plan.status,
            "blockers": plan.blockers,
        }
        print_plan(plan, code, name)
        if args.dry_run:
            report["actions"].append("dry-run")
            write_json(args.report, report)
            print("SUBMIT=DRY_RUN")
            return 0
        if plan.action == "blocked":
            report["blockers"] = plan.blockers or ["BLOCKED"]
            report["error"] = plan.reason
            write_json(args.report, report)
            print(f"SUBMIT=BLOCKED reason={plan.reason}")
            return 3
        if plan.action in {"already_active", "already_ready"}:
            report["versionId"] = plan.version_id
            report["status"] = plan.status
            report["actions"].append(plan.action)
            write_json(args.report, report)
            print(f"SUBMIT={plan.action.upper()}")
            return 0
        if plan.action == "publish_ready":
            assert plan.version_id is not None
            client.publish_version(app.package_name if app else args.package, plan.version_id)
            report["actions"].append("published")
            report["versionId"] = plan.version_id
            print("PUBLISHED=YES")
            write_json(args.report, report)
            return 0
        if plan.action == "wait_in_review":
            assert plan.version_id is not None
            current, actions = poll_version(
                client,
                app.package_name if app else args.package,
                plan.version_id,
                wait_minutes=args.wait_minutes,
                poll_seconds=args.poll_seconds,
                publish_when_ready=args.publish_when_ready,
                publish_type=args.publish_type,
            )
            report["actions"].extend(actions)
            report["versionId"] = plan.version_id
            report["status"] = current.status if current else plan.status
            write_json(args.report, report)
            print(f"SUBMIT=WAIT_DONE status={report['status']}")
            return 3 if current and current.status in TERMINAL_REJECTED else 0

        version_id = plan.version_id
        if plan.action == "create_new":
            body: dict[str, Any] = {
                "whatsNew": args.whats_new,
                "publishType": "MANUAL" if args.publish_type.lower() == "manual" else "INSTANTLY",
                "moderInfo": f"YOURSANCTUARY CI run {args.run_id}".strip(),
            }
            if args.testing_type == "beta":
                body["testingType"] = "BETA"
            version_id = client.create_version(app.package_name if app else args.package, body)
            report["actions"].append("draft_created")
            print(f"DRAFT_CREATED versionId={version_id}")
        elif plan.action == "resume_draft":
            report["actions"].append("draft_resumed")
            print(f"DRAFT_RESUMED versionId={version_id}")
        if version_id is None:
            raise RuStoreAPIError("No versionId available for upload")

        report["versionId"] = version_id
        try:
            client.upload_apk(app.package_name if app else args.package, version_id, args.apk)
            report["actions"].append("apk_uploaded")
            print("APK_UPLOADED=YES")
        except RuStoreAPIError as exc:
            duplicate = any(
                marker in exc.args[0].lower()
                for marker in ("already uploaded", "уже загружен", "main apk file is already")
            )
            if duplicate:
                report["actions"].append("apk_already_uploaded")
                print("APK_UPLOADED=EXISTING")
            else:
                raise

        client.commit_version(
            app.package_name if app else args.package,
            version_id,
            priority=args.priority,
        )
        report["actions"].append("submitted_for_moderation")
        print("MODERATION_SUBMITTED=YES")

        current, actions = poll_version(
            client,
            app.package_name if app else args.package,
            version_id,
            wait_minutes=args.wait_minutes,
            poll_seconds=args.poll_seconds,
            publish_when_ready=args.publish_when_ready,
            publish_type=args.publish_type,
        )
        report["actions"].extend(actions)
        report["status"] = current.status if current else "SUBMITTED"
        report["finishedAt"] = utc_now()
        report["durationSeconds"] = round(time.monotonic() - started, 1)
        write_json(args.report, report)
        print(f"SUBMIT=DONE status={report['status']}")
        if current and current.status in TERMINAL_REJECTED:
            return 3
        return 0
    except (RuStoreConfigurationError, RuStoreAPIError, VersionError, ValueError) as exc:
        report["error"] = redact(str(exc), [os.environ.get("RUSTORE_KEY_ID", "")])
        report["blockers"] = ["SUBMIT_FAILED"]
        report["finishedAt"] = utc_now()
        write_json(args.report, report)
        print(f"SUBMIT=FAILED reason={report['error']}")
        return 1
    except Exception as exc:  # noqa: BLE001 - keep CI report useful
        report["error"] = redact(f"{type(exc).__name__}: {exc}", [os.environ.get("RUSTORE_KEY_ID", "")])
        report["traceback"] = redact(traceback.format_exc(), [os.environ.get("RUSTORE_KEY_ID", "")])
        report["blockers"] = ["UNEXPECTED_ERROR"]
        write_json(args.report, report)
        print(f"SUBMIT=FAILED reason={report['error']}")
        return 1


def status(args: argparse.Namespace) -> int:
    try:
        client = client_from_env(base_url=args.api_base)
        app, _apps = find_app(client, args.package)
        if app is None:
            print("APP_FOUND=NO")
            return 2
        if not app.package_name:
            print("PACKAGE_NOT_ASSIGNED: publish the first version through RuStore Console")
            return 3
        versions = client.get_versions(app.package_name)
        payload = {
            "checkedAt": utc_now(),
            "package": app.package_name,
            "app": app.as_dict(),
            "versions": describe_versions(versions),
        }
        write_json(args.report, payload)
        for version in versions:
            print(
                f"VERSION id={version.version_id} code={version.version_code} "
                f"name={version.version_name} status={version.status} "
                f"publishType={version.publish_type} testingType={version.testing_type}"
            )
        return 0
    except (RuStoreConfigurationError, RuStoreAPIError, ValueError) as exc:
        print(f"STATUS=FAILED reason={redact(str(exc), [os.environ.get('RUSTORE_KEY_ID', '')])}")
        return 1


def stop_beta(args: argparse.Namespace) -> int:
    try:
        client = client_from_env(base_url=args.api_base)
        client.stop_beta(args.package, passed=not args.failed)
        print(f"BETA_STOPPED passed={'false' if args.failed else 'true'}")
        return 0
    except (RuStoreConfigurationError, RuStoreAPIError, ValueError) as exc:
        print(f"BETA_STOP_FAILED reason={redact(str(exc), [os.environ.get('RUSTORE_KEY_ID', '')])}")
        return 1


def load_state(path: str) -> dict[str, Any]:
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"versions": {}}


def watch(args: argparse.Namespace) -> int:
    try:
        client = client_from_env(base_url=args.api_base)
        app, _apps = find_app(client, args.package)
        if app is None:
            print("WATCH=APP_NOT_FOUND")
            return 2
        if not app.package_name:
            print("WATCH=NO_PACKAGE (first release is still manual)")
            return 0
        versions = client.get_versions(app.package_name)
        state = load_state(args.state)
        known: dict[str, str] = state.get("versions", {})
        current = {str(version.version_id): version.status for version in versions if version.version_id}
        changes: list[tuple[VersionSummary, str | None]] = []
        for version in versions:
            key = str(version.version_id)
            previous = known.get(key)
            if previous != version.status:
                changes.append((version, previous))
        auto_publish = args.auto_publish_ci or os.environ.get("RUSTORE_AUTO_PUBLISH", "").lower() == "true"
        for version, previous in changes:
            is_ci = "[YS-CI" in (version.whats_new or "") or (version.version_code or 0) >= 1000
            if version.status == "READY_FOR_PUBLICATION" and auto_publish and is_ci and version.publish_type == "MANUAL":
                assert version.version_id is not None
                client.publish_version(app.package_name, version.version_id)
                print(f"AUTO_PUBLISHED versionId={version.version_id}")
                notify.notify(
                    "published",
                    {
                        "version": version.version_name,
                        "version_code": version.version_code,
                        "status": "auto-published after moderation",
                    },
                )
                continue
            if previous is None and version.status in {"DRAFT", "TAKEN_FOR_MODERATION", "MODERATION", "AUTO_CHECK"}:
                continue
            event = {
                "ACTIVE": "published",
                "PARTIAL_ACTIVE": "published",
                "READY_FOR_PUBLICATION": "ready",
                "REJECTED_BY_MODERATOR": "rejected",
                "REJECTED_BY_SECURITY": "rejected",
                "AUTO_CHECK_FAILED": "rejected",
            }.get(version.status, "watch")
            notify.notify(
                event,
                {
                    "version": version.version_name,
                    "version_code": version.version_code,
                    "status": f"{previous or 'new'} → {version.status}",
                },
            )
        state["versions"] = {**known, **current}
        state["updatedAt"] = utc_now()
        write_json(args.state, state)
        print(f"WATCH=OK versions={len(versions)} changes={len(changes)}")
        return 0
    except (RuStoreConfigurationError, RuStoreAPIError, ValueError) as exc:
        print(f"WATCH=FAILED reason={redact(str(exc), [os.environ.get('RUSTORE_KEY_ID', '')])}")
        return 1


def selftest(_args: argparse.Namespace) -> int:
    import unittest

    suite = unittest.defaultTestLoader.discover(str(Path(__file__).parent / "tests"), pattern="test_*.py")
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.wasSuccessful() else 1


def common_parser(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--package", default=os.environ.get("RUSTORE_PACKAGE_NAME", DEFAULT_PACKAGE))
    parser.add_argument("--report", default="rustore-report.json")
    parser.add_argument("--api-base", default=os.environ.get("RUSTORE_API_BASE", DEFAULT_BASE_URL))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="RuStore release orchestration")
    sub = parser.add_subparsers(dest="command", required=True)

    auth = sub.add_parser("auth-check", help="read-only API and app state check")
    common_parser(auth)
    auth.add_argument("--strict", action="store_true", help="fail when any blocker is reported")
    auth.set_defaults(func=auth_check)

    pre = sub.add_parser("preflight", help="decide what a release run would do")
    common_parser(pre)
    pre.add_argument("--version-code", type=int)
    pre.add_argument("--run-number", type=int)
    pre.add_argument("--version-base", type=int, default=1000)
    pre.add_argument("--version-offset", type=int, default=0)
    pre.add_argument("--version-name")
    pre.add_argument("--testing-type", choices=["release", "beta"], default="release")
    pre.add_argument("--publish-when-ready", action="store_true")
    pre.add_argument("--fail-on-blocked", action="store_true")
    pre.set_defaults(func=preflight)

    submit_parser = sub.add_parser("submit", help="create/resume a draft, upload, submit, publish")
    common_parser(submit_parser)
    submit_parser.add_argument("--version-code", type=int)
    submit_parser.add_argument("--run-number", type=int)
    submit_parser.add_argument("--run-id", default=os.environ.get("GITHUB_RUN_ID", "local"))
    submit_parser.add_argument("--version-base", type=int, default=1000)
    submit_parser.add_argument("--version-offset", type=int, default=0)
    submit_parser.add_argument("--version-name")
    submit_parser.add_argument("--apk", required=True)
    submit_parser.add_argument("--whats-new", default="YOURSANCTUARY update")
    submit_parser.add_argument("--publish-type", choices=["manual", "instant"], default="manual")
    submit_parser.add_argument("--testing-type", choices=["release", "beta"], default="release")
    submit_parser.add_argument("--priority", type=int, default=0)
    submit_parser.add_argument("--wait-minutes", type=float, default=0)
    submit_parser.add_argument("--poll-seconds", type=float, default=30)
    submit_parser.add_argument("--publish-when-ready", action="store_true")
    submit_parser.add_argument("--dry-run", action="store_true")
    submit_parser.set_defaults(func=submit)

    status_parser = sub.add_parser("status", help="show versions")
    common_parser(status_parser)
    status_parser.set_defaults(func=status)

    beta_parser = sub.add_parser("stop-beta", help="move a beta to release or drop it")
    common_parser(beta_parser)
    beta_parser.add_argument("--failed", action="store_true")
    beta_parser.set_defaults(func=stop_beta)

    watch_parser = sub.add_parser("watch", help="notify about moderation changes")
    common_parser(watch_parser)
    watch_parser.add_argument("--state", default="rustore-watch-state.json")
    watch_parser.add_argument("--auto-publish-ci", action="store_true")
    watch_parser.set_defaults(func=watch)

    test_parser = sub.add_parser("selftest", help="run the offline test suite")
    test_parser.set_defaults(func=selftest)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())

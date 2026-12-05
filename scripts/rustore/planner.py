"""Pure planning logic for an idempotent RuStore release."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, Sequence

from .rustore_api import VersionSummary


@dataclass
class ReleasePlan:
    action: str
    version_id: int | None = None
    status: str | None = None
    reason: str = ""
    blockers: list[str] = field(default_factory=list)
    active_version_code: int | None = None

    @property
    def can_submit(self) -> bool:
        return self.action in {"create_new", "resume_draft"} and not self.blockers

    @property
    def terminal(self) -> bool:
        return self.action in {
            "already_active",
            "already_ready",
            "wait_in_review",
            "blocked",
        }


def latest_active_code(versions: Iterable[VersionSummary]) -> int | None:
    codes = [version.version_code for version in versions if version.is_active and version.version_code]
    return max(codes) if codes else None


def plan_release(
    versions: Sequence[VersionSummary],
    target_code: int,
    *,
    testing_type: str | None = None,
    publish_when_ready: bool = False,
) -> ReleasePlan:
    """Decide what a rerun should do without mutating RuStore."""
    if target_code <= 0:
        return ReleasePlan(action="blocked", reason="versionCode must be positive", blockers=["INVALID_VERSION_CODE"])
    active_code = latest_active_code(versions)
    matching = [version for version in versions if version.version_code == target_code]

    if matching:
        version = sorted(
            matching,
            key=lambda item: (
                0 if item.is_active else 1,
                0 if item.is_ready else 1,
                0 if item.is_draft else 1,
                item.version_id or 0,
            ),
        )[0]
        if version.is_active:
            return ReleasePlan(
                action="already_active",
                version_id=version.version_id,
                status=version.status,
                reason="This versionCode is already published; nothing to do.",
                active_version_code=active_code,
            )
        if version.is_ready:
            action = "publish_ready" if publish_when_ready else "already_ready"
            return ReleasePlan(
                action=action,
                version_id=version.version_id,
                status=version.status,
                reason="The version passed moderation and is waiting for publication.",
                active_version_code=active_code,
            )
        if version.is_draft:
            if testing_type and version.testing_type and version.testing_type.lower() != testing_type.lower():
                return ReleasePlan(
                    action="blocked",
                    version_id=version.version_id,
                    status=version.status,
                    reason=(
                        f"A draft version {target_code} already exists as "
                        f"{version.testing_type}, not {testing_type}."
                    ),
                    blockers=["DRAFT_TESTING_TYPE_CONFLICT"],
                    active_version_code=active_code,
                )
            return ReleasePlan(
                action="resume_draft",
                version_id=version.version_id,
                status=version.status,
                reason="Resuming the existing draft for this versionCode.",
                active_version_code=active_code,
            )
        if version.is_in_review:
            return ReleasePlan(
                action="wait_in_review",
                version_id=version.version_id,
                status=version.status,
                reason="This versionCode is already in moderation; rerun after it finishes.",
                active_version_code=active_code,
            )
        if version.is_rejected:
            return ReleasePlan(
                action="create_new",
                version_id=None,
                status=version.status,
                reason=(
                    "The previous attempt for this versionCode was rejected. "
                    "A new draft will be created with the same build number."
                ),
                active_version_code=active_code,
            )
        return ReleasePlan(
            action="wait_in_review",
            version_id=version.version_id,
            status=version.status,
            reason=f"Version {target_code} is in state {version.status}.",
            active_version_code=active_code,
        )

    if active_code is None:
        return ReleasePlan(
            action="blocked",
            reason=(
                "RuStore has no active version for this package. "
                "The first release must be uploaded once through RuStore Console; "
                "the Public API can only update an application that already has an active version."
            ),
            blockers=["NO_ACTIVE_VERSION"],
        )
    if target_code <= active_code:
        return ReleasePlan(
            action="blocked",
            reason=(
                f"versionCode {target_code} is not greater than the active "
                f"versionCode {active_code}. Re-run with a larger version code."
            ),
            blockers=["VERSION_CODE_NOT_GREATER"],
            active_version_code=active_code,
        )
    drafts = [version for version in versions if version.is_draft]
    reason = "No version with this code exists; a new draft will be created."
    if drafts:
        reason += " RuStore keeps one draft per app, so the previous draft will be replaced."
    return ReleasePlan(
        action="create_new",
        reason=reason,
        active_version_code=active_code,
    )

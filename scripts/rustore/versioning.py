"""versionCode derivation and manifest checks for YOURSANCTUARY."""

from __future__ import annotations

import re
from pathlib import Path

MIN_VERSION_CODE = 1
MAX_VERSION_CODE = 2_100_000_000
DEFAULT_BASE = 1000


class VersionError(ValueError):
    pass


def compute_version_code(run_number: int, *, base: int = DEFAULT_BASE, offset: int = 0) -> int:
    """Map a monotonically increasing workflow run number to a store-safe code."""
    if run_number < 1:
        raise VersionError("workflow run number must be positive")
    code = int(base) + int(offset) + int(run_number)
    return validate_version_code(code)


def validate_version_code(code: int) -> int:
    if not isinstance(code, int) or code < MIN_VERSION_CODE:
        raise VersionError(f"versionCode must be >= {MIN_VERSION_CODE}")
    if code > MAX_VERSION_CODE:
        raise VersionError(f"versionCode must be <= {MAX_VERSION_CODE}")
    return code


def ensure_greater(target: int, active: int | None) -> None:
    if active is not None and target <= active:
        raise VersionError(
            f"versionCode {target} is not greater than the active versionCode {active}"
        )


def normalize_version_name(value: str | None, *, fallback: str = "0.2.0") -> str:
    candidate = (value or "").strip()
    if not candidate:
        candidate = fallback
    if len(candidate) > 50:
        candidate = candidate[:50]
    if not re.fullmatch(r"[0-9A-Za-z._()+\- ]+", candidate):
        raise VersionError(
            "versionName may contain only letters, digits, dots, dashes, underscores, "
            "parentheses, plus and spaces"
        )
    return candidate


def read_gradle_version(path: str | Path) -> tuple[int | None, str | None]:
    """Read the checked-in versionCode/versionName for diagnostics only."""
    text = Path(path).read_text(encoding="utf-8")
    code_match = re.search(r"\bversionCode\s*=\s*(\d+)", text)
    name_match = re.search(r'\bversionName\s*=\s*"([^"]+)"', text)
    code = int(code_match.group(1)) if code_match else None
    name = name_match.group(1) if name_match else None
    return code, name

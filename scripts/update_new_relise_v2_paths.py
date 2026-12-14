#!/usr/bin/env python3
"""Point the video catalogues at the new_relise_v2/ folder layout on S3.

The 720p masters were moved from a flat videos/v2/ prefix into:
  new_relise_v2/story 1/  1-01.mp4 ... 1-20.mp4
  new_relise_v2/story 2/  2-01.mp4 ... 2-20.mp4
  new_relise_v2/random/   sc-01.mp4 ... sc-30.mp4, px-01-*.mp4 ... px-30-*.mp4

Spaces in the object keys are written as %20 so a browser requests the exact
S3 key. The script only edits text catalogues, never media.
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

OLD_ROOT = "https://s3.twcstorage.ru/digital-sanctuary/videos/v2/"
NEW_ROOT = "https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/"
RANDOM_ROOT = NEW_ROOT + "random/"
STORY_ONE_ROOT = NEW_ROOT + "story%201/"
STORY_TWO_ROOT = NEW_ROOT + "story%202/"

VERSION_FROM = "123"
VERSION_TO = "124"

RANDOM_FILE = re.compile(re.escape(OLD_ROOT) + r"(sc-\d{2}\.mp4|px-\d{2}-\d+\.mp4)")


def rewrite_random_catalog(path, expected_urls):
    text = path.read_text(encoding="utf-8")
    updated, count = RANDOM_FILE.subn(
        lambda match: RANDOM_ROOT + match.group(1), text
    )
    if count != expected_urls:
        raise SystemExit(
            "%s: expected %d random URLs, rewrote %d"
            % (path.name, expected_urls, count)
        )
    if OLD_ROOT in updated:
        raise SystemExit("%s still contains the old root" % path.name)
    path.write_text(updated, encoding="utf-8")
    return updated


def rewrite_unified():
    path = ROOT / "app" / "videos-unified.js"
    text = path.read_text(encoding="utf-8")
    old = "var PROD_ROOT = '" + OLD_ROOT + "';"
    new = "var PROD_ROOT = '" + STORY_ONE_ROOT + "';"
    if text.count(old) != 1:
        raise SystemExit("Expected exactly one production root in videos-unified.js")
    text = text.replace(old, new)
    literals = len(re.findall(r"PROD_ROOT \+ '1-\d{2}\.mp4'", text))
    if literals != 60:
        raise SystemExit("Expected 60 story 1 literals, found %d" % literals)
    if OLD_ROOT in text:
        raise SystemExit("videos-unified.js still contains the old root")
    path.write_text(text, encoding="utf-8")


def rewrite_check_app():
    path = ROOT / "scripts" / "check_app.js"
    text = path.read_text(encoding="utf-8")
    old = "/\\/videos\\/v2\\//.test(clip.url1080)"
    new = "/\\/new_relise_v2\\/story%201\\//.test(clip.url1080)"
    if text.count(old) != 1:
        raise SystemExit("Production source assertion not found in check_app.js")
    text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")


def bump_version():
    for name in ("index.html", "style.css", "sw.js", "app.js", "diagnostics.js"):
        path = ROOT / "app" / name
        text = path.read_text(encoding="utf-8")
        text = text.replace("?v=" + VERSION_FROM, "?v=" + VERSION_TO)
        text = text.replace("VERSION = '%s'" % VERSION_FROM, "VERSION = '%s'" % VERSION_TO)
        text = text.replace("sanctuary-shell-v" + VERSION_FROM, "sanctuary-shell-v" + VERSION_TO)
        text = text.replace("YOURSANCTUARY v" + VERSION_FROM, "YOURSANCTUARY v" + VERSION_TO)
        path.write_text(text, encoding="utf-8")


def main():
    rewrite_random_catalog(ROOT / "app" / "videos-data.js", 90)
    rewrite_random_catalog(ROOT / "app" / "videos-pexels.js", 90)
    rewrite_random_catalog(ROOT / "videos.json", 90)
    rewrite_random_catalog(ROOT / "videos-pexels.json", 90)
    rewrite_unified()
    rewrite_check_app()

    v1 = json.loads(
        (ROOT / "videos.json").read_text(encoding="utf-8")
    )
    px = json.loads(
        (ROOT / "videos-pexels.json").read_text(encoding="utf-8")
    )
    if len(v1) != 30 or len(px) != 30:
        raise SystemExit("Expected 30 + 30 scenes")
    for clip in v1 + px:
        if not clip["url720"].startswith(RANDOM_ROOT):
            raise SystemExit("%s did not move to random/" % clip["id"])

    bump_version()

    print("V1 + Pexels + JSON mirrors -> %srandom/" % NEW_ROOT)
    print("Production route -> %sstory%%201/" % NEW_ROOT)
    print("Story 2 folder reserved at %s (not referenced yet)" % STORY_TWO_ROOT)
    print("Shell bumped to v%s" % VERSION_TO)


if __name__ == "__main__":
    main()

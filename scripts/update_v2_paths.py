#!/usr/bin/env python3
"""Point the video catalogues at the new videos/v2/ 720p release."""

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
V2 = "https://s3.twcstorage.ru/digital-sanctuary/videos/v2/"
OLD_PROD_ROOT = "https://s3.twcstorage.ru/digital-sanctuary/releases/ys-prod-02/video/"
VERSION_FROM = "122"
VERSION_TO = "123"


def load_sizes(directory):
    sizes = {}
    for path in sorted(directory.glob("*.mp4")):
        sizes[path.name] = path.stat().st_size
    return sizes


def require_files(sizes, names):
    missing = [name for name in names if name not in sizes]
    if missing:
        raise SystemExit("Missing 720p files: %s" % ", ".join(missing[:10]))


def updated_clip(clip, name, size):
    clip["url"] = V2 + name
    clip["url1080"] = V2 + name
    clip["url720"] = V2 + name
    clip["size"] = size
    clip["size720"] = size


def update_js_catalog(path, prefix, sizes):
    text = path.read_text(encoding="utf-8")
    if not text.startswith(prefix):
        raise SystemExit("%s does not start with %s" % (path.name, prefix))
    trailing = "\n" if text.endswith("\n") else ""
    body = text[len(prefix):].strip()
    if body.endswith(";"):
        body = body[:-1]
    data = json.loads(body)
    if len(data) != 30:
        raise SystemExit("%s: expected 30 scenes, got %d" % (path.name, len(data)))
    for clip in data:
        name = clip["id"] + ".mp4"
        updated_clip(clip, name, sizes[name])
    path.write_text(
        prefix + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";" + trailing,
        encoding="utf-8",
    )
    return data


def update_json_catalog(path, sizes):
    data = json.loads(path.read_text(encoding="utf-8"))
    if len(data) != 30:
        raise SystemExit("%s: expected 30 scenes, got %d" % (path.name, len(data)))
    for clip in data:
        name = clip["id"] + ".mp4"
        updated_clip(clip, name, sizes[name])
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return data


def update_production(sizes):
    path = ROOT / "app" / "videos-unified.js"
    text = path.read_text(encoding="utf-8")
    if text.count(OLD_PROD_ROOT) != 1:
        raise SystemExit("Expected exactly one production root")
    text = text.replace(OLD_PROD_ROOT, V2)

    start = text.index("var PROD_02 = [")
    end = text.index("];", start)
    block = text[start:end]

    block, url_count = re.subn(
        r"PROD_ROOT \+ '(?:1080p|720p)/(\d{2})\.mp4'",
        lambda match: "PROD_ROOT + '1-%s.mp4'" % match.group(1),
        block,
    )
    if url_count != 60:
        raise SystemExit("Expected 60 production URL literals, rewrote %d" % url_count)

    block, hd_count = re.subn(r"\n\s*url2160: PROD_ROOT \+ '2160p/\d{2}\.mp4',", "", block)
    if hd_count != 2:
        raise SystemExit("Expected two 2160p upgrades, removed %d" % hd_count)

    counter = iter(range(1, 21))

    def replace_size(match):
        order = next(counter)
        size = sizes["1-%02d.mp4" % order]
        return "size: %d, size720: %d, width: 1080, height: 1920" % (size, size)

    block, size_count = re.subn(
        r"size: \d+, size720: \d+(?:, size2160: \d+)?, width: 1080, height: 1920",
        replace_size,
        block,
    )
    if size_count != 20:
        raise SystemExit("Expected 20 production size rows, rewrote %d" % size_count)

    path.write_text(text[:start] + block + text[end:], encoding="utf-8")


def update_check_app():
    path = ROOT / "scripts" / "check_app.js"
    text = path.read_text(encoding="utf-8")
    old = "check('production: all scenes carry 1080 and 720 sources',\n  Boolean(PROD02) && PROD02.every((clip) => clip.url1080 && clip.url720 && /\\/releases\\/ys-prod-02\\/video\\//.test(clip.url1080)));"
    new = "check('production: all scenes carry the v2 720p source',\n  Boolean(PROD02) && PROD02.every((clip) => clip.url1080 && clip.url720 && /\\/videos\\/v2\\//.test(clip.url1080)));"
    if old not in text:
        raise SystemExit("Production source assertion not found in check_app.js")
    text = text.replace(old, new)
    old_online = "check('online: the production route exposes forty base video URLs plus its hi-res tier',"
    new_online = "check('online: the production route exposes forty base video URLs',"
    if old_online not in text:
        raise SystemExit("Online production assertion not found in check_app.js")
    text = text.replace(old_online, new_online)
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
    parser = argparse.ArgumentParser()
    parser.add_argument("--sizes-dir", default=str(ROOT / "ready_720p"))
    args = parser.parse_args()

    sizes = load_sizes(Path(args.sizes_dir))
    if len(sizes) != 100:
        raise SystemExit("Expected 100 ready 720p files, found %d" % len(sizes))
    require_files(sizes, ["sc-%02d.mp4" % n for n in range(1, 31)])
    require_files(sizes, ["1-%02d.mp4" % n for n in range(1, 21)])

    v1 = update_js_catalog(ROOT / "app" / "videos-data.js", "window.VIDEOS_DATA=", sizes)
    px = update_js_catalog(ROOT / "app" / "videos-pexels.js", "window.VIDEOS_PEXELS_DATA=", sizes)
    v1_json = update_json_catalog(ROOT / "videos.json", sizes)
    px_json = update_json_catalog(ROOT / "videos-pexels.json", sizes)
    if json.dumps(v1, sort_keys=True) != json.dumps(v1_json, sort_keys=True):
        raise SystemExit("videos.json no longer mirrors videos-data.js")
    if json.dumps(px, sort_keys=True) != json.dumps(px_json, sort_keys=True):
        raise SystemExit("videos-pexels.json no longer mirrors videos-pexels.js")

    update_production(sizes)
    update_check_app()
    bump_version()

    print("Updated 30 V1 scenes, 30 Pexels scenes and 20 production scenes -> videos/v2/")
    print("Story 2 files present: %d" % len([name for name in sizes if name.startswith("2-")]))
    print("Shell bumped to v%s" % VERSION_TO)


if __name__ == "__main__":
    main()

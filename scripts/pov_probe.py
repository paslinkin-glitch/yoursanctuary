#!/usr/bin/env python3
"""POV stock probe: search, hard-filter, motion-check, preview.

Runs only in GitHub Actions (needs PIXABAY_API_KEY / PEXELS_API_KEY).
Builds a contact sheet, per-clip 720p previews and GIFs for visual review.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pov-test"
WORK = OUT / "work"

QUERIES = [
    "POV walking",
    "POV walk",
    "POV hike",
    "POV hiking",
    "POV rain",
    "POV rain walk",
    "POV snow",
    "POV snow walk",
    "action cam cave",
    "cave exploration POV",
    "POV forest",
    "POV forest walk",
    "POV trail",
    "first person hiking",
    "first person walking",
    "helmet cam hike",
    "gopro hiking",
    "action camera walking",
    "POV city walk",
    "POV night walk",
    "POV beach walk",
    "POV mountain hike",
    "pov walking rain",
    "pov walking snow",
]

BANNED = [
    "drone", "aerial", "timelapse", "time lapse", "time-lapse", "tripod",
    "static", "wide shot", "landscape", "flyover", "fly over", "overhead",
    "top view", "hyperlapse", "dolly", "slider", "crane shot", "satellite",
]

POV_EVIDENCE = [
    "pov", "point of view", "point-of-view", "first person", "first-person",
    "action cam", "action camera", "gopro", "go pro", "head cam", "helmet cam",
    "body cam", "chest cam", "handheld", "hand-held",
]

UA = "YoursanctuaryPovProbe/1.0 (https://yoursanctuary.ru; pipeline@yoursanctuary.ru)"
LIMIT = int(os.environ.get("POV_LIMIT", "12"))
MAX_DOWNLOADS = int(os.environ.get("POV_MAX_DOWNLOADS", "24"))
MIN_MOTION = float(os.environ.get("POV_MIN_MOTION", "0.030"))


def log(msg: str) -> None:
    print(msg, flush=True)


def http_json(url: str, timeout: int = 40, retries: int = 3, headers: dict | None = None) -> dict:
    last = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            last = exc
            log(f"  request failed ({attempt + 1}/{retries}): {exc}")
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"request failed: {url}: {last}")


def download(url: str, dest: Path, timeout: int = 180) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp, dest.open("wb") as fh:
        total = 0
        while True:
            chunk = resp.read(1 << 20)
            if not chunk:
                break
            fh.write(chunk)
            total += len(chunk)
    return total


def probe(path: Path) -> tuple[int, int, float]:
    cmd = [
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration",
        "-of", "json", str(path),
    ]
    data = json.loads(subprocess.check_output(cmd, text=True))
    stream = (data.get("streams") or [{}])[0]
    duration = float((data.get("format") or {}).get("duration") or 0)
    return int(stream.get("width") or 0), int(stream.get("height") or 0), duration


def run_ffmpeg(args: list[str]) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def tag_text(hit: dict) -> str:
    tags = hit.get("tags") or ""
    if isinstance(tags, list):
        tags = ", ".join(str(t) for t in tags)
    extra = " ".join(str(hit.get(k) or "") for k in ("pageURL", "url", "alt", "description", "title"))
    return f"{tags} {extra}".lower()


def banned_hit(text: str) -> str | None:
    for word in BANNED:
        if re.search(r"(?<![a-z])" + re.escape(word) + r"(?![a-z])", text):
            return word
    return None


def pov_evidence(text: str) -> list[str]:
    found = []
    for word in POV_EVIDENCE:
        if re.search(r"(?<![a-z])" + re.escape(word) + r"(?![a-z])", text):
            found.append(word)
    return found


def best_file(hit: dict, provider: str) -> dict | None:
    if provider == "pixabay":
        files = hit.get("videos") or {}
        candidates = []
        for item in files.values():
            if not item:
                continue
            w, h = int(item.get("width") or 0), int(item.get("height") or 0)
            size = int(item.get("size") or 0)
            if h > w * 1.15 and 720 <= h <= 1920:
                candidates.append((h, -size, item))
        if not candidates:
            return None
        candidates.sort(reverse=True, key=lambda c: (c[0], c[1]))
        item = candidates[0][2]
        return {
            "url": item.get("url"),
            "width": int(item.get("width") or 0),
            "height": int(item.get("height") or 0),
            "size": int(item.get("size") or 0),
        }
    files = hit.get("video_files") or []
    candidates = []
    for item in files:
        if str(item.get("file_type") or "").lower() != "video/mp4":
            continue
        w, h = int(item.get("width") or 0), int(item.get("height") or 0)
        if h > w * 1.15 and 720 <= h <= 1920:
            candidates.append((h, item))
    if not candidates:
        return None
    candidates.sort(key=lambda c: c[0])
    item = candidates[0][1]
    return {
        "url": item.get("link"),
        "width": int(item.get("width") or 0),
        "height": int(item.get("height") or 0),
        "size": int(item.get("size") or 0),
    }


def search_pixabay(key: str) -> list[dict]:
    hits = []
    for query in QUERIES:
        params = {
            "key": key, "q": query, "per_page": "50", "page": "1",
            "safesearch": "true", "order": "popular", "video_type": "film", "lang": "en",
        }
        url = "https://pixabay.com/api/videos/?" + urllib.parse.urlencode(params)
        log(f"pixabay: {query}")
        try:
            data = http_json(url)
        except Exception as exc:  # noqa: BLE001
            log(f"  query failed: {exc}")
            continue
        log(f"  hits: {len(data.get('hits') or [])}")
        for hit in data.get("hits") or []:
            hit["_provider"] = "pixabay"
            hit["_query"] = query
            hits.append(hit)
        time.sleep(1.1)
    return hits


def search_pexels(key: str) -> list[dict]:
    hits = []
    for query in QUERIES:
        params = {"query": query, "per_page": "50", "orientation": "portrait", "size": "medium"}
        url = "https://api.pexels.com/videos/search?" + urllib.parse.urlencode(params)
        log(f"pexels: {query}")
        try:
            data = http_json(url, headers={"Authorization": key})
        except Exception as exc:  # noqa: BLE001
            log(f"  query failed: {exc}")
            continue
        for hit in data.get("videos") or []:
            hit["_provider"] = "pexels"
            hit["_query"] = query
            hits.append(hit)
        time.sleep(0.6)
    return hits


def pick_candidates(hits: list[dict]) -> tuple[list[dict], dict]:
    seen = set()
    accepted = []
    stats = {"raw": len(hits), "deduped": 0, "banned": 0, "not_portrait": 0,
             "too_short": 0, "no_evidence": 0, "accepted": 0}
    for hit in hits:
        provider = hit["_provider"]
        key = (provider, hit.get("id"))
        if key in seen:
            continue
        seen.add(key)
        stats["deduped"] += 1

        text = tag_text(hit)
        if banned_hit(text):
            stats["banned"] += 1
            continue

        duration = float(hit.get("duration") or 0)
        if duration and duration < 8:
            stats["too_short"] += 1
            continue

        file_info = best_file(hit, provider)
        if not file_info or not file_info.get("url"):
            stats["not_portrait"] += 1
            continue

        evidence = pov_evidence(text)
        if not evidence:
            # Pexels carries no tags: accept only when the query itself is POV.
            if not (provider == "pexels" and "pov" in str(hit.get("_query") or "").lower()):
                stats["no_evidence"] += 1
                continue

        score = 0.0
        score += 5 if "pov" in evidence else 0
        if any(e in evidence for e in ("action cam", "action camera", "gopro", "go pro", "chest cam")):
            score += 4
        if any(e in evidence for e in ("head cam", "helmet cam", "body cam")):
            score += 3
        if any(e in evidence for e in ("first person", "first-person", "point of view", "point-of-view")):
            score += 3
        score += 1.2 * max(0, len(evidence) - 1)
        score += min(3.0, math.log10(1 + int(hit.get("downloads") or 0)))
        if "pov" in str(hit.get("_query") or "").lower():
            score += 1
        hit["_file"] = file_info
        hit["_evidence"] = evidence
        hit["_score"] = round(score, 2)
        accepted.append(hit)

    accepted.sort(key=lambda h: (-h["_score"], -(h.get("downloads") or 0)))
    stats["accepted"] = len(accepted)
    return accepted[:MAX_DOWNLOADS], stats


def motion_score(src: Path, idx: int) -> float:
    from PIL import Image, ImageChops, ImageStat

    frame_dir = WORK / f"motion-{idx:02d}"
    frame_dir.mkdir(parents=True, exist_ok=True)
    run_ffmpeg([
        "-ss", "1.0", "-i", str(src), "-t", "6",
        "-vf", "fps=1,scale=96:171:force_original_aspect_ratio=decrease,format=gray",
        str(frame_dir / "f%02d.png"),
    ])
    paths = sorted(frame_dir.glob("*.png"))
    if len(paths) < 2:
        return 0.0
    total = 0.0
    for a, b in zip(paths, paths[1:]):
        ia = Image.open(a).convert("L")
        ib = Image.open(b).convert("L")
        if ia.size != ib.size:
            ib = ib.resize(ia.size)
        total += ImageStat.Stat(ImageChops.difference(ia, ib)).mean[0] / 255.0
    return round(total / (len(paths) - 1), 4)


def make_previews(clips: list[dict]) -> None:
    from PIL import Image, ImageDraw, ImageFont

    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 26)
        small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 21)
    except Exception:  # noqa: BLE001
        font = ImageFont.load_default()
        small = font

    cell_w, cell_h = 810, 500
    sheet = Image.new("RGB", (cell_w * 3, cell_h * 4 + 40), "#111111")
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 10), "POV candidates - 3 frames each (t=1.5 / 3.5 / 5.5 s)", font=font, fill="#ffffff")

    for idx, clip in enumerate(clips):
        src = clip["_path"]
        frames = []
        for j, t in enumerate((1.5, 3.5, 5.5)):
            frame_path = WORK / f"{idx:02d}-f{j}.jpg"
            run_ffmpeg([
                "-ss", str(t), "-i", str(src), "-frames:v", "1",
                "-vf", "scale=270:480:force_original_aspect_ratio=decrease,"
                       "pad=270:480:(ow-iw)/2:(oh-ih)/2:color=black",
                "-q:v", "4", str(frame_path),
            ])
            frames.append(Image.open(frame_path).convert("RGB"))
        strip = Image.new("RGB", (810, 480))
        for j, frame in enumerate(frames):
            strip.paste(frame, (j * 270, 0))

        row, col = divmod(idx, 3)
        x, y = col * cell_w, 40 + row * cell_h
        sheet.paste(strip, (x, y))
        label = f"{idx + 1:02d}  {clip.get('_provider')}:{clip.get('id')}  score {clip.get('_score')}  motion {clip.get('_motion')}"
        draw.text((x + 8, y + 484), label[:52], font=small, fill="#f5f5f0")
        tags = ", ".join((clip.get("tags") or "").split(",")[:6]).strip()
        draw.text((x + 8, y + 510), tags[:60], font=small, fill="#c9a96e")

    sheet_path = OUT / "contact-sheet.jpg"
    sheet.save(sheet_path, quality=88)
    log(f"contact sheet: {sheet_path}")

    for idx, clip in enumerate(clips):
        src = clip["_path"]
        stem = f"{idx + 1:02d}-{clip.get('_provider')}-{clip.get('id')}"
        mp4 = OUT / f"{stem}-720.mp4"
        gif = OUT / f"{stem}.gif"
        run_ffmpeg([
            "-ss", "1.0", "-i", str(src), "-t", "7",
            "-vf", "scale=720:1280:force_original_aspect_ratio=decrease,"
                   "pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black",
            "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(mp4),
        ])
        run_ffmpeg([
            "-ss", "2.0", "-i", str(src), "-t", "4",
            "-vf", "fps=10,scale=320:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
            "-loop", "0", str(gif),
        ])
        clip["_preview"] = mp4.name
        clip["_gif"] = gif.name
        log(f"preview: {mp4.name} {mp4.stat().st_size // 1024} KB, gif {gif.stat().st_size // 1024} KB")


def main() -> int:
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    pix_key = os.environ.get("PIXABAY_API_KEY", "").strip()
    pex_key = os.environ.get("PEXELS_API_KEY", "").strip()
    log(f"keys: pixabay={'yes' if pix_key else 'no'} pexels={'yes' if pex_key else 'no'}")
    if not pix_key and not pex_key:
        log("no stock API key in the environment")
        return 2

    hits: list[dict] = []
    if pix_key:
        hits.extend(search_pixabay(pix_key))
    if pex_key:
        hits.extend(search_pexels(pex_key))
    log(f"raw hits: {len(hits)}")

    clips, stats = pick_candidates(hits)
    log(f"filter stats: {json.dumps(stats)}")
    log(f"strict candidates: {len(clips)}")

    kept = []
    for idx, clip in enumerate(clips):
        dest = WORK / f"{idx:02d}-src.mp4"
        try:
            size = download(clip["_file"]["url"], dest)
            width, height, duration = probe(dest)
            clip["_path"] = dest
            clip["_actual"] = {"width": width, "height": height, "duration": round(duration, 2), "bytes": size}
            clip["_motion"] = motion_score(dest, idx)
            log(f"downloaded {idx + 1:02d}: {width}x{height} {duration:.1f}s {size // 1024} KB "
                f"motion={clip['_motion']} tags={clip.get('tags')}")
            kept.append(clip)
        except Exception as exc:  # noqa: BLE001
            log(f"download failed {idx + 1:02d}: {exc}")

    moving = [c for c in kept if c["_motion"] >= MIN_MOTION]
    log(f"motion filter: kept {len(moving)} of {len(kept)} (min {MIN_MOTION})")
    moving.sort(key=lambda c: (-(c["_score"] + min(8.0, c["_motion"] * 40)), c.get("id")))
    clips = moving[:LIMIT]

    if clips:
        make_previews(clips)

    report = {
        "stats": stats,
        "queries": QUERIES,
        "banned": BANNED,
        "min_motion": MIN_MOTION,
        "clips": [
            {
                "index": i + 1, "provider": c["_provider"], "id": c.get("id"),
                "page": c.get("pageURL") or c.get("url"), "tags": c.get("tags"),
                "duration": c.get("duration"), "source": c["_file"],
                "actual": c.get("_actual"), "score": c["_score"], "motion": c["_motion"],
                "evidence": c["_evidence"], "preview": c.get("_preview"), "gif": c.get("_gif"),
            }
            for i, c in enumerate(clips)
        ],
    }
    (OUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (OUT / "report.md").write_text(
        "# POV probe\n\n" + "\n".join(
            f"- {c['index']:02d}. {c['provider']}:{c['id']} score {c['score']} motion {c['motion']} - "
            f"{(c['tags'] or '')[:90]} - {c['page']}"
            for c in report["clips"]
        ) + "\n",
        encoding="utf-8",
    )
    log(f"done: {len(clips)} clips")
    return 0


if __name__ == "__main__":
    sys.exit(main())

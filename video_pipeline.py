#!/usr/bin/env python3
"""Yoursanctuary video pipeline.

Search free-licensed footage in the sources listed in sources.json, download the
allowed files, verify them with FFprobe, crop them strictly in the centre to
9:16, encode 1080x1920 / 30 fps / 7 s / H.264 / yuv420p / no audio / faststart,
save originals and results to a local folder (or Timeweb S3) and write a CSV
catalogue.

No AI, no computer vision, no frame analysis: categories come from the search
query, the title and the description only.

Usage:
    python video_pipeline.py --self-test
    python video_pipeline.py --mode smoke --source mixkit --no-upload
    python video_pipeline.py --mode full
    python video_pipeline.py --mode full --s3
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from scripts.https_fetch import open_https, require_https
from scripts.video_signature import looks_like_video_head

ROOT = Path(__file__).resolve().parent
WORK = ROOT / "work"
REPORTS = ROOT / "reports"
STATE_PATH = REPORTS / "state.json"
CATALOG_PATH = REPORTS / "catalogue.csv"
SOURCES_CSV_PATH = REPORTS / "sources.csv"
KEEP = REPORTS / "keep"

CSV_FIELDS = [
    "id",
    "category",
    "scene_or_query",
    "title",
    "source",
    "author",
    "page_url",
    "file_url",
    "width",
    "height",
    "duration_seconds",
    "fps",
    "source_size_bytes",
    "sha256",
    "download_status",
    "process_status",
    "original_s3_path",
    "processed_s3_path",
    "error_reason",
    "license",
    "license_url",
    "processed_size_bytes",
    "processed_width",
    "processed_height",
    "processed_duration_seconds",
    "processed_fps",
    "audio_removed",
    "created_at",
    "updated_at",
    "run_id",
]

RETRYABLE_STATUS = {408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 524}

BANNED_EXTRA = {"ad", "ads", "adv"}

INTERRUPT_SAVE = {"fn": None}


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def log(message: str, level: str = "..") -> None:
    print("[" + now_iso() + "] " + level + " " + message, flush=True)


def human_bytes(value: float) -> str:
    value = float(value or 0)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return ("%d %s" % (value, unit)) if unit == "B" else ("%.1f %s" % (value, unit))
        value /= 1024.0
    return "%.1f GB" % value


def slug(text: str, limit: int = 60) -> str:
    text = unicodedata.normalize("NFKD", str(text or ""))
    text = text.encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    if not text:
        text = "clip"
    return text[:limit].strip("-") or "clip"


def tokens(text: str) -> set:
    return set(re.findall(r"[a-z]{2,}", str(text or "").lower()))


def parse_rate(value: str) -> float:
    try:
        head, _, tail = str(value).partition("/")
        return float(head) / float(tail or 1)
    except Exception:
        return 0.0


def read_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


class PipelineError(RuntimeError):
    pass


# ---------------------------------------------------------------------------
# http
# ---------------------------------------------------------------------------
class Http:
    def __init__(self, cfg: dict):
        search = cfg["search"]
        self.timeout = float(search["request_timeout_seconds"])
        self.retries = int(search["max_retries"])
        self.backoff = float(search["retry_backoff_seconds"])
        self.rate = float(search["rate_limit_seconds"])
        self.limit = int(search["page_limit_bytes"])
        self.user_agent = str(search["user_agent"])
        self._last: dict = {}
        self.blocked: dict = {}

    def _headers(self, url: str, extra: dict | None) -> dict:
        headers = {
            "User-Agent": self.user_agent,
            "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "identity",
        }
        host = urllib.parse.urlparse(url).netloc
        if host in ("www.pexels.com", "www.mixkit.co", "mixkit.co"):
            headers["Referer"] = "https://" + host + "/"
        if extra:
            headers.update(extra)
        return headers

    def _throttle(self, host: str) -> None:
        wait = self.rate - (time.monotonic() - self._last.get(host, 0.0))
        if wait > 0:
            time.sleep(wait)
        self._last[host] = time.monotonic()

    def fetch(self, url: str, *, extra: dict | None = None, limit: int | None = None,
              retries: int | None = None, allow_blocked: bool = False) -> bytes:
        host = urllib.parse.urlparse(url).netloc
        if host in self.blocked and not allow_blocked:
            raise PipelineError(host + " blocked earlier in this run: " + self.blocked[host])
        attempts = self.retries if retries is None else retries
        cap = limit or self.limit
        last = ""
        for attempt in range(max(1, attempts)):
            self._throttle(host)
            request = urllib.request.Request(url, headers=self._headers(url, extra))
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    body = response.read(cap + 1)
                    if len(body) > cap:
                        body = body[:cap]
                    return body
            except urllib.error.HTTPError as error:
                last = "HTTP " + str(error.code)
                if error.code in (401, 403):
                    self.blocked[host] = last
                    raise PipelineError(url + " -> " + last + " (source refuses automated access)")
                if error.code in (429, 503):
                    pause = 20
                    try:
                        pause = int(error.headers.get("Retry-After") or 0) or 20
                    except Exception:
                        pause = 20
                    if pause > 60:
                        self.blocked[host] = "HTTP " + str(error.code) + ", retry-after " + str(pause) + "s"
                        raise PipelineError(url + " -> " + self.blocked[host]
                                            + " (source asked to wait too long, skipped for this run)")
                    if attempt + 1 < attempts:
                        log("rate limited by " + host + ", cooling down " + str(pause) + "s", "!!")
                        time.sleep(pause)
                        continue
                    self.blocked[host] = last
                if error.code not in RETRYABLE_STATUS:
                    raise PipelineError(url + " -> " + last)
            except (urllib.error.URLError, TimeoutError, OSError) as error:
                last = str(getattr(error, "reason", error))[:200]
            if attempt + 1 < attempts:
                pause = self.backoff * (2 ** attempt)
                log("retry " + str(attempt + 1) + " for " + url[:110] + " in " + str(int(pause)) + "s: " + last, "!!")
                time.sleep(pause)
        raise PipelineError(url + " failed: " + last)

    def fetch_json(self, url: str, **kwargs) -> dict:
        body = self.fetch(url, **kwargs)
        try:
            return json.loads(body.decode("utf-8", "replace"))
        except Exception as error:
            raise PipelineError("not json: " + url + " (" + str(error)[:80] + ")")

    def head(self, url: str, **kwargs) -> tuple:
        host = urllib.parse.urlparse(url).netloc
        self._throttle(host)
        request = urllib.request.Request(url, headers=self._headers(url, kwargs.get("extra")), method="HEAD")
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return int(response.status), response.geturl(), {
                    "length": int(response.headers.get("Content-Length") or 0),
                    "type": (response.headers.get("Content-Type") or "").lower(),
                }
        except urllib.error.HTTPError as error:
            return int(error.code), url, {"length": 0, "type": ""}
        except Exception:
            return 0, url, {"length": 0, "type": ""}

def walk_json(node):
    yield node
    if isinstance(node, dict):
        for value in node.values():
            yield from walk_json(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk_json(value)


def strip_tags(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", str(value or ""))).strip()


def usable_width(width: int, height: int) -> int:
    if not width or not height:
        return 0
    return int(min(width, height * 9.0 / 16.0))


def display_size(width: int, height: int, rotation: int) -> tuple:
    if abs(int(rotation or 0)) % 180 == 90:
        return height, width
    return width, height


STOP_WORDS = {"and", "with", "the", "into", "under", "over", "through", "along", "above",
              "between", "surrounded", "covered", "cinematic", "footage", "very",
              "at", "by", "in", "on", "of", "to", "for", "from", "as", "while", "a", "an"}


def content_words(query: str) -> list:
    words = [word for word in re.split(r"[^A-Za-z]+", query) if word]
    return [word for word in words if word.lower() not in STOP_WORDS]


def short_query(query: str, keep: int = 4) -> str:
    """Reduce a poetic phrase to the keywords a stock search engine expects."""
    words = content_words(query)
    if not words:
        return query
    if len(words) <= keep:
        picked = words
    elif keep <= 2:
        picked = words[-keep:]
    else:
        picked = words[:keep - keep // 2] + words[-(keep // 2):]
    unique = []
    for word in picked:
        if word.lower() not in {item.lower() for item in unique}:
            unique.append(word)
    return " ".join(unique) or query


def mixkit_tags(query: str, limit: int = 4) -> list:
    words = [word.lower() for word in content_words(query)]
    tags = []
    if len(words) >= 2:
        tags.append("-".join(words[-2:]))
    for word in reversed(words):
        if word not in tags:
            tags.append(word)
    return tags[:limit]


# ---------------------------------------------------------------------------
# candidates
# ---------------------------------------------------------------------------
def candidate(source: dict, category: str, query: str, **fields) -> dict:
    item = {
        "source": source["name"],
        "source_id": source["id"],
        "category": category,
        "scene_or_query": query,
        "item_id": "",
        "title": "",
        "page_url": "",
        "file_url": "",
        "author": "",
        "license": source.get("license", ""),
        "license_url": source.get("license_url", ""),
        "width": 0,
        "height": 0,
        "duration_seconds": 0.0,
        "fps": 0.0,
        "size": 0,
    }
    item.update(fields)
    item["item_id"] = str(item["item_id"] or item["page_url"] or item["file_url"])
    item["uid"] = source["id"] + "-" + slug(item["item_id"], 48)
    return item


def candidate_problem(item: dict, cfg: dict) -> tuple:
    """Return (status, reason) when the candidate must not be downloaded."""
    filters = cfg["filters"]
    words = tokens(item.get("title", ""))
    banned = set(filters["banned_words"]) | BANNED_EXTRA
    hit = sorted(words & banned)
    if not item.get("file_url"):
        return "SKIPPED_FILTER", "no_direct_file_url"
    if not str(item.get("file_url", "")).lower().startswith("https://"):
        return "SKIPPED_FILTER", "insecure_file_url"
    if filters["require_license"] and not item.get("license"):
        return "SKIPPED_LICENSE", "license_missing"
    if hit:
        return "SKIPPED_FILTER", "banned_word:" + hit[0]
    duration = float(item.get("duration_seconds") or 0)
    if duration and duration < float(filters["min_duration_seconds"]):
        return "SKIPPED_FILTER", "too_short:%.1fs" % duration
    if duration and duration > float(filters["max_duration_seconds"]):
        return "SKIPPED_FILTER", "too_long:%.0fs" % duration
    size = int(item.get("size") or 0)
    if size and size > int(filters["max_source_mb"]) * 1024 * 1024:
        return "SKIPPED_FILTER", "too_heavy:%.0fMB" % (size / 1048576.0)
    width = int(item.get("width") or 0)
    height = int(item.get("height") or 0)
    if width and height:
        if usable_width(width, height) < int(filters["min_output_width"]):
            return "SKIPPED_FILTER", "low_resolution:%dx%d" % (width, height)
    return "", ""


# ---------------------------------------------------------------------------
# adapters
# ---------------------------------------------------------------------------
def pick_best_link(links: list, width: int = 0, height: int = 0) -> str:
    def rank(url: str) -> tuple:
        name = urllib.parse.urlparse(url).path.lower()
        score = 0
        for marker, weight in (("2160", 5), ("4k", 5), ("1080", 4), ("1440", 4),
                               ("720", 2), ("480", 1), ("360", 0), ("preview", -1),
                               ("watermark", -9), ("staging", -9)):
            if marker in name:
                score += weight
        if url.lower().endswith(".webm"):
            score -= 1
        return (score, len(name))
    if not links:
        return ""
    return sorted(links, key=rank, reverse=True)[0]


def adapter_pexels(ctx: dict, source: dict, query: str, category: str) -> list:
    """Pexels video API. Their HTML search answers datacenter IPs with HTTP 403."""
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not key:
        raise PipelineError("PEXELS_API_KEY is not set")
    limit = int(cfg["search"]["results_per_query"])
    url = ("https://api.pexels.com/videos/search?query=" + urllib.parse.quote(short_query(query, 3))
           + "&per_page=" + str(min(20, max(limit, 4)))
           + "&orientation=portrait&size=large")
    data = http.fetch_json(url, extra={"Authorization": key})
    found = []
    for hit in data.get("videos", []) or []:
        best = None
        for stream in hit.get("video_files") or []:
            if str(stream.get("file_type") or "") != "video/mp4":
                continue
            width = int(stream.get("width") or 0)
            height = int(stream.get("height") or 0)
            if width and height and usable_width(width, height) < int(cfg["filters"]["min_output_width"]):
                continue
            if not stream.get("link"):
                continue
            score = (usable_width(width, height), height)
            if best is None or score > best[0]:
                best = (score, stream)
        if not best:
            continue
        stream = best[1]
        user = hit.get("user") or {}
        found.append(candidate(
            source, category, query,
            item_id=str(hit.get("id") or ""),
            title=("Pexels clip " + str(hit.get("id"))) + " " + short_query(query, 2),
            page_url=str(hit.get("url") or ""),
            file_url=str(stream.get("link") or ""),
            author=str(user.get("name") or "") if isinstance(user, dict) else "",
            width=int(stream.get("width") or 0),
            height=int(stream.get("height") or 0),
            duration_seconds=float(hit.get("duration") or 0),
            fps=float(stream.get("fps") or 0),
            license=source["license"], license_url=source["license_url"],
        ))
    return found


def adapter_mixkit(ctx: dict, source: dict, query: str, category: str) -> list:
    """Mixkit exposes tag pages and a predictable 1080p asset URL.

    A tag page usually answers with landscape clips, so several tags are tried
    until enough vertical clips pass the 9:16 width check.
    """
    http: Http = ctx["http"]
    cfg: dict = ctx["cfg"]
    limit = int(cfg["search"]["results_per_query"])
    min_width = int(cfg["filters"]["min_output_width"])
    max_bytes = int(cfg["filters"]["max_source_mb"]) * 1024 * 1024
    found = []
    inspected = 0
    budget = max(6, limit * 2)
    seen_ids = set()
    for tag in mixkit_tags(query):
        if len(found) >= limit or inspected >= budget:
            break
        url = "https://mixkit.co/free-stock-video/" + urllib.parse.quote(tag) + "/"
        try:
            body = http.fetch(url).decode("utf-8", "replace")
        except Exception as error:
            log("mixkit tag " + tag + " failed: " + str(error)[:120], "!!")
            continue
        items = []
        local = set()
        for match in re.finditer(r'href="(/free-stock-video/[a-z0-9-]+-(\d+)/)"', body):
            if match.group(2) in seen_ids or match.group(2) in local:
                continue
            local.add(match.group(2))
            items.append((match.group(1), match.group(2)))
        log("mixkit tag \"" + tag + "\": " + str(len(items)) + " new clips", "  ")
        for path, item_id in items:
            if len(found) >= limit or inspected >= budget:
                break
            seen_ids.add(item_id)
            inspected += 1
            page_url = "https://mixkit.co" + path
            try:
                page = http.fetch(page_url).decode("utf-8", "replace")
            except Exception as error:
                log("mixkit page " + item_id + " failed: " + str(error)[:120], "!!")
                continue
            width = height = 0
            level = ""
            options = {}
            for match in re.finditer(r"type=(\d+p)[\s\S]{0,300}?download-resolution\">(\d{3,4})x(\d{3,4})<",
                                     page):
                options[match.group(1)] = (int(match.group(2)), int(match.group(3)))
            for named, suffix in (("1080p", "1080"), ("2160p", "2160")):
                if named in options and usable_width(*options[named]) >= min_width:
                    width, height = options[named]
                    level = suffix
                    break
            if not level:
                continue
            title = ""
            title_match = re.search(r"<title>(.*?)</title>", page, re.S | re.I)
            if title_match:
                title = strip_tags(title_match.group(1)).replace(" - Free Stock Video", "").strip()
            asset = "https://assets.mixkit.co/videos/" + item_id + "/" + item_id + "-" + level + ".mp4"
            status, final_url, info = http.head(asset, extra={"Referer": page_url})
            if status != 200 or not str(info["type"]).startswith("video/"):
                continue
            if info["length"] and info["length"] > max_bytes:
                continue
            found.append(candidate(
                source, category, query,
                item_id=item_id, title=title or ("Mixkit clip " + item_id),
                page_url=page_url, file_url=final_url, author="Mixkit",
                width=width, height=height, size=int(info["length"] or 0),
                license=source["license"], license_url=source["license_url"],
            ))
    return found


def adapter_pixabay(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not key:
        raise PipelineError("PIXABAY_API_KEY is not set")
    limit = max(3, int(cfg["search"]["results_per_query"]))
    min_width = int(cfg["filters"]["min_output_width"])
    url = ("https://pixabay.com/api/videos/?key=" + urllib.parse.quote(key)
           + "&q=" + urllib.parse.quote(short_query(query, 5))
           + "&per_page=" + str(min(50, max(20, limit * 3)))
           + "&safesearch=true&video_type=film&order=latest")
    data = http.fetch_json(url)
    found = []
    for hit in data.get("hits", []) or []:
        videos = hit.get("videos") or {}
        best = None
        for name in ("large", "medium", "small", "tiny"):
            stream = videos.get(name) or {}
            if not stream.get("url"):
                continue
            width = int(stream.get("width") or 0)
            height = int(stream.get("height") or 0)
            usable = usable_width(width, height)
            if usable < min_width:
                continue
            if best is None or usable > best[0]:
                best = (usable, stream)
        if not best:
            continue
        stream = best[1]
        found.append(candidate(
            source, category, query,
            item_id=str(hit.get("id") or ""),
            title=(hit.get("tags") or "").strip() or ("Pixabay video " + str(hit.get("id"))),
            page_url=hit.get("pageURL") or "",
            file_url=stream.get("url") or "",
            author=hit.get("user") or "",
            width=int(stream.get("width") or 0),
            height=int(stream.get("height") or 0),
            duration_seconds=float(hit.get("duration") or 0),
            size=int(stream.get("size") or 0),
            license=source["license"], license_url=source["license_url"],
        ))
        if len(found) >= limit:
            break
    return found


def adapter_wikimedia(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    limit = int(cfg["search"]["results_per_query"])
    params = {
        "action": "query",
        "format": "json",
        "formatversion": "2",
        "generator": "search",
        "gsrsearch": "filetype:video " + short_query(query, 3),
        "gsrnamespace": "6",
        "gsrlimit": str(min(50, max(limit, 10))),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|mediatype|extmetadata",
        "iiextmetadatafilter": "LicenseShortName|Artist|LicenseUrl|Credit",
    }
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    data = http.fetch_json(url)
    found = []
    for page in ((data.get("query") or {}).get("pages") or []):
        info = (page.get("imageinfo") or [{}])[0]
        if not info:
            continue
        mime = str(info.get("mime") or "")
        if not (mime.startswith("video/") or mime == "application/ogg"):
            continue
        meta = info.get("extmetadata") or {}
        license_name = strip_tags((meta.get("LicenseShortName") or {}).get("value") or "")
        artist = strip_tags((meta.get("Artist") or {}).get("value") or "")
        license_url = strip_tags((meta.get("LicenseUrl") or {}).get("value") or "")
        found.append(candidate(
            source, category, query,
            item_id=str(page.get("pageid") or page.get("title") or ""),
            title=str(page.get("title") or "").replace("File:", ""),
            page_url="https://commons.wikimedia.org/?curid=" + str(page.get("pageid") or ""),
            file_url=str(info.get("url") or "").split("?")[0],
            author=artist,
            license=license_name or source["license"],
            license_url=license_url or source["license_url"],
            width=int(info.get("width") or 0),
            height=int(info.get("height") or 0),
            duration_seconds=float(info.get("duration") or 0),
            size=int(info.get("size") or 0),
        ))
    return found


def adapter_archive_org(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    limit = int(cfg["search"]["results_per_query"])
    collection = source.get("collection")
    terms = [word for word in re.split(r"[^A-Za-z]+", short_query(query, 3)) if word]
    if not terms:
        terms = [query]
    scope = "collection:(" + collection + ")" if collection else \
        "collection:(opensource_movies OR avgeeks OR prelinger OR nasa OR stock_footage)"
    lucene = (scope + " AND mediatype:movies AND (" + " AND ".join(terms) + ")"
              + " AND format:(MPEG4 OR h.264)")
    params = [
        ("q", lucene),
        ("fl[]", "identifier"),
        ("fl[]", "title"),
        ("fl[]", "licenseurl"),
        ("fl[]", "creator"),
        ("fl[]", "collection"),
        ("rows", str(min(20, max(limit, 6)))),
        ("page", "1"),
        ("output", "json"),
        ("sort[]", "downloads desc"),
    ]
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params)
    data = http.fetch_json(url)
    docs = ((data.get("response") or {}).get("docs") or [])
    free_collections = {"prelinger", "avgeeks", "nasa", "stock_footage"}
    found = []
    for doc in docs[:max(limit, 4)]:
        identifier = str(doc.get("identifier") or "").strip()
        if not identifier:
            continue
        collections = doc.get("collection") or []
        if isinstance(collections, str):
            collections = [collections]
        license_url = str(doc.get("licenseurl") or "")
        license_name = ""
        if license_url:
            license_name = "Creative Commons / public domain (see license URL)"
        elif free_collections & set(collections):
            license_name = "Public domain (" + ", ".join(sorted(free_collections & set(collections))) + ")"
        if not license_name:
            continue
        try:
            meta = http.fetch_json("https://archive.org/metadata/" + urllib.parse.quote(identifier))
        except Exception as error:
            log("archive metadata " + identifier + " failed: " + str(error)[:120], "!!")
            continue
        best = None
        for entry in meta.get("files", []) or []:
            name = str(entry.get("name") or "")
            fmt = str(entry.get("format") or "").lower()
            if not name.lower().endswith((".mp4", ".m4v")):
                continue
            if "mp4" not in fmt and "h.264" not in fmt and "mpeg4" not in fmt:
                continue
            size = int(entry.get("size") or 0)
            if best is None or size > best[1]:
                best = (name, size, entry)
        if not best:
            continue
        name, size, entry = best
        width = int(entry.get("width") or 0)
        height = int(entry.get("height") or 0)
        if usable_width(width, height) and usable_width(width, height) < int(cfg["filters"]["min_output_width"]):
            continue
        creator = doc.get("creator")
        if isinstance(creator, list):
            creator = ", ".join(str(value) for value in creator)
        found.append(candidate(
            source, category, query,
            item_id=identifier,
            title=str(doc.get("title") or identifier),
            page_url="https://archive.org/details/" + urllib.parse.quote(identifier),
            file_url="https://archive.org/download/" + urllib.parse.quote(identifier) + "/" + urllib.parse.quote(name),
            author=str(creator or ""),
            license=license_name, license_url=license_url or source["license_url"],
            width=width, height=height, size=size,
        ))
    return found


def adapter_nasa(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    limit = int(cfg["search"]["results_per_query"])
    items = []
    for keep in (3, 2, 1):
        terms = short_query(query, keep)
        url = ("https://images-api.nasa.gov/search?q=" + urllib.parse.quote(terms)
               + "&media_type=video&page_size=" + str(limit))
        data = http.fetch_json(url)
        items = ((data.get("collection") or {}).get("items") or [])
        if items:
            break
    found = []
    for item in items[:limit]:
        payload = (item.get("data") or [{}])[0]
        nasa_id = str(payload.get("nasa_id") or "")
        if not nasa_id:
            continue
        try:
            asset = http.fetch_json("https://images-api.nasa.gov/asset/" + urllib.parse.quote(nasa_id))
        except Exception as error:
            log("nasa asset " + nasa_id + " failed: " + str(error)[:120], "!!")
            continue
        links = [entry.get("href", "") for entry in (asset.get("collection") or {}).get("items", [])]
        links = [link for link in links if link.lower().endswith((".mp4", ".mov", ".webm"))]
        if not links:
            continue

        def preference(link: str) -> int:
            for index, marker in enumerate(("~orig", "~large", "~medium", "~small", "~mobile")):
                if marker in link:
                    return index
            return 9

        links.sort(key=preference)
        best = ""
        best_size = 0
        for link in links[:4]:
            status, final_url, info = http.head(link)
            if status != 200:
                continue
            if info["length"] and info["length"] > int(cfg["filters"]["max_source_mb"]) * 1024 * 1024:
                continue
            best, best_size = final_url, int(info["length"] or 0)
            break
        if not best:
            continue
        found.append(candidate(
            source, category, query,
            item_id=nasa_id,
            title=str(payload.get("title") or nasa_id),
            page_url="https://images.nasa.gov/details-" + urllib.parse.quote(nasa_id),
            file_url=best,
            author=str(payload.get("secondary_creator") or payload.get("center") or "NASA"),
            license=source["license"], license_url=source["license_url"],
            size=best_size,
        ))
    return found


def adapter_loc(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    limit = int(cfg["search"]["results_per_query"])
    url = ("https://www.loc.gov/film-and-videos/?q=" + urllib.parse.quote(short_query(query, 3))
           + "&fo=json&c=" + str(limit))
    data = http.fetch_json(url)
    found = []
    for result in (data.get("results") or []):
        title = str(result.get("title") or "").strip()
        rights = " ".join(str(value) for value in (
            result.get("rights") or result.get("rights_advisory") or []))
        if not rights:
            continue
        license_name = "Public domain (US Library of Congress)" if "public domain" in rights.lower() else ""
        if not license_name:
            continue
        files = []
        for node in walk_json(result.get("resources") or []):
            if isinstance(node, dict):
                link = str(node.get("url") or node.get("file") or "")
                mime = str(node.get("mimetype") or node.get("type") or "").lower()
                if link.lower().endswith((".mp4", ".m4v", ".mpg", ".mov", ".webm")) or "video/mp4" in mime:
                    if link.startswith("http"):
                        files.append(link)
        if not files:
            continue
        page_url = str(result.get("id") or result.get("url") or "")
        found.append(candidate(
            source, category, query,
            item_id=page_url.rsplit("/", 2)[-2] if page_url.endswith("/") else page_url.rsplit("/", 1)[-1],
            title=title or "Library of Congress clip",
            page_url=page_url,
            file_url=files[0],
            author=", ".join(str(value) for value in (result.get("contributor_names") or [])),
            license=license_name, license_url=source["license_url"],
        ))
    return found


def adapter_coverr(ctx: dict, source: dict, query: str, category: str) -> list:
    http: Http = ctx["http"]
    cfg = ctx["cfg"]
    key = os.environ.get("COVERR_API_KEY", "").strip()
    if not key:
        raise PipelineError("COVERR_API_KEY is not set")
    limit = int(cfg["search"]["results_per_query"])
    url = ("https://api.coverr.co/videos?query=" + urllib.parse.quote(query)
           + "&page_size=" + str(limit) + "&urls=true")
    data = http.fetch_json(url, extra={"Authorization": "Bearer " + key})
    items = data.get("hits") or data.get("data") or data.get("videos") or []
    if isinstance(items, dict):
        items = items.get("hits") or []
    found = []
    for item in items[:limit]:
        if not isinstance(item, dict):
            continue
        urls = item.get("urls") or {}
        link = ""
        if isinstance(urls, dict):
            for name in ("mp4_download", "mp4", "mp4_preview", "download"):
                value = urls.get(name)
                if isinstance(value, str) and value.lower().endswith(".mp4"):
                    link = value
                    break
            if not link:
                link = pick_best_link([value for value in urls.values()
                                       if isinstance(value, str) and ".mp4" in value.lower()])
        if not link:
            continue
        found.append(candidate(
            source, category, query,
            item_id=str(item.get("id") or item.get("slug") or ""),
            title=str(item.get("title") or "Coverr clip"),
            page_url="https://coverr.co/videos/" + str(item.get("slug") or item.get("id") or ""),
            file_url=link,
            author=str(item.get("creator") or "Coverr"),
            width=int(item.get("max_width") or 0),
            height=int(item.get("max_height") or 0),
            duration_seconds=float(item.get("duration") or 0),
            license=source["license"], license_url=source["license_url"],
        ))
    return found


ADAPTERS = {
    "pexels": adapter_pexels,
    "pixabay": adapter_pixabay,
    "mixkit": adapter_mixkit,
    "wikimedia": adapter_wikimedia,
    "archive_org": adapter_archive_org,
    "nasa": adapter_nasa,
    "loc": adapter_loc,
    "coverr": adapter_coverr,
}


def source_ready(source: dict) -> tuple:
    if source.get("mode") not in ("auto", "api_key"):
        return False, "source_mode_" + str(source.get("mode"))
    if not source.get("enabled", True):
        return False, "disabled_in_sources_json"
    for name in source.get("requires_env") or []:
        if not os.environ.get(name, "").strip():
            return False, "missing_env:" + name
    if source.get("adapter") not in ADAPTERS:
        return False, "adapter_not_implemented"
    return True, ""


# ---------------------------------------------------------------------------
# ffmpeg
# ---------------------------------------------------------------------------
def run_command(command: list) -> str:
    log("$ " + " ".join(str(part) for part in command), "  ")
    result = subprocess.run([str(part) for part in command], capture_output=True, text=True)
    if result.returncode != 0:
        raise PipelineError("command failed: " + (result.stderr or result.stdout or "")[-1500:])
    return result.stdout


def ffprobe(path: Path) -> dict:
    payload = run_command([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_streams", "-show_format", str(path),
    ])
    data = json.loads(payload or "{}")
    video = next((stream for stream in data.get("streams", [])
                  if stream.get("codec_type") == "video"), None)
    if not video:
        raise PipelineError("no video stream in " + str(path))
    rotation = 0
    for entry in video.get("side_data_list") or []:
        if "rotation" in entry:
            try:
                rotation = int(float(entry["rotation"]))
            except Exception:
                rotation = 0
    if not rotation:
        try:
            rotation = int(float((video.get("tags") or {}).get("rotate") or 0))
        except Exception:
            rotation = 0
    width = int(video.get("width") or 0)
    height = int(video.get("height") or 0)
    display_w, display_h = display_size(width, height, rotation)
    fps = parse_rate(str(video.get("avg_frame_rate") or "0/1"))
    if not fps:
        fps = parse_rate(str(video.get("r_frame_rate") or "0/1"))
    duration = 0.0
    for source in (video.get("duration"), (data.get("format") or {}).get("duration")):
        try:
            duration = float(source or 0)
        except Exception:
            duration = 0.0
        if duration:
            break
    return {
        "width": width,
        "height": height,
        "display_width": display_w,
        "display_height": display_h,
        "rotation": rotation,
        "duration": duration,
        "fps": fps,
        "codec": str(video.get("codec_name") or ""),
        "pix_fmt": str(video.get("pix_fmt") or ""),
        "audio_streams": len([stream for stream in data.get("streams", [])
                              if stream.get("codec_type") == "audio"]),
        "format_name": str((data.get("format") or {}).get("format_name") or ""),
        "size": int((data.get("format") or {}).get("size") or 0) or Path(path).stat().st_size,
    }


def build_video_filter(probe: dict, cfg: dict) -> tuple:
    process = cfg["process"]
    width = probe["display_width"]
    height = probe["display_height"]
    if not width or not height:
        raise PipelineError("unknown source size")
    target_ratio = float(process["width"]) / float(process["height"])
    ratio = float(width) / float(height)
    parts = []
    cropped = False
    if abs(ratio - target_ratio) > 0.002:
        cropped = True
        if ratio > target_ratio:
            parts.append("crop=trunc(ih*9/16/2)*2:trunc(ih/2)*2")
        else:
            parts.append("crop=trunc(iw/2)*2:trunc(iw*16/9/2)*2")
    parts.append("scale=%d:%d:flags=lanczos" % (process["width"], process["height"]))
    parts.append("setsar=1")
    parts.append("fps=%d" % int(process["fps"]))
    parts.append("format=yuv420p")
    cropped_width = usable_width(width, height)
    plan = {
        "source_size": "%dx%d" % (width, height),
        "rotation": probe.get("rotation", 0),
        "cropped_width": cropped_width,
        "upscale_ratio": round(float(process["width"]) / cropped_width, 3) if cropped_width else 0.0,
        "mode": "crop_centre_9x16" if cropped else "native_9x16",
    }
    return ",".join(parts), plan


def encode_clip(source: Path, target: Path, probe: dict, cfg: dict) -> None:
    process = cfg["process"]
    video_filter, _plan = build_video_filter(probe, cfg)
    run_command([
        "ffmpeg", "-y", "-v", "error", "-nostdin",
        "-ss", "%.3f" % float(process["trim_start_seconds"]),
        "-i", str(source),
        "-t", "%.3f" % float(process["duration_seconds"]),
        "-an",
        "-vf", video_filter,
        "-c:v", "libx264",
        "-profile:v", str(process["profile"]),
        "-level:v", str(process["level"]),
        "-preset", str(process["preset"]),
        "-crf", str(process["crf"]),
        "-maxrate", str(process["maxrate_kbps"]) + "k",
        "-bufsize", str(process["bufsize_kbps"]) + "k",
        "-pix_fmt", "yuv420p",
        "-colorspace", str(process["colorspace"]),
        "-color_primaries", str(process["colorspace"]),
        "-color_trc", str(process["colorspace"]),
        "-g", str(int(process["fps"])),
        "-keyint_min", str(int(process["fps"])),
        "-sc_threshold", "0",
        "-movflags", "+faststart",
        "-map_metadata", "-1",
        "-map_chapters", "-1",
        str(target),
    ])


def verify_clip(path: Path, cfg: dict) -> dict:
    process = cfg["process"]
    probe = ffprobe(path)
    if probe["width"] != int(process["width"]) or probe["height"] != int(process["height"]):
        raise PipelineError("wrong size %dx%d" % (probe["width"], probe["height"]))
    if probe["codec"] != "h264":
        raise PipelineError("wrong codec " + probe["codec"])
    if probe["pix_fmt"] != "yuv420p":
        raise PipelineError("wrong pixel format " + probe["pix_fmt"])
    if probe["audio_streams"] != 0:
        raise PipelineError("audio stream survived")
    if abs(probe["duration"] - float(process["duration_seconds"])) > 0.15:
        raise PipelineError("wrong duration %.3fs" % probe["duration"])
    if abs(probe["fps"] - float(process["fps"])) > 0.5:
        raise PipelineError("wrong fps %.2f" % probe["fps"])
    with path.open("rb") as handle:
        head = handle.read(2 * 1024 * 1024)
    if b"moov" not in head or b"mdat" not in head or head.index(b"moov") > head.index(b"mdat"):
        raise PipelineError("faststart failed (moov is not in front)")
    if "mp4" not in probe["format_name"]:
        raise PipelineError("not an mp4 container: " + probe["format_name"])
    probe["size"] = path.stat().st_size
    return probe


# ---------------------------------------------------------------------------
# storage (local folder by default, Timeweb S3 optional)
# ---------------------------------------------------------------------------
class Storage:
    """Where originals, results and reports are written.

    ``backend`` is either ``local`` (a folder on this computer) or ``s3``.
    Both expose the same three calls used by the pipeline: ``store_file``,
    ``put_bytes``/``put_json`` and ``get_json``.
    """

    def __init__(self, cfg: dict, backend: str = "local", local_root: str = ""):
        self.cfg = cfg
        self.backend = backend
        self.enabled = True
        self.bucket = ""
        self.root = None
        self._client = None
        storage = cfg["storage"]
        if backend == "local":
            raw = local_root or storage.get("local_root") or ""
            if not raw:
                raise PipelineError("storage.local_root is empty: set the target folder")
            self.root = Path(raw).expanduser()
            self.local_root = self.root
        elif backend == "s3":
            self.bucket = os.environ.get("S3_BUCKET", "").strip()
            if not (self.bucket and os.environ.get("S3_ACCESS_KEY")
                    and os.environ.get("S3_SECRET_KEY")):
                raise PipelineError(
                    "S3 credentials are incomplete: need S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY")
        else:
            raise PipelineError("unknown storage backend: " + str(backend))

    @property
    def client(self):
        if self._client is None:
            import boto3
            from botocore.config import Config
            storage = self.cfg["storage"]
            self._client = boto3.client(
                "s3",
                endpoint_url=os.environ.get("S3_ENDPOINT", storage["endpoint_default"]),
                region_name=(os.environ.get("S3_REGION") or os.environ.get("AWS_DEFAULT_REGION")
                             or storage["region_default"]),
                aws_access_key_id=os.environ["S3_ACCESS_KEY"],
                aws_secret_access_key=os.environ["S3_SECRET_KEY"],
                config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                              retries={"max_attempts": 8, "mode": "standard"}),
            )
        return self._client

    def describe(self) -> str:
        if self.backend == "local":
            return "local folder " + str(self.root)
        return "s3 bucket " + self.bucket

    def store_file(self, path: Path, key: str, content_type: str, cache: str, acl: str) -> str:
        """Copy a finished file into storage and return its final locator."""
        if self.backend == "local":
            target = self.root / Path(key.replace("\\", "/"))
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
            log("saved " + str(target), "ok")
            return str(target)
        self.client.upload_file(
            str(path), self.bucket, key,
            ExtraArgs={"ACL": acl, "ContentType": content_type,
                       "CacheControl": cache, "ContentEncoding": "identity"})
        log("uploaded s3://" + self.bucket + "/" + key, "ok")
        return "s3://" + self.bucket + "/" + key

    def put_bytes(self, key: str, body: bytes, content_type: str) -> None:
        if self.backend == "local":
            target = self.root / Path(key.replace("\\", "/"))
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(body)
            return
        self.client.put_object(Bucket=self.bucket, Key=key, Body=body,
                               ContentType=content_type,
                               ACL=self.cfg["storage"]["acl_reports"],
                               CacheControl="no-cache")

    def put_json(self, key: str, payload: dict) -> None:
        self.put_bytes(key, json.dumps(payload, ensure_ascii=False, indent=1).encode("utf-8"),
                       "application/json")

    def get_json(self, key: str):
        if self.backend == "local":
            path = self.root / Path(key.replace("\\", "/"))
            if not path.exists():
                return None
            try:
                return read_json(path)
            except Exception as error:
                log("state unreadable at " + str(path) + ": " + str(error)[:120], "!!")
                return None
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
            return json.loads(response["Body"].read().decode("utf-8"))
        except Exception as error:
            log("no remote state at " + key + ": " + type(error).__name__, "!!")
            return None

    def state_key(self) -> str:
        return self.cfg["storage"]["reports_prefix"] + "/state.json"

    def catalog_key(self) -> str:
        return self.cfg["storage"]["reports_prefix"] + "/catalogue.csv"

    def sources_key(self) -> str:
        return self.cfg["storage"]["reports_prefix"] + "/sources.csv"


def apply_backend_prefixes(cfg: dict, backend: str) -> None:
    storage = cfg["storage"]
    if backend == "local":
        storage["originals_prefix"] = "ORIGINALS"
        storage["processed_prefix"] = "PROCESSED"
        storage["reports_prefix"] = "REPORTS"


def empty_state() -> dict:
    return {"version": 1, "created_at": now_iso(), "updated_at": now_iso(),
            "cursor": {"plan_index": 0, "signature": ""},
            "items": {}, "hashes": {}, "urls": {}}


def load_state(storage: Storage, local_path: Path) -> dict:
    state = None
    if local_path.exists():
        try:
            state = read_json(local_path)
            log("local state: " + str(len(state.get("items", {}))) + " items", "ok")
        except Exception as error:
            log("local state unreadable: " + str(error)[:120], "!!")
    if storage.enabled:
        remote = storage.get_json(storage.state_key())
        if remote:
            if not state or len(remote.get("items", {})) >= len(state.get("items", {})):
                state = remote
                log("remote state: " + str(len(state.get("items", {}))) + " items", "ok")
    if not state:
        state = empty_state()
    for key, default in empty_state().items():
        state.setdefault(key, default)
    return state


def write_catalog(state: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = sorted(state["items"].values(), key=lambda item: (item.get("category", ""), item.get("id", "")))
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({field: row.get(field, "") for field in CSV_FIELDS})


def write_sources_csv(stats: dict, path: Path) -> None:
    fields = ["source", "mode", "status", "found", "downloaded", "processed", "uploaded", "error"]
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for name in sorted(stats):
            row = stats[name]
            writer.writerow({field: row.get(field, "") for field in fields})


def save_state(state: dict, storage: Storage, stats: dict, remote: bool = True) -> None:
    state["updated_at"] = now_iso()
    REPORTS.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    write_catalog(state, CATALOG_PATH)
    write_sources_csv(stats, SOURCES_CSV_PATH)
    if remote and storage.enabled:
        try:
            storage.put_json(storage.state_key(), state)
            storage.put_bytes(storage.catalog_key(), CATALOG_PATH.read_bytes(),
                              "text/csv; charset=utf-8")
            storage.put_bytes(storage.sources_key(), SOURCES_CSV_PATH.read_bytes(),
                              "text/csv; charset=utf-8")
        except Exception as error:
            log("state save failed: " + str(error)[:200], "!!")


# ---------------------------------------------------------------------------
# download and process
# ---------------------------------------------------------------------------
def guess_extension(url: str, probe: dict | None = None) -> str:
    path = urllib.parse.urlparse(url).path.lower()
    for extension in (".mp4", ".webm", ".ogv", ".ogg", ".mov", ".m4v", ".mpg"):
        if path.endswith(extension):
            return extension
    return ".mp4"


def content_type_for(extension: str) -> str:
    return {
        ".mp4": "video/mp4",
        ".m4v": "video/mp4",
        ".mov": "video/quicktime",
        ".webm": "video/webm",
        ".ogv": "video/ogg",
        ".ogg": "video/ogg",
        ".mpg": "video/mpeg",
    }.get(extension.lower(), "video/mp4")


def download_file(http: Http, url: str, target: Path, cfg: dict) -> dict:
    try:
        require_https(url)
    except ValueError as error:
        return {"ok": False, "bytes": 0, "sha256": "", "error": str(error)}
    filters = cfg["filters"]
    download_cfg = cfg["download"]
    ceiling = int(filters["max_source_mb"]) * 1024 * 1024
    attempts = int(download_cfg["download_retries"])
    target.parent.mkdir(parents=True, exist_ok=True)
    last = ""
    for attempt in range(max(1, attempts)):
        part = target.with_suffix(target.suffix + ".part")
        part.unlink(missing_ok=True)
        digest = hashlib.sha256()
        written = 0
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": http.user_agent, "Accept": "*/*", "Accept-Encoding": "identity"})
            with open_https(request, timeout=http.timeout) as response:
                content_type = (response.headers.get("Content-Type") or "").lower()
                if "text/html" in content_type or "application/json" in content_type:
                    raise PipelineError("not a media response: " + content_type)
                declared = int(response.headers.get("Content-Length") or 0)
                if declared and declared > ceiling:
                    raise PipelineError("file above ceiling: %.0f MB" % (declared / 1048576.0))
                with part.open("wb") as handle:
                    while True:
                        chunk = response.read(int(download_cfg["chunk_bytes"]))
                        if not chunk:
                            break
                        written += len(chunk)
                        if written > ceiling:
                            raise PipelineError("download exceeded the ceiling")
                        digest.update(chunk)
                        handle.write(chunk)
            if written < int(download_cfg["min_file_bytes"]):
                raise PipelineError("download too small: %d bytes" % written)
            if declared and abs(declared - written) > 0:
                raise PipelineError("truncated download: %d of %d bytes" % (written, declared))
            with part.open("rb") as handle:
                head = handle.read(4096)
            if not looks_like_video_head(head):
                raise PipelineError("download is not a known video container")
            part.replace(target)
            return {"ok": True, "bytes": written, "sha256": digest.hexdigest(), "error": ""}
        except Exception as error:
            part.unlink(missing_ok=True)
            last = str(error)[:200]
            if attempt + 1 < attempts:
                pause = float(cfg["search"]["retry_backoff_seconds"]) * (2 ** attempt)
                log("download retry " + str(attempt + 1) + "/" + str(attempts - 1) + ": " + last, "!!")
                time.sleep(pause)
    return {"ok": False, "bytes": 0, "sha256": "", "error": last}


def item_record(cand: dict) -> dict:
    record = {field: "" for field in CSV_FIELDS}
    record.update({
        "id": cand["uid"],
        "category": cand["category"],
        "scene_or_query": cand["scene_or_query"],
        "title": cand["title"][:300],
        "source": cand["source"],
        "author": cand["author"][:200],
        "page_url": cand["page_url"],
        "file_url": cand["file_url"],
        "width": int(cand.get("width") or 0),
        "height": int(cand.get("height") or 0),
        "duration_seconds": round(float(cand.get("duration_seconds") or 0), 3),
        "fps": round(float(cand.get("fps") or 0), 2),
        "source_size_bytes": int(cand.get("size") or 0),
        "license": cand["license"],
        "license_url": cand["license_url"],
        "download_status": "PENDING",
        "process_status": "PENDING",
        "audio_removed": "",
        "created_at": now_iso(),
        "updated_at": now_iso(),
    })
    return record


def storage_keys(cfg: dict, record: dict, extension: str) -> tuple:
    storage = cfg["storage"]
    base = record["id"]
    title_slug = slug(record.get("title", ""), 40)
    suffix = "-" + title_slug if title_slug and title_slug != "clip" else ""
    original = (storage["originals_prefix"] + "/" + record["category"] + "/"
                + base + suffix + extension)
    processed = storage["processed_prefix"] + "/" + record["category"] + "/" + base + ".mp4"
    return original, processed


def process_one(cand: dict, ctx: dict, state: dict, stats: dict) -> dict:
    cfg = ctx["cfg"]
    http: Http = ctx["http"]
    storage: Storage = ctx["storage"]
    budget = ctx["budget"]
    record = item_record(cand)
    uid = record["id"]
    folder = WORK / uid
    folder.mkdir(parents=True, exist_ok=True)
    extension = guess_extension(cand["file_url"])
    source_path = folder / ("source" + extension)
    target_path = folder / "processed.mp4"
    registered = {"hash": ""}

    def remember(status_download: str, status_process: str, reason: str = "") -> dict:
        record["download_status"] = status_download
        record["process_status"] = status_process
        record["error_reason"] = reason[:400]
        record["updated_at"] = now_iso()
        if registered["hash"] and status_process not in ("PROCESSED", "PROCESSED_LOCAL_ONLY", "NEEDS_REVIEW"):
            if state["hashes"].get(registered["hash"]) == uid:
                state["hashes"].pop(registered["hash"], None)
        state["items"][uid] = record
        if status_download in ("DOWNLOADED", "SKIPPED_DUPLICATE"):
            state["urls"][cand["file_url"]] = uid
            state["urls"][cand["page_url"]] = uid
        shutil.rmtree(folder, ignore_errors=True)
        return record

    log("download " + cand["title"][:70] + " [" + cand["source"] + "]", "->")
    result = download_file(http, cand["file_url"], source_path, cfg)
    if not result["ok"]:
        stats[cand["source_id"]]["error"] = result["error"]
        return remember("FAILED", "PENDING", "download_failed:" + result["error"])

    budget["bytes"] += result["bytes"]
    record["source_size_bytes"] = result["bytes"]
    record["sha256"] = result["sha256"]

    known = state["hashes"].get(result["sha256"])
    if known and known != uid:
        return remember("SKIPPED_DUPLICATE", "DUPLICATE", "duplicate_sha256_of:" + known)
    state["hashes"][result["sha256"]] = uid
    registered["hash"] = result["sha256"]

    try:
        probe = ffprobe(source_path)
    except Exception as error:
        return remember("DOWNLOADED", "FAILED", "probe_failed:" + str(error)[:160])

    record.update({
        "width": probe["display_width"],
        "height": probe["display_height"],
        "duration_seconds": round(probe["duration"], 3),
        "fps": round(probe["fps"], 2),
        "audio_removed": "yes" if probe["audio_streams"] else "no_audio_source",
    })

    filters = cfg["filters"]
    if probe["duration"] < float(filters["min_duration_seconds"]) - 0.05:
        return remember("DOWNLOADED", "REJECTED", "source_too_short:%.2fs" % probe["duration"])
    cropped = usable_width(probe["display_width"], probe["display_height"])
    if cropped < int(filters["min_output_width"]):
        status = "REJECTED" if filters["reject_low_resolution"] else "NEEDS_REVIEW"
        return remember("DOWNLOADED", status,
                        "low_resolution:%dx%d (9:16 crop width %d < %d)"
                        % (probe["display_width"], probe["display_height"], cropped,
                           int(filters["min_output_width"])))

    try:
        encode_clip(source_path, target_path, probe, cfg)
        processed = verify_clip(target_path, cfg)
    except Exception as error:
        return remember("DOWNLOADED", "FAILED", "encode_failed:" + str(error)[:200])

    record.update({
        "processed_size_bytes": processed["size"],
        "processed_width": processed["width"],
        "processed_height": processed["height"],
        "processed_duration_seconds": round(processed["duration"], 3),
        "processed_fps": round(processed["fps"], 2),
    })

    original_key, processed_key = storage_keys(cfg, record, extension)
    if storage.enabled:
        try:
            original_locator = storage.store_file(
                source_path, original_key, content_type_for(extension),
                cfg["storage"]["originals_cache_control"], cfg["storage"]["acl_media"])
            processed_locator = storage.store_file(
                target_path, processed_key, "video/mp4",
                cfg["storage"]["processed_cache_control"], cfg["storage"]["acl_media"])
        except Exception as error:
            return remember("DOWNLOADED", "STORAGE_FAILED", "storage_failed:" + str(error)[:200])
        record["original_s3_path"] = original_locator
        record["processed_s3_path"] = processed_locator
        stats[cand["source_id"]]["uploaded"] += 1
        status_process = "PROCESSED"
    else:
        record["original_s3_path"] = ""
        record["processed_s3_path"] = ""
        status_process = "PROCESSED_LOCAL_ONLY"
        if ctx.get("keep_files"):
            KEEP.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target_path, KEEP / (uid + ".mp4"))

    stats[cand["source_id"]]["processed"] += 1
    stat = remember("DOWNLOADED", status_process, "")
    ctx["counters"]["processed"] += 1
    ctx["counters"]["uploaded"] += 1 if storage.enabled else 0
    return stat


# ---------------------------------------------------------------------------
# pipeline
# ---------------------------------------------------------------------------
def build_plan(sources: list, cfg: dict, selected_categories: list) -> list:
    """Category-major, then query depth, then sources round-robin.

    Round-robin keeps one big stock site from eating the whole run: every
    automated source gets a chance at the first phrase of every category.
    """
    ready = [source for source in sources if source_ready(source)[0]]
    if not ready:
        return []
    queries = cfg["queries"]
    per_category = int(cfg["search"]["queries_per_category_per_run"]) or 0
    plan = []
    for category in selected_categories:
        items = queries.get(category, [])
        if per_category:
            items = items[:per_category]
        for index, query in enumerate(items):
            for source in ready:
                plan.append({"source": source, "category": category, "query": query, "index": index})
    return plan


def plan_signature(plan: list) -> str:
    return hashlib.sha1("|".join(entry["source"]["id"] + "::" + entry["query"] for entry in plan)
                        .encode("utf-8")).hexdigest()[:16]


def select_catalog(cfg: dict, args) -> list:
    keys = [entry["key"] for entry in cfg["categories"]]
    if not args.category:
        return keys
    wanted = [part.strip() for part in args.category.split(",") if part.strip()]
    selected = []
    for part in wanted:
        if part.isdigit():
            prefix = "%02d_" % int(part)
            match = [key for key in keys if key.startswith(prefix)]
        else:
            match = [key for key in keys if key == part or key.split("_", 1)[-1].lower() == part.lower()]
        if not match:
            raise PipelineError("unknown category: " + part + " (use " + ", ".join(keys) + ")")
        selected.extend(match)
    return [key for key in keys if key in selected]


def run_pipeline(cfg: dict, sources_all: list, args) -> int:
    backend = "s3" if getattr(args, "s3", False) else str(cfg["storage"].get("backend") or "local")
    apply_backend_prefixes(cfg, backend)
    save_enabled = bool(cfg["run_upload"]) and not args.no_upload
    needs_encoder = int(args.max_downloads or cfg["download"]["max_downloads_per_run"]) > 0
    if needs_encoder and (shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None):
        log("ffmpeg/ffprobe not found in PATH: install FFmpeg to download and encode locally", "!!")
        return 2
    if not needs_encoder:
        log("search-only run: no download, no encoding", "ok")
    storage = Storage(cfg, backend, getattr(args, "local_root", "") or "")
    storage.enabled = save_enabled
    if save_enabled:
        log("saving files to " + storage.describe(), "ok")
    else:
        log("--no-upload: files are not saved anywhere, only the catalogue is written", "!!")

    state = load_state(storage, STATE_PATH)
    http = Http(cfg)
    categories = select_catalog(cfg, args)
    sources = [source for source in sources_all
               if not args.source or source["id"] in
               {part.strip() for part in args.source.split(",") if part.strip()}]
    if not sources:
        raise PipelineError("no sources selected")

    plan = build_plan(sources, cfg, categories)
    if not plan:
        raise PipelineError("no runnable plan: every selected source is manual, disabled or missing a key")
    signature = plan_signature(plan)
    cursor = state.get("cursor") or {}
    start = int(cursor.get("plan_index") or 0) if cursor.get("signature") == signature else 0
    start %= len(plan)
    ordered = plan[start:] + plan[:start]
    log("plan: %d steps, %d sources, %d categories, start at step %d"
        % (len(plan), len({entry["source"]["id"] for entry in plan}), len(categories), start), "ok")

    stats = {}
    for source in sources_all:
        ready, reason = source_ready(source)
        status = "OK" if ready else ("NO_KEY" if reason.startswith("missing_env") else "SKIPPED")
        stats[source["id"]] = {
            "source": source["name"], "mode": source["mode"], "status": status,
            "found": 0, "downloaded": 0, "processed": 0, "uploaded": 0,
            "error": "" if ready else reason,
        }
    INTERRUPT_SAVE["fn"] = lambda: save_state(state, storage, stats)

    counters = {"found": 0, "downloaded": 0, "processed": 0, "uploaded": 0}
    budget = {"bytes": 0}
    ctx = {"cfg": cfg, "http": http, "storage": storage, "budget": budget,
           "counters": counters, "keep_files": bool(args.keep_files)}
    started = time.monotonic()
    limits = cfg["download"]
    accepted = []
    max_found = int(args.max_found or cfg["search"]["max_found_per_run"])
    max_downloads = int(args.max_downloads or limits["max_downloads_per_run"])
    max_steps = int(cfg["search"].get("max_steps_per_run") or 0)
    per_category_limit = int(getattr(args, "per_category_downloads", 0)
                             or limits.get("max_per_category_downloads") or 0)
    per_source_category = int(getattr(args, "per_source_category", 0)
                              or limits.get("max_per_source_category") or 0)
    per_source_limit = int(getattr(args, "per_source_downloads", 0) or 0)
    per_source_count = {}
    category_count = {}
    pair_count = {}
    steps_done = 0

    def time_left() -> float:
        return float(limits["max_run_seconds"]) - (time.monotonic() - started)

    def stop_reason() -> str:
        if time_left() <= 0:
            return "max_run_seconds"
        if max_steps and steps_done >= max_steps:
            return "max_steps_per_run"
        if max_downloads and len(accepted) >= max_downloads:
            return "max_downloads_per_run"
        if budget["bytes"] >= int(limits["max_total_source_mb"]) * 1024 * 1024:
            return "max_total_source_mb"
        return ""

    # ---- search ----
    for step, entry in enumerate(ordered):
        source = entry["source"]
        category = entry["category"]
        if counters["found"] >= max_found:
            break
        if per_category_limit and category_count.get(category, 0) >= per_category_limit:
            continue
        if per_source_limit and per_source_count.get(source["id"], 0) >= per_source_limit:
            continue
        if per_source_category and pair_count.get((source["id"], category), 0) >= per_source_category:
            continue
        reason = stop_reason()
        if reason:
            log("stopping search: " + reason, "!!")
            break
        steps_done += 1
        adapter = ADAPTERS[source["adapter"]]
        try:
            found = adapter(ctx, source, entry["query"], category)
        except Exception as error:
            message = str(error)[:220]
            log("source " + source["id"] + " query failed: " + message, "!!")
            stats[source["id"]]["error"] = message
            if "not set" in message:
                stats[source["id"]]["status"] = "NO_KEY"
            elif "blocked" in message.lower() or "HTTP 403" in message or "HTTP 429" in message:
                stats[source["id"]]["status"] = "BLOCKED"
            else:
                stats[source["id"]]["status"] = "ERROR"
            state["cursor"] = {"plan_index": (start + step + 1) % len(plan), "signature": signature}
            save_state(state, storage, stats, remote=False)
            continue
        stats[source["id"]]["found"] += len(found)
        counters["found"] += len(found)
        log("[%s/%d] %s :: %s -> %d candidates"
            % (source["id"], len(plan), category, entry["query"][:58], len(found)))
        for cand in found:
            if counters["found"] >= max_found or (max_downloads and len(accepted) >= max_downloads):
                break
            if per_category_limit and category_count.get(category, 0) >= per_category_limit:
                break
            if per_source_limit and per_source_count.get(source["id"], 0) >= per_source_limit:
                break
            if per_source_category and pair_count.get((source["id"], category), 0) >= per_source_category:
                break
            uid = cand["uid"]
            if uid in state["items"] and state["items"][uid].get("process_status") in (
                    "PROCESSED", "PROCESSED_LOCAL_ONLY", "NEEDS_REVIEW", "DUPLICATE"):
                continue
            if cand["file_url"] in state["urls"] or cand["page_url"] in state["urls"]:
                continue
            status, problem = candidate_problem(cand, cfg)
            if status:
                record = item_record(cand)
                record["download_status"] = status
                record["process_status"] = "SKIPPED"
                record["error_reason"] = problem
                state["items"][uid] = record
                continue
            if any(item["uid"] == uid for item in accepted):
                continue
            accepted.append(cand)
            per_source_count[source["id"]] = per_source_count.get(source["id"], 0) + 1
            pair_count[(source["id"], category)] = pair_count.get((source["id"], category), 0) + 1
            category_count[category] = category_count.get(category, 0) + 1
        state["cursor"] = {"plan_index": (start + step + 1) % len(plan), "signature": signature}
        save_state(state, storage, stats, remote=False)

    log("search done: %d candidates queued for download (budget %s)"
        % (len(accepted), human_bytes(budget["bytes"])), "ok")

    # keep every accepted candidate in the catalogue, even when it is not
    # downloaded in this run (dry run or quota overflow)
    for cand in accepted:
        uid = cand["uid"]
        if uid in state["items"]:
            continue
        record = item_record(cand)
        record["download_status"] = "QUEUED"
        record["process_status"] = "PENDING"
        record["error_reason"] = "dry_run" if not max_downloads else "queued_for_next_run"
        state["items"][uid] = record

    # ---- download and process ----
    queue = accepted[:max_downloads]
    concurrency = max(1, int(limits["max_concurrent_downloads"]))
    for position in range(0, len(queue), concurrency):
        if not time_left() > 0:
            log("time budget exhausted before processing the rest", "!!")
            break
        if budget["bytes"] >= int(limits["max_total_source_mb"]) * 1024 * 1024:
            log("download budget exhausted", "!!")
            break
        batch = queue[position:position + concurrency]
        results = {}
        with ThreadPoolExecutor(max_workers=max(1, len(batch))) as pool:
            futures = {pool.submit(process_one, cand, ctx, state, stats): cand for cand in batch}
            for future, cand in futures.items():
                try:
                    results[cand["uid"]] = future.result()
                except Exception as error:
                    log("item " + cand["uid"] + " crashed: " + str(error)[:200], "!!")
                    stats[cand["source_id"]]["error"] = str(error)[:200]
                    record = item_record(cand)
                    record["download_status"] = "FAILED"
                    record["process_status"] = "FAILED"
                    record["error_reason"] = "exception:" + str(error)[:200]
                    state["items"][cand["uid"]] = record
        for cand in batch:
            record = results.get(cand["uid"]) or state["items"].get(cand["uid"]) or {}
            if record.get("download_status") == "DOWNLOADED":
                counters["downloaded"] += 1
                stats[cand["source_id"]]["downloaded"] += 1
        save_state(state, storage, stats, remote=False)

    shutil.rmtree(WORK, ignore_errors=True)
    save_state(state, storage, stats)
    INTERRUPT_SAVE["fn"] = None
    summarize(state, stats, counters, budget, cfg, save_enabled)
    return 0


def summarize(state: dict, stats: dict, counters: dict, budget: dict, cfg: dict, saved: bool) -> None:
    items = state["items"].values()
    log("=" * 72, "ok")
    log("catalogue: %d items" % len(state["items"]), "ok")
    for status in ("DOWNLOADED", "FAILED", "SKIPPED_DUPLICATE", "SKIPPED_FILTER", "SKIPPED_LICENSE"):
        count = len([item for item in items if item.get("download_status") == status])
        if count:
            log("  download %-18s %d" % (status, count))
    for status in ("PROCESSED", "PROCESSED_LOCAL_ONLY", "REJECTED", "NEEDS_REVIEW",
                   "FAILED", "STORAGE_FAILED", "SKIPPED", "DUPLICATE"):
        count = len([item for item in items if item.get("process_status") == status])
        if count:
            log("  process  %-18s %d" % (status, count))
    log("this run: found %d, downloaded %d, processed %d, saved %d, source traffic %s"
        % (counters["found"], counters["downloaded"], counters["processed"],
           counters["uploaded"], human_bytes(budget["bytes"])), "ok")
    for name in sorted(stats):
        row = stats[name]
        if row["status"] == "SKIPPED":
            continue
        if row["status"] == "OK" and not any(row[key] for key in ("found", "downloaded", "processed")):
            continue
        log("  %-16s %-9s %-6s found=%d down=%d processed=%d up=%d %s"
            % (row["source"], row["status"], row["mode"], row["found"], row["downloaded"],
               row["processed"], row["uploaded"], row["error"][:90]))
    log("reports: " + str(CATALOG_PATH), "ok")
    if saved:
        if cfg["storage"].get("backend") == "local":
            root = str(cfg["storage"].get("local_root"))
            log("results: " + root + "\\PROCESSED\\<category>\\", "ok")
            log("catalogue copy: " + root + "\\REPORTS\\catalogue.csv", "ok")
        else:
            log("results: s3://" + cfg["storage"]["root_prefix"] + "/PROCESSED/<category>/", "ok")


# ---------------------------------------------------------------------------
# self-test
# ---------------------------------------------------------------------------
def self_test(cfg: dict, sources: dict, args) -> int:
    failures = []
    warnings = []
    checks = 0

    def check(condition: bool, label: str) -> None:
        nonlocal checks
        checks += 1
        if not condition:
            failures.append(label)

    check(cfg.get("pipeline_version"), "config: pipeline_version")
    for section in ("storage", "search", "filters", "download", "process", "categories", "queries"):
        check(section in cfg, "config: section " + section)
    check(int(cfg["process"]["width"]) * 16 == int(cfg["process"]["height"]) * 9,
          "config: target is exactly 9:16")
    check(abs(float(cfg["process"]["duration_seconds"]) - 7.0) < 1e-6, "config: 7 second standard")
    check(float(cfg["filters"]["min_duration_seconds"]) >= 9.0, "config: 2..9 s window is possible")

    entries = sources.get("sources") or []
    check(len(entries) == 50, "sources: exactly 50 entries, got %d" % len(entries))
    check(len({entry["id"] for entry in entries}) == len(entries), "sources: unique ids")
    check([entry["number"] for entry in entries] == list(range(1, 51)), "sources: numbering 1..50")
    for entry in entries:
        prefix = "source " + str(entry.get("number"))
        check(str(entry.get("url", "")).startswith("https://"), prefix + ": https url")
        check(entry.get("mode") in ("auto", "api_key", "manual", "disabled"), prefix + ": known mode")
        check(bool(entry.get("license")), prefix + ": licence recorded")
        if entry.get("mode") in ("auto", "api_key"):
            check(entry.get("adapter") in ADAPTERS, prefix + ": adapter implemented")
        else:
            check(entry.get("adapter") is None, prefix + ": no adapter for manual source")
        if entry.get("mode") == "disabled":
            check(not entry.get("enabled"), prefix + ": disabled source is not enabled")

    categories = [entry["key"] for entry in cfg["categories"]]
    check(len(categories) == 5, "queries: five categories")
    total_queries = 0
    for key in categories:
        items = cfg["queries"].get(key) or []
        check(len(items) >= 9, "queries: %s has at least nine phrases" % key)
        total_queries += len(items)
        for query in items:
            check(query == query.strip() and bool(re.match(r"^[A-Za-z0-9 ,'\-]+$", query)),
                  "queries: english only -> " + query)
    check(total_queries >= 50, "queries: at least fifty phrases")

    smokes = [
        ({"display_width": 1920, "display_height": 1080}, "crop=trunc(ih*9/16/2)*2"),
        ({"display_width": 3840, "display_height": 2160}, "crop=trunc(ih*9/16/2)*2"),
        ({"display_width": 1080, "display_height": 1920}, "scale=1080:1920"),
        ({"display_width": 2160, "display_height": 3840}, "scale=1080:1920"),
        ({"display_width": 1080, "display_height": 1350}, "crop=trunc(ih*9/16/2)*2"),
        ({"display_width": 1080, "display_height": 2400}, "crop=trunc(iw/2)*2"),
        ({"display_width": 1440, "display_height": 1080}, "crop=trunc(ih*9/16/2)*2"),
    ]
    for probe, marker in smokes:
        probe = dict(probe)
        probe["rotation"] = 0
        video_filter, plan = build_video_filter(probe, cfg)
        check(marker in video_filter, "filter: " + marker + " for " + plan["source_size"])
        check("yuv420p" in video_filter and "fps=30" in video_filter, "filter: fps and pixel format")
        check("scale=1080:1920" in video_filter, "filter: scales to the standard")
        check("setsar=1" in video_filter, "filter: square pixels")

    check(display_size(1920, 1080, 90) == (1080, 1920), "rotation: 90 degrees swaps the axes")
    check(display_size(1920, 1080, -90) == (1080, 1920), "rotation: -90 degrees swaps the axes")
    check(display_size(1920, 1080, 180) == (1920, 1080), "rotation: 180 degrees keeps the axes")
    rotated = {"display_width": 1080, "display_height": 1920, "rotation": 90}
    rotated_filter, rotated_plan = build_video_filter(rotated, cfg)
    check("crop=" not in rotated_filter and rotated_plan["mode"] == "native_9x16",
          "rotation: a rotated phone clip needs no crop")

    check(usable_width(1920, 1080) == 607, "math: 1080p landscape crops to 607 wide")
    check(usable_width(3840, 2160) == 1215, "math: 4K landscape crops to 1215 wide")
    check(usable_width(1080, 1920) == 1080, "math: vertical 1080x1920 keeps 1080")
    check(usable_width(2160, 3840) == 2160, "math: vertical 4K keeps 2160")

    sample = candidate({"id": "wikimedia", "name": "Wikimedia Commons", "license": "CC BY 4.0",
                        "license_url": "https://example.invalid"}, "01_Entrance",
                       "winding mountain road disappearing into fog",
                       item_id="File:Example fog.webm", title="Mountain road in fog",
                       page_url="https://example.invalid/a", file_url="https://example.invalid/a.webm",
                       width=3840, height=2160, duration_seconds=20.0)
    check(sample["uid"].startswith("wikimedia-"), "ids: uid is prefixed by the source")
    check(re.fullmatch(r"[a-z0-9-]+", sample["uid"]) is not None, "ids: uid is url safe")
    check(candidate_problem(sample, cfg) == ("", ""), "filters: a clean candidate passes")

    bad = dict(sample, title="interview with a blogger", duration_seconds=20)
    check(candidate_problem(bad, cfg)[1].startswith("banned_word"), "filters: interviews rejected")
    bad = dict(sample, duration_seconds=6.5)
    check(candidate_problem(bad, cfg)[1].startswith("too_short"), "filters: clips under nine seconds rejected")
    bad = dict(sample, width=1280, height=720)
    check(candidate_problem(bad, cfg)[1].startswith("low_resolution"), "filters: 720p rejected")
    bad = dict(sample, license="")
    check(candidate_problem(bad, cfg)[1] == "license_missing", "filters: unknown licence rejected")
    bad = dict(sample, file_url="")
    check(candidate_problem(bad, cfg)[1] == "no_direct_file_url", "filters: missing file url rejected")

    record = item_record(sample)
    check(set(record.keys()) == set(CSV_FIELDS), "csv: record matches the header exactly")
    text = json.dumps(sources).upper()
    check("AKIA" not in text and "S3_SECRET_KEY" not in text and "AWS_SECRET" not in text,
          "secrets: sources.json carries no credentials")
    check("s3.twcstorage.ru" in json.dumps(cfg), "storage: timeweb endpoint recorded")

    truthy = [(entry["id"], entry["mode"]) for entry in entries if entry["mode"] in ("auto", "api_key")]
    check(len(truthy) >= 5, "sources: at least five automated sources")

    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            warnings.append("runtime: " + tool + " is not in PATH on this machine "
                            "(cloud runs install it; local encoding is not allowed)")

    if failures:
        print("\nSELF-TEST FAILED (%d of %d checks)" % (len(failures), checks), flush=True)
        for failure in failures:
            print("  x " + failure, flush=True)
        return 1
    for warning in warnings:
        print("  ! " + warning, flush=True)
    print("SELF-TEST OK: %d checks, %d queries, %d automated sources"
          % (checks, total_queries, len(truthy)), flush=True)
    return 0


# ---------------------------------------------------------------------------
# cli
# ---------------------------------------------------------------------------
def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Yoursanctuary video pipeline")
    parser.add_argument("--config", default=str(ROOT / "config.json"))
    parser.add_argument("--sources", default=str(ROOT / "sources.json"))
    parser.add_argument("--mode", choices=("full", "smoke"), default="full")
    parser.add_argument("--self-test", action="store_true", help="validate config and sources, no network")
    parser.add_argument("--category", default="", help="comma separated category keys or numbers")
    parser.add_argument("--source", default="", help="comma separated source ids")
    parser.add_argument("--max-found", type=int, default=0)
    parser.add_argument("--max-downloads", type=int, default=0)
    parser.add_argument("--per-source-downloads", type=int, default=0,
                        help="take at most N clips from one source (smoke test default: 1)")
    parser.add_argument("--per-category-downloads", type=int, default=0,
                        help="override download.max_per_category_downloads for this run")
    parser.add_argument("--per-source-category", type=int, default=0,
                        help="override download.max_per_source_category for this run")
    parser.add_argument("--dry-run", action="store_true", help="search only, never download")
    parser.add_argument("--no-upload", action="store_true",
                        help="do not save files anywhere, only write the catalogue")
    parser.add_argument("--local-root", default="",
                        help="folder for originals and results (overrides config storage.local_root)")
    parser.add_argument("--s3", action="store_true",
                        help="save to Timeweb S3 instead of the local folder")
    parser.add_argument("--keep-files", action="store_true", help="copy results into reports/keep")
    return parser.parse_args(argv)


def load_configuration(args) -> tuple:
    cfg = read_json(Path(args.config))
    sources = read_json(Path(args.sources))
    if args.mode == "smoke":
        cfg["search"]["results_per_query"] = 2
        cfg["search"]["queries_per_category_per_run"] = 1
        cfg["search"]["max_steps_per_run"] = 16
        cfg["search"]["max_found_per_run"] = 40
        cfg["download"]["max_downloads_per_run"] = 12
        cfg["download"]["max_total_source_mb"] = 600
        cfg["download"]["max_run_seconds"] = 900
        if not args.per_source_downloads:
            args.per_source_downloads = 1
    cfg["run_upload"] = bool(cfg["storage"].get("upload_state", True))
    return cfg, sources


def main(argv=None) -> int:
    args = parse_args(argv)
    cfg, sources = load_configuration(args)
    if args.self_test or args.mode == "self-test":
        return self_test(cfg, sources, args)
    if args.dry_run:
        cfg["download"]["max_downloads_per_run"] = 0
    try:
        def _stop(_signum, _frame):
            handler = INTERRUPT_SAVE.get("fn")
            if handler:
                try:
                    handler()
                except Exception as error:  # noqa: BLE001 - shutdown must not mask the signal
                    log("state save on interrupt failed: " + str(error)[:160], "!!")
            raise SystemExit(143)
        for name in ("SIGTERM", "SIGINT", "SIGHUP"):
            if hasattr(signal, name):
                signal.signal(getattr(signal, name), _stop)
    except Exception:
        pass
    try:
        if args.mode == "smoke":
            return run_pipeline(cfg, sources["sources"], args)
        return run_pipeline(cfg, sources["sources"], args)
    except PipelineError as error:
        log("pipeline stopped: " + str(error), "!!")
        return 1
    except SystemExit as error:
        log("interrupted (" + str(error.code) + "), state kept for the next run", "!!")
        return int(error.code or 143)


if __name__ == "__main__":
    sys.exit(main())

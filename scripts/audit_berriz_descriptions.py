"""Compare every Berriz Live row with what YouTube serves today.

The archive only keeps what the channel published, so this walks the same public
watch page the site links to and reads the description
(`videoSecondaryInfoRenderer.attributedDescription.content`) plus the player
response for the title, the runtime in seconds and the upload instant. No API key
and no synthetic text: a row whose page cannot be read is reported as unreadable
rather than filled in, and a value that differs is reported instead of guessed.

Usage: python3 scripts/audit_berriz_descriptions.py [--limit N] [--workers N]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import date_contract
VIDEOS_PATH = ROOT / "videos.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "data" / "berriz-description-audit.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    ),
    "Accept-Language": "ko-KR,ko;q=0.9",
}

# Zero-width and bidirectional marks YouTube wraps around an @handle.
INVISIBLE = "\u200b\u200c\u200d\u202a\u202b\u202c\u202d\u202e\ufeff"
HASHTAG_RE = re.compile(r"#([^\s#]+)", re.UNICODE)


def normalize(text: str) -> str:
    cleaned = text.translate({ord(ch): None for ch in INVISIBLE})
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in cleaned.replace("\r\n", "\n").split("\n")]
    return "\n".join(line for line in lines if line)


def hashtags(text: str) -> list[str]:
    return [f"#{body}" for body in HASHTAG_RE.findall(normalize(text))]


def prose(text: str, tags: list[str]) -> str:
    """What is left once hashtags, handles and links are removed."""
    rest = normalize(text)
    # Longest first so "#christmaseve" is not clipped by "#christmas".
    for tag in sorted(tags, key=len, reverse=True):
        rest = re.sub(re.escape(tag) + r"(?![\w가-힣])", " ", rest)
    rest = re.sub(r"@[\w.-]+", " ", rest)
    rest = re.sub(r"https?://\S+|www\.\S+", " ", rest)
    return " ".join(rest.split())


def json_after(html: str, marker: str) -> dict | None:
    """The JSON object that follows ``marker``, read as a balanced value.

    A regex ending at the first ``};`` stops inside a string in these pages, so the
    decoder reads the object and reports where it ended.
    """
    index = html.find(marker)
    if index < 0:
        return None
    start = html.find("{", index)
    if start < 0:
        return None
    try:
        value, _ = json.JSONDecoder().raw_decode(html[start:])
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def player_meta(html: str) -> dict:
    """Title, runtime and upload instant from the same page."""
    response = json_after(html, "ytInitialPlayerResponse")
    if not response:
        return {}
    details = response.get("videoDetails") or {}
    micro = ((response.get("microformat") or {}).get("playerMicroformatRenderer") or {})
    seconds = details.get("lengthSeconds")
    return {
        "title": details.get("title") or "",
        "seconds": int(seconds) if str(seconds or "").isdigit() else None,
        "published": micro.get("publishDate") or micro.get("uploadDate") or "",
    }


def fetch_page(video_id: str) -> tuple[str | None, str, dict]:
    url = f"https://www.youtube.com/watch?v={video_id}&hl=ko&gl=KR"
    last = ""
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(request, timeout=30) as response:
                html = response.read().decode("utf-8", "ignore")
            meta = player_meta(html)
            data = json_after(html, "ytInitialData")
            if data is None:
                last = "no initial data"
            else:
                stack = [data]
                while stack:
                    node = stack.pop()
                    if isinstance(node, dict):
                        if "attributedDescription" in node:
                            content = node["attributedDescription"].get("content")
                            if isinstance(content, str):
                                return content, "ok", meta
                        stack.extend(node.values())
                    elif isinstance(node, list):
                        stack.extend(node)
                last = "no description node"
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last = f"{type(error).__name__}: {error}"
        time.sleep(1.5 * (attempt + 1))
    return None, last, {}


def audit(video: dict, catalog: dict[str, dict]) -> dict:
    video_id = video["video_id"]
    original, status, meta = fetch_page(video_id)
    stored = video.get("description") or ""
    catalog_text = (catalog.get(video_id) or {}).get("description") or ""
    row = {
        "video_id": video_id,
        "date": video.get("date"),
        "member": video.get("member"),
        "title": video.get("title"),
        "youtube": "ok" if original is not None else status,
        "stored_chars": len(normalize(stored)),
        "youtube_chars": len(normalize(original)) if original is not None else None,
        "stored_matches_youtube": None,
        "catalog_matches_youtube": None,
        "hashtags_stored": len(hashtags(stored)),
        "hashtags_youtube": len(hashtags(original)) if original is not None else None,
        "prose_chars": len(prose(stored, hashtags(stored))),
        "kinds": "hashtags-only" if not prose(stored, hashtags(stored)) else "hashtags+text",
        "youtube_title": meta.get("title") or None,
        "title_matches": None,
        "youtube_seconds": meta.get("seconds"),
        "duration_matches": None,
        "youtube_date": date_contract.kst_date(meta.get("published")) if meta.get("published") else None,
        "date_matches": None,
    }
    if original is not None:
        row["stored_matches_youtube"] = normalize(stored) == normalize(original)
        row["catalog_matches_youtube"] = normalize(catalog_text) == normalize(original)
    if meta.get("title"):
        row["title_matches"] = meta["title"].strip() == str(video.get("title") or "").strip()
    if meta.get("seconds") is not None:
        row["duration_matches"] = meta["seconds"] == int(video.get("duration") or 0)
    if row["youtube_date"]:
        row["date_matches"] = row["youtube_date"] == str(video.get("date") or "")
    return row


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    videos = json.loads(VIDEOS_PATH.read_text("utf8"))
    catalog = {
        item.get("video_id") or item.get("id"): item
        for item in json.loads(CATALOG_PATH.read_text("utf8"))
        if item.get("type") == "berriz_live"
    }
    targets = videos[: args.limit] if args.limit else videos

    started = time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(lambda video: audit(video, catalog), targets))

    readable = [row for row in rows if row["youtube"] == "ok"]
    summary = {
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "videos": len(rows),
        "readable": len(readable),
        "unreadable": [row["video_id"] for row in rows if row["youtube"] != "ok"],
        "stored_matches_youtube": sum(1 for row in readable if row["stored_matches_youtube"]),
        "catalog_matches_youtube": sum(1 for row in readable if row["catalog_matches_youtube"]),
        "descriptions_with_text": sum(1 for row in rows if row["kinds"] == "hashtags+text"),
        "descriptions_hashtags_only": sum(1 for row in rows if row["kinds"] == "hashtags-only"),
        # A page that hides the player response leaves these null: unread is not a
        # mismatch, so only a value YouTube actually served can fail the audit.
        "title_checked": sum(1 for row in readable if row["title_matches"] is not None),
        "title_matches": sum(1 for row in readable if row["title_matches"]),
        "duration_checked": sum(1 for row in readable if row["duration_matches"] is not None),
        "duration_matches": sum(1 for row in readable if row["duration_matches"]),
        "date_checked": sum(1 for row in readable if row["date_matches"] is not None),
        "date_matches": sum(1 for row in readable if row["date_matches"]),
        "mismatches": [
            {key: row[key] for key in ("video_id", "title", "title_matches", "youtube_title",
                                       "duration_matches", "youtube_seconds", "date_matches", "youtube_date")}
            for row in readable
            if False in (row["title_matches"], row["duration_matches"], row["date_matches"])
        ],
        "seconds": round(time.time() - started, 1),
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(
        json.dumps({"summary": summary, "videos": rows}, ensure_ascii=False, indent=1) + "\n", "utf8"
    )
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    return 0 if (not summary["unreadable"]
                 and summary["stored_matches_youtube"] == len(readable)
                 and not summary["mismatches"]) else 1


if __name__ == "__main__":
    sys.exit(main())

"""Fetch public YouTube community posts from official IVE / KiiiKiii channels.

Existing archive JSON files are left untouched. New posts are prepended to
notices.json so Today's feed can show image and text-only notices.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

from unified import rebuild_catalog

ROOT = Path(__file__).resolve().parent
NOTICES_PATH = ROOT / "notices.json"
BROWSE_URL = "https://www.youtube.com/youtubei/v1/browse?prettyPrint=false"
POSTS_PARAMS = "EgVwb3N0c_IGBAoCSgA%3D"
CLIENT = {"clientName": "WEB", "clientVersion": "2.20251219.01.00", "hl": "en", "gl": "US"}

CHANNELS = (
    {"group": "IVE", "channel_id": "UC-Fnix71vRP64WXeo0ikd0Q"},
    {"group": "KiiiKiii", "channel_id": "UCaHwGJXFb28TekZMf7iFg5Q"},
)

RELATIVE = re.compile(
    r"(?P<count>\d+)\s*(?P<unit>second|minute|hour|day|week|month|year)s?\s*ago|"
    r"(?P<kcount>\d+)\s*(?P<kunit>초|분|시간|일|주|개월|달|년)\s*전|"
    r"(?P<just>just now|방금(?:\s*전)?|yesterday|어제)",
    re.IGNORECASE,
)


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def prepend_records(path: Path, records: list[dict]) -> None:
    if not records:
        return
    chunk = json.dumps(records, ensure_ascii=False, indent=2).strip()
    inner = chunk[1:-1].rstrip()
    original = path.read_text(encoding="utf-8") if path.exists() else "[]\n"
    start = original.find("[")
    if start < 0:
        raise SystemExit(f"unexpected archive file: {path.name}")
    rest = original[start + 1 :]
    if rest.lstrip().startswith("]"):
        path.write_text(chunk + "\n", encoding="utf-8")
        return
    path.write_text(original[: start + 1] + inner + "," + rest, encoding="utf-8")


def text_of(value: object) -> str:
    if not value:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        if isinstance(value.get("simpleText"), str):
            return value["simpleText"]
        runs = value.get("runs")
        if isinstance(runs, list):
            return "".join(part.get("text", "") for part in runs if isinstance(part, dict))
    return ""


def walk_posts(node: object, posts: list[dict]) -> None:
    if isinstance(node, dict):
        renderer = node.get("backstagePostRenderer")
        if isinstance(renderer, dict):
            posts.append(renderer)
        for value in node.values():
            walk_posts(value, posts)
    elif isinstance(node, list):
        for value in node:
            walk_posts(value, posts)


def best_thumbnail(thumbnails: object) -> str | None:
    if not isinstance(thumbnails, list) or not thumbnails:
        return None
    ranked = [item for item in thumbnails if isinstance(item, dict) and item.get("url")]
    if not ranked:
        return None
    ranked.sort(key=lambda item: int(item.get("width") or 0))
    return str(ranked[-1]["url"])


def attachment_thumbnail(attachment: object) -> str | None:
    if not isinstance(attachment, dict):
        return None
    image = attachment.get("backstageImageRenderer")
    if isinstance(image, dict):
        return best_thumbnail((image.get("image") or {}).get("thumbnails"))
    multi = attachment.get("postMultiImageRenderer")
    if isinstance(multi, dict):
        images = multi.get("images")
        if isinstance(images, list) and images:
            first = images[0] if isinstance(images[0], dict) else {}
            renderer = first.get("backstageImageRenderer") if isinstance(first, dict) else None
            if isinstance(renderer, dict):
                return best_thumbnail((renderer.get("image") or {}).get("thumbnails"))
    video = attachment.get("videoRenderer")
    if isinstance(video, dict):
        thumbs = ((video.get("thumbnail") or {}).get("thumbnails")) or []
        found = best_thumbnail(thumbs)
        if found:
            return found
        video_id = video.get("videoId")
        if isinstance(video_id, str) and video_id:
            return f"https://i.ytimg.com/vi/{video_id}/maxresdefault.jpg"
    return None


def date_from_relative(label: str, now: datetime | None = None) -> str | None:
    current = now or datetime.now()
    text = (label or "").strip()
    if not text:
        return None
    match = RELATIVE.search(text)
    if not match:
        return None
    if match.group("just"):
        token = match.group("just").lower()
        if token in {"yesterday", "어제"}:
            return (current - timedelta(days=1)).strftime("%Y-%m-%d")
        return current.strftime("%Y-%m-%d")
    count = int(match.group("count") or match.group("kcount") or "0")
    unit = (match.group("unit") or match.group("kunit") or "").lower()
    delta = timedelta()
    if unit in {"second", "초", "minute", "분", "hour", "시간"}:
        if unit in {"hour", "시간"}:
            delta = timedelta(hours=count)
        elif unit in {"minute", "분"}:
            delta = timedelta(minutes=count)
        else:
            delta = timedelta(seconds=count)
    elif unit in {"day", "일"}:
        delta = timedelta(days=count)
    elif unit in {"week", "주"}:
        delta = timedelta(weeks=count)
    elif unit in {"month", "개월", "달"}:
        delta = timedelta(days=30 * count)
    elif unit in {"year", "년"}:
        delta = timedelta(days=365 * count)
    return (current - delta).strftime("%Y-%m-%d")


def notice_title(text: str) -> str:
    for line in text.splitlines():
        cleaned = line.strip()
        if cleaned and cleaned not in {"[📢]", "📢"}:
            return cleaned
    return "Notice"


def browse_posts(channel_id: str) -> list[dict]:
    payload = {
        "context": {"client": CLIENT},
        "browseId": channel_id,
        "params": POSTS_PARAMS,
    }
    request = urllib.request.Request(
        BROWSE_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        data = json.loads(response.read().decode("utf-8"))
    posts: list[dict] = []
    walk_posts(data, posts)
    return posts


def build_notice(post: dict, group: str, now: datetime | None = None) -> dict | None:
    post_id = post.get("postId")
    if not isinstance(post_id, str) or not post_id:
        return None
    text = text_of(post.get("contentText")).strip()
    published = text_of(post.get("publishedTimeText"))
    return {
        "date": date_from_relative(published, now),
        "title": notice_title(text) if text else "Notice",
        "text": text,
        "group": group,
        "post_id": post_id,
        "thumbnail_url": attachment_thumbnail(post.get("backstageAttachment")),
        "url": f"https://www.youtube.com/post/{post_id}",
        "published_text": published or None,
    }


def fetch_channel_notices(channel: dict, now: datetime | None = None) -> list[dict]:
    notices: list[dict] = []
    for post in browse_posts(channel["channel_id"]):
        notice = build_notice(post, channel["group"], now)
        if notice:
            notices.append(notice)
    return notices


def collect_notices(now: datetime | None = None) -> list[dict]:
    collected: list[dict] = []
    seen: set[str] = set()
    for channel in CHANNELS:
        for notice in fetch_channel_notices(channel, now):
            if notice["post_id"] in seen:
                continue
            seen.add(notice["post_id"])
            collected.append(notice)
    return collected


def sync_notices() -> int:
    existing = load_records(NOTICES_PATH)
    known = {record.get("post_id") for record in existing if isinstance(record.get("post_id"), str)}
    fresh = [notice for notice in collect_notices() if notice["post_id"] not in known]
    if not NOTICES_PATH.exists():
        NOTICES_PATH.write_text(json.dumps(fresh, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"notices wrote {len(fresh)}")
        return len(fresh)
    prepend_records(NOTICES_PATH, fresh)
    print(f"notices new {len(fresh)}")
    for notice in fresh:
        print(f"add notice: {notice['post_id']} {notice['title']}")
    return len(fresh)


def main() -> None:
    try:
        sync_notices()
        rebuild_catalog()
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        print(f"notices failed: {error}", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()

"""Single source of truth helpers for the archive catalog.

Existing contents.json, videos.json, youtube_lives.json, and notices.json stay
in their current records. Collectors rebuild catalog.json from those files
using one shared schema.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from description_hashtags import original_hashtags
from crosscheck import apply_archive_crosscheck
from era_tags import apply_contents_tags
from release_notes import sync_release_notes
from berriz_source import blocked_berriz_record, drop_blocked_berriz
import fan_lane
from wonyoung_guard import blocked_wonyoung_record, drop_blocked_wonyoung


def write_json_atomic(path: Path, payload) -> None:
    """Replace one JSON file in a single rename so a reader never sees half a build."""
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, path)

ROOT = Path(__file__).resolve().parent
CATALOG_PATH = ROOT / "catalog.json"
EXCLUDED_PATH = ROOT / "data" / "identity-excluded.json"
REVIEW_PATH = ROOT / "data" / "identity-review.json"
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
NOTICES_PATH = ROOT / "notices.json"


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def member_list(value: object) -> list[str]:
    if not isinstance(value, str) or not value.strip():
        return []
    names: list[str] = []
    for part in value.replace("/", ",").replace("&", ",").split(","):
        name = part.strip()
        if name and name not in names:
            names.append(name)
    return names


def maxres_thumbnail(video_id: str) -> str:
    return f"https://i.ytimg.com/vi/{video_id}/maxresdefault.jpg"


def hq_thumbnail(video_id: str) -> str:
    return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"


def is_short(record: dict) -> bool:
    return record.get("shorts") is True


def published_at(record: dict) -> str | None:
    raw = record.get("published_at") or record.get("date")
    return raw if isinstance(raw, str) and raw else None


def video_item(record: dict, item_type: str, category: str | None) -> dict:
    video_id = str(record.get("video_id") or record.get("id") or "")
    return {
        "id": video_id,
        "type": item_type,
        "group": record.get("group"),
        "members": member_list(record.get("member")),
        "category": category,
        "bucket": record.get("bucket"),
        "published_at": published_at(record),
        "thumbnail": record.get("thumbnail_url") or record.get("thumbnail") or (hq_thumbnail(video_id) if video_id else None),
        "title": record.get("title") or "",
        "content": record.get("description") or record.get("content") or "",
        "url": record.get("url")
        or (
            f"https://www.youtube.com/shorts/{video_id}"
            if video_id and is_short(record)
            else (f"https://www.youtube.com/watch?v={video_id}" if video_id else "")
        ),
        "video_id": video_id,
        "date": record.get("date"),
        "member": record.get("member"),
        "duration": record.get("duration"),
        "thumbnail_url": record.get("thumbnail_url") or record.get("thumbnail") or (hq_thumbnail(video_id) if video_id else None),
        "group_live": record.get("group_live"),
        "description": record.get("description") or record.get("content") or "",
        "description_hashtags": record.get("description_hashtags")
        if isinstance(record.get("description_hashtags"), list)
        else original_hashtags(record.get("title"), record.get("description") or record.get("content")),
        "shorts": is_short(record),
        "shorts_bucket": record.get("shorts_bucket") if is_short(record) else None,
        "channel": record.get("channel") or record.get("channelTitle") or None,
        "channel_id": record.get("channel_id"),
        "source_kind": record.get("source_kind"),
        "fan_kind": record.get("fan_kind"),
        "era_tags": record.get("era_tags") if isinstance(record.get("era_tags"), list) else None,
        "playlists": record.get("playlists") if isinstance(record.get("playlists"), list) else None,
    }


def notice_item(record: dict) -> dict:
    post_id = str(record.get("post_id") or record.get("id") or "")
    return {
        "id": post_id,
        "type": "notice",
        "group": record.get("group"),
        "members": member_list(record.get("member")),
        "category": "Notice",
        "published_at": published_at(record),
        "thumbnail": record.get("thumbnail_url") or record.get("thumbnail"),
        "title": record.get("title") or "Notice",
        "content": record.get("text") or record.get("content") or "",
        "url": record.get("url") or (f"https://www.youtube.com/post/{post_id}" if post_id else ""),
        "post_id": post_id,
        "date": record.get("date"),
        "thumbnail_url": record.get("thumbnail_url") or record.get("thumbnail"),
        "text": record.get("text") or record.get("content") or "",
        "description_hashtags": original_hashtags(record.get("title"), record.get("text") or record.get("content")),
        "published_text": record.get("published_text"),
    }


def excluded_ids() -> set[str]:
    """Ids that may never appear again: the identity audit and the fan live block.

    A fan live, a re-upload of one and any edit cut from one are out of scope
    forever, so the catalog drops them the same way it drops a rejected row.
    Rows still waiting for human review are held for the same reason: a stale
    collector patch must not publish a row the review queue has not cleared.
    """
    ids: set[str] = set()
    for path in (EXCLUDED_PATH, REVIEW_PATH):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            payload = {}
        items = payload.get("items") if isinstance(payload, dict) else payload
        ids |= {str(item.get("video_id")) for item in (items or [])
                if isinstance(item, dict) and item.get("video_id")}
    return ids | fan_lane.blocked_ids()


def build_catalog() -> list[dict]:
    items: list[dict] = []
    seen: set[str] = excluded_ids()

    def add(item: dict) -> None:
        item_id = item.get("id")
        if not isinstance(item_id, str) or not item_id or item_id in seen:
            return
        seen.add(item_id)
        items.append(item)

    for record in load_records(CONTENTS_PATH):
        if blocked_wonyoung_record(record) or blocked_berriz_record(record):
            continue
        item_type = "shorts" if is_short(record) else "contents"
        fallback = "IVE'S WEEK" if record.get("group") == "IVE" else "Kiiiword"
        add(video_item(record, item_type, record.get("category") or fallback))
    for record in load_records(YOUTUBE_LIVES_PATH):
        if blocked_wonyoung_record(record) or blocked_berriz_record(record):
            continue
        add(video_item(record, "youtube_live", "Youtube live"))
    for record in load_records(VIDEOS_PATH):
        if blocked_wonyoung_record(record) or blocked_berriz_record(record):
            continue
        add(video_item(record, "berriz_live", "Berriz live"))
    for record in load_records(NOTICES_PATH):
        add(notice_item(record))
    return items


def rebuild_catalog() -> int:
    apply_archive_crosscheck(write=True)
    for path in (CONTENTS_PATH, VIDEOS_PATH, YOUTUBE_LIVES_PATH):
        records = load_records(path)
        kept, removed = drop_blocked_wonyoung(records)
        kept, blocked = drop_blocked_berriz(kept)
        if removed or blocked:
            write_json_atomic(path, kept)
    apply_contents_tags()
    items = build_catalog()
    write_json_atomic(CATALOG_PATH, items)
    print(f"catalog {len(items)}")
    sync_release_notes(len(items))
    return len(items)


if __name__ == "__main__":
    rebuild_catalog()

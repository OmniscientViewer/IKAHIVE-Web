"""Fetch public uploads from @Omniscient_Viewpoint and overwrite videos.json.

Title pattern: ``YYMMDD 제목 || 멤버명 플랫폼``
Only logged-out, public videos from this channel are kept.
"""

from __future__ import annotations

import json
import channel_registry
import os
import re
import sys
from datetime import datetime
from pathlib import Path

import yt_dlp

from berriz_source import blocked_berriz_record
from crosscheck import apply_crosscheck
from description_hashtags import original_hashtags
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from unified import maxres_thumbnail, rebuild_catalog
from youtube_api import ApiError, BudgetError, Client, api_key, normalize_video_id, parse_duration
from wonyoung_guard import blocked_wonyoung_record
from youtube_kr import KR_ACCEPT_LANGUAGE, fetch_korean_channel, fetch_korean_title

CHANNEL_HANDLE = "@Omniscient_Viewpoint"
CHANNEL_ID = "UCrc2h8rVQ8reval5l8bYzcw"
CHANNEL_VIDEOS_URL = f"https://www.youtube.com/{CHANNEL_HANDLE}/videos"
CHANNEL_STREAMS_URL = f"https://www.youtube.com/{CHANNEL_HANDLE}/streams"
UPLOADS_PLAYLIST = "UU" + CHANNEL_ID[2:]
API_BUDGET = int(os.environ.get("YOUTUBE_API_BUDGET", "600"))
OUTPUT_PATH = Path(__file__).with_name("videos.json")
UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}

_TITLE_PATTERN = re.compile(r"^(\d{6})\s*(.*?)\s*\|\|\s*(.+)$")
_GROUP_ALIASES = (
    ("kiiikiii", "KiiiKiii"),
    ("키키", "KiiiKiii"),
    ("아이브", "IVE"),
    ("ive", "IVE"),
)
_PLATFORM_TOKENS = re.compile(
    r"berriz|베리즈|live|라이브|youtube|유튜브",
    re.IGNORECASE,
)


class QuietLogger:
    def debug(self, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        if "does not have a" in message and "tab" in message:
            return
        print(message, file=sys.stderr)


def ydl_options(*, extract_flat: bool) -> dict:
    return {
        "extract_flat": extract_flat,
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "cookiefile": None,
        "cookiesfrombrowser": None,
        "username": None,
        "password": None,
        "logger": QuietLogger(),
        "http_headers": {"Accept-Language": KR_ACCEPT_LANGUAGE},
    }


def parse_title(title: str) -> dict | None:
    match = _TITLE_PATTERN.match(title.strip())
    if not match:
        return None

    raw_date, raw_title, right = match.groups()
    try:
        date = datetime.strptime(raw_date, "%y%m%d").date().isoformat()
    except ValueError:
        return None

    group_hint = detect_group_only(right)
    members = merge_members(extract_members(right, group_hint), extract_members(raw_title, group_hint))
    groups: list[str] = []
    for name in members:
        group = MEMBER_GROUP[name]
        if group not in groups:
            groups.append(group)

    if not members and group_hint:
        groups.append(group_hint)
    elif group_hint and group_hint not in groups:
        groups.append(group_hint)

    host_members = extract_members(right, group_hint)
    return {
        "date": date,
        "title": raw_title.strip(),
        "member": format_members(members),
        "group": ", ".join(groups) if groups else None,
        "group_live": bool(group_hint) and not host_members,
    }


def detect_group_only(right: str) -> str | None:
    cleaned = _PLATFORM_TOKENS.sub(" ", right)
    cleaned = re.sub(r"[\s|/·,_\-]+", "", cleaned).strip().lower()
    if not cleaned:
        return None
    for alias, group in _GROUP_ALIASES:
        if cleaned == alias or alias in cleaned:
            return group
    return None


def best_thumbnail(entry: dict) -> str | None:
    best_url = None
    best_area = -1
    for thumb in entry.get("thumbnails") or []:
        url = thumb.get("url")
        if not url:
            continue
        area = (thumb.get("width") or 0) * (thumb.get("height") or 0)
        if area >= best_area:
            best_area = area
            best_url = url
    video_id = entry.get("id")
    if video_id:
        return maxres_thumbnail(str(video_id))
    if best_url:
        return best_url
    return None


def is_unavailable_title(title: str | None) -> bool:
    return (title or "").strip().lower() in UNAVAILABLE_TITLES


def belongs_to_channel(info: dict) -> bool:
    channel_id = info.get("channel_id") or info.get("uploader_id")
    uploader_id = info.get("uploader_id")
    channel_url = (info.get("channel_url") or "") + " " + (info.get("uploader_url") or "")
    if channel_id == CHANNEL_ID:
        return True
    if uploader_id in {CHANNEL_HANDLE, CHANNEL_ID}:
        return True
    return CHANNEL_HANDLE.lower() in channel_url.lower() or CHANNEL_ID.lower() in channel_url.lower()


def list_tab_entries(url: str) -> list[dict]:
    try:
        with yt_dlp.YoutubeDL(ydl_options(extract_flat=True)) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as error:
        message = str(error)
        if "does not have a" in message and "tab" in message:
            print(f"skip missing tab: {url}", file=sys.stderr)
            return []
        raise
    except yt_dlp.utils.ExtractorError as error:
        message = str(error)
        if "does not have a" in message and "tab" in message:
            print(f"skip missing tab: {url}", file=sys.stderr)
            return []
        raise
    if not info:
        print(f"skip missing tab: {url}", file=sys.stderr)
        return []
    channel_id = info.get("channel_id") or info.get("id")
    if channel_id and channel_id not in {CHANNEL_ID, CHANNEL_HANDLE}:
        print(f"skip foreign channel tab: {url} ({channel_id})", file=sys.stderr)
        return []
    return [entry for entry in (info.get("entries") or []) if entry]


def collect_candidate_ids() -> list[str]:
    seen: set[str] = set()
    ordered: list[str] = []
    for url in (CHANNEL_VIDEOS_URL, CHANNEL_STREAMS_URL):
        for entry in list_tab_entries(url):
            video_id = entry.get("id")
            title = entry.get("title")
            if not video_id or video_id in seen or is_unavailable_title(title):
                continue
            seen.add(video_id)
            ordered.append(video_id)
    return ordered


def fetch_public_video(video_id: str) -> dict | None:
    url = f"https://www.youtube.com/watch?v={video_id}"
    try:
        with yt_dlp.YoutubeDL(ydl_options(extract_flat=False)) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as error:
        print(f"skip unavailable: {video_id} ({error})", file=sys.stderr)
        return None
    if not info:
        print(f"skip missing: {video_id}", file=sys.stderr)
        return None
    if is_unavailable_title(info.get("title")):
        print(f"skip unavailable title: {video_id}", file=sys.stderr)
        return None
    if info.get("availability") != "public":
        print(
            f"skip non-public: {video_id} ({info.get('availability')})",
            file=sys.stderr,
        )
        return None
    if not belongs_to_channel(info):
        print(
            f"skip foreign channel: {video_id} ({info.get('channel_id')})",
            file=sys.stderr,
        )
        return None
    korean_title = fetch_korean_title(video_id)
    if korean_title:
        info["title"] = korean_title
    korean_channel = fetch_korean_channel(video_id)
    if korean_channel:
        info["channel"] = korean_channel
    return info


def api_entries(limit: int = 300) -> list[dict]:
    """Own-channel uploads through the Data API (videos and streams share one list)."""
    key = api_key()
    if not key:
        return []
    client = Client(key, budget=API_BUDGET)
    ids: list[str] = []
    page_token = None
    while len(ids) < limit:
        payload = client.playlist_items(UPLOADS_PLAYLIST, max_results=50, page_token=page_token)
        for item in payload.get("items") or []:
            video_id = normalize_video_id((item.get("contentDetails") or {}).get("videoId"))
            if video_id and video_id not in ids:
                ids.append(video_id)
        page_token = payload.get("nextPageToken")
        if not page_token:
            break
    details = client.video_details(ids[:limit])
    entries: list[dict] = []
    for video_id in ids[:limit]:
        item = details.get(video_id)
        if not item:
            continue
        snippet = item.get("snippet") or {}
        status = item.get("status") or {}
        title = str(snippet.get("title") or "")
        if is_unavailable_title(title) or status.get("privacyStatus") != "public":
            print(f"skip non-public: {video_id}", file=sys.stderr)
            continue
        entry = {
            "id": video_id,
            "title": title,
            "description": str(snippet.get("description") or ""),
            "channel": snippet.get("channelTitle"),
            "channel_id": snippet.get("channelId"),
            "uploader_id": snippet.get("channelId"),
            "duration": parse_duration((item.get("contentDetails") or {}).get("duration")),
        }
        if not belongs_to_channel(entry):
            print(f"skip foreign channel: {video_id}", file=sys.stderr)
            continue
        entries.append(entry)
    return entries


def ytdlp_entries() -> list[dict]:
    entries = []
    for video_id in collect_candidate_ids():
        info = fetch_public_video(video_id)
        if info:
            entries.append(info)
    return entries


def build_record(info: dict) -> dict:
    raw_title = info.get("title") or ""
    if not isinstance(raw_title, str):
        raw_title = str(raw_title)
    parsed = parse_title(raw_title)
    if parsed is None:
        print(f"parse failed: {raw_title}", file=sys.stderr)
        parsed = {"date": None, "title": raw_title, "member": None, "group": None, "group_live": False}

    description = info.get("description") or ""
    members = merge_members(
        [name.strip() for name in (parsed["member"] or "").split(",") if name.strip()],
        extract_members(parsed["title"], parsed["group"]),
        extract_members(description, parsed["group"]),
    )
    groups = [part.strip() for part in (parsed["group"] or "").split(",") if part.strip()]
    for name in members:
        group = MEMBER_GROUP[name]
        if group not in groups:
            groups.append(group)

    duration = info.get("duration")
    return {
        "date": parsed["date"],
        "title": raw_title,
        "description": description.strip(),
        "description_hashtags": original_hashtags(raw_title, description),
        "member": format_members(members),
        "group": ", ".join(groups) if groups else None,
        "group_live": bool(parsed.get("group_live")),
        "video_id": info.get("id"),
        "duration": int(duration) if isinstance(duration, (int, float)) else None,
        "thumbnail_url": best_thumbnail(info),
        "channel": info.get("channel") or info.get("uploader") or None,
        "channel_id": info.get("channel_id") or info.get("uploader_id") or None,
        "source_kind": channel_registry.classify(info.get("channel_id") or info.get("uploader_id")),
    }


def main() -> None:
    try:
        entries = api_entries()
        source = "youtube-data-api"
    except (ApiError, BudgetError) as error:
        print(f"api unavailable: {error}", file=sys.stderr)
        entries = []
        source = "api-failed"
    if not entries:
        entries = ytdlp_entries()
        source = "yt-dlp"
    records = []
    for info in entries:
        record = build_record(info)
        apply_crosscheck(record, contents=False)
        if blocked_wonyoung_record(record):
            continue
        if blocked_berriz_record(record):
            print(f"skip foreign berriz: {record['video_id']} ({record.get('channel_id')})",
                  file=sys.stderr)
            continue
        records.append(record)

    if len(records) > 0:
        OUTPUT_PATH.write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        groups: dict[str, int] = {}
        missing = 0
        for record in records:
            if not record["group"]:
                missing += 1
            groups[record["group"] or "(none)"] = groups.get(record["group"] or "(none)", 0) + 1
        rebuild_catalog()
        print(f"saved {len(records)} videos via {source} -> {OUTPUT_PATH}")
        for name, count in sorted(groups.items()):
            print(f"  {name}: {count}")
        if missing:
            print(f"  missing group: {missing}", file=sys.stderr)
        return

    print(
        f"skip overwrite: collected {len(records)} public videos, kept existing {OUTPUT_PATH.name}",
        file=sys.stderr,
    )
    raise SystemExit(1)


if __name__ == "__main__":
    main()

"""Fetch public uploads from @Omniscient_Viewpoint and overwrite videos.json.

Title pattern: ``YYMMDD 제목 || 멤버명 플랫폼``
Only logged-out, public videos from this channel are kept.
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime
from pathlib import Path

import yt_dlp

CHANNEL_HANDLE = "@Omniscient_Viewpoint"
CHANNEL_ID = "UCrc2h8rVQ8reval5l8bYzcw"
CHANNEL_VIDEOS_URL = f"https://www.youtube.com/{CHANNEL_HANDLE}/videos"
CHANNEL_STREAMS_URL = f"https://www.youtube.com/{CHANNEL_HANDLE}/streams"
OUTPUT_PATH = Path(__file__).with_name("videos.json")
UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}

MEMBER_GROUP = {
    "안유진": "IVE",
    "가을": "IVE",
    "레이": "IVE",
    "장원영": "IVE",
    "리즈": "IVE",
    "이서": "IVE",
    "지유": "KiiiKiii",
    "이솔": "KiiiKiii",
    "수이": "KiiiKiii",
    "하음": "KiiiKiii",
    "키야": "KiiiKiii",
}

# Longer names first so a future short alias cannot steal a longer match.
_MEMBER_PATTERN = re.compile("|".join(sorted(MEMBER_GROUP, key=len, reverse=True)))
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

    members = extract_members(right)
    groups: list[str] = []
    for name in members:
        group = MEMBER_GROUP[name]
        if group not in groups:
            groups.append(group)

    if not members:
        group_only = detect_group_only(right)
        if group_only:
            groups.append(group_only)

    return {
        "date": date,
        "title": raw_title.strip(),
        "member": ", ".join(members) if members else None,
        "group": ", ".join(groups) if groups else None,
    }


def extract_members(right: str) -> list[str]:
    members: list[str] = []
    for found in _MEMBER_PATTERN.findall(right):
        if found not in members:
            members.append(found)
    return members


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
    if best_url:
        return best_url
    video_id = entry.get("id")
    if video_id:
        return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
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
    return info


def build_record(info: dict) -> dict:
    raw_title = info.get("title") or ""
    parsed = parse_title(raw_title)
    if parsed is None:
        print(f"parse failed: {raw_title}", file=sys.stderr)
        parsed = {"date": None, "title": raw_title, "member": None, "group": None}

    duration = info.get("duration")
    return {
        "date": parsed["date"],
        "title": parsed["title"],
        "member": parsed["member"],
        "group": parsed["group"],
        "video_id": info.get("id"),
        "duration": int(duration) if isinstance(duration, (int, float)) else None,
        "thumbnail_url": best_thumbnail(info),
    }


def main() -> None:
    records = []
    for video_id in collect_candidate_ids():
        info = fetch_public_video(video_id)
        if info:
            records.append(build_record(info))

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
        print(f"saved {len(records)} videos -> {OUTPUT_PATH}")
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

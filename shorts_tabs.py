"""Classify Shorts from each official channel's YouTube /shorts tab.

A video is a Short only when its ID appears on the channel Shorts tab.
Duration, titles, and /videos tab membership are ignored.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import yt_dlp

ROOT = Path(__file__).resolve().parent
SHORTS_IDS_PATH = ROOT / "shorts_ids.json"
CONTENTS_PATH = ROOT / "contents.json"

SHORTS_TABS = (
    {
        "handle": "@IVEstarship",
        "urls": ("https://www.youtube.com/@IVEstarship/shorts",),
    },
    {
        "handle": "@KiiiKiii_official",
        "urls": (
            "https://www.youtube.com/@KiiiKiii_official/shorts",
            "https://www.youtube.com/@KiiiKiii_starship/shorts",
        ),
    },
    {
        "handle": "@Omniscient_Viewpoint",
        "urls": ("https://www.youtube.com/@Omniscient_Viewpoint/shorts",),
    },
)


class QuietLogger:
    def debug(self, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        print(message, file=sys.stderr)


def ydl_options() -> dict:
    return {
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "ignoreerrors": True,
        "logger": QuietLogger(),
    }


def list_tab_ids(url: str) -> list[str] | None:
    try:
        with yt_dlp.YoutubeDL(ydl_options()) as ydl:
            info = ydl.extract_info(url, download=False)
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as error:
        print(f"skip shorts tab: {url} ({error})", file=sys.stderr)
        return None
    if not info:
        return None
    ids: list[str] = []
    seen: set[str] = set()
    for entry in info.get("entries") or []:
        if not entry:
            continue
        video_id = entry.get("id")
        if isinstance(video_id, str) and video_id and video_id not in seen:
            seen.add(video_id)
            ids.append(video_id)
    return ids


def fetch_shorts_ids() -> dict[str, list[str]]:
    by_channel: dict[str, list[str]] = {}
    for channel in SHORTS_TABS:
        listed: list[str] | None = None
        used = None
        for url in channel["urls"]:
            listed = list_tab_ids(url)
            if listed is not None:
                used = url
                break
        if listed is None:
            print(f"shorts tab unavailable: {channel['handle']}", file=sys.stderr)
            by_channel[channel["handle"]] = []
            continue
        by_channel[channel["handle"]] = listed
        print(f"shorts {channel['handle']}: {len(listed)} from {used}")
    return by_channel


def flatten_ids(by_channel: dict[str, list[str]]) -> set[str]:
    ids: set[str] = set()
    for listed in by_channel.values():
        ids.update(listed)
    return ids


def save_shorts_ids(by_channel: dict[str, list[str]]) -> None:
    SHORTS_IDS_PATH.write_text(json.dumps(by_channel, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_shorts_ids() -> set[str]:
    if not SHORTS_IDS_PATH.exists():
        return set()
    parsed = json.loads(SHORTS_IDS_PATH.read_text(encoding="utf-8"))
    if isinstance(parsed, dict):
        return flatten_ids({key: value for key, value in parsed.items() if isinstance(value, list)})
    if isinstance(parsed, list):
        return {item for item in parsed if isinstance(item, str)}
    return set()


def apply_shorts_flag(record: dict, shorts_ids: set[str]) -> bool:
    video_id = str(record.get("video_id") or "")
    shorts = bool(video_id) and video_id in shorts_ids
    changed = record.get("shorts") is not shorts
    record["shorts"] = shorts
    next_url = (
        f"https://www.youtube.com/shorts/{video_id}"
        if shorts
        else (f"https://www.youtube.com/watch?v={video_id}" if video_id else record.get("url"))
    )
    if record.get("url") != next_url:
        record["url"] = next_url
        changed = True
    return changed


def reclassify_contents(shorts_ids: set[str] | None = None) -> tuple[int, int]:
    ids = shorts_ids if shorts_ids is not None else load_shorts_ids()
    records = json.loads(CONTENTS_PATH.read_text(encoding="utf-8"))
    changed = 0
    shorts_count = 0
    for record in records:
        if apply_shorts_flag(record, ids):
            changed += 1
        if record.get("shorts") is True:
            shorts_count += 1
    CONTENTS_PATH.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return changed, shorts_count


def refresh_shorts_ids() -> set[str]:
    by_channel = fetch_shorts_ids()
    save_shorts_ids(by_channel)
    return flatten_ids(by_channel)


if __name__ == "__main__":
    from unified import rebuild_catalog

    ids = refresh_shorts_ids()
    changed, shorts_count = reclassify_contents(ids)
    rebuild_catalog()
    print(f"reclassified {changed} records, shorts {shorts_count}, tab ids {len(ids)}")

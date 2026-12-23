"""Metadata-only, additive backfill of the two verified official personal channels.

Run from repo root: python scripts/sync_personal_contents.py
Requires yt-dlp (already used by the archive's collection workflows).
Never downloads audio/video; no source archive or Music files are modified.
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "personal-contents.json"
CHANNELS = {
    "UCEfXdXf6rDt-X59JjrpeenA": ("가을", "가을의 온도"),
    "UC4ZF3-w9ENwXTczPPZG6fng": ("레이", "따라해볼레이"),
}


def build_record(info: dict, channel_id: str, shorts: bool) -> dict | None:
    if channel_id not in CHANNELS or info.get("channel_id") != channel_id:
        return None
    if info.get("availability") not in (None, "public") or info.get("live_status") in ("is_upcoming", "is_live"):
        return None
    video_id = str(info.get("id") or "")
    title = str(info.get("title") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id) or not title or title.startswith("["):
        return None
    try:
        # upload_date is the official public upload date exposed by YouTube.
        date = datetime.strptime(info.get("upload_date") or "", "%Y%m%d").date().isoformat()
    except (ValueError, TypeError):
        return None
    member, name = CHANNELS[channel_id]
    duration = info.get("duration")
    return {
        "video_id": video_id, "date": date, "published_at": date, "title": title,
        "member": member, "group": "IVE", "category": name, "channel": name,
        "channel_id": channel_id, "duration": int(duration) if isinstance(duration, (int, float)) else None,
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        "url": f"https://www.youtube.com/{'shorts/' if shorts else 'watch?v='}{video_id}",
        "bucket": "Original Contents", "shorts": shorts,
        "shorts_bucket": "Official / Challenge" if shorts else None,
        "playlists": [name],
    }


def merge_records(existing: list[dict], verified: list[dict]) -> list[dict]:
    by_id = {row["video_id"]: row for row in existing}
    for row in verified:
        by_id[row["video_id"]] = {**by_id.get(row["video_id"], {}), **row}
    return sorted(by_id.values(), key=lambda row: (row.get("date") or "", row["video_id"]), reverse=True)


def main() -> None:
    import yt_dlp
    old = json.loads(OUTPUT.read_text(encoding="utf-8"))
    if not isinstance(old, list):
        raise ValueError("Existing personal snapshot is invalid; refusing overwrite")
    verified = []
    options = {"quiet": True, "skip_download": True, "ignoreerrors": True,
               "socket_timeout": 20, "extractor_retries": 1,
               "http_headers": {"Accept-Language": "ko-KR,ko;q=0.9"},
               "extractor_args": {"youtube": {"lang": ["ko"]}}}
    with yt_dlp.YoutubeDL({**options, "extract_flat": True}) as listing, yt_dlp.YoutubeDL(options) as details:
        for channel_id, (_, label) in CHANNELS.items():
            count = 0
            for tab in ("videos", "shorts"):
                try:
                    page = listing.extract_info(f"https://www.youtube.com/channel/{channel_id}/{tab}", download=False) or {}
                    for entry in page.get("entries") or []:
                        video_id = (entry or {}).get("id")
                        if not isinstance(video_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
                            continue
                        try:
                            info = details.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False) or {}
                            item = build_record(info, channel_id, tab == "shorts")
                            if item:
                                verified.append(item)
                                count += 1
                        except Exception as error:
                            print(f"Skipped unverifiable {video_id}: {error}")
                except Exception as error:
                    print(f"Could not read official {label}/{tab}: {error}")
            print(f"{label}: {count} verified uploads")
    if not verified:
        raise SystemExit("No verified uploads; existing snapshot unchanged")
    merged = merge_records(old, verified)
    temp = OUTPUT.with_suffix(".tmp")
    temp.write_text(json.dumps(merged, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(OUTPUT)
    print(f"Preserved {len(old)} records; snapshot now contains {len(merged)} unique video IDs")


if __name__ == "__main__":
    main()

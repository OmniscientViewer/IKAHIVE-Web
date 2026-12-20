"""Fetch public videos from official IVE / KiiiKiii playlists into contents.json.

Playlist URLs are listed below. Each saved video is tagged with its group
(IVE or KiiiKiii), playlist title as category, and members found in the title
and description.
Only logged-out, public videos are kept.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

import yt_dlp

from classify_contents import apply_bucket
from crosscheck import apply_crosscheck
from member_detect import extract_members, format_members, merge_members
from shorts_tabs import apply_shorts_flag, refresh_shorts_ids
from unified import maxres_thumbnail, rebuild_catalog
from wonyoung_guard import drop_blocked_wonyoung
from youtube_kr import KR_ACCEPT_LANGUAGE, fetch_korean_channel, fetch_korean_title, korean_player_request

OUTPUT_PATH = Path(__file__).with_name("contents.json")
DESCRIPTION_CACHE = Path(__file__).with_name(".description_cache.json")
UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}

# Official channel playlists. Add or remove URLs here; category names are
# taken from each playlist title automatically.
PLAYLISTS: list[dict[str, str]] = [
    # IVE (@IVEstarship)
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyrqcqn1itKo8EoPDw4L0PhQ"},  # MV
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyqlEdNLSkiXm6U6HDyxQOJW"},  # IVE ON
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFypyBh9_rBMQIW77-d0aTikK"},  # IVE OFF
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyojdj9Vh58iGG2NEYxMMx1P"},  # IVE LOG
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyq1lM10d1LcKDrPc5siwcCs"},  # 앜아이브
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyoOEiI_J6DjifSZvDFIR32O"},  # IVE-minute
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyqisYC2g8Z6AuptV-I9jBjS"},  # Inside IVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyr6tY6rfooRefsi82_qTPLa"},  # DIVE INTO IVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyp-lZVrrfEYwfEhNC_IHejw"},  # IVE'S WEEK
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFypb16Xu0dxP8BHOHQ1bdxTa"},  # 1,2,3 IVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyr-iGUGeQ4bgQmrwl95EenR"},  # DANCE ARCHIVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyob6KUBxHdAdHlliwZTMBFc"},  # IVE STAGE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyqMMl8NXyBWJzyZ-qRB7bCw"},  # IVE SPECIAL CLIP
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPUIcszcUyZk"},  # Looks Can Kill
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFypiFKi6xMDkFxhX9-QFN-uP"},  # IVE REVIVE+
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyoxIEvIKOKZ0U2OzLhUMmr9"},  # IVE SECRET
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyrufM8X57tcrOe18Seq3kZD"},  # IVE EMPATHY
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyr884snzZpGY01g5IZbbm7I"},  # IVE SWITCH
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyov-sf0oLM_YxhAfFzsjgxo"},  # I'VE MINE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyqVEtWNjX8zFLEBsQwYYYS8"},  # I've IVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyodBRL3inlYtLxK6f4NY3Dc"},  # After LIKE album
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyp-Pp_XmwMoa3kE9N7l_Hn8"},  # After LIKE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyq4q_XWuZl0---qgTicdIHS"},  # LOVE DIVE album
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyrbqokAy5ujw3STGMtU13A4"},  # LOVE DIVE
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyqZU_hem4fPWeuouHUrkOu8"},  # ELEVEN album
    {"group": "IVE", "url": "https://www.youtube.com/playlist?list=PLPhtNKiHTFyoYycE-Yz7LR6h51wdosQPh"},  # ELEVEN
    # KiiiKiii (@KiiiKiii_starship)
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxUagmuJkUY0BaO57Jyq67tV"},  # MUSIC VIDEO
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxXQZGrSh-LfSi5-658Urbp3"},  # CHOREOGRAPHY
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxX5CsPnCe1LGRC0osjUgRrC"},  # Behind The Scenes
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxXGGKhicRlah4xxUbV21mDX"},  # 키키팡팡
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxU3S4GVS4HghRR4qEewBNkc"},  # KiiiPoiiint
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxVsQLEDyNQcXcLsMQV616gy"},  # Kiiiword
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxV4i08ZTZSUP4EglSbfKA8E"},  # 티키타카
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxU2lDstkLM77HHH4jHhHWM2"},  # KK PRESENT
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxUYO0Ikcay-v5nFq0hfZztp"},  # Kiiick it
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxV8bwgwpiZqtalaXuRTi8XF"},  # KiiiKiii FesTiiival
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PLFAg8PkYOYss"},  # Kliiip
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PLSxVTHRh-bGk"},  # KiiiPlay
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PLCO7I17ZCBwc"},  # WhyKiiiKiii
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxUUUISJQd9Te6QNFSvjvpSw"},  # KiiiDEO
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxW5it0IIQ2UrR9Nl5vJguaY"},  # KK'stage
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxUgUM64iPYEeBE2Jt_f6xkg"},  # Delulu Pack
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxWON_EkfgeexAVGXQrn0Dbw"},  # DANCING ALONE
    {"group": "KiiiKiii", "url": "https://www.youtube.com/playlist?list=PL3wuLNl0lvxWb2dy05tyURZ9eQ_8rQ6OJ"},  # UNCUT GEM
]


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
        "extract_flat": True,
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "cookiefile": None,
        "cookiesfrombrowser": None,
        "username": None,
        "password": None,
        "logger": QuietLogger(),
        "extractor_args": {"youtubetab": {"approximate_date": [""]}},
        "http_headers": {"Accept-Language": KR_ACCEPT_LANGUAGE},
    }


def is_unavailable_title(title: str | None) -> bool:
    return (title or "").strip().lower() in UNAVAILABLE_TITLES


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
        return best_url.split("?")[0]
    return None


def parse_upload_date(info: dict) -> str | None:
    raw = info.get("upload_date") or info.get("release_date")
    if isinstance(raw, str) and len(raw) == 8 and raw.isdigit():
        try:
            return datetime.strptime(raw, "%Y%m%d").date().isoformat()
        except ValueError:
            return None
    timestamp = info.get("timestamp") or info.get("release_timestamp")
    if isinstance(timestamp, (int, float)):
        try:
            return datetime.fromtimestamp(timestamp, tz=timezone.utc).date().isoformat()
        except (OverflowError, OSError, ValueError):
            return None
    return None


def list_playlist(url: str) -> tuple[str | None, list[dict]]:
    try:
        with yt_dlp.YoutubeDL(ydl_options()) as ydl:
            info = ydl.extract_info(url, download=False)
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as error:
        print(f"skip playlist: {url} ({error})", file=sys.stderr)
        return None, []
    if not info:
        print(f"skip missing playlist: {url}", file=sys.stderr)
        return None, []
    title = (info.get("title") or "").strip() or None
    entries = [entry for entry in (info.get("entries") or []) if entry]
    return title, entries


def build_record(group: str, category: str, entry: dict) -> dict | None:
    video_id = entry.get("id")
    title = (entry.get("title") or "").strip()
    if not video_id or is_unavailable_title(title):
        return None
    availability = entry.get("availability")
    if availability and availability != "public":
        print(f"skip non-public: {video_id} ({availability})", file=sys.stderr)
        return None
    duration = entry.get("duration")
    members = extract_members(title, group)
    return {
        "date": parse_upload_date(entry),
        "title": title,
        "member": format_members(members),
        "group": group,
        "category": category,
        "video_id": video_id,
        "duration": int(duration) if isinstance(duration, (int, float)) else None,
        "thumbnail_url": best_thumbnail(entry),
    }


def load_description_cache() -> dict[str, str]:
    if not DESCRIPTION_CACHE.exists():
        return {}
    try:
        parsed = json.loads(DESCRIPTION_CACHE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def save_description_cache(cache: dict[str, str]) -> None:
    DESCRIPTION_CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


def fetch_description(video_id: str) -> tuple[str, str | None]:
    last_error: Exception | None = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(korean_player_request(video_id), timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            details = data.get("videoDetails") or {}
            description = details.get("shortDescription")
            if isinstance(description, str):
                return video_id, description
            return video_id, ""
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            time.sleep(8 * (attempt + 1))
    print(f"skip description: {video_id} ({last_error})", file=sys.stderr)
    return video_id, None


def apply_korean_titles(records: list[dict]) -> None:
    video_ids = sorted({record["video_id"] for record in records})
    titles: dict[str, str] = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(fetch_korean_title, video_id): video_id for video_id in video_ids}
        for future in as_completed(futures):
            video_id = futures[future]
            title = future.result()
            if title:
                titles[video_id] = title
    for record in records:
        title = titles.get(record["video_id"])
        if title:
            record["title"] = title
            members = extract_members(title, record["group"])
            if members:
                record["member"] = format_members(members)


def apply_korean_channels(records: list[dict]) -> None:
    video_ids = sorted({record["video_id"] for record in records if not str(record.get("channel") or "").strip()})
    channels: dict[str, str] = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(fetch_korean_channel, video_id): video_id for video_id in video_ids}
        for future in as_completed(futures):
            video_id = futures[future]
            channel = future.result()
            if channel:
                channels[video_id] = channel
    for record in records:
        channel = channels.get(record["video_id"])
        if channel:
            record["channel"] = channel


def apply_descriptions(records: list[dict]) -> None:
    cache = load_description_cache()
    missing = sorted({record["video_id"] for record in records if record["video_id"] not in cache})
    print(f"descriptions cached {len(cache)}, fetching {len(missing)}")
    fetched = 0
    if missing:
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(fetch_description, video_id) for video_id in missing]
            for future in as_completed(futures):
                video_id, description = future.result()
                if description is None:
                    continue
                cache[video_id] = description
                fetched += 1
                if fetched % 25 == 0:
                    save_description_cache(cache)
                    print(f"fetched descriptions {fetched}/{len(missing)}")
        save_description_cache(cache)

    for record in records:
        description = cache.get(record["video_id"], "")
        members = merge_members(
            extract_members(record["title"], record["group"]),
            extract_members(description, record["group"]),
        )
        record["member"] = format_members(members)
        record["description"] = description
        apply_bucket(record)
        apply_crosscheck(record, contents=True)


def main() -> None:
    records = []
    seen_keys: set[tuple[str, str, str]] = set()

    for playlist in PLAYLISTS:
        group = playlist["group"]
        url = playlist["url"]
        category, entries = list_playlist(url)
        if not category:
            print(f"skip untitled playlist: {url}", file=sys.stderr)
            continue
        kept = 0
        for entry in entries:
            record = build_record(group, category, entry)
            if not record:
                continue
            key = (record["group"], record["category"], record["video_id"])
            if key in seen_keys:
                continue
            seen_keys.add(key)
            records.append(record)
            kept += 1
        print(f"listed {group} / {category}: {kept}")

    apply_descriptions(records)
    apply_korean_titles(records)
    apply_korean_channels(records)
    shorts_ids = refresh_shorts_ids()
    for record in records:
        apply_shorts_flag(record, shorts_ids)
    records, _removed = drop_blocked_wonyoung(records)

    if len(records) > 0:
        OUTPUT_PATH.write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        groups: dict[str, int] = {}
        categories: dict[str, int] = {}
        unique_ids = {record["video_id"] for record in records}
        for record in records:
            groups[record["group"]] = groups.get(record["group"], 0) + 1
            label = f"{record['group']} / {record['category']}"
            categories[label] = categories.get(label, 0) + 1
        rebuild_catalog()
        print(f"saved {len(records)} playlist items ({len(unique_ids)} unique videos) -> {OUTPUT_PATH}")
        for name, count in sorted(groups.items()):
            print(f"  {name}: {count}")
        for name, count in sorted(categories.items()):
            print(f"  {name}: {count}")
        return

    print(
        f"skip overwrite: collected {len(records)} public videos, kept existing {OUTPUT_PATH.name}",
        file=sys.stderr,
    )
    raise SystemExit(1)


if __name__ == "__main__":
    main()

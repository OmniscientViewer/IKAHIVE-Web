"""Survey archive files, upgrade thumbnails, and repair missing metadata.

Existing complete fields stay in place. Missing dates, descriptions, members,
durations, titles, ISO timestamps, and Shorts flags are filled from yt-dlp.
Progress is written every 50 repaired videos so an interrupted run can resume.
"""

from __future__ import annotations

import json
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

import yt_dlp

from member_detect import extract_members, format_members, merge_members
from shorts_tabs import apply_shorts_flag, load_shorts_ids
from unified import maxres_thumbnail, rebuild_catalog

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
NOTICES_PATH = ROOT / "notices.json"
POSTS_PATH = ROOT / "posts.json"
DESCRIPTION_CACHE = ROOT / ".description_cache.json"
SAVE_EVERY = 50
WORKERS = 3
UNKNOWN_DATES = {"", "unknown", "none", "null", "날짜 없음"}
PLAYER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
_player_lock = threading.Lock()
_player_opener: urllib.request.OpenerDirector | None = None
_player_visitor: str | None = None


class QuietLogger:
    def debug(self, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        print(message, file=sys.stderr)


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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


def missing_date(value: object) -> bool:
    if value is None:
        return True
    text = str(value).strip()
    return text.lower() in UNKNOWN_DATES


def missing_text(value: object) -> bool:
    return not isinstance(value, str) or not value.strip()


def youtube_thumb_needs_upgrade(url: object, video_id: str) -> bool:
    if not video_id:
        return False
    text = str(url or "")
    return "maxresdefault.jpg" not in text or video_id not in text


def survey_file(name: str, records: list[dict], *, notices: bool = False) -> dict[str, int]:
    stats = {
        "count": len(records),
        "missing_date": 0,
        "missing_title": 0,
        "missing_member": 0,
        "missing_category": 0,
        "missing_description": 0,
        "missing_duration": 0,
        "missing_published_at": 0,
        "missing_shorts": 0,
        "thumb_not_maxres": 0,
    }
    for record in records:
        if missing_date(record.get("date")):
            stats["missing_date"] += 1
        if missing_text(record.get("title")):
            stats["missing_title"] += 1
        if not notices and missing_text(record.get("member")) and not record.get("group_live"):
            stats["missing_member"] += 1
        if not notices and "category" in record and missing_text(record.get("category")):
            stats["missing_category"] += 1
        if notices:
            if missing_text(record.get("text")):
                stats["missing_description"] += 1
        elif "description" not in record or record.get("description") is None:
            stats["missing_description"] += 1
        if not notices and record.get("duration") is None:
            stats["missing_duration"] += 1
        if missing_text(record.get("published_at")):
            stats["missing_published_at"] += 1
        if not notices and not isinstance(record.get("shorts"), bool):
            stats["missing_shorts"] += 1
        video_id = str(record.get("video_id") or "")
        if video_id and youtube_thumb_needs_upgrade(record.get("thumbnail_url"), video_id):
            stats["thumb_not_maxres"] += 1
    print(f"{name}: {stats}")
    return stats


def upgrade_video_thumbnail(record: dict) -> bool:
    video_id = str(record.get("video_id") or "")
    if not video_id:
        return False
    next_url = maxres_thumbnail(video_id)
    if record.get("thumbnail_url") == next_url:
        return False
    record["thumbnail_url"] = next_url
    return True


def parse_upload_date(info: dict) -> str | None:
    raw = info.get("upload_date") or info.get("release_date")
    if isinstance(raw, str) and len(raw) == 8 and raw.isdigit():
        try:
            return datetime.strptime(raw, "%Y%m%d").date().isoformat()
        except ValueError:
            return None
    if isinstance(raw, str) and len(raw) >= 10 and raw[4] == "-":
        return raw[:10]
    timestamp = info.get("timestamp") or info.get("release_timestamp")
    if isinstance(timestamp, (int, float)):
        try:
            return datetime.fromtimestamp(timestamp, tz=timezone.utc).date().isoformat()
        except (OverflowError, OSError, ValueError):
            return None
    published = info.get("published_at")
    if isinstance(published, str) and len(published) >= 10:
        return published[:10]
    return None


def parse_published_at(info: dict) -> str | None:
    published = info.get("published_at")
    if isinstance(published, str) and published.strip():
        return published
    timestamp = info.get("timestamp") or info.get("release_timestamp")
    if isinstance(timestamp, (int, float)):
        try:
            return datetime.fromtimestamp(timestamp, tz=timezone.utc).isoformat().replace("+00:00", "Z")
        except (OverflowError, OSError, ValueError):
            return None
    date = parse_upload_date(info)
    return f"{date}T00:00:00Z" if date else None


def detect_shorts(_info: dict, record: dict) -> bool:
    video_id = str(record.get("video_id") or "")
    shorts_ids = load_shorts_ids()
    if shorts_ids:
        return bool(video_id) and video_id in shorts_ids
    return record.get("shorts") is True


def refresh_player_session() -> None:
    global _player_opener, _player_visitor
    jar = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    request = urllib.request.Request("https://www.youtube.com/", headers={"User-Agent": PLAYER_UA})
    with opener.open(request, timeout=20) as response:
        html = response.read().decode("utf-8", "replace")
    match = re.search(r'"visitorData":"([^"]+)"', html)
    _player_opener = opener
    _player_visitor = match.group(1) if match else None


def player_info(video_id: str) -> dict | None:
    global _player_opener
    last_error: Exception | None = None
    for attempt in range(3):
        with _player_lock:
            try:
                if _player_opener is None:
                    refresh_player_session()
                client = {
                    "clientName": "WEB",
                    "clientVersion": "2.20251219.01.00",
                    "hl": "en",
                    "gl": "US",
                }
                if _player_visitor:
                    client["visitorData"] = _player_visitor
                payload = json.dumps({"context": {"client": client}, "videoId": video_id}).encode()
                request = urllib.request.Request(
                    "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                    data=payload,
                    headers={
                        "Content-Type": "application/json",
                        "User-Agent": PLAYER_UA,
                        "Origin": "https://www.youtube.com",
                    },
                )
                assert _player_opener is not None
                with _player_opener.open(request, timeout=20) as response:
                    data = json.loads(response.read().decode("utf-8"))
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, AssertionError) as error:
                last_error = error
                _player_opener = None
                data = None
        if data is None:
            time.sleep(0.6 * (attempt + 1))
            continue
        details = data.get("videoDetails") or {}
        micro = ((data.get("microformat") or {}).get("playerMicroformatRenderer") or {})
        title = details.get("title")
        if not title:
            status = (data.get("playabilityStatus") or {}).get("status")
            if status in {"LOGIN_REQUIRED", "UNPLAYABLE"} and attempt < 2:
                with _player_lock:
                    try:
                        refresh_player_session()
                    except (urllib.error.URLError, TimeoutError):
                        _player_opener = None
                time.sleep(0.4 * (attempt + 1))
                continue
            return None
        length = details.get("lengthSeconds")
        duration = (
            int(length)
            if isinstance(length, str) and length.isdigit()
            else length
            if isinstance(length, (int, float))
            else None
        )
        published = micro.get("publishDate") or micro.get("uploadDate")
        return {
            "id": video_id,
            "title": title,
            "description": details.get("shortDescription") or "",
            "duration": duration,
            "published_at": published if isinstance(published, str) else None,
            "upload_date": published[:10].replace("-", "") if isinstance(published, str) and len(published) >= 10 else None,
            "webpage_url": f"https://www.youtube.com/watch?v={video_id}",
            "original_url": f"https://www.youtube.com/watch?v={video_id}",
        }
    if last_error:
        print(f"skip player: {video_id} ({last_error})", file=sys.stderr)
    return None


def fetch_video(video_id: str) -> tuple[str, dict | None]:
    fallback = player_info(video_id)
    if fallback:
        return video_id, fallback
    options = {
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "logger": QuietLogger(),
    }
    last_error: Exception | None = None
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
        if isinstance(info, dict) and info.get("title"):
            return video_id, info
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as error:
        last_error = error
    print(f"skip metadata: {video_id} ({last_error})", file=sys.stderr)
    return video_id, None


def needs_fetch(record: dict) -> bool:
    if missing_date(record.get("date")):
        return True
    if missing_text(record.get("title")):
        return True
    if record.get("duration") is None:
        return True
    if "description" not in record or record.get("description") is None:
        return True
    if missing_text(record.get("published_at")):
        return True
    if not isinstance(record.get("shorts"), bool):
        return True
    if "category" in record and missing_text(record.get("category")):
        return True
    return False


def apply_info(record: dict, info: dict, cache: dict[str, str]) -> None:
    video_id = str(record.get("video_id") or "")
    title = str(info.get("title") or "").strip()
    if missing_text(record.get("title")) and title:
        record["title"] = title
    date = parse_upload_date(info)
    if missing_date(record.get("date")) and date:
        record["date"] = date
    published = parse_published_at(info)
    if missing_text(record.get("published_at")) and published:
        record["published_at"] = published
    duration = info.get("duration")
    if record.get("duration") is None and isinstance(duration, (int, float)):
        record["duration"] = int(duration)
    description = info.get("description")
    if not isinstance(description, str):
        description = cache.get(video_id, "")
    if "description" not in record or record.get("description") is None:
        record["description"] = description
    cache[video_id] = record.get("description") or description or ""
    group = record.get("group") if isinstance(record.get("group"), str) else None
    if missing_text(record.get("member")) and not record.get("group_live"):
        members = merge_members(
            extract_members(str(record.get("title") or ""), group),
            extract_members(str(record.get("description") or ""), group),
        )
        filled = format_members(members)
        if filled:
            record["member"] = filled
    shorts_ids = load_shorts_ids()
    if shorts_ids:
        apply_shorts_flag(record, shorts_ids)
    elif not isinstance(record.get("shorts"), bool):
        record["shorts"] = detect_shorts(info, record)
    upgrade_video_thumbnail(record)


def apply_cached_description(record: dict, cache: dict[str, str]) -> None:
    video_id = str(record.get("video_id") or "")
    cached = cache.get(video_id)
    if ("description" not in record or record.get("description") is None) and isinstance(cached, str) and cached.strip():
        record["description"] = cached
    group = record.get("group") if isinstance(record.get("group"), str) else None
    if missing_text(record.get("member")) and not record.get("group_live"):
        members = merge_members(
            extract_members(str(record.get("title") or ""), group),
            extract_members(str(record.get("description") or cached or ""), group),
        )
        filled = format_members(members)
        if filled:
            record["member"] = filled
    shorts_ids = load_shorts_ids()
    if video_id and shorts_ids:
        apply_shorts_flag(record, shorts_ids)


def repair_notices(records: list[dict]) -> int:
    changed = 0
    for record in records:
        dirty = False
        if missing_date(record.get("date")) and isinstance(record.get("published_text"), str):
            dirty = True
        if missing_text(record.get("published_at")) and isinstance(record.get("date"), str) and record.get("date"):
            record["published_at"] = f"{record['date']}T00:00:00Z"
            dirty = True
        text = str(record.get("text") or record.get("title") or "")
        if missing_text(record.get("member")):
            members = extract_members(text, record.get("group") if isinstance(record.get("group"), str) else None)
            filled = format_members(members)
            if filled:
                record["member"] = filled
                dirty = True
        if dirty:
            changed += 1
    return changed


def persist(contents: list[dict], lives: list[dict], videos: list[dict], notices: list[dict], cache: dict[str, str]) -> None:
    save_records(CONTENTS_PATH, contents)
    save_records(YOUTUBE_LIVES_PATH, lives)
    save_records(VIDEOS_PATH, videos)
    save_records(NOTICES_PATH, notices)
    if POSTS_PATH.exists():
        save_records(POSTS_PATH, notices)
    save_description_cache(cache)
    rebuild_catalog()


def main() -> None:
    contents = load_records(CONTENTS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    videos = load_records(VIDEOS_PATH)
    notices = load_records(NOTICES_PATH)
    posts = load_records(POSTS_PATH)
    cache = load_description_cache()

    print("survey before")
    survey_file("contents.json", contents)
    survey_file("youtube_lives.json", lives)
    survey_file("videos.json", videos)
    survey_file("notices.json", notices, notices=True)
    if posts:
        survey_file("posts.json", posts, notices=True)

    archives = [("contents", contents), ("youtube_lives", lives), ("videos", videos)]
    upgraded = 0
    for _name, records in archives:
        for record in records:
            if upgrade_video_thumbnail(record):
                upgraded += 1
            apply_cached_description(record, cache)
    notice_changed = repair_notices(notices)
    persist(contents, lives, videos, notices, cache)
    print(f"thumbnails upgraded {upgraded}")
    print(f"notices repaired {notice_changed}")

    pending_ids: list[str] = []
    seen: set[str] = set()
    by_id: dict[str, list[dict]] = {}
    for _name, records in archives:
        for record in records:
            video_id = str(record.get("video_id") or "")
            if not video_id:
                continue
            by_id.setdefault(video_id, []).append(record)
            if video_id not in seen and needs_fetch(record):
                seen.add(video_id)
                pending_ids.append(video_id)
    print(f"metadata fetch {len(pending_ids)}")

    repaired = 0
    failed = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(fetch_video, video_id) for video_id in pending_ids]
        for future in as_completed(futures):
            video_id, info = future.result()
            if not info:
                failed += 1
                continue
            for record in by_id.get(video_id, []):
                apply_info(record, info, cache)
            repaired += 1
            if repaired % SAVE_EVERY == 0:
                persist(contents, lives, videos, notices, cache)
                print(f"saved {repaired}/{len(pending_ids)}")

    persist(contents, lives, videos, notices, cache)
    print(f"repaired {repaired}, failed {failed}")
    print("survey after")
    survey_file("contents.json", contents)
    survey_file("youtube_lives.json", lives)
    survey_file("videos.json", videos)
    survey_file("notices.json", notices, notices=True)


if __name__ == "__main__":
    main()

"""Full-archive integrity audit and automatic repair.

Checks members, thumbnails, dates, categories, tab types, duplicate IDs,
and source-to-catalog coverage. Repairs what can be fixed locally, recovers
the remaining broken YouTube records, reclassifies Contents buckets, and
rebuilds catalog.json.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

from classify_contents import BUCKETS, apply_bucket, classify_record
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from repair_metadata import player_info
from unified import maxres_thumbnail, rebuild_catalog

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
NOTICES_PATH = ROOT / "notices.json"
POSTS_PATH = ROOT / "posts.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "audit_report.json"

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
UNKNOWN_DATES = {"", "unknown", "none", "null", "날짜 없음", "unknown date"}
DUMMY_THUMB = re.compile(r"dummy|placeholder|gray|grey|noimage|default_thumbnail", re.IGNORECASE)
VALID_TYPES = {"contents", "shorts", "youtube_live", "berriz_live", "notice"}


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def missing_text(value: object) -> bool:
    if value is None:
        return True
    if not isinstance(value, str):
        return False
    return value.strip().lower() in UNKNOWN_DATES or not value.strip()


def iso_date(value: object) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if DATE_RE.match(text[:10]):
        return text[:10]
    digits = re.sub(r"\D", "", text)
    if len(digits) >= 8:
        return f"{digits[:4]}-{digits[4:6]}-{digits[6:8]}"
    return None


def standard_thumbnail(video_id: str) -> str:
    return maxres_thumbnail(video_id)


def thumb_broken(url: object) -> bool:
    if not isinstance(url, str) or not url.strip():
        return True
    text = url.strip()
    if DUMMY_THUMB.search(text):
        return True
    if text.lower() in {"none", "null"}:
        return True
    return False


def valid_members(value: object) -> list[str]:
    if not isinstance(value, str) or not value.strip():
        return []
    names: list[str] = []
    for part in re.split(r"[,/&·、|]+", value):
        name = part.strip()
        if name in MEMBER_GROUP and name not in names:
            names.append(name)
    return names


def repair_members(record: dict, stats: Counter) -> None:
    group = record.get("group") if isinstance(record.get("group"), str) else None
    title = str(record.get("title") or "")
    description = str(record.get("description") or record.get("text") or record.get("content") or "")
    detected = merge_members(extract_members(title, group), extract_members(description, group))
    current = valid_members(record.get("member"))
    if detected:
        next_value = format_members(detected)
        if current != detected:
            stats["members_corrected"] += 1
        record["member"] = next_value
        return
    if current:
        record["member"] = format_members(current)
        return
    if record.get("member"):
        stats["members_cleared_invalid"] += 1
        record["member"] = None


def repair_thumbnail(record: dict, stats: Counter, notice: bool = False) -> None:
    video_id = str(record.get("video_id") or "")
    key = "thumbnail_url"
    url = record.get(key) or record.get("thumbnail")
    if notice:
        if thumb_broken(url):
            stats["notice_thumb_missing"] += 1
        return
    if not video_id:
        return
    wanted = standard_thumbnail(video_id)
    if thumb_broken(url) or (isinstance(url, str) and "hqdefault" in url):
        stats["thumbnails_repaired"] += 1
        record[key] = wanted
        record["thumbnail"] = wanted
        return
    if isinstance(url, str) and url.strip() != wanted and "ytimg.com" in url:
        record[key] = wanted
        record["thumbnail"] = wanted
        stats["thumbnails_normalized"] += 1
        return
    if missing_text(record.get(key)):
        record[key] = wanted
        stats["thumbnails_repaired"] += 1


def repair_dates(record: dict, stats: Counter) -> None:
    date = iso_date(record.get("date"))
    published = record.get("published_at")
    published_date = iso_date(published)
    if date:
        if record.get("date") != date:
            stats["dates_normalized"] += 1
        record["date"] = date
    elif published_date:
        record["date"] = published_date
        stats["dates_recovered"] += 1
        date = published_date
    if missing_text(published) and date:
        record["published_at"] = date
        stats["published_filled"] += 1
    elif isinstance(published, str) and published_date and published[:10] != published_date:
        record["published_at"] = published_date
        stats["published_normalized"] += 1


def recover_video(record: dict, stats: Counter) -> None:
    video_id = str(record.get("video_id") or "")
    if not video_id:
        return
    needs = missing_text(record.get("title")) or missing_text(record.get("date")) or missing_text(record.get("published_at"))
    if not needs:
        return
    info = player_info(video_id)
    if not info:
        stats["recover_failed"] += 1
        return
    if missing_text(record.get("title")) and info.get("title"):
        record["title"] = str(info["title"]).strip()
        stats["titles_recovered"] += 1
    published = iso_date(info.get("published_at"))
    if published:
        if missing_text(record.get("date")):
            record["date"] = published
            stats["dates_recovered"] += 1
        if missing_text(record.get("published_at")):
            record["published_at"] = published
            stats["published_filled"] += 1
    if info.get("description") and missing_text(record.get("description")):
        record["description"] = info["description"]
    if record.get("duration") is None and isinstance(info.get("duration"), (int, float)):
        record["duration"] = int(info["duration"])
    stats["records_recovered"] += 1


def repair_video_records(records: list[dict], stats: Counter, contents: bool = False) -> list[dict]:
    seen: set[str] = set()
    kept: list[dict] = []
    for record in records:
        video_id = str(record.get("video_id") or "")
        if not video_id:
            stats["dropped_missing_id"] += 1
            continue
        recover_video(record, stats)
        repair_dates(record, stats)
        repair_thumbnail(record, stats)
        repair_members(record, stats)
        if contents:
            if missing_text(record.get("category")) or record.get("category") in {"Etc", "Official"}:
                from watch_youtube import infer_category

                group = record.get("group") if record.get("group") in {"IVE", "KiiiKiii"} else "IVE"
                record["category"] = infer_category(group, record.get("title") or "")
                stats["category_filled"] += 1
            apply_bucket(record)
            if record.get("bucket") not in BUCKETS:
                record["bucket"] = "Official"
                stats["bucket_filled"] += 1
        kept.append(record)
        seen.add(video_id)
    stats["unique_ids"] = len(seen)
    stats["rows"] = len(kept)
    return kept


def repair_notices(records: list[dict], stats: Counter) -> list[dict]:
    seen: set[str] = set()
    kept: list[dict] = []
    for record in records:
        post_id = str(record.get("post_id") or "")
        if not post_id:
            stats["dropped_missing_id"] += 1
            continue
        if post_id in seen:
            stats["duplicate_ids_removed"] += 1
            continue
        seen.add(post_id)
        repair_dates(record, stats)
        repair_thumbnail(record, stats, notice=True)
        if missing_text(record.get("title")):
            record["title"] = "Notice"
            stats["titles_recovered"] += 1
        kept.append(record)
    stats["unique_ids"] = len(seen)
    stats["rows"] = len(kept)
    return kept


def catalog_coverage(catalog: list[dict], contents: list[dict], lives: list[dict], videos: list[dict], notices: list[dict]) -> dict:
    catalog_ids = {item.get("id") for item in catalog}
    type_counts = Counter(item.get("type") for item in catalog)
    missing_type = [item.get("id") for item in catalog if item.get("type") not in VALID_TYPES]
    empty_category = [item.get("id") for item in catalog if missing_text(item.get("category"))]
    empty_bucket = [
        item.get("id")
        for item in catalog
        if item.get("type") in {"contents", "shorts"} and item.get("bucket") not in BUCKETS
    ]
    source_contents = {record["video_id"] for record in contents}
    source_lives = {record["video_id"] for record in lives}
    source_videos = {record["video_id"] for record in videos}
    source_notices = {record["post_id"] for record in notices}
    catalog_contents = {item.get("video_id") or item.get("id") for item in catalog if item.get("type") in {"contents", "shorts"}}
    catalog_lives = {item.get("video_id") or item.get("id") for item in catalog if item.get("type") == "youtube_live"}
    catalog_berriz = {item.get("video_id") or item.get("id") for item in catalog if item.get("type") == "berriz_live"}
    catalog_notices = {item.get("post_id") or item.get("id") for item in catalog if item.get("type") == "notice"}
    return {
        "catalog_count": len(catalog),
        "catalog_unique_ids": len(catalog_ids),
        "duplicate_catalog_ids": len(catalog) - len(catalog_ids),
        "types": dict(type_counts),
        "missing_type": missing_type,
        "empty_category": empty_category,
        "empty_bucket": empty_bucket,
        "contents_missing_from_catalog": sorted(source_contents - catalog_contents),
        "lives_missing_from_catalog": sorted(source_lives - catalog_lives),
        "berriz_missing_from_catalog": sorted(source_videos - catalog_berriz),
        "notices_missing_from_catalog": sorted(source_notices - catalog_notices),
        "posts_json_present": POSTS_PATH.exists(),
    }


def remaining_gaps(records: list[dict], notices: bool = False) -> dict:
    date_missing = []
    thumb_missing = []
    title_missing = []
    category_missing = []
    for record in records:
        item_id = record.get("post_id") if notices else record.get("video_id")
        if missing_text(record.get("date")):
            date_missing.append(item_id)
        url = record.get("thumbnail_url") or record.get("thumbnail")
        if thumb_broken(url):
            thumb_missing.append(item_id)
        if missing_text(record.get("title")):
            title_missing.append(item_id)
        if not notices and missing_text(record.get("category")) and "category" in record:
            category_missing.append(item_id)
    return {
        "date_missing": date_missing,
        "thumb_missing": thumb_missing,
        "title_missing": title_missing,
        "category_missing": category_missing,
    }


def main() -> None:
    report: dict = {"generated_at": datetime.now().isoformat(timespec="seconds"), "files": {}}

    contents = load_records(CONTENTS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    videos = load_records(VIDEOS_PATH)
    notices = load_records(NOTICES_PATH)
    posts = load_records(POSTS_PATH)

    contents_stats: Counter = Counter()
    lives_stats: Counter = Counter()
    videos_stats: Counter = Counter()
    notices_stats: Counter = Counter()

    contents = repair_video_records(contents, contents_stats, contents=True)
    lives = repair_video_records(lives, lives_stats)
    videos = repair_video_records(videos, videos_stats)
    notices = repair_notices(notices, notices_stats)
    if posts:
        posts = repair_notices(posts, Counter())
        save_records(POSTS_PATH, posts)

    save_records(CONTENTS_PATH, contents)
    save_records(YOUTUBE_LIVES_PATH, lives)
    save_records(VIDEOS_PATH, videos)
    save_records(NOTICES_PATH, notices)
    rebuild_catalog()

    catalog = load_records(CATALOG_PATH)
    unique_contents = []
    seen: set[str] = set()
    for record in contents:
        video_id = record["video_id"]
        if video_id in seen:
            continue
        seen.add(video_id)
        unique_contents.append(record)

    report["files"] = {
        "contents.json": {
            "stats": dict(contents_stats),
            "gaps": remaining_gaps(contents),
            "buckets": dict(Counter(classify_record(record) for record in unique_contents)),
        },
        "youtube_lives.json": {"stats": dict(lives_stats), "gaps": remaining_gaps(lives)},
        "videos.json": {"stats": dict(videos_stats), "gaps": remaining_gaps(videos)},
        "notices.json": {"stats": dict(notices_stats), "gaps": remaining_gaps(notices, notices=True)},
        "posts.json": {"present": POSTS_PATH.exists(), "rows": len(posts)},
        "catalog.json": catalog_coverage(catalog, contents, lives, videos, notices),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("=== archive audit ===")
    print(f"contents rows {len(contents)} unique {len(unique_contents)}")
    print("buckets", dict(Counter(record.get("bucket") for record in unique_contents)))
    print("contents stats", dict(contents_stats))
    print("lives stats", dict(lives_stats))
    print("berriz stats", dict(videos_stats))
    print("notice stats", dict(notices_stats))
    coverage = report["files"]["catalog.json"]
    print("catalog", coverage["catalog_count"], "types", coverage["types"])
    print("missing from catalog", {
        "contents": len(coverage["contents_missing_from_catalog"]),
        "lives": len(coverage["lives_missing_from_catalog"]),
        "berriz": len(coverage["berriz_missing_from_catalog"]),
        "notices": len(coverage["notices_missing_from_catalog"]),
    })
    print("remaining content gaps", {key: len(value) for key, value in report["files"]["contents.json"]["gaps"].items()})
    print(f"wrote {REPORT_PATH.name}")


if __name__ == "__main__":
    main()

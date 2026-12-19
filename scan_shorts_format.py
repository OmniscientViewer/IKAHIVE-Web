"""Reclassify Contents vs Shorts by YouTube upload format, not duration.

A video is a Short only when youtube.com/shorts/{id} stays on the Shorts
endpoint and the official Shorts artwork is vertical. Regular landscape
uploads stay in Contents even when they are under one minute.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from classify_contents import apply_bucket
from shorts_tabs import apply_shorts_flag, classify_shorts_bucket, probe_shorts_format
from unified import rebuild_catalog

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
CACHE_PATH = ROOT / ".shorts_format_cache.json"
REPORT_PATH = ROOT / "shorts_format_report.json"
WORKERS = 24


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_cache() -> dict[str, dict]:
    if not CACHE_PATH.exists():
        return {}
    try:
        parsed = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


def save_cache(cache: dict[str, dict]) -> None:
    CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def unique_ids(*lists: list[dict]) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for records in lists:
        for record in records:
            video_id = record.get("video_id") or record.get("id")
            if isinstance(video_id, str) and video_id and video_id not in seen and record.get("type") != "notice":
                seen.add(video_id)
                found.append(video_id)
    return found


def main() -> None:
    contents = load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    catalog = load_records(CATALOG_PATH)
    ids = unique_ids(contents, videos, lives, catalog)
    cache = load_cache()
    missing = [video_id for video_id in ids if video_id not in cache]
    print(f"scan ids {len(ids)} cached {len(ids) - len(missing)} fetch {len(missing)}")

    fetched = 0
    if missing:
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            futures = {pool.submit(probe_shorts_format, video_id): video_id for video_id in missing}
            for future in as_completed(futures):
                video_id = futures[future]
                cache[video_id] = future.result()
                fetched += 1
                if fetched % 100 == 0:
                    save_cache(cache)
                    print(f"probed {fetched}/{len(missing)}")
        save_cache(cache)

    moved_to_shorts = 0
    moved_to_contents = 0
    unchanged_shorts = 0
    unchanged_contents = 0
    for record in contents:
        video_id = str(record.get("video_id") or "")
        probe = cache.get(video_id) or probe_shorts_format(video_id)
        cache[video_id] = probe
        before = record.get("shorts") is True
        apply_shorts_flag(record, format_probe=probe)
        apply_bucket(record)
        after = record.get("shorts") is True
        if after and not before:
            moved_to_shorts += 1
        elif before and not after:
            moved_to_contents += 1
        elif after:
            unchanged_shorts += 1
        else:
            unchanged_contents += 1

    save_records(CONTENTS_PATH, contents)
    save_cache(cache)
    rebuild_catalog()

    shorts = [record for record in contents if record.get("shorts") is True]
    buckets = Counter(record.get("shorts_bucket") or classify_shorts_bucket(record) for record in shorts)
    leftover_contents_shorts = [
        record.get("video_id")
        for record in contents
        if record.get("shorts") is not True and (cache.get(str(record.get("video_id") or "")) or {}).get("shorts")
    ]
    leftover_shorts_regular = [
        record.get("video_id")
        for record in contents
        if record.get("shorts") is True and not (cache.get(str(record.get("video_id") or "")) or {}).get("shorts")
    ]
    report = {
        "scanned_ids": len(ids),
        "moved_to_shorts": moved_to_shorts,
        "moved_to_contents": moved_to_contents,
        "shorts_total": len(shorts),
        "contents_total": sum(1 for record in contents if record.get("shorts") is not True),
        "unchanged_shorts": unchanged_shorts,
        "unchanged_contents": unchanged_contents,
        "shorts_buckets": dict(buckets),
        "contents_still_shorts_format": len(leftover_contents_shorts),
        "shorts_still_regular_format": len(leftover_shorts_regular),
        "probe_shorts": sum(1 for video_id in ids if (cache.get(video_id) or {}).get("shorts")),
        "probe_regular": sum(1 for video_id in ids if not (cache.get(video_id) or {}).get("shorts")),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("=== shorts format report ===")
    for key, value in report.items():
        print(f"{key}: {value}")
    if leftover_contents_shorts or leftover_shorts_regular:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
    _ = sys.argv

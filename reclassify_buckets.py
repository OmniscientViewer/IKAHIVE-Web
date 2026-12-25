"""Rewrite every contents/shorts row with the five representative categories."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from pathlib import Path

from classify_contents import BUCKETS, HIDDEN_BUCKETS, apply_bucket, classify_record
from unified import rebuild_catalog

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
CATALOG_PATH = ROOT / "catalog.json"
NOTICES_PATH = ROOT / "notices.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"


def load_json(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def unique_by_id(records: list[dict]) -> list[dict]:
    seen: set[str] = set()
    unique: list[dict] = []
    for record in records:
        video_id = record.get("video_id") or record.get("id")
        if not isinstance(video_id, str) or video_id in seen:
            continue
        seen.add(video_id)
        unique.append(record)
    return unique


def main() -> None:
    contents = load_json(CONTENTS_PATH)
    previous_unique = {
        (record.get("video_id") or ""): record.get("bucket")
        for record in unique_by_id(contents)
    }
    moves: dict[tuple[str, str], int] = Counter()
    samples: dict[tuple[str, str], list[str]] = defaultdict(list)
    changed_rows = 0

    for record in contents:
        before = record.get("bucket")
        after = apply_bucket(record)
        if before != after:
            changed_rows += 1

    CONTENTS_PATH.write_text(
        json.dumps(contents, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    unique_contents = unique_by_id(contents)
    for record in unique_contents:
        video_id = record.get("video_id") or ""
        before = previous_unique.get(video_id) or "(none)"
        after = record.get("bucket") or classify_record(record)
        if before != after:
            key = (str(before), str(after))
            moves[key] += 1
            if len(samples[key]) < 8:
                samples[key].append(f"{video_id} | {record.get('title')}")

    rebuild_catalog()
    catalog = load_json(CATALOG_PATH)
    notices = load_json(NOTICES_PATH)
    lives = load_json(VIDEOS_PATH)
    youtube_lives = load_json(YOUTUBE_LIVES_PATH)

    catalog_contents = [item for item in catalog if item.get("type") in {"contents", "shorts"}]
    leftover = [
        item.get("id")
        for item in catalog_contents
        if item.get("bucket") not in BUCKETS + HIDDEN_BUCKETS
    ]
    mismatched = []
    catalog_by_id = {item.get("video_id") or item.get("id"): item for item in catalog_contents}
    for record in unique_contents:
        item = catalog_by_id.get(record.get("video_id"))
        if item and item.get("bucket") != record.get("bucket"):
            mismatched.append(record.get("video_id"))

    print("=== Contents category audit ===")
    print(f"contents rows: {len(contents)}")
    print(f"unique contents/shorts: {len(unique_contents)}")
    print(f"catalog items: {len(catalog)}")
    print(f"notices: {len(notices)}")
    print(f"youtube lives: {len(youtube_lives)}")
    print(f"berriz lives: {len(lives)}")
    print(f"changed contents rows: {changed_rows}")
    print(f"unique items moved: {sum(moves.values())}")
    print("final unique counts:")
    counts = Counter(record.get("bucket") for record in unique_contents)
    for bucket in BUCKETS + HIDDEN_BUCKETS:
        print(f"  {bucket}: {counts.get(bucket, 0)}")
    print("moves:")
    if not moves:
        print("  (none)")
    for (before, after), count in sorted(moves.items(), key=lambda item: (-item[1], item[0])):
        print(f"  {before} -> {after}: {count}")
        for sample in samples[(before, after)]:
            print(f"    {sample}")
    print(f"catalog leftover invalid buckets: {len(leftover)}")
    print(f"catalog/contents bucket mismatches: {len(mismatched)}")
    cover_titles = [record.get("title") for record in unique_contents if record.get("bucket") == "Cover"]
    print(f"cover unique titles: {len(cover_titles)}")
    for title in cover_titles[:40]:
        print(f"  COVER | {title}")


if __name__ == "__main__":
    main()

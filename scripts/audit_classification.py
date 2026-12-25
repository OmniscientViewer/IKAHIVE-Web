"""Recompute every representative category and report what moved, for a human.

Writes ``data/classification-audit.json``: per-category before/after counts,
why each move happened, and the rows still awaiting a decision (``Review``).
Nothing is deleted: video ids, dates, durations, descriptions, hashtags,
playlists and keywords stay exactly as they were.
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from classify_contents import BUCKETS, HIDDEN_BUCKETS, REVIEW, classify_record

ROOT = Path(__file__).resolve().parent.parent
CONTENTS_PATH = ROOT / "contents.json"
CATALOG_PATH = ROOT / "catalog.json"
AUDIT_PATH = ROOT / "data" / "classification-audit.json"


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


def main() -> int:
    contents = load_json(CONTENTS_PATH)
    catalog = load_json(CATALOG_PATH)
    unique = unique_by_id(contents)

    before_counts: Counter[str] = Counter()
    after_counts: Counter[str] = Counter()
    moves: Counter[tuple[str, str]] = Counter()
    samples: dict[tuple[str, str], list[dict]] = defaultdict(list)
    review_rows: list[dict] = []
    changed = 0

    for record in unique:
        before = str(record.get("bucket") or "(none)")
        after = classify_record(record)
        before_counts[before] += 1
        after_counts[after] += 1
        if before != after:
            changed += 1
            key = (before, after)
            moves[key] += 1
            if len(samples[key]) < 6:
                samples[key].append(
                    {
                        "id": record.get("video_id") or record.get("id"),
                        "title": (record.get("title") or "")[:90],
                        "channel": record.get("channel"),
                        "category": record.get("category"),
                    }
                )
        if after == REVIEW:
            review_rows.append(
                {
                    "id": record.get("video_id") or record.get("id"),
                    "title": (record.get("title") or "")[:120],
                    "channel": record.get("channel"),
                    "category": record.get("category"),
                    "group": record.get("group"),
                    "previous": before,
                }
            )

    catalog_types = Counter(item.get("type") for item in catalog)
    report = {
        "categories": list(BUCKETS),
        "hidden": list(HIDDEN_BUCKETS),
        "uniqueVideos": len(unique),
        "changed": changed,
        "before": dict(sorted(before_counts.items(), key=lambda kv: -kv[1])),
        "after": dict(sorted(after_counts.items(), key=lambda kv: -kv[1])),
        "moves": [
            {"from": before, "to": after, "count": count, "samples": samples[(before, after)]}
            for (before, after), count in sorted(moves.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "review": sorted(review_rows, key=lambda row: str(row.get("channel"))),
        "catalogRows": len(catalog),
        "catalogTypes": dict(catalog_types),
    }
    AUDIT_PATH.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"unique videos: {len(unique)}  changed: {changed}  review: {len(review_rows)}")
    print("before:", dict(before_counts.most_common()))
    print("after :", dict(after_counts.most_common()))
    for (before, after), count in sorted(moves.items(), key=lambda kv: (-kv[1], kv[0])):
        print(f"  {before} -> {after}: {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

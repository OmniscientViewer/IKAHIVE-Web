"""Find re-uploads that carry a different video id, without deleting anything.

Two rows can describe the same stage: a broadcaster re-uploads it, or a channel
posts the same cut twice. The id differs, so the id check cannot see it and the
(channel, date, title) fingerprint only catches the same-day case.

This report groups rows by channel + normalized title + duration, and separately
by normalized title + duration alone, so a human can confirm. Rows that match
strictly get ``duplicate_of`` pointing at the older id; nothing is removed, and
``--apply`` only ever writes that one field.

    python3 scripts/duplicate_report.py --report
    python3 scripts/duplicate_report.py --apply
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

REPORT_PATH = ROOT / "data" / "duplicate-report.json"
PATHS = [ROOT / "contents.json", ROOT / "videos.json", ROOT / "youtube_lives.json"]
NOISE = re.compile(r"[\s\-_·•|｜:：,.\"'’“”()\[\]{}<>!?~]+")


def normalize_title(value: object) -> str:
    text = str(value or "").lower()
    text = re.sub(r"#\S+", " ", text)
    return NOISE.sub("", text)


def channel_key(record: dict) -> str:
    for key in ("channel", "channel_name", "category", "group"):
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip().lower()
    return ""


def collect(records: list[dict]) -> tuple[dict, dict]:
    strict: dict[tuple, list[dict]] = defaultdict(list)
    loose: dict[tuple, list[dict]] = defaultdict(list)
    for record in records:
        title = normalize_title(record.get("title"))
        duration = record.get("duration")
        if not title or not isinstance(duration, int) or duration <= 0:
            continue
        strict[(channel_key(record), title, duration)].append(record)
        loose[(title, duration)].append(record)
    return (
        {key: rows for key, rows in strict.items() if len(rows) > 1},
        {key: rows for key, rows in loose.items() if len(rows) > 1},
    )


def older_first(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: (str(r.get("date") or ""), str(r.get("video_id") or "")))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args(argv)

    all_records: list[dict] = []
    for path in PATHS:
        if path.exists():
            all_records.extend(json.loads(path.read_text(encoding="utf-8")))
    strict, loose = collect(all_records)

    groups = []
    annotated = 0
    for (channel, title, duration), rows in sorted(strict.items(), key=lambda kv: -len(kv[1])):
        ordered = older_first(rows)
        canonical = ordered[0].get("video_id")
        groups.append({
            "channel": channel,
            "title": ordered[0].get("title"),
            "duration": duration,
            "ids": [row.get("video_id") for row in ordered],
            "dates": [row.get("date") for row in ordered],
            "canonical": canonical,
        })
        for row in ordered[1:]:
            if row.get("duplicate_of") != canonical:
                row["duplicate_of"] = canonical
                annotated += 1

    loose_groups = [
        {"title": rows[0].get("title"), "duration": duration,
         "ids": [row.get("video_id") for row in rows],
         "channels": [row.get("channel") for row in rows]}
        for (title, duration), rows in sorted(loose.items(), key=lambda kv: -len(kv[1]))
    ]
    payload = {
        "strict_groups": groups,
        "strict_group_count": len(groups),
        "loose_group_count": len(loose_groups),
        "loose_groups": loose_groups[:50],
        "annotated": annotated,
        "deleted": 0,
    }
    if args.apply:
        REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        REPORT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        for path in PATHS:
            if not path.exists():
                continue
            records = json.loads(path.read_text(encoding="utf-8"))
            changed = False
            by_id = {row.get("video_id"): row for row in all_records}
            for record in records:
                source = by_id.get(record.get("video_id"))
                if source and source.get("duplicate_of") and record.get("duplicate_of") != source["duplicate_of"]:
                    record["duplicate_of"] = source["duplicate_of"]
                    changed = True
            if changed:
                path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in payload.items() if key not in {"strict_groups", "loose_groups"}},
                     ensure_ascii=False))
    for group in groups[:5]:
        print("  ", group["ids"], group["title"][:50] if group["title"] else "", group["duration"], group["dates"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

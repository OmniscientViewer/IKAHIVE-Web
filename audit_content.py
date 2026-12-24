#!/usr/bin/env python3
"""Audit the canonical dataset against the permanent content rules.

Produces data/content-audit.json and a human summary. Read-only: it never edits
video titles, ids, dates or durations.

    python3 audit_content.py
"""
from __future__ import annotations

import json
import pathlib
from collections import Counter

import berriz_policy
import youtube_duration

ROOT = pathlib.Path(".")
DATASETS = ("videos.json", "youtube_lives.json", "contents.json")
ROSTER = {
    "가을", "안유진", "장원영", "레이", "리즈", "이서",
    "이솔", "지유", "수이", "하음", "키야",
}


def load(name: str):
    path = ROOT / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def main() -> int:
    records: list[dict] = []
    per_file: dict[str, int] = {}
    for name in DATASETS:
        data = load(name)
        per_file[name] = len(data)
        records.extend(data)

    ids = Counter(record.get("video_id") for record in records)
    duplicates = {video_id: count for video_id, count in ids.items() if video_id and count > 1}
    duplicate_within_file = {}
    for name in DATASETS:
        local = Counter(record.get("video_id") for record in load(name))
        clashes = {vid: count for vid, count in local.items() if vid and count > 1}
        if clashes:
            duplicate_within_file[name] = clashes

    missing_duration = [r for r in records if r.get("duration") is None]
    bad_duration = [r for r in records if r.get("duration") is not None
                    and (not isinstance(r["duration"], int) or r["duration"] < 0)]
    states = Counter(r.get("duration_state") or ("verified" if r.get("duration") is not None else "unknown")
                     for r in records)
    unknown_members = sorted({
        member.strip()
        for r in records
        for member in str(r.get("member") or "").split(",")
        if member.strip() and member.strip() not in ROSTER
    })
    no_group = sum(1 for r in records if not r.get("group") and not r.get("group_live"))
    missing_thumbnail = sum(1 for r in records if not (r.get("thumbnail_url") or r.get("thumbnail")))
    description_states = Counter(r.get("description_state") or "unverified" for r in records)
    missing_description = sum(1 for r in records if not str(r.get("description") or "").strip()
                              and r.get("description_state") != "empty")
    suspicious_two_second = [
        r for r in records if r.get("duration") is not None and 0 < r["duration"] <= 3
    ]
    registry = berriz_policy.load_registry(ROOT)
    flagged = berriz_policy.ambiguous(load("youtube_lives.json") + load("videos.json"), registry)

    report = {
        "records": len(records),
        "per_file": per_file,
        "duplicate_ids_across_files": len(duplicates),
        "duplicate_ids_within_file": duplicate_within_file,
        "missing_duration": len(missing_duration),
        "invalid_duration": len(bad_duration),
        "duration_states": dict(states),
        "without_duration_source": sum(1 for r in records if r.get("duration") is not None
                                       and not r.get("duration_source")),
        "unknown_members": unknown_members,
        "records_without_group": no_group,
        "records_without_thumbnail": missing_thumbnail,
        "description_states": dict(description_states),
        "missing_description": missing_description,
        "two_second_or_shorter": [
            {"video_id": r.get("video_id"), "title": r.get("title"), "duration": r.get("duration")}
            for r in suspicious_two_second
        ],
        "berriz_ambiguous": flagged,
        "berriz_awaiting_final_video": [
            session.get("id") for session in registry.get("sessions") or []
            if not session.get("final_video_id")
        ],
        "validation_problems": youtube_duration.validate(records),
    }
    pathlib.Path("data/content-audit.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key != "berriz_ambiguous"},
                     ensure_ascii=False, indent=2)[:2500])
    print(f"berriz ambiguous groups: {len(flagged)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

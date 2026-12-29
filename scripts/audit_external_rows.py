"""Find archive rows whose publisher uploads one clip per artist.

A distributor, a press outlet or an event organiser lists the whole line-up in
every description, so a row from one of them can pass the identity gate on the
description alone and still be somebody else's performance. The collectors now
require title evidence for those roles; this audit finds the rows that arrived
before that rule and removes them, keeping a record of what was dropped.

    python3 scripts/audit_external_rows.py            # report only
    python3 scripts/audit_external_rows.py --apply    # drop the rows, rebuild catalog
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import identity  # noqa: E402
from unified import rebuild_catalog  # noqa: E402

SOURCES = ((ROOT / "contents.json", "contents"), (ROOT / "videos.json", "videos"),
           (ROOT / "youtube_lives.json", "youtube_lives"))
REPORT_PATH = ROOT / "data" / "external-row-audit.json"


def find_off_topic(records: list[dict]) -> list[dict]:
    """Rows from a one-clip-per-artist publisher whose title is not ours."""
    flagged = []
    for record in records:
        channel_id = str(record.get("channel_id") or "").strip()
        if not channel_registry.title_evidence_required(channel_id):
            continue
        title = str(record.get("title") or "")
        group = str(record.get("group") or "").split(",")[0].strip() or None
        if identity.subject_evidence(title, str(record.get("description") or ""), group):
            continue
        flagged.append(
            {
                "video_id": record.get("video_id"),
                "channel": record.get("channel"),
                "channel_id": channel_id,
                "role": channel_registry.role_of(channel_id),
                "date": record.get("date"),
                "title": title[:160],
            }
        )
    return flagged


def previous_dropped() -> list[dict]:
    """Rows an earlier run removed, so a clean re-run keeps the record."""
    try:
        payload = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    rows = payload.get("dropped") if isinstance(payload, dict) else None
    return [row for row in (rows or []) if isinstance(row, dict) and row.get("video_id")]


def run(apply: bool) -> dict:
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    history = {str(row["video_id"]): row for row in previous_dropped()}
    report: dict = {
        "generated_at": stamp,
        "title_evidence_roles": sorted(channel_registry.TITLE_EVIDENCE_ROLES),
        "sources": {},
        "off_topic_now": 0,
        "dropped": [],
    }
    flagged_now = 0
    for path, kind in SOURCES:
        if not path.exists():
            continue
        records = json.loads(path.read_text(encoding="utf-8"))
        flagged = find_off_topic(records)
        report["sources"][kind] = {"rows": len(records), "off_topic": len(flagged)}
        flagged_now += len(flagged)
        if not flagged:
            continue
        for row in flagged:
            history[str(row["video_id"])] = {**row, "source": kind, "dropped_at": stamp}
        if apply:
            drop = {row["video_id"] for row in flagged}
            kept = [record for record in records if record.get("video_id") not in drop]
            path.write_text(json.dumps(kept, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report["off_topic_now"] = flagged_now
    report["dropped"] = sorted(history.values(), key=lambda row: str(row["video_id"]))
    report["applied"] = bool(apply and report["off_topic_now"])
    if apply and report["off_topic_now"]:
        rebuild_catalog()
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    report = run(args.apply)
    for row in report["dropped"]:
        if row.get("dropped_at") == report["generated_at"]:
            print(f"{row['source']} {row['video_id']} {row['role']} {row['channel']} :: {row['title'][:70]}")
    print(json.dumps({"sources": report["sources"], "off_topic_now": report["off_topic_now"],
                      "dropped_total": len(report["dropped"]), "applied": report["applied"]},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

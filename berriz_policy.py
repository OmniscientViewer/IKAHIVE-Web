#!/usr/bin/env python3
"""Berriz merged-broadcast policy (permanent operating rule).

A Berriz session that was interrupted and restarted several times becomes one
archive upload. For a confirmed session:

  * representative title = the owner-confirmed title, else the earliest source title;
  * representative date = the earliest source start;
  * video id = the final uploaded video;
  * duration = the real duration of that final upload (never the 0:02 placeholder
    or the sum of the segments).

Automation never merges broadcasts on its own: same member + same date is only a
hint, so ambiguous groups are written to data/berriz-review.json for the admin.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import watch_youtube
import youtube_duration
from member_detect import MEMBER_GROUP

parse_berriz_title = watch_youtube.parse_berriz_title

REGISTRY = pathlib.Path("data/berriz-sessions.json")
REVIEW = pathlib.Path("data/berriz-review.json")


def load_registry(root: pathlib.Path) -> dict:
    path = root / REGISTRY
    if not path.exists():
        return {"version": 1, "sessions": []}
    return json.loads(path.read_text(encoding="utf-8"))


def resolved_group(session: dict) -> tuple[str | None, bool]:
    """Verified identity wins: 이브 in a title is Christmas Eve, not the group IVE."""
    member = str(session.get("member") or "").replace(" ", "")
    roster_group = MEMBER_GROUP.get(member)
    declared = session.get("group")
    if roster_group:
        return roster_group, declared not in {None, roster_group}
    return declared, False


def earliest_source(session: dict) -> dict | None:
    sources = [source for source in session.get("sources") or [] if source.get("started_at")]
    if not sources:
        return None
    return min(sources, key=lambda source: source["started_at"])


def representative(session: dict) -> dict:
    """Title and date the archive must show for a confirmed session."""
    source = earliest_source(session)
    title = session.get("representative_title")
    if not title and source:
        title = source.get("title")
    date = session.get("date") or (source or {}).get("started_at")
    return {"title": title, "date": date, "video_id": session.get("final_video_id")}


def matches(record: dict, session: dict) -> bool:
    """A record belongs to a session only through its id, or date+member evidence."""
    final_id = session.get("final_video_id")
    if final_id:
        return record.get("video_id") == final_id
    members = {str(session.get("member") or "").replace(" ", "")}
    record_members = {name.strip() for name in str(record.get("member") or "").split(",") if name.strip()}
    same_member = bool(members & record_members)
    return record.get("date") == session.get("date") and same_member


def apply(records: list[dict], registry: dict) -> tuple[list[dict], dict]:
    """Apply confirmed sessions. Returns (changed_ids, report)."""
    changed: list[str] = []
    report = {"applied": [], "awaiting_video": [], "missing": [], "untouched": 0}
    for session in registry.get("sessions") or []:
        info = representative(session)
        group, group_conflict = resolved_group(session)
        targets = [record for record in records if matches(record, session)]
        if not session.get("final_video_id"):
            report["awaiting_video"].append({"session": session.get("id"), "candidates": len(targets)})
            for record in targets:
                record["berriz_session"] = session.get("id")
                record["needs_review"] = True
            continue
        if not targets:
            report.setdefault("missing", []).append(session.get("id"))
            continue
        for record in targets:
            record["berriz_session"] = session.get("id")
            if group:
                record["group"] = group
            record["needs_review"] = group_conflict
            if group_conflict:
                record["review_reason"] = "declared group disagrees with the member roster; the roster wins"
            else:
                record.pop("review_reason", None)
            if info["title"]:
                record["title"] = info["title"]
            if info["date"]:
                record["date"] = info["date"]
            record["title_source"] = session.get("title_source", "owner")
            if session.get("sources"):
                record["source_broadcasts"] = [
                    {"title": source.get("title"), "started_at": source.get("started_at")}
                    for source in session["sources"]
                ]
            changed.append(record.get("video_id"))
        report["applied"].append(session.get("id"))
    report["untouched"] = len(records) - len(changed)
    return changed, report


def ambiguous(records: list[dict], registry: dict) -> list[dict]:
    """Same member + same date with more than one record and no confirmed session."""
    confirmed = {
        (session.get("date"), str(session.get("member") or ""))
        for session in registry.get("sessions") or []
        if session.get("final_video_id")
    }
    groups: dict[tuple[str, str], list[dict]] = {}
    for record in records:
        if record.get("date") is None:
            continue
        members = str(record.get("member") or "").split(",")
        for member in (member.strip() for member in members if member.strip()):
            groups.setdefault((record["date"], member), []).append(record)
    flagged = []
    for (date, member), items in sorted(groups.items()):
        if len({record.get("video_id") for record in items}) < 2:
            continue
        if (date, member) in confirmed:
            continue
        flagged.append({
            "date": date,
            "member": member,
            "video_ids": sorted({record.get("video_id") for record in items}),
            "titles": [record.get("title") for record in items],
            "reason": "same member and date without a confirmed merged session; automation must not merge",
        })
    return flagged


def write_review(root: pathlib.Path, flagged: list[dict]) -> None:
    path = root / REVIEW
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"version": 1, "generated_by": "berriz_policy.py", "cases": flagged},
                               ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def publish(root: pathlib.Path) -> dict:
    """Apply confirmed sessions to the live datasets and record the review queue."""
    registry = load_registry(root)
    report: dict = {"applied": [], "datasets": {}}
    for name in ("youtube_lives.json", "videos.json", "contents.json"):
        path = root / name
        if not path.exists():
            continue
        records = json.loads(path.read_text(encoding="utf-8"))
        changed, session_report = apply(records, registry)
        report["applied"].extend(session_report["applied"])
        report["datasets"][name] = {"changed": len(changed), "awaiting": session_report["awaiting_video"],
                                    "missing": session_report["missing"]}
        if changed and not youtube_duration.validate(records):
            youtube_duration.save_atomic(path, records)
    flagged = ambiguous(
        json.loads((root / "youtube_lives.json").read_text(encoding="utf-8"))
        + json.loads((root / "videos.json").read_text(encoding="utf-8")),
        registry,
    )
    write_review(root, flagged)
    report["review_cases"] = len(flagged)
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Apply confirmed merged Berriz sessions")
    parser.add_argument("--root", type=pathlib.Path, default=pathlib.Path("."))
    parser.add_argument("--apply", action="store_true", help="write the datasets")
    args = parser.parse_args(argv)
    if not args.apply:
        print(json.dumps({"dry_run": True, "sessions": load_registry(args.root).get("sessions")},
                         ensure_ascii=False, indent=2))
        return 0
    print(json.dumps(publish(args.root), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Apply the group, member and relevance corrections the final audit found.

Every change is derived from evidence already in the row (title, hashtags,
description, verified member tags) or from ``data/relevance-review.json``, where
16 rows that the automatic rules could not resolve were read by hand. Nothing is
deleted: unproven rows move to ``data/quarantine.json``.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import identity  # noqa: E402
import member_detect  # noqa: E402
import quarantine  # noqa: E402
import relevance  # noqa: E402

FILES = ("contents.json", "videos.json", "youtube_lives.json")
REVIEW = ROOT / "data" / "relevance-review.json"
ORDER = (identity.IVE, identity.KIIIKIII)


def load_rows() -> dict[str, list[dict]]:
    return {name: json.loads((ROOT / name).read_text(encoding="utf-8")) for name in FILES if (ROOT / name).exists()}


def review() -> dict[str, dict]:
    try:
        return json.loads(REVIEW.read_text(encoding="utf-8")).get("items") or {}
    except (OSError, ValueError):
        return {}


def canonical(groups) -> str:
    if isinstance(groups, str):
        groups = [group.strip() for group in groups.split(",") if group.strip()]
    wanted = [group for group in ORDER if group in set(groups)]
    return ", ".join(wanted)


def decide_groups(row: dict) -> tuple[str, str]:
    """(group, reason) the row itself proves. A show's proof never picks a group:
    two episodes of one programme can star different groups."""
    named = relevance.named_groups(row)
    if named:
        return canonical(named), "title or hashtag names the group"
    verdict = relevance.evidence(row)
    if verdict.groups:
        # A cast list or a description can only confirm a group, never retire one,
        # so a joint stage keeps both entries it was published with.
        stored = [group.strip() for group in str(row.get("group") or "").split(",") if group.strip()]
        return canonical(stored + list(verdict.groups)), verdict.reason
    return canonical(row.get("group") or ""), "kept the stored group"


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)

    data = load_rows()
    rows = [row for name in data for row in data[name]]
    series = relevance.series_evidence(rows)
    reviewed = review()
    reviewed_groups: dict[str, str] = {}

    report = {"held": [], "group_changed": [], "members_cleared": [], "members_added": [], "duplicates": []}
    seen: dict[str, str] = {}
    for name in data:
        for row in data[name]:
            vid = row.get("video_id")
            if vid in seen:
                report["duplicates"].append({"video_id": vid, "files": [seen[vid], name]})
            seen[vid] = name

    for name in data:
        keep: list[dict] = []
        for row in data[name]:
            vid = row["video_id"]
            verdict = relevance.check(row, series)
            override = reviewed.get(vid) or {}
            if override.get("decision") == "keep":
                pinned = canonical(override.get("groups") or [])
                verdict = relevance.Verdict(True, relevance.WEAK, tuple(override.get("groups") or ()),
                                            f"manual review: {override.get('reason', '')}")
                if pinned:
                    reviewed_groups[vid] = pinned
            elif override.get("decision") == "hold":
                verdict = relevance.Verdict(False, relevance.NONE, (), override.get("reason", "manual review"))
            if not verdict.relevant:
                reason = override.get("reason") or verdict.reason
                report["held"].append({"video_id": vid, "channel": row.get("channel"), "reason": reason})
                quarantine.hold_video(vid, reason, channel_id=row.get("channel_id", ""),
                                      channel=row.get("channel", ""), source=name,
                                      title=row.get("title", ""), row=row)
                continue

            wanted, because = decide_groups(row)
            if reviewed_groups.get(vid) and not str(row.get("title") or "").strip() == "":
                wanted, because = reviewed_groups[vid], "manual review"
            if wanted and canonical(row.get("group") or "") != wanted:
                report["group_changed"].append({"video_id": vid, "from": row.get("group"), "to": wanted,
                                                "because": because or verdict.reason})
                row["group"] = wanted

            members = [m.strip() for m in str(row.get("member") or "").split(",") if m.strip()]
            if not members:
                # Only a verified identity verdict may add a cast list; a group
                # video is not evidence that every member appears in it.
                tags = " ".join(str(tag) for tag in row.get("description_hashtags") or [] if isinstance(tag, str))
                proven = identity.verify(str(row.get("title") or ""), str(row.get("description") or ""), "",
                                         hashtags=tags)
                if proven.status == identity.VERIFIED and proven.members:
                    members = list(proven.members)
                    report["members_added"].append({"video_id": vid, "members": members})
                    row["member"] = ", ".join(members)
            groups_now = {g.strip() for g in str(row.get("group") or "").split(",") if g.strip()}
            stray = [m for m in members if identity.MEMBER_GROUP.get(m) not in groups_now]
            if stray:
                report["members_cleared"].append({"video_id": vid, "members": stray, "group": row.get("group")})
                members = [m for m in members if m not in stray]
                row["member"] = ", ".join(members) or None
            keep.append(row)
        data[name] = keep

    if args.apply:
        for name, rows_out in data.items():
            (ROOT / name).write_text(json.dumps(rows_out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for key, value in report.items():
        print(f"{key}: {len(value)}")
        for item in value[:20]:
            print("   ", json.dumps(item, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

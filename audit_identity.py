"""Audit every archived row against the identity rule.

The collector gate protects new uploads; this walks what is already stored, so a
row that entered before the rule existed can be found and removed with a reason
attached. Nothing is deleted: an excluded row is written to
``data/identity-excluded.json`` with its id, reason, and the signals that
produced the decision, and a held row goes to ``data/identity-review.json``.

    python3 audit_identity.py                 # report only
    python3 audit_identity.py --apply         # exclude rejected rows, rebuild
    python3 audit_identity.py --apply --show AFGnfHSdi_I
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import identity
from classify_contents import BROADCASTER_CHANNEL, is_variety, program_label
from collect_external import load_records
from unified import rebuild_catalog

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
AUDIT_PATH = ROOT / "data" / "identity-audit.json"
EXCLUDED_PATH = ROOT / "data" / "identity-excluded.json"
REVIEW_PATH = ROOT / "data" / "identity-review.json"

# Variety programmes: their broadcaster clip is entertainment, not a series the
# agency made and not a stage.
VARIETY_CHANNEL = re.compile(
    r"아는형님|knowingbros|놀라운 토요일|amazing saturday|놀면 뭐하니|channel 십오야|채널십오야|"
    r"tvN Joy|tvN D ENT|디글|diggle|KBS Entertain|JTBC Entertainment|런닝맨|running man|"
    r"집대성|살롱드립|할명수|TEO 테오|유 퀴즈|스브스|지구오락실|놀토|샾잉|성시경|요정재형|채널S",
    re.IGNORECASE,
)

# Series names the agency produces. On a broadcaster's channel they are not the
# category of the upload; the programme or the channel is.
AGENCY_SERIES = frozenset(
    {"IVE SPECIAL CLIP", "IVE STAGE", "IVE'S WEEK", "IVE ON", "IVE OFF", "IVE LOG", "KK PRESENT",
     "Kiiiword", "KK'stage", "MUSIC VIDEO", "MV"}
)

SOURCES = (
    ("contents", CONTENTS_PATH),
    ("berriz", VIDEOS_PATH),
    ("youtube_live", YOUTUBE_LIVES_PATH),
)

EXCLUSION_NOTE = (
    "IVE·KiiiKiii 관련 근거가 확인되지 않아 공개 목록에서 제외. "
    "영상 ID와 판정 근거는 data/identity-excluded.json 에 보존."
)
REVIEW_NOTE = "판단이 확정되지 않아 공개 목록에서 보류. 확인 후 audit_identity.py --restore 로 복원한다."


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def present(record: dict) -> bool:
    """Public rows carry a length and a date; notices are out of scope."""
    return bool(record.get("video_id")) and record.get("type") != "notice"


def trusted_group(record: dict, kind: str) -> str | None:
    """Group context the source itself guarantees, if any.

    Only two cases qualify, and both are checked here rather than trusted from a
    stored field: an IZ*ONE upload naming one of the two IVE members, and a
    Berriz row (the sheet is IVE/KiiiKiii only). Everything else has to prove
    itself from the title, description, hashtags, or channel.
    """
    title = str(record.get("title") or "")
    description = str(record.get("description") or record.get("content") or "")
    if identity.izone_evidence(f"{title} {description} {record.get('channel') or ''}"):
        mentions = identity.member_mentions(f"{title}\n{description}")
        if any(mention.member in identity.DISTINCT_MEMBERS for mention in mentions):
            return identity.IVE
    if kind == "berriz":
        group = str(record.get("group") or "")
        if group in (identity.IVE, identity.KIIIKIII):
            return group
    return None


def audit_row(record: dict, kind: str) -> identity.Verdict:
    """Verified, or held, or excluded — with the reason kept for the report.

    A row is only *excluded* when the metadata shows the identification was
    wrong: a name that is really part of another word or person (이서진, 레이저),
    or an upload that names a different artist and nothing about either group.
    Everything else that cannot be proven is *held*: hidden from the lists, kept
    with its reason, and restorable.
    """
    verdict = identity.verify_record(record, trusted_group=trusted_group(record, kind))
    if verdict.ok:
        return verdict
    if verdict.status == identity.PENDING:
        # A lone short name (레이, 리즈, 이서, 키야) is a lead, not an
        # identification: the same spelling belongs to other people and other
        # words, and the metadata never names the group. The row is held with
        # its reason so a person can confirm it instead of it being published on
        # a guess.
        return verdict
    title = str(record.get("title") or "")
    description = str(record.get("description") or record.get("content") or "")
    if verdict.signals.get("blocked_readings"):
        return verdict
    other = identity.other_artist(f"{title}\n{description}")
    if other:
        return identity.Verdict(
            identity.REJECTED,
            None,
            (),
            (f"다른 아티스트 언급({other}), 그룹 근거 없음",),
            verdict.signals,
        )
    return identity.Verdict(identity.PENDING, None, verdict.members, ("판단 근거 부족",), verdict.signals)


def recategorize(record: dict) -> dict:
    """Give a broadcaster clip its programme's name and bucket.

    A broadcaster upload is a piece of that programme, so it is Variety (or the
    stage/cover rules when they match) — never an agency series and never
    "Original contents".
    """
    channel = str(record.get("channel") or "")
    category = str(record.get("category") or "")
    if not BROADCASTER_CHANNEL.search(channel):
        return record
    title = str(record.get("title") or "")
    description = str(record.get("description") or record.get("content") or "")
    if not (VARIETY_CHANNEL.search(channel) or is_variety(title, description)):
        # A performance, stage or behind clip from a broadcaster is not a variety
        # row; the bucket it has stays, and the report counts it separately.
        return record
    fixed = dict(record)
    changed = False
    if record.get("bucket") == "Original contents":
        # Only the one bucket that is definitionally wrong on a broadcaster.
        fixed["bucket"] = "Variety"
        changed = True
    if category in AGENCY_SERIES and fixed.get("bucket") == "Variety":
        fixed["category"] = program_label(
            str(record.get("title") or ""), str(record.get("description") or record.get("content") or ""), channel
        )
        changed = True
    if not changed:
        return record
    return fixed


def correct_members(record: dict, verdict: identity.Verdict) -> dict:
    """Replace an unsupported roster tag with the members the metadata names.

    A row tagged with all six members because a previous pass read the category
    as proof is corrected to the one name its title carries. Archive tags are
    otherwise owned by ``crosscheck``, which keeps them inside the row's own
    roster.
    """
    named = list(verdict.members)
    stored = member_of(record)
    if not named or not stored or len(stored) <= len(named):
        return record
    if not set(named) <= set(stored):
        return record
    fixed = dict(record)
    fixed["member"] = identity.format_members(named)
    fixed["group"] = identity.MEMBER_GROUP[named[0]]
    return fixed


def member_of(record: dict) -> list[str]:
    members = record.get("members")
    if isinstance(members, list) and members:
        return [str(item) for item in members]
    raw = str(record.get("member") or "")
    return [part.strip() for part in raw.replace("/", ",").split(",") if part.strip()]


def build_report(dry_run: bool = True, show: str | None = None) -> dict:
    summary = Counter()
    per_group: Counter = Counter()
    per_member_status: dict[str, Counter] = defaultdict(Counter)
    rejected: list[dict] = []
    pending: list[dict] = []
    rows: list[dict] = []
    kept: dict[str, list[dict]] = {}
    excluded: list[dict] = []

    for kind, path in SOURCES:
        records = [record for record in load_records(path) if present(record)]
        kept[kind] = []
        for record in records:
            verdict = audit_row(record, kind)
            summary[f"{kind}_{verdict.status.lower()}"] += 1
            summary[verdict.status.lower()] += 1
            stored_group = str(record.get("group") or "") or "-"
            per_group[stored_group] += 1
            for name in member_of(record):
                per_member_status[name][verdict.status] += 1
            rows.append(
                {
                    "video_id": record.get("video_id"),
                    "source": kind,
                    "status": verdict.status,
                    "stored_group": record.get("group"),
                    "stored_member": record.get("member"),
                    "verified_group": verdict.group,
                    "verified_member": verdict.member,
                    "reasons": list(verdict.reasons),
                    "channel": record.get("channel"),
                    "date": record.get("date"),
                    "title": record.get("title"),
                }
            )
            if verdict.status == identity.VERIFIED:
                summary["verified_by_name" if verdict.signals.get("weak") else "verified_strong"] += 1
                corrected = correct_members(record, verdict)
                if corrected is not record:
                    summary["member_fix"] += 1
                record = corrected
                recategorized = recategorize(record)
                if recategorized is not record:
                    summary["category_fix"] += 1
                record = recategorized
                kept[kind].append(record)
                continue
            entry = {
                "video_id": record.get("video_id"),
                "source": kind,
                "status": verdict.status,
                "reason": ", ".join(verdict.reasons),
                "stored_group": record.get("group"),
                "stored_member": record.get("member"),
                "channel": record.get("channel"),
                "date": record.get("date"),
                "title": record.get("title"),
                "signals": verdict.signals,
            }
            entry["decided_at"] = iso_now()
            entry["note"] = EXCLUSION_NOTE if verdict.status == identity.REJECTED else REVIEW_NOTE
            entry["record"] = record
            if verdict.status == identity.REJECTED:
                rejected.append(entry)
                excluded.append(entry)
            else:
                pending.append(entry)

    report = {
        "generated_at": iso_now(),
        "totals": {
            "scanned": sum(per_group.values()),
            "verified": summary["verified"],
            "verified_strong": summary["verified_strong"],
            "verified_by_name": summary["verified_by_name"],
            "member_tags_corrected": summary["member_fix"],
            "categories_corrected": summary["category_fix"],
            "pending": summary["pending"],
            "rejected": summary["rejected"],
        },
        "by_source": {
            kind: {
                "verified": summary[f"{kind}_verified"],
                "pending": summary[f"{kind}_pending"],
                "rejected": summary[f"{kind}_rejected"],
            }
            for kind, _path in SOURCES
        },
        "by_group": dict(per_group),
        "by_member": {name: dict(counter) for name, counter in sorted(per_member_status.items())},
        "rejected": rejected,
        "pending": pending,
        "rows": rows,
    }

    if show:
        for row in rows:
            if row["video_id"] == show:
                print(json.dumps(row, ensure_ascii=False, indent=2))

    if not dry_run:
        write_outputs(report, kept, excluded)

    return report


def previous_items(path: Path) -> list[dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    items = payload.get("items") if isinstance(payload, dict) else payload
    return [item for item in (items or []) if isinstance(item, dict) and item.get("video_id")]


def merge_trail(path: Path, fresh: list[dict], note: str, drop: set[str] | None = None) -> list[dict]:
    """Merge the audit trail, optionally dropping ids that are now published."""
    merged = {str(item["video_id"]): item for item in previous_items(path)}
    for video_id in drop or ():
        merged.pop(str(video_id), None)
    for item in fresh:
        merged[str(item["video_id"])] = item
    items = sorted(merged.values(), key=lambda item: str(item.get("video_id")))
    path.write_text(
        json.dumps({"updated_at": iso_now(), "count": len(items), "note": note, "items": items},
                   ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return items


def write_outputs(report: dict, kept: dict[str, list[dict]], excluded: list[dict]) -> None:
    AUDIT_PATH.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_PATH.write_text(
        json.dumps({key: value for key, value in report.items() if key != "rows"}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    merge_trail(EXCLUDED_PATH, excluded, EXCLUSION_NOTE)
    published = {str(record.get("video_id")) for records in kept.values() for record in records
                 if record.get("video_id")}
    # The review file is the live hold queue, so a verified row must not remain
    # in it. Rejections keep their history in identity-excluded.json.
    merge_trail(REVIEW_PATH, report["pending"], REVIEW_NOTE, drop=published)
    for kind, path in SOURCES:
        records = kept[kind]
        original = load_records(path)
        # Notices and rows without an id are outside the audit and stay as they are.
        untouched = [record for record in original if not present(record)]
        path.write_text(json.dumps(records + untouched, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rebuild_catalog()


def restore(video_ids: list[str], note: str = "manual") -> int:
    """Put held or excluded rows back, with the reason a person gave.

    A restored row carries ``identity_verified_by``, which ``verify_record``
    treats as verified. That is the only way past the gate, and it is per id and
    written down, so a restored row never hides a rule that stopped working.
    """
    restored = 0
    records = load_records(CONTENTS_PATH)
    known = {str(record.get("video_id")) for record in records}
    snapshot: dict[str, dict] = {}
    for path in (EXCLUDED_PATH, REVIEW_PATH):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for item in payload.get("items") or []:
            video_id = str(item.get("video_id") or "")
            body = item.get("record") if isinstance(item.get("record"), dict) else item
            if video_id and isinstance(body, dict) and body.get("title"):
                snapshot.setdefault(video_id, dict(body))
    for video_id in video_ids:
        record = snapshot.get(video_id)
        if not record or video_id in known:
            continue
        record["identity_verified_by"] = note
        records.insert(0, record)
        known.add(video_id)
        restored += 1
    if restored:
        CONTENTS_PATH.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        for path in (EXCLUDED_PATH, REVIEW_PATH):
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            items = [item for item in payload.get("items") or [] if item.get("video_id") not in set(video_ids)]
            payload["items"] = items
            payload["count"] = len(items)
            path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        rebuild_catalog()
    return restored


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write the exclusions and rebuild the catalog")
    parser.add_argument("--show", help="print the decision for one video id")
    parser.add_argument("--json", action="store_true", help="print the summary as JSON")
    parser.add_argument("--restore", nargs="+", help="put held or excluded ids back (a person confirmed them)")
    parser.add_argument("--note", default="manual", help="who confirmed a restored id, for the audit trail")
    args = parser.parse_args(argv)

    if args.restore:
        print(f"restored {restore(args.restore, args.note)}")
        return 0

    report = build_report(dry_run=not args.apply, show=args.show)
    if args.json:
        print(json.dumps({k: report[k] for k in ("totals", "by_source", "by_group")}, ensure_ascii=False, indent=2))
        return 0
    print(f"scanned {report['totals']['scanned']}")
    totals = report["totals"]
    print(f"verified {totals['verified']} (evidence {totals['verified_strong']}, "
          f"name only {totals['verified_by_name']}) pending {totals['pending']} "
          f"rejected {totals['rejected']} member tags corrected {totals['member_tags_corrected']} "
          f"categories corrected {totals['categories_corrected']}")
    for kind, counts in report["by_source"].items():
        print(f"  {kind}: verified {counts['verified']} pending {counts['pending']} rejected {counts['rejected']}")
    for entry in report["rejected"][:20]:
        print(f"  reject {entry['video_id']} {entry['stored_group']}/{entry['stored_member']} "
              f"{entry['channel']} :: {entry['title'][:60]} :: {entry['reason']}")
    for entry in report["pending"][:20]:
        print(f"  hold   {entry['video_id']} {entry['stored_group']}/{entry['stored_member']} "
              f"{entry['channel']} :: {entry['title'][:60]} :: {entry['reason']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

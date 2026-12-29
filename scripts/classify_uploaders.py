"""Re-file the archive by the publisher YouTube reports for each video.

``data/uploader-map.json`` holds the uploader of every archived video. This walks
the three source files and does four things:

* every row gets the verified ``channel_id`` and ``channel`` it was published
  under, plus ``source_kind`` (``official`` or ``external``);
* a row published by a broadcaster, show, magazine, brand or distributor keeps its
  place but takes that publisher as its ``category``, so no shelf calls it official;
* a row from a fan edit, an impostor, another artist, or a channel nobody has
  reviewed is moved to ``data/quarantine.json`` with the reason and the full row,
  and leaves the public files;
* the run prints what it moved, so the numbers can be checked before committing.

    python scripts/classify_uploaders.py            # dry run, prints the plan
    python scripts/classify_uploaders.py --apply    # writes the files
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import channel_registry as registry  # noqa: E402

SOURCES = ("contents.json", "videos.json", "youtube_lives.json")
MAP_PATH = ROOT / "data" / "uploader-map.json"
QUARANTINE_PATH = ROOT / "data" / "quarantine.json"


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


SHORTS_LABELS = {"Official / Challenge", "Stage", "Variety", "Behind / Teaser"}


def normalize_shorts_bucket(row: dict, kind: str) -> str | None:
    """Give every short one of the four labels the clients know.

    ``Original Contents`` and ``MV`` are content buckets, not shorts tabs, so a
    client that looks the label up finds nothing and shows its default. The
    default was ``Official / Challenge``, which put an outside clip under an
    official tab. Fold them into the tab the publisher earns instead.
    """
    if not row.get("shorts"):
        return None
    current = str(row.get("shorts_bucket") or "").strip()
    if current in SHORTS_LABELS:
        return None
    row["shorts_bucket"] = "Official / Challenge" if kind == registry.OFFICIAL else "Variety"
    return row["shorts_bucket"]


def quarantined_ids(path: Path = QUARANTINE_PATH) -> set[str]:
    if not path.exists():
        return set()
    payload = load(path)
    items = payload.get("items") if isinstance(payload, dict) else None
    return {str(item.get("video_id")) for item in items or [] if isinstance(item, dict)}


def retain_quarantine(items: list[dict], published: set[str], held: list[dict]) -> list[dict]:
    """Drop rows that are published or held again, then append the fresh holds."""
    held_ids = {h["video_id"] for h in held}
    kept = [item for item in items
            if str(item.get("video_id")) not in published and str(item.get("video_id")) not in held_ids]
    return kept + list(held)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--map", default=str(MAP_PATH))
    args = parser.parse_args(argv)

    uploaders = load(Path(args.map)).get("videos") or {}
    print(f"uploader map: {len(uploaders)} videos, generated {load(Path(args.map)).get('generated_at')}")
    print("registry:", registry.registry_size())

    already = quarantined_ids()
    held: list[dict] = []
    report = Counter()
    changed_category = Counter()
    kept_rows: dict[str, list[dict]] = {}
    official_by_group: Counter = Counter()

    for name in SOURCES:
        rows = load(ROOT / name)
        kept: list[dict] = []
        for row in rows:
            video_id = str(row.get("video_id") or "")
            entry = uploaders.get(video_id) or {}
            channel_id = str(entry.get("channel_id") or row.get("channel_id") or "").strip()
            channel = str(entry.get("channel") or row.get("channel") or "").strip()
            kind = registry.classify(channel_id)

            if kind == registry.QUARANTINE:
                report[f"{name}:quarantined"] += 1
                held.append({
                    "video_id": video_id,
                    "reason": registry.quarantine_reason(channel_id),
                    "channel_id": channel_id,
                    "channel": channel,
                    "source": name,
                    "title": row.get("title") or "",
                    "held_at": iso_now(),
                    "row": row,
                })
                continue

            row["channel_id"] = channel_id
            if channel:
                row["channel"] = channel
            row["source_kind"] = kind
            bucket = normalize_shorts_bucket(row, kind)
            if bucket:
                report[f"{name}:shorts_bucket"] += 1
            if kind == registry.EXTERNAL:
                # A broadcaster's clip is not the group's work. The publisher is the
                # honest category, and the bucket that decides the menu is untouched.
                if row.get("category") != channel:
                    changed_category[f"{row.get('category')} -> {channel}"] += 1
                    row["category"] = channel
                report[f"{name}:external"] += 1
            else:
                report[f"{name}:official"] += 1
                official_by_group[str(row.get("group") or "")] += 1
            kept.append(row)
        kept_rows[name] = kept
        report[f"{name}:rows"] = len(kept) + report[f"{name}:quarantined"]

    print("\nplan")
    for key in sorted(report):
        print(f"  {key:28s} {report[key]}")
    print(f"  quarantined now              {len(held)}")
    print(f"  already quarantined          {len([h for h in held if h['video_id'] in already])}")
    print("\nofficial rows by stored group")
    for group, total in official_by_group.most_common():
        print(f"  {total:6d}  {group}")
    print("\ncategory rewrites (top 12)")
    for change, total in changed_category.most_common(12):
        print(f"  {total:5d}  {change}")
    print(f"  ... {len(changed_category)} distinct rewrites, {sum(changed_category.values())} rows")

    if not args.apply:
        print("\ndry run; pass --apply to write")
        return 0

    for name, rows in kept_rows.items():
        save(ROOT / name, rows)

    published = {str(row.get("video_id")) for rows in kept_rows.values() for row in rows if row.get("video_id")}
    payload = load(QUARANTINE_PATH) if QUARANTINE_PATH.exists() else {"items": []}
    stale = {str(item.get("video_id")) for item in payload.get("items") or []} & published
    if held or stale:
        items = retain_quarantine(payload.get("items") or [], published, held)
        payload = {
            "updated_at": iso_now(),
            "count": len(items),
            "note": "업로더를 확인할 수 없거나 등록되지 않은 채널의 영상입니다. 검토 후 채널을 registry에 추가하면 복구할 수 있습니다.",
            "items": items,
        }
        save(QUARANTINE_PATH, payload)
        print(f"quarantine: {payload['count']} items")

    print("wrote", ", ".join(SOURCES))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

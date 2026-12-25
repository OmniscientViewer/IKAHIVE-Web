"""Hold candidates that could not be verified, then verify them through the API.

A candidate lands here when discovery found a real IVE / KiiiKiii upload but the
record could not be built: the watch page was blocked (``Sign in to confirm
you're not a bot``), the date was missing, or the details call ran out of
budget. Nothing is thrown away. ``--drain`` spends ``videos.list`` units (1 unit
per 50 ids) to finish the record, and anything still unverifiable stays in the
queue with an attempt counter so a later run can retry it.

    python3 pending_verification.py --status
    python3 pending_verification.py --enqueue-json scan.json
    python3 pending_verification.py --drain --budget 100
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from api_records import PERMANENT_REJECTIONS, build_api_record, rejection_reason
from collect_external import fill_thumbnail, known_ids, load_records, title_fingerprint
from shorts_tabs import apply_shorts_flag, load_shorts_ids
from unified import rebuild_catalog

ROOT = Path(__file__).resolve().parent
QUEUE_PATH = ROOT / "data" / "pending-verification.json"
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
MAX_ATTEMPTS = 6
BATCH = 50


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_payload() -> dict:
    try:
        parsed = json.loads(QUEUE_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if isinstance(parsed, list):
        return {"items": parsed}
    return parsed if isinstance(parsed, dict) else {}


def load_queue() -> list[dict]:
    items = load_payload().get("items")
    return [item for item in (items or []) if isinstance(item, dict) and item.get("video_id")]


def save_queue(items: list[dict], **meta) -> None:
    items = sorted(items, key=lambda item: (item.get("first_seen") or "", item["video_id"]))
    payload = {**load_payload(), **meta, "updated_at": iso_now(), "count": len(items), "items": items}
    QUEUE_PATH.parent.mkdir(parents=True, exist_ok=True)
    QUEUE_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def drain_due(min_interval_minutes: int) -> bool:
    """True when the queue may be drained now. Keeps the 5-minute job cheap."""
    if not min_interval_minutes:
        return True
    stamp = load_payload().get("last_drain_at")
    if not stamp:
        return True
    try:
        last = datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return True
    return (datetime.now(timezone.utc) - last).total_seconds() >= min_interval_minutes * 60


def enqueue(entries, source: str, reason: str = "") -> int:
    """Add or refresh candidates. An existing id keeps its first_seen."""
    queue = {item["video_id"]: item for item in load_queue()}
    added = 0
    for entry in entries or []:
        video_id = str((entry or {}).get("video_id") or "").strip()
        if not video_id:
            continue
        if video_id in queue:
            queue[video_id]["last_seen"] = iso_now()
            if reason:
                queue[video_id]["reason"] = reason
            continue
        queue[video_id] = {
            "video_id": video_id,
            "title": str(entry.get("title") or ""),
            "channel": str(entry.get("channel") or ""),
            "description": str(entry.get("description") or ""),
            "first_seen": iso_now(),
            "last_seen": iso_now(),
            "attempts": 0,
            "state": "pending",
            "source": source,
            "reason": reason,
        }
        added += 1
    save_queue(list(queue.values()))
    return added


def prune(known_ids) -> int:
    """Drop ids that reached the archive by another path. Nothing else is lost."""
    known = {str(video_id) for video_id in known_ids}
    queue = load_queue()
    remaining = [item for item in queue if item["video_id"] not in known]
    removed = len(queue) - len(remaining)
    if removed:
        save_queue(remaining)
    return removed


def drain(client, budget: int = 100, contents=None, dry_run: bool = False,
          min_interval_minutes: int = 0) -> dict:
    """Verify queued ids through ``videos.list`` and archive what passes."""
    queue = load_queue()
    stats = {"queued": len(queue), "checked": 0, "added": 0, "kept": 0, "skipped_known": 0,
             "rejected": 0, "settled": 0}
    if not queue:
        return stats
    if not drain_due(min_interval_minutes):
        stats["skipped"] = "interval"
        return stats
    contents = contents if contents is not None else load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    known = known_ids(contents, videos, lives)
    prints = {
        print_key
        for record in [*contents, *videos, *lives]
        if (print_key := title_fingerprint(record))
    }
    shorts_ids = load_shorts_ids()
    # A row that used up its attempts is settled: checking it again would spend
    # a unit every hour forever for an answer that will not change.
    open_items = [item for item in queue if (item.get("state") or "pending") == "pending"]
    # Never-checked ids go first. Sorting by the stored order alone let the same
    # hundred rows that kept failing be re-read every hour while the tail of the
    # queue was never asked about at all.
    open_items.sort(key=lambda item: (int(item.get("attempts") or 0),
                                      str(item.get("checked_at") or ""),
                                      str(item.get("first_seen") or ""),
                                      item["video_id"]))
    stats["settled"] = len(queue) - len(open_items)
    limit = max(0, min(budget, len(open_items) * 1 + 1))  # 1 unit per 50 ids
    checked_ids: list[str] = []
    records: list[dict] = []
    ids = [item["video_id"] for item in open_items]
    remaining: list[dict] = [item for item in queue if item["video_id"] not in set(ids)]
    units = 0
    for start in range(0, len(ids), BATCH):
        if units >= limit:
            remaining.extend(open_items[start:])
            break
        batch = ids[start : start + BATCH]
        try:
            details = client.video_details(batch)
        except Exception as error:  # noqa: BLE001 - keep the queue intact on failure
            print(f"pending drain stopped: {error}", file=sys.stderr)
            remaining.extend(open_items[start:])
            break
        units += 1
        for item in open_items[start : start + BATCH]:
            checked_ids.append(item["video_id"])
            item["attempts"] = int(item.get("attempts") or 0) + 1
            item["checked_at"] = iso_now()
            detail = details.get(item["video_id"])
            record = build_api_record(detail) if detail else None
            if not record:
                reason = "no-details" if not detail else (rejection_reason(detail) or "filtered")
                item["reason"] = reason
                if reason in PERMANENT_REJECTIONS:
                    # The API will answer the same way forever; settling now is
                    # what stops an unverifiable id from spending units weekly.
                    item["state"] = "rejected"
                    stats["rejected"] = stats.get("rejected", 0) + 1
                    remaining.append(item)
                elif item["attempts"] < MAX_ATTEMPTS:
                    remaining.append(item)
                else:
                    item["state"] = "unverifiable"
                    remaining.append(item)
                continue
            fingerprint = title_fingerprint(record)
            if record["video_id"] in known or (fingerprint and fingerprint in prints):
                stats["skipped_known"] += 1
                continue
            apply_shorts_flag(record, shorts_ids)
            fill_thumbnail(record)
            records.append(record)
            known.add(record["video_id"])
            if fingerprint:
                prints.add(fingerprint)
    stats["checked"] = len(checked_ids)
    stats["added"] = len(records)
    stats["kept"] = len(remaining)
    if dry_run:
        return stats
    if records:
        contents = records + contents
        CONTENTS_PATH.write_text(json.dumps(contents, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        rebuild_catalog()
    save_queue(remaining, last_drain_at=iso_now())
    return stats


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--prune", action="store_true", help="drop ids already in the archive")
    parser.add_argument("--drain", action="store_true")
    parser.add_argument("--enqueue-json", help="JSON array of {video_id,title,channel} to queue")
    parser.add_argument("--source", default="manual")
    parser.add_argument("--reason", default="")
    parser.add_argument("--budget", type=int, default=100)
    parser.add_argument("--min-interval", type=int, default=0,
                        help="skip when the queue was drained within N minutes")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    if args.enqueue_json:
        payload = json.loads(Path(args.enqueue_json).read_text(encoding="utf-8"))
        entries = payload.get("items") if isinstance(payload, dict) else payload
        print(f"enqueued {enqueue(entries, args.source, args.reason)}")
        return 0
    if args.drain:
        import youtube_api

        key = youtube_api.api_key()
        if not key:
            print("YOUTUBE_API_KEY is not set; the queue stays as it is", file=sys.stderr)
            return 0
        client = youtube_api.Client(key, budget=max(1, args.budget))
        stats = drain(client, budget=args.budget, dry_run=args.dry_run,
                      min_interval_minutes=args.min_interval)
        print(json.dumps(stats, ensure_ascii=False))
        return 0
    if args.prune:
        records = load_records(CONTENTS_PATH)
        print(json.dumps({"pruned": prune([record.get("video_id") for record in records])}, ensure_ascii=False))
        return 0
    queue = load_queue()
    states = {}
    for item in queue:
        states[item.get("state") or "pending"] = states.get(item.get("state") or "pending", 0) + 1
    print(json.dumps({"queued": len(queue), "states": states, "updated_at": iso_now()}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

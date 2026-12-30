"""Recover the 2026-12-30 audit candidates through the existing API pipeline.

The audit enumerated every registered channel and listed the videos that are
admissible under this archive's own rules but missing from it. This script feeds
those ids through ``Collector``, so each one is judged by the same record builder
as the daily sweep (``api_records.build_api_record``: publishable channel, fan
lane, identity evidence, date, duration). Nothing is admitted on the strength of
the audit alone.

One run spends one unit per fifty ids. Every id YouTube answered is checkpointed,
so a later run continues where this one stopped instead of re-reading the archive.

    python scripts/recover_audit_candidates.py --lane official --limit 500 --dry-run
    python scripts/recover_audit_candidates.py --lane all --limit 1500 --apply
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api_collect import Collector  # noqa: E402
from api_records import rejection_reason  # noqa: E402
from youtube_api import Client, api_key  # noqa: E402

CANDIDATES = ROOT / "data" / "audit" / "audit-candidates-2026-12-30.json"
STATE = ROOT / "data" / "audit" / "recovery-state.json"
QUARANTINE = ROOT / "data" / "quarantine.json"
PENDING = ROOT / "data" / "identity-review.json"


class TrackingClient:
    """Remember which ids YouTube answered so the checkpoint stays exact."""

    def __init__(self, inner: Client):
        self.inner = inner
        self.items: dict[str, dict] = {}

    def video_details(self, video_ids):
        found = self.inner.video_details(video_ids)
        self.items.update(found)
        return found

    def __getattr__(self, name):
        return getattr(self.inner, name)


def stored_ids(path: Path) -> set[str]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return set()
    rows = payload if isinstance(payload, list) else (payload.get("items") or [])
    return {str(row.get("video_id")) for row in rows if isinstance(row, dict) and row.get("video_id")}


def load_state() -> dict:
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lane", choices=("official", "fan", "all"), default="official")
    parser.add_argument("--limit", type=int, default=500, help="ids verified in this run")
    parser.add_argument("--budget", type=int, default=400, help="Data API units for this run")
    parser.add_argument("--apply", action="store_true", help="write the archive; without it nothing changes")
    args = parser.parse_args(argv)

    lanes = ("official", "fan") if args.lane == "all" else (args.lane,)
    candidates = json.loads(CANDIDATES.read_text(encoding="utf-8"))
    state = load_state()
    done = set(state.get("done") or [])
    lane_ids = {lane: [vid for vid in candidates.get(lane) or [] if vid not in done] for lane in lanes}
    queued = sum(len(v) for v in lane_ids.values())
    todo = [vid for lane in lanes for vid in lane_ids[lane]][: max(0, args.limit)]

    key = api_key()
    if not key:
        print(json.dumps({"error": "YOUTUBE_API_KEY is not set; archive untouched"}, ensure_ascii=False))
        return 1
    if not todo:
        print(json.dumps({"queued": 0, "done": len(done), "message": "every candidate is already verified"},
                         ensure_ascii=False))
        return 0

    held_before = stored_ids(QUARANTINE)
    pending_before = stored_ids(PENDING)
    client = TrackingClient(Client(key, budget=max(1, args.budget)))
    collector = Collector(client, dry_run=not args.apply)
    for video_id in todo:
        collector.add_candidate({"video_id": video_id})
    added = collector.publish()

    added_ids = {record["video_id"] for record in collector.added}
    reasons: Counter = Counter()
    for video_id, item in client.items.items():
        if video_id in added_ids:
            continue
        reasons[rejection_reason(item) or "duplicate-title"] += 1
    answered = set(client.items)
    unavailable = [vid for vid in todo if vid not in answered]
    reasons["unavailable"] += len(unavailable)

    stopped = client.inner.remaining <= 0
    settled = answered if stopped else set(todo)
    if args.apply and settled:
        state["done"] = sorted(done | settled)
        state["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        state["last_run"] = {"lane": args.lane, "requested": len(todo), "added": added,
                             "reasons": dict(reasons), "units": client.inner.used}
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(json.dumps({
        "lane": args.lane,
        "apply": args.apply,
        "candidates": {lane: len(candidates.get(lane) or []) for lane in lanes},
        "queued_before_run": queued,
        "already_settled": len(done),
        "requested": len(todo),
        "answered": len(answered),
        "added": added,
        "reasons": dict(reasons),
        "held_new": len(stored_ids(QUARANTINE) - held_before),
        "pending_review_new": len(stored_ids(PENDING) - pending_before),
        "units_used": client.inner.used,
        "units_left": client.inner.remaining,
        "settled": len(settled),
        "remaining_candidates": queued - len(settled),
    }, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())

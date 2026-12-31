"""Read every fan crew's feed so a new upload waits for verification, not a turn.

The paid fan lane reads two crews per run, so a crew that posts a fancam waits
days before anyone looks. Feeds are public and cost no API unit: this sweep
reads all of them, keeps the ids the archive has never seen, and queues them for
``pending_verification.py --drain``. Verification, the fan policy and the
permanent ban on fan lives all still run there.

    python3 scripts/fan_feed_sweep.py --dry-run
    python3 scripts/fan_feed_sweep.py --limit 400
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import fan_lane  # noqa: E402
import pending_verification  # noqa: E402
from collect_external import known_ids, load_records  # noqa: E402
from watch_youtube import fetch_feed  # noqa: E402

CONTENTS = ROOT / "contents.json"
VIDEOS = ROOT / "videos.json"
LIVES = ROOT / "youtube_lives.json"
WORKERS = 8
BUDGET_SECONDS = 120


def feed_channel(channel_id: str) -> tuple[str, list[dict] | None]:
    try:
        _, entries = fetch_feed({"channel_id": channel_id, "handle": channel_id})
    except Exception:  # noqa: BLE001 - a feed outage is data, not a crash
        return channel_id, None
    return channel_id, entries


def sweep(limit: int = 600, workers: int = WORKERS, dry_run: bool = False,
          roster: dict[str, str] | None = None, reader=feed_channel,
          blocked: set[str] | None = None, budget_seconds: float = 100) -> dict:
    started = time.monotonic()
    roster = channel_registry.FAN_CHANNELS if roster is None else roster
    known = known_ids(load_records(CONTENTS), load_records(VIDEOS), load_records(LIVES))
    blocked = fan_lane.blocked_ids() if blocked is None else set(blocked)
    channel_ids = list(roster)
    failed: list[str] = []
    candidates: list[dict] = []
    seen: set[str] = set(known) | set(blocked)
    skipped = 0
    for start in range(0, len(channel_ids), workers):
        if time.monotonic() - started > budget_seconds:
            skipped = len(channel_ids) - start
            break
        chunk = channel_ids[start:start + workers]
        with ThreadPoolExecutor(max_workers=len(chunk)) as executor:
            batch = list(executor.map(reader, chunk))
        for channel_id, entries in batch:
            if entries is None:
                failed.append(channel_id)
                continue
            for entry in entries:
                video_id = str(entry.get("video_id") or "").strip()
                if not video_id or video_id in seen:
                    continue
                seen.add(video_id)
                candidates.append({
                    "video_id": video_id,
                    "title": entry.get("title") or "",
                    "channel_id": channel_id,
                    "channel": roster.get(channel_id, ""),
                    "published_at": entry.get("published") or "",
                })
    queued = candidates[:limit]
    report = {
        "channels": len(channel_ids),
        "failed": len(failed),
        "discovered": len(candidates),
        "queued": 0 if dry_run else pending_verification.enqueue(queued, "fan-rss"),
        "truncated": len(candidates) - len(queued),
        "skipped": skipped,
        "elapsed": round(time.monotonic() - started, 1),
    }
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=600)
    parser.add_argument("--workers", type=int, default=WORKERS)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    print(json.dumps(sweep(limit=args.limit, workers=args.workers, dry_run=args.dry_run),
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

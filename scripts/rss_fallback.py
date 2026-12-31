"""Check the channels whose RSS feed failed through the Data API instead.

YouTube answers the channel feeds with 503 for most runner addresses, so the
RSS check cannot see those channels at all. This reads the list that
``watch_youtube.py`` wrote, checks the missing channels' uploads playlists
(one unit per channel), and records exactly which channels it covered.

    python3 scripts/rss_fallback.py --apply            # hourly, 22 units
    python3 scripts/rss_fallback.py --status           # what the last run saw

Exit codes: 0 when nothing was missing or every missing channel was covered,
1 when a channel stayed unmeasured (budget stop, API error, no key).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api_collect import (  # noqa: E402
    CURSOR_PATH,
    Client,
    Collector,
    api_key,
    load_json,
    save_json,
)

FAILURES_PATH = ROOT / "data" / "rss-failures.json"


def parse_stamp(value) -> datetime | None:
    try:
        return datetime.strptime(str(value), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def due(
    state: dict,
    min_interval: int,
    now: datetime | None = None,
    last_stamp=None,
) -> tuple[bool, str]:
    """Whether the fallback should run, and why not when it should not.

    ``last_stamp`` comes from the committed cursor, so the hourly gate survives
    the end of a run; the failures file itself is rewritten every tick.
    """
    channels = state.get("channels") or []
    if not channels:
        return False, "rss-ok"
    current = now or datetime.now(timezone.utc)
    stamps = [stamp for stamp in (parse_stamp((state.get("fallback") or {}).get("at")), parse_stamp(last_stamp)) if stamp]
    if stamps and current - max(stamps) < timedelta(minutes=min_interval):
        return False, "interval"
    return True, "due"


def handles_of(state: dict) -> list[str]:
    seen: list[str] = []
    for item in state.get("channels") or []:
        handle = (item or {}).get("handle")
        if handle and handle not in seen:
            seen.append(handle)
    return seen


def record(path: Path, state: dict, result: dict) -> dict:
    state["fallback"] = result
    path.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return state


def run(
    budget: int = 22,
    min_interval: int = 60,
    per_channel: int = 5,
    failures_path: Path = FAILURES_PATH,
    cursor_path: Path = CURSOR_PATH,
    now: datetime | None = None,
    collector_factory=None,
) -> tuple[int, dict]:
    state = load_json(failures_path, {})
    cursor = load_json(cursor_path, {})
    ready, reason = due(state, min_interval, now, cursor.get("rss_fallback_at"))
    if not ready:
        return 0, {"skipped": reason, "rss_status": state.get("status"), "rss_ok": 0}

    handles = handles_of(state)
    key = api_key()
    if not key:
        result = {
            "at": (now or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "status": "no-key",
            "covered": [],
            "uncovered": handles,
            "units_used": 0,
            "added": 0,
        }
        record(failures_path, state, result)
        return 1, {"skipped": "no-key", "uncovered": len(handles)}

    client = Client(key, budget=budget)
    collector = collector_factory(client) if collector_factory else Collector(client)
    outcomes = collector.channel_uploads(handles, per_channel=per_channel)
    added = collector.publish()
    covered = [handle for handle, outcome in outcomes.items() if outcome == "checked"]
    uncovered = [handle for handle, outcome in outcomes.items() if outcome != "checked"]
    stamp = (now or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")
    result = {
        "at": stamp,
        "status": "covered" if not uncovered else "partial",
        "covered": covered,
        "uncovered": uncovered,
        "units_used": client.used,
        "added": added,
    }
    record(failures_path, state, result)
    cursor["rss_fallback_at"] = stamp
    save_json(cursor_path, cursor)
    summary = {
        "fallback": result["status"],
        "channels": len(covered),
        # minute-sync.sh reads rss_ok to tell a tick that covered channels from
        # one that left them unmeasured.
        "rss_ok": len(covered),
        "uncovered": len(uncovered),
        "units_used": client.used,
        "added": added,
        "rss_status": state.get("status"),
    }
    return (0 if not uncovered else 1), summary


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="run the fallback now")
    parser.add_argument("--status", action="store_true", help="print the last recorded state")
    parser.add_argument("--budget", type=int, default=22, help="Data API units for this run")
    parser.add_argument("--min-interval", type=int, default=60, help="minutes between fallbacks")
    parser.add_argument("--per-channel", type=int, default=5)
    parser.add_argument("--failures-path", type=Path, default=FAILURES_PATH)
    args = parser.parse_args(argv)

    if args.status or not args.apply:
        state = load_json(args.failures_path, {})
        print(json.dumps(state, ensure_ascii=False, indent=2))
        return 0

    code, summary = run(
        budget=args.budget,
        min_interval=args.min_interval,
        per_channel=args.per_channel,
        failures_path=args.failures_path,
    )
    print(json.dumps(summary, ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())

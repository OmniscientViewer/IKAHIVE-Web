"""Find fan crews the registry does not know yet, using held uploads only.

Every collector that meets an unregistered channel parks the upload in
``data/quarantine.json``. That file is therefore a free sample of the fan
channels the archive is already meeting: this script replays the fan lane's own
rule over it and reports which channels would publish if they were reviewed into
``channel_registry.FAN_CHANNELS``.

    python3 scripts/discover_fan_channels.py              # report
    python3 scripts/discover_fan_channels.py --write      # also write the candidate file

No API call is made, so discovery costs no quota. Adding a channel stays a human
decision: the registry is the only place a channel id becomes trust.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import fan_lane  # noqa: E402

QUARANTINE_PATH = ROOT / "data" / "quarantine.json"
CANDIDATE_PATH = ROOT / "data" / "fan-channel-candidates.json"
SAMPLES = 3
# A crew that films ten groups and tags IVE once is not an IVE fan crew, so a
# channel has to be *mostly* about these groups before it is suggested.
MIN_HITS = 3
MIN_SHARE = 0.5


def held_items(path: Path = QUARANTINE_PATH) -> list[dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    items = payload.get("items") if isinstance(payload, dict) else payload
    return [item for item in (items or []) if isinstance(item, dict)]


def candidates(items: list[dict]) -> list[dict]:
    """Channels whose held uploads the fan lane would publish, with their kinds."""
    seen: dict[str, dict] = {}
    for item in items:
        channel_id = str(item.get("channel_id") or "").strip()
        title = str(item.get("title") or "").strip()
        if not channel_id or not title:
            continue
        if channel_registry.classify(channel_id) != channel_registry.QUARANTINE:
            continue
        entry = seen.setdefault(channel_id, {
            "channel_id": channel_id,
            "channel": item.get("channel") or "",
            "held": 0,
            "hits": 0,
            "kinds": Counter(),
            "groups": Counter(),
            "samples": [],
        })
        entry["held"] += 1
        decision = fan_lane.inspect(title, item.get("live") or {},
                                    str(item.get("description") or ""))
        if not decision.ok:
            continue
        entry["hits"] += 1
        entry["kinds"][decision.kind or "other"] += 1
        entry["groups"][decision.group or ""] += 1
        if len(entry["samples"]) < SAMPLES:
            entry["samples"].append(title)
    ranked = []
    for entry in seen.values():
        share = entry["hits"] / entry["held"] if entry["held"] else 0.0
        if entry["hits"] < MIN_HITS or share < MIN_SHARE:
            continue
        ranked.append({
            **entry,
            "share": round(share, 2),
            "kinds": dict(entry["kinds"].most_common()),
            "groups": {key: value for key, value in entry["groups"].most_common() if key},
        })
    return sorted(ranked, key=lambda entry: (-entry["hits"], entry["channel"]))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="write data/fan-channel-candidates.json")
    parser.add_argument("--limit", type=int, default=25)
    args = parser.parse_args(argv)

    ranked = candidates(held_items())
    print(f"held uploads scanned: {len(held_items())}")
    print(f"candidate channels:   {len(ranked)}")
    for entry in ranked[: args.limit]:
        kinds = ", ".join(f"{kind} {count}" for kind, count in entry["kinds"].items())
        print(f"  {entry['hits']:3d}/{entry['held']:<3d} {entry['channel'][:30]:30s} {entry['channel_id']}  {kinds}")
        print(f"       {entry['samples'][0][:80]}")
    if args.write:
        payload = {
            "note": ("Review a channel here, then add its id to channel_registry.FAN_CHANNELS. "
                     "Only held uploads the fan lane would publish are counted."),
            "count": len(ranked),
            "items": ranked,
        }
        CANDIDATE_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
                                  encoding="utf-8")
        print(f"wrote {CANDIDATE_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

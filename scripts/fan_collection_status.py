"""What the fan lane can actually reach with today's budget.

The roster grows faster than 24 units a day can sweep, so the honest answer to
"when is a crew read again" is arithmetic, not a promise. This prints it.

    python3 scripts/fan_collection_status.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import quota_plan  # noqa: E402


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def main() -> int:
    plan = quota_plan.JOBS["fan_uploads"]
    cursor = load(ROOT / "data" / "collector-cursor.json", {})
    groups = load(ROOT / "data" / "fan-channel-groups.json", {})
    roster = len(channel_registry.FAN_CHANNELS)
    per_run = plan["budget"] - 1  # two newest reads plus one history page
    newest_per_day = plan["runs_per_day"] * per_run
    history_per_day = plan["runs_per_day"]
    unchecked = sum(1 for key in channel_registry.FAN_CHANNELS if key not in (cursor.get("fan_checked") or {}))

    def days(units: int) -> float:
        return round(roster / units, 1) if units else 0.0

    report = {
        "fan_channels": roster,
        "never_read": unchecked,
        "budget_per_day": plan["runs_per_day"] * plan["budget"],
        "newest_reads_per_day": newest_per_day,
        "newest_sweep_days": days(newest_per_day),
        "history_pages_per_day": history_per_day,
        "history_sweep_days": days(history_per_day),
        "history_page_size": 50,
        "groups": {group: sum(1 for value in groups.values() if value == group)
                   for group in sorted(set(groups.values()))},
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

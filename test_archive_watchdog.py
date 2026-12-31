"""The watchdog restarts a lane only when its own stale window has passed."""

from __future__ import annotations

import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))

import archive_watchdog

NOW = datetime(2027, 1, 1, 12, 0, tzinfo=timezone.utc)


def run(name, minutes_ago, conclusion="success", run_id=1, has_patch=False):
    return {"id": run_id, "name": name, "conclusion": conclusion, "has_patch": has_patch,
            "created_at": (NOW - timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")}


def all_lanes(minutes_ago):
    return [run(name, minutes_ago, run_id=i) for i, name in enumerate(archive_watchdog.LANES)]


class WatchdogTest(unittest.TestCase):
    def test_healthy_when_every_lane_ran_recently(self):
        report = archive_watchdog.evaluate(all_lanes(10), {}, "2027-01-01", NOW)
        self.assertEqual(report["status"], "healthy")
        self.assertEqual(report["actions"], [])

    def test_stale_lane_is_restarted(self):
        runs = [r for r in all_lanes(10) if r["name"] != "Sync MV views"]
        report = archive_watchdog.evaluate(runs, {}, "2027-01-01", NOW)
        self.assertEqual(report["status"], "degraded")
        self.assertEqual([a["workflow"] for a in report["actions"]], ["sync-mv-views.yml"])

    def test_lane_inside_its_window_is_left_alone(self):
        runs = [r for r in all_lanes(10) if r["name"] != "Recent 24h recheck"]
        runs.append(run("Recent 24h recheck", 150))
        report = archive_watchdog.evaluate(runs, {}, "2027-01-01", NOW)
        self.assertEqual(report["actions"], [])

    def test_unapplied_patch_restarts_the_publisher(self):
        runs = all_lanes(10) + [run("Update videos", 30, run_id=99, has_patch=True)]
        report = archive_watchdog.evaluate(runs, {}, "2027-01-01", NOW)
        self.assertEqual([a["workflow"] for a in report["actions"]], ["archive-publish.yml"])

    def test_applied_patch_is_not_reported(self):
        runs = all_lanes(10) + [run("Update videos", 30, run_id=99, has_patch=True)]
        report = archive_watchdog.evaluate(runs, {"99": {}}, "2027-01-01", NOW)
        self.assertEqual(report["actions"], [])

    def test_fresh_patch_is_not_reported_yet(self):
        runs = all_lanes(10) + [run("Update videos", 5, run_id=99, has_patch=True)]
        report = archive_watchdog.evaluate(runs, {}, "2027-01-01", NOW)
        self.assertEqual(report["actions"], [])

    def test_old_archive_restarts_the_daily_sweep(self):
        report = archive_watchdog.evaluate(all_lanes(10), {}, "2026-12-29", NOW)
        self.assertEqual([a["workflow"] for a in report["actions"]], ["update-videos.yml"])

    def test_failed_run_does_not_count_as_a_heartbeat(self):
        runs = [r for r in all_lanes(10) if r["name"] != "Auto sync"]
        runs.append(run("Auto sync", 5, conclusion="failure"))
        report = archive_watchdog.evaluate(runs, {}, "2027-01-01", NOW)
        self.assertEqual([a["workflow"] for a in report["actions"]], ["auto-sync.yml"])


if __name__ == "__main__":
    unittest.main()

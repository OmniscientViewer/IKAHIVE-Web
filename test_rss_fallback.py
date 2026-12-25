"""The RSS fallback: cover the feeds YouTube refuses, never fake a clean run."""

import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    "rss_fallback", Path(__file__).resolve().parent / "scripts" / "rss_fallback.py"
)
rss_fallback = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rss_fallback)

NOW = datetime(2026, 12, 25, 8, 0, tzinfo=timezone.utc)


def stamp(minutes_ago: int = 0) -> str:
    return (NOW - timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


class FakeClient:
    def __init__(self, key, budget):
        self.budget = budget
        self.used = 0
        self.calls = 0


class FakeCollector:
    def __init__(self, outcomes, added=0):
        self.outcomes = outcomes
        self.added = added
        self.calls = []

    def channel_uploads(self, handles, per_channel=50):
        self.calls.append(list(handles))
        return {handle: self.outcomes.get(handle, "checked") for handle in handles}

    def publish(self):
        return self.added


class DueTest(unittest.TestCase):
    def test_no_missing_channel_means_nothing_to_do(self):
        self.assertEqual(rss_fallback.due({"channels": []}, 60, NOW), (False, "rss-ok"))

    def test_a_recent_fallback_waits(self):
        state = {"channels": [{"handle": "@a"}], "fallback": {"at": stamp(10)}}
        self.assertEqual(rss_fallback.due(state, 60, NOW), (False, "interval"))

    def test_the_committed_cursor_also_gates_the_next_run(self):
        state = {"channels": [{"handle": "@a"}]}
        self.assertEqual(rss_fallback.due(state, 60, NOW, stamp(20)), (False, "interval"))
        self.assertEqual(rss_fallback.due(state, 60, NOW, stamp(90)), (True, "due"))

    def test_handles_are_unique_and_ordered(self):
        state = {"channels": [{"handle": "@a"}, {"handle": "@b"}, {"handle": "@a"}, {}]}
        self.assertEqual(rss_fallback.handles_of(state), ["@a", "@b"])


class RunTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.failures = Path(self.directory.name) / "rss-failures.json"
        self.cursor = Path(self.directory.name) / "collector-cursor.json"
        self.cursor.write_text(json.dumps({"query_index": 1}), encoding="utf-8")
        self.failures.write_text(
            json.dumps(
                {
                    "status": "partial",
                    "channels": [{"handle": "@SBSKPOP", "channel_id": "UC1"}, {"handle": "@MBCkpop", "channel_id": "UC2"}],
                }
            ),
            encoding="utf-8",
        )
        self.original_key = rss_fallback.api_key
        self.original_client = rss_fallback.Client
        rss_fallback.api_key = lambda: "test-key"
        rss_fallback.Client = FakeClient
        self.addCleanup(self.restore)

    def restore(self):
        rss_fallback.api_key = self.original_key
        rss_fallback.Client = self.original_client

    def run_fallback(self, outcomes, added=0):
        collector = FakeCollector(outcomes, added)
        code, summary = rss_fallback.run(
            budget=22,
            min_interval=60,
            failures_path=self.failures,
            cursor_path=self.cursor,
            now=NOW,
            collector_factory=lambda client: collector,
        )
        return code, summary, collector

    def test_every_missing_channel_is_covered(self):
        code, summary, collector = self.run_fallback({}, added=1)
        self.assertEqual(code, 0)
        self.assertEqual(summary["fallback"], "covered")
        self.assertEqual(summary["channels"], 2)
        self.assertEqual(collector.calls, [["@SBSKPOP", "@MBCkpop"]])
        state = json.loads(self.failures.read_text(encoding="utf-8"))
        self.assertEqual(state["fallback"]["status"], "covered")
        self.assertEqual(state["fallback"]["at"], stamp())
        cursor = json.loads(self.cursor.read_text(encoding="utf-8"))
        self.assertEqual(cursor["rss_fallback_at"], stamp())
        self.assertEqual(cursor["query_index"], 1)

    def test_a_budget_stop_is_reported_as_uncovered(self):
        code, summary, _ = self.run_fallback({"@MBCkpop": "budget"})
        self.assertEqual(code, 1)
        self.assertEqual(summary["fallback"], "partial")
        self.assertEqual(summary["uncovered"], 1)
        state = json.loads(self.failures.read_text(encoding="utf-8"))
        self.assertEqual(state["fallback"]["uncovered"], ["@MBCkpop"])

    def test_an_api_error_is_not_a_success(self):
        code, summary, _ = self.run_fallback({"@SBSKPOP": "error"})
        self.assertEqual(code, 1)
        self.assertEqual(summary["uncovered"], 1)

    def test_a_missing_channel_is_not_a_success(self):
        code, summary, _ = self.run_fallback({"@SBSKPOP": "missing"})
        self.assertEqual(code, 1)
        self.assertEqual(summary["uncovered"], 1)

    def test_without_a_key_nothing_is_claimed(self):
        rss_fallback.api_key = lambda: ""
        code, summary, collector = self.run_fallback({})
        self.assertEqual(code, 1)
        self.assertEqual(summary["skipped"], "no-key")
        self.assertEqual(collector.calls, [])
        state = json.loads(self.failures.read_text(encoding="utf-8"))
        self.assertEqual(state["fallback"]["status"], "no-key")
        self.assertEqual(len(state["fallback"]["uncovered"]), 2)

    def test_a_second_call_within_the_hour_does_nothing(self):
        self.run_fallback({})
        code, summary, collector = self.run_fallback({})
        self.assertEqual(code, 0)
        self.assertEqual(summary["skipped"], "interval")
        self.assertEqual(collector.calls, [])


if __name__ == "__main__":
    unittest.main()

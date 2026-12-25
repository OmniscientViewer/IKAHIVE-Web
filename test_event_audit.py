"""Event audit: prove the year-end set, and queue only what is really missing."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

import event_audit
import pending_verification


def playlist_item(video_id: str, title: str, published: str, channel: str = "SBSKPOP") -> dict:
    return {
        "snippet": {
            "title": title,
            "channelTitle": channel,
            "publishedAt": published,
            "resourceId": {"videoId": video_id},
        },
        "contentDetails": {"videoId": video_id},
    }


class FakeClient:
    def __init__(self, pages, budget_stop_after=None):
        self.pages = pages
        self.budget_stop_after = budget_stop_after
        self.calls = 0

    def playlist_items(self, playlist_id, max_results=50, page_token=None):
        if self.budget_stop_after is not None and self.calls >= self.budget_stop_after:
            from youtube_api import BudgetError

            raise BudgetError("no units left")
        self.calls += 1
        key = page_token or "first"
        payload = self.pages[playlist_id][key]
        return payload


class EventAuditTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.saved_queue = pending_verification.QUEUE_PATH
        pending_verification.QUEUE_PATH = root / "pending.json"
        self.saved_cursor = event_audit.CURSOR_PATH
        event_audit.CURSOR_PATH = root / "cursor.json"

    def tearDown(self):
        pending_verification.QUEUE_PATH = self.saved_queue
        event_audit.CURSOR_PATH = self.saved_cursor
        self.tmp.cleanup()

    def test_window_covers_the_night_and_the_morning(self):
        start, end = event_audit.window(date(2026, 12, 25))
        self.assertEqual(start.isoformat(), "2026-12-24")
        self.assertEqual(end.isoformat(), "2026-12-27")

    def test_a_title_matches_by_show_word_or_by_group(self):
        keywords = event_audit.show_keywords("SBS 가요대전")
        self.assertTrue(event_audit.matches("2026 SBS 가요대전 안유진 - 화이트", keywords))
        self.assertTrue(event_audit.matches("IVE - After LIKE (가요대전)", keywords))
        self.assertTrue(event_audit.matches("KiiiKiii - DANCING ALONE", keywords))
        self.assertFalse(event_audit.matches("Some other group - stage", keywords))

    def test_missing_uploads_are_queued_and_known_ones_are_not(self):
        contents = [{
            "video_id": "knownAAAAAA",
            "title": "IVE - After LIKE (2026 SBS 가요대전)",
            "channel": "SBSKPOP",
            "date": "2026-12-25",
        }]
        pages = {"UUSBS": {"first": {"items": [
            playlist_item("knownAAAAAA", "IVE - After LIKE (2026 SBS 가요대전)", "2026-12-25T10:00:00Z"),
            playlist_item("missingBBBB", "KiiiKiii - DANCING ALONE (2026 SBS 가요대전)", "2026-12-25T11:00:00Z"),
            playlist_item("outsideCCC", "IVE - REBEL HEART", "2026-12-20T11:00:00Z"),
            playlist_item("otherDDDDD", "Another group - stage", "2026-12-25T12:00:00Z"),
        ]}}}
        report = event_audit.audit(
            FakeClient(pages),
            "SBS 가요대전",
            date(2026, 12, 25),
            contents=contents,
            channels={"@SBSKPOP": {"uploads": "UUSBS"}},
        )
        self.assertEqual([row["video_id"] for row in report["missing"]], ["missingBBBB"])
        self.assertEqual(report["enqueued"], 1)
        queued = pending_verification.load_queue()
        self.assertEqual([item["video_id"] for item in queued], ["missingBBBB"])
        self.assertEqual(queued[0]["reason"], "event-gap")

    def test_paging_stops_once_the_window_is_behind_us(self):
        pages = {"UUSBS": {
            "first": {
                "items": [playlist_item(f"vid{index:08d}", "IVE stage", "2026-12-25T10:00:00Z") for index in range(3)],
                "nextPageToken": "second",
            },
            "second": {
                "items": [playlist_item("oldEEEEEEEE", "IVE stage", "2026-12-01T10:00:00Z")],
                "nextPageToken": "third",
            },
            "third": {"items": [playlist_item("neverFFFFF", "IVE stage", "2026-12-25T10:00:00Z")]},
        }}
        client = FakeClient(pages)
        report = event_audit.audit(
            client,
            "SBS 가요대전",
            date(2026, 12, 25),
            contents=[],
            channels={"@SBSKPOP": {"uploads": "UUSBS"}},
        )
        self.assertEqual(client.calls, 2, "the third page is older than the window")
        self.assertEqual(report["units"], 2 * 1)

    def test_a_budget_stop_keeps_what_was_found(self):
        pages = {"UUSBS": {"first": {"items": [
            playlist_item("missingBBBB", "KiiiKiii - DANCING ALONE", "2026-12-25T11:00:00Z"),
        ]}}}
        report = event_audit.audit(
            FakeClient(pages, budget_stop_after=1),
            "SBS 가요대전",
            date(2026, 12, 25),
            contents=[],
            channels={"@SBSKPOP": {"uploads": "UUSBS"}, "@SBSKPOP_ZOOM": {"uploads": "UUZOOM"}},
        )
        self.assertEqual(report["missing_count"], 1)
        self.assertIn("budget-stop", report["channels"][1]["state"])
        self.assertEqual(report["channels"][2]["state"], "unknown-channel")

    def test_dry_run_queues_nothing(self):
        pages = {"UUSBS": {"first": {"items": [
            playlist_item("missingBBBB", "KiiiKiii - DANCING ALONE", "2026-12-25T11:00:00Z"),
        ]}}}
        report = event_audit.audit(
            FakeClient(pages),
            "SBS 가요대전",
            date(2026, 12, 25),
            contents=[],
            channels={"@SBSKPOP": {"uploads": "UUSBS"}},
            dry_run=True,
        )
        self.assertEqual(report["missing_count"], 1)
        self.assertNotIn("enqueued", report)
        self.assertEqual(pending_verification.load_queue(), [])

    def test_newest_day_reads_the_archive(self):
        contents = [
            {"title": "2025 SBS 가요대전 IVE", "date": "2025-12-25"},
            {"title": "2026 SBS 가요대전 KiiiKiii", "date": "2026-12-25"},
        ]
        self.assertEqual(event_audit.newest_day(contents, "SBS 가요대전"), date(2026, 12, 25))
        self.assertIsNone(event_audit.newest_day([], "SBS 가요대전"))


if __name__ == "__main__":
    unittest.main()

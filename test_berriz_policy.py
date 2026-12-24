"""Regression tests for the merged Berriz session policy."""
from __future__ import annotations

import unittest

import berriz_policy as policy

REGISTRY = {
    "version": 1,
    "sessions": [
        {
            "id": "2026-12-24-sui",
            "group": "IVE",
            "member": "수이",
            "date": "2026-12-24",
            "status": "confirmed",
            "representative_title": "261224 이브 || 수이 Berriz Live",
            "title_source": "owner",
            "final_video_id": "FINAL123",
            "sources": [
                {"title": "261224 이브 || 수이 Berriz (1부)", "started_at": "2026-12-24T20:00:00+09:00"},
                {"title": "261224 이브 || 수이 Berriz (2부) 다시", "started_at": "2026-12-24T21:10:00+09:00"},
            ],
        },
        {
            "id": "2026-12-25-pending",
            "group": "IVE",
            "member": "가을",
            "date": "2026-12-25",
            "status": "awaiting_final_video",
            "representative_title": "261225 이브 || 가을 Berriz Live",
            "final_video_id": None,
            "sources": [{"title": "261225 이브 || 가을 Berriz Live", "started_at": "2026-12-25"}],
        },
    ],
}


class PolicyTest(unittest.TestCase):
    def test_owner_title_and_final_video_win(self):
        records = [
            {"video_id": "FINAL123", "date": "2026-12-26", "member": "수이",
             "title": "261224 이브 || 수이 Berriz Live (longest merged upload)"},
            {"video_id": "OTHER", "date": "2026-12-24", "member": "수이",
             "title": "261224 이브 || 수이 Berriz Live (0:02 clip)"},
        ]
        changed, report = policy.apply(records, REGISTRY)
        self.assertEqual(changed, ["FINAL123"])
        self.assertEqual(records[0]["title"], "261224 이브 || 수이 Berriz Live")
        self.assertEqual(records[0]["date"], "2026-12-24")
        self.assertEqual(records[0]["title_source"], "owner")
        self.assertEqual([source["title"] for source in records[0]["source_broadcasts"]],
                         ["261224 이브 || 수이 Berriz (1부)", "261224 이브 || 수이 Berriz (2부) 다시"])
        self.assertNotIn("OTHER", changed, "same-day same-member hints never merge on their own")
        self.assertEqual(report["applied"], ["2026-12-24-sui"])

    def test_earliest_source_title_is_the_fallback(self):
        session = {"id": "x", "date": "2026-12-24", "final_video_id": "V",
                   "sources": [
                       {"title": "second", "started_at": "2026-12-24T22:00:00+09:00"},
                       {"title": "first", "started_at": "2026-12-24T20:00:00+09:00"},
                   ]}
        self.assertEqual(policy.representative(session)["title"], "first")
        self.assertEqual(policy.representative(session)["date"], "2026-12-24")

    def test_session_without_final_video_flags_candidates_without_renaming(self):
        records = [{"video_id": "seg1", "date": "2026-12-25", "member": "가을", "title": "자동 제목"}]
        changed, report = policy.apply(records, REGISTRY)
        self.assertEqual(changed, [])
        self.assertEqual(records[0]["title"], "자동 제목")
        self.assertTrue(records[0]["needs_review"])
        self.assertEqual([entry["session"] for entry in report["awaiting_video"]], ["2026-12-25-pending"])

    def test_two_second_placeholder_is_never_the_authoritative_duration(self):
        # The policy only supplies identity; the duration always comes from the Data API pipeline.
        records = [{"video_id": "FINAL123", "duration": 2}]
        policy.apply(records, REGISTRY)
        self.assertEqual(records[0]["duration"], 2)
        import youtube_duration
        self.assertEqual(youtube_duration.format_duration(2), "0:02")

    def test_ambiguity_is_flagged_not_merged(self):
        records = [
            {"video_id": "a", "date": "2026-12-24", "member": "리즈", "title": "1부"},
            {"video_id": "b", "date": "2026-12-24", "member": "리즈", "title": "2부"},
            {"video_id": "FINAL123", "date": "2026-12-24", "member": "수이", "title": "확정"},
            {"video_id": "c", "date": "2026-12-24", "member": "이서", "title": "단독"},
        ]
        flagged = policy.ambiguous(records, REGISTRY)
        self.assertEqual(len(flagged), 1)
        self.assertEqual(flagged[0]["member"], "리즈")
        self.assertEqual(flagged[0]["video_ids"], ["a", "b"])

    def test_group_broadcast_with_group_member_is_not_double_counted(self):
        records = [
            {"video_id": "a", "date": "2026-12-24", "member": "가을, 수이"},
            {"video_id": "b", "date": "2026-12-24", "member": "수이"},
        ]
        flagged = policy.ambiguous(records, {"version": 1, "sessions": []})
        self.assertEqual([case["member"] for case in flagged], ["수이"])
        self.assertEqual(flagged[0]["video_ids"], ["a", "b"])


if __name__ == "__main__":
    unittest.main()


class PublishTest(unittest.TestCase):
    def test_publish_rewrites_titles_and_flags_review(self):
        import json
        import pathlib
        import tempfile

        registry = {
            "version": 1,
            "sessions": [{
                "id": "2026-12-24-sui", "member": "수이", "date": "2026-12-24",
                "status": "confirmed", "title_source": "owner",
                "representative_title": "261224 이브 || 수이 Berriz Live",
                "final_video_id": "FINAL",
                "sources": [{"title": "261224 이브 || 수이 Berriz Live", "started_at": "2026-12-24"}],
            }],
        }
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            (root / "data").mkdir()
            (root / "data" / "berriz-sessions.json").write_text(json.dumps(registry), encoding="utf-8")
            records = [{"video_id": "FINAL", "title": "261224 이브 || 수이 Berriz Live (자동)",
                        "date": "2026-12-25", "member": "수이", "duration": 1070}]
            (root / "videos.json").write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")
            (root / "youtube_lives.json").write_text("[]", encoding="utf-8")
            (root / "contents.json").write_text("[]", encoding="utf-8")

            report = policy.publish(root)
            stored = json.loads((root / "videos.json").read_text(encoding="utf-8"))[0]
            self.assertEqual(stored["title"], "261224 이브 || 수이 Berriz Live")
            self.assertEqual(stored["date"], "2026-12-24")
            self.assertEqual(stored["group"], "KiiiKiii")
            self.assertFalse(stored["needs_review"])
            self.assertEqual(report["review_cases"], 0)
            self.assertTrue((root / "data" / "berriz-review.json").exists())


class EveTitleTest(unittest.TestCase):
    """'이브' in a Korean title is Christmas Eve; the roster decides the group."""

    def test_eve_title_keeps_the_roster_group(self):
        session = {
            "id": "2026-12-24-sui", "member": "수이", "date": "2026-12-24",
            "status": "confirmed", "title_source": "owner",
            "representative_title": "261224 이브 || 수이 Berriz Live",
            "final_video_id": "9HgurYP0rNw",
            "sources": [{"title": "261224 이브 || 수이 Berriz Live", "started_at": "2026-12-24"}],
        }
        records = [{"video_id": "9HgurYP0rNw", "title": "old", "date": "2026-12-24",
                    "member": "수이", "group": "IVE", "duration": 3288}]
        changed, _report = policy.apply(records, {"version": 1, "sessions": [session]})
        self.assertEqual(changed, ["9HgurYP0rNw"])
        self.assertEqual(records[0]["group"], "KiiiKiii")
        self.assertFalse(records[0]["needs_review"])
        self.assertEqual(records[0]["title"], "261224 이브 || 수이 Berriz Live")

    def test_declared_group_cannot_override_the_roster(self):
        session = {"id": "x", "member": "수이", "date": "2026-12-24", "group": "IVE",
                   "status": "confirmed", "final_video_id": "FINAL",
                   "representative_title": "261224 이브 || 수이 Berriz Live",
                   "sources": [{"title": "t", "started_at": "2026-12-24"}]}
        records = [{"video_id": "FINAL", "title": "t", "date": "2026-12-24",
                    "member": "수이", "duration": 10}]
        policy.apply(records, {"version": 1, "sessions": [session]})
        self.assertEqual(records[0]["group"], "KiiiKiii")
        self.assertTrue(records[0]["needs_review"])
        self.assertIn("roster wins", records[0]["review_reason"])

    def test_title_parser_derives_the_group_from_the_member(self):
        parsed = policy.parse_berriz_title("261224 이브 || 수이 Berriz Live")
        self.assertEqual(parsed["members"], ["수이"])
        self.assertEqual(parsed["group"], "KiiiKiii")

    def test_unknown_member_keeps_the_declared_group(self):
        session = {"id": "y", "member": "게스트", "date": "2026-12-24", "group": "IVE",
                   "final_video_id": "G", "representative_title": "t",
                   "sources": [{"title": "t", "started_at": "2026-12-24"}]}
        records = [{"video_id": "G", "title": "t", "date": "2026-12-24",
                    "member": "게스트", "duration": 5}]
        policy.apply(records, {"version": 1, "sessions": [session]})
        self.assertEqual(records[0]["group"], "IVE")
        self.assertFalse(records[0]["needs_review"])

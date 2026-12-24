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
                "final_video_id": "FINAL", "group_conflict": True,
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
            self.assertTrue(stored["needs_review"])
            self.assertEqual(report["review_cases"], 0)
            self.assertTrue((root / "data" / "berriz-review.json").exists())

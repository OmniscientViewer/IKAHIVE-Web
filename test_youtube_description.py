#!/usr/bin/env python3
"""Descriptions and original hashtags stay faithful to snippet.description."""

import json
import pathlib
import tempfile
import unittest
from datetime import datetime, timezone

import youtube_description as yd

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)
STAMP = "2026-12-24T12:00:00Z"


def item(video_id, description, privacy="public", upload="processed"):
    return {
        "id": video_id,
        "snippet": {"description": description},
        "status": {"privacyStatus": privacy, "uploadStatus": upload},
    }


class CleanDescriptionTest(unittest.TestCase):
    def test_keeps_line_breaks_and_inner_text(self):
        text = "  첫 줄\n둘째 줄\nhttps://example.com  "
        self.assertEqual(yd.clean_description(text), "첫 줄\n둘째 줄\nhttps://example.com")

    def test_normalises_crlf_and_non_text(self):
        self.assertEqual(yd.clean_description("a\r\nb"), "a\nb")
        for value in (None, 42, [], {}):
            self.assertEqual(yd.clean_description(value), "")


class HashtagTest(unittest.TestCase):
    def test_extracts_in_source_order_without_numbers(self):
        tags = yd.extract_hashtags("#IVE #가을 2026 #2026 #IVE", "261224 #Berriz #IVE")
        self.assertEqual(tags, ["#IVE", "#가을", "#Berriz"])

    def test_strips_trailing_punctuation(self):
        self.assertEqual(yd.extract_hashtags("끝 #KiiiKiii, 다음 (#수이)."), ["#KiiiKiii", "#수이"])

    def test_no_hashtags_means_empty_list(self):
        self.assertEqual(yd.extract_hashtags("해시태그 없는 설명", "제목"), [])

    def test_limit(self):
        tags = yd.extract_hashtags(" ".join(f"#t{index}" for index in range(30)), limit=5)
        self.assertEqual(len(tags), 5)


class ClassifyTest(unittest.TestCase):
    def test_verified_text(self):
        outcome = yd.classify(item("abcdefghijk", "#IVE 공식 영상"))
        self.assertEqual(outcome["state"], yd.VERIFIED)
        self.assertEqual(outcome["text"], "#IVE 공식 영상")

    def test_genuinely_empty_is_distinguishable(self):
        self.assertEqual(yd.classify(item("abcdefghijk", "   "))["state"], yd.EMPTY)

    def test_unavailable_videos(self):
        self.assertEqual(yd.classify(None, missing=True)["state"], yd.UNAVAILABLE)
        self.assertEqual(yd.classify(item("abcdefghijk", "x", privacy="private"))["state"], yd.UNAVAILABLE)
        self.assertEqual(yd.classify(item("abcdefghijk", "x", upload="deleted"))["state"], yd.UNAVAILABLE)


class MergeTest(unittest.TestCase):
    def test_fills_missing_description_and_hashtags(self):
        record = {"video_id": "abcdefghijk", "title": "261224 #IVE", "description": ""}
        changed = yd.merge(record, {"state": yd.VERIFIED, "text": "본문 #가을"}, STAMP)
        self.assertTrue(changed)
        self.assertEqual(record["description"], "본문 #가을")
        self.assertEqual(record["description_state"], yd.VERIFIED)
        self.assertEqual(record["description_source"], yd.SOURCE)
        self.assertEqual(record["description_hashtags"], ["#가을", "#IVE"])

    def test_empty_answer_never_erases_known_text(self):
        record = {"video_id": "abcdefghijk", "description": "기존 설명"}
        yd.merge(record, {"state": yd.EMPTY, "text": ""}, STAMP)
        self.assertEqual(record["description"], "기존 설명")
        self.assertEqual(record["description_state"], yd.EMPTY)

    def test_unavailable_answer_keeps_text(self):
        record = {"video_id": "abcdefghijk", "description": "기존 설명"}
        yd.merge(record, {"state": yd.UNAVAILABLE, "text": ""}, STAMP)
        self.assertEqual(record["description"], "기존 설명")
        self.assertNotIn("description_source", record)

    def test_no_change_returns_false(self):
        record = {"video_id": "abcdefghijk", "description": "같음", "description_state": yd.VERIFIED,
                  "description_source": yd.SOURCE, "description_verified_at": STAMP,
                  "description_hashtags": []}
        self.assertFalse(yd.merge(record, {"state": yd.VERIFIED, "text": "같음"}, STAMP))


class ValidationTest(unittest.TestCase):
    def test_rejects_bad_shapes(self):
        problems = yd.validate([
            {"video_id": "abcdefghijk", "description": 5},
            {"video_id": "abcdefghij2", "description_state": "guessed"},
            {"video_id": "abcdefghij3", "description_state": yd.VERIFIED, "description": ""},
            {"video_id": "abcdefghij4", "description_hashtags": "IVE"},
        ])
        self.assertEqual(len(problems), 4)

    def test_accepts_clean_records(self):
        self.assertEqual(yd.validate([{"video_id": "abcdefghijk", "description": "본문",
                                       "description_state": yd.VERIFIED,
                                       "description_hashtags": ["#IVE"]}]), [])


class RunTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        (self.root / "videos.json").write_text(json.dumps([
            {"video_id": "aaaaaaaaaa1", "title": "제목 #IVE", "description": ""},
            {"video_id": "aaaaaaaaaa2", "title": "제목", "description": "이미 있음 #가을"},
            {"video_id": "aaaaaaaaaa3", "title": "제목", "description": ""},
        ], ensure_ascii=False), encoding="utf-8")
        (self.root / "contents.json").write_text("[]", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def lookup(self, ids, api_key, max_requests=40, **kwargs):
        self.assertEqual(sorted(ids), ["aaaaaaaaaa1", "aaaaaaaaaa2", "aaaaaaaaaa3"])
        return {
            "aaaaaaaaaa1": {"state": yd.VERIFIED, "text": "새 설명 #Berriz"},
            "aaaaaaaaaa2": {"state": yd.VERIFIED, "text": "이미 있음 #가을"},
            "aaaaaaaaaa3": {"state": yd.EMPTY, "text": ""},
        }

    def test_apply_publishes_only_after_validation(self):
        report = yd.run(self.root, "key", apply=True, now=NOW, lookup_fn=self.lookup)
        self.assertTrue(report["published"])
        rows = json.loads((self.root / "videos.json").read_text(encoding="utf-8"))
        self.assertEqual(rows[0]["description"], "새 설명 #Berriz")
        self.assertEqual(rows[0]["description_hashtags"], ["#Berriz", "#IVE"])
        self.assertEqual(rows[1]["description"], "이미 있음 #가을")
        self.assertEqual(rows[2]["description_state"], yd.EMPTY)
        self.assertEqual(report["problems"], [])

    def test_without_key_nothing_is_written(self):
        report = yd.run(self.root, None, apply=True, now=NOW, lookup_fn=self.lookup)
        self.assertFalse(report["published"])
        self.assertEqual(report["errors"], 3)
        rows = json.loads((self.root / "videos.json").read_text(encoding="utf-8"))
        self.assertEqual(rows[0]["description"], "")

    def test_api_failure_marks_retry_and_keeps_text(self):
        def failing(ids, api_key, max_requests=40, **kwargs):
            return {video_id: {"state": yd.UNAVAILABLE, "text": ""} for video_id in ids}

        report = yd.run(self.root, "key", apply=True, now=NOW, lookup_fn=failing)
        rows = json.loads((self.root / "videos.json").read_text(encoding="utf-8"))
        self.assertEqual(rows[1]["description"], "이미 있음 #가을")
        self.assertTrue(report["published"])
        self.assertEqual(report["unavailable"], 3)

    def test_legacy_rows_are_verified_once_then_skipped(self):
        report = yd.run(self.root, "key", apply=True, now=NOW, lookup_fn=self.lookup)
        self.assertEqual(report["candidates"], 3)
        rows = json.loads((self.root / "videos.json").read_text(encoding="utf-8"))
        self.assertEqual(rows[1]["description_state"], yd.VERIFIED)
        self.assertEqual(rows[1]["description_hashtags"], ["#가을"])
        again = yd.run(self.root, "key", apply=True, now=NOW, lookup_fn=self.lookup)
        self.assertEqual(again["candidates"], 0)

        def refresh_lookup(ids, api_key, max_requests=40, **kwargs):
            return {video_id: {"state": yd.VERIFIED, "text": f"재확인 {video_id}"} for video_id in ids}

        report = yd.run(self.root, "key", apply=False, refresh=True, now=NOW, lookup_fn=refresh_lookup)
        self.assertEqual(report["candidates"], 3)


class AuditTest(unittest.TestCase):
    def test_reports_missing_descriptions(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp)
            (root / "videos.json").write_text(json.dumps([
                {"video_id": "aaaaaaaaaa1", "description": ""},
                {"video_id": "aaaaaaaaaa2", "description": "본문", "description_hashtags": ["#IVE"]},
            ]), encoding="utf-8")
            report = yd.audit(root)
            self.assertEqual(report["records"], 2)
            self.assertEqual(report["missing"], 1)
            self.assertEqual(report["with_hashtags"], 1)


if __name__ == "__main__":
    unittest.main()

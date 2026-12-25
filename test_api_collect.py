"""Collector behaviour: dedupe, idempotency, cursor rotation, record shape.

The fake client returns canned ``videos.list`` payloads, so nothing here touches
the network or the real archive files.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import api_collect
import youtube_api as api


def video_item(video_id: str, *, title: str, channel: str = "SBS Entertainment",
               published: str = "2026-12-24T15:00:00Z", duration: str = "PT3M12S",
               privacy: str = "public", description: str = "2026 SBS 가요대전") -> dict:
    return {
        "id": video_id,
        "snippet": {"title": title, "channelTitle": channel, "channelId": "UC1",
                    "description": description, "publishedAt": published},
        "contentDetails": {"duration": duration},
        "status": {"privacyStatus": privacy},
        "liveStreamingDetails": {},
    }


class FakeClient:
    def __init__(self, videos=None, search_items=None, upload_items=None):
        self.videos = videos or {}
        self.search_items = search_items or []
        self.upload_items = upload_items or []
        self.used = 0
        self.budget = 10_000
        self.calls = 0
        self.searches: list[str] = []

    def video_details(self, video_ids):
        return {vid: self.videos[vid] for vid in video_ids if vid in self.videos}

    def search(self, query, max_results=25, page_token=None, published_after=None,
               published_before=None, order="date", channel_id=None):
        self.searches.append(query)
        return {"items": self.search_items}

    def playlist_items(self, playlist_id, max_results=50, page_token=None):
        return {"items": self.upload_items}

    def channel(self, handle=None, channel_id=None):
        return {"id": "UC" + "a" * 22,
                "contentDetails": {"relatedPlaylists": {"uploads": "UU" + "a" * 22}}}


class CollectorTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        (root / "data").mkdir()
        self.paths = {
            "CONTENTS_PATH": root / "contents.json",
            "VIDEOS_PATH": root / "videos.json",
            "YOUTUBE_LIVES_PATH": root / "youtube_lives.json",
            "CATALOG_PATH": root / "catalog.json",
            "CHANNELS_PATH": root / "data" / "youtube-channels.json",
            "CURSOR_PATH": root / "data" / "collector-cursor.json",
        }
        self.saved = {name: getattr(api_collect, name) for name in self.paths}
        for name, path in self.paths.items():
            setattr(api_collect, name, path)
            if name in {"CONTENTS_PATH", "VIDEOS_PATH", "YOUTUBE_LIVES_PATH", "CATALOG_PATH"}:
                path.write_text("[]\n", encoding="utf-8")
        self.rebuilt = []
        self._rebuild = api_collect.rebuild_catalog
        api_collect.rebuild_catalog = lambda: self.rebuilt.append(True) or 0
        self._prepend = api_collect.prepend_records
        api_collect.prepend_records = self._prepend_records

    def tearDown(self):
        for name, value in self.saved.items():
            setattr(api_collect, name, value)
        api_collect.rebuild_catalog = self._rebuild
        api_collect.prepend_records = self._prepend
        self.tmp.cleanup()

    def _prepend_records(self, path, records):
        existing = json.loads(Path(path).read_text(encoding="utf-8"))
        Path(path).write_text(json.dumps(list(records) + existing, ensure_ascii=False, indent=2) + "\n",
                              encoding="utf-8")

    def contents(self):
        return json.loads(self.paths["CONTENTS_PATH"].read_text(encoding="utf-8"))


class RecordTest(CollectorTestCase):
    def test_record_uses_api_metadata_only(self):
        item = video_item("I0jBR1dg2AY", title="안유진 - 화이트 (White) (원곡 : 핑클)🎵")
        record = api_collect.build_api_record(item)
        self.assertEqual(record["video_id"], "I0jBR1dg2AY")
        self.assertEqual(record["date"], "2026-12-24")
        self.assertEqual(record["duration"], 192)
        self.assertEqual(record["group"], "IVE")
        self.assertEqual(record["member"], "안유진")
        self.assertTrue(record["thumbnail_url"].startswith("https://i.ytimg.com/vi/I0jBR1dg2AY/"))
        self.assertTrue(record["playable"])

    def test_private_and_upcoming_are_not_archived(self):
        self.assertIsNone(api_collect.build_api_record(
            video_item("I0jBR1dg2AY", title="안유진 화이트", privacy="private")))
        upcoming = video_item("I0jBR1dg2AY", title="안유진 화이트")
        upcoming["liveStreamingDetails"] = {"scheduledStartTime": "2026-12-31T00:00:00Z"}
        self.assertIsNone(api_collect.build_api_record(upcoming))

    def test_unrelated_titles_are_filtered(self):
        self.assertIsNone(api_collect.build_api_record(
            video_item("I0jBR1dg2AY", title="일반 뉴스", channel="Random Channel", description="none")))


class DedupeTest(CollectorTestCase):
    def test_existing_id_is_never_re_added(self):
        self.paths["CONTENTS_PATH"].write_text(json.dumps([{
            "video_id": "I0jBR1dg2AY", "title": "안유진 - 화이트", "channel": "SBS Entertainment",
            "date": "2026-12-24", "group": "IVE",
        }], ensure_ascii=False), encoding="utf-8")
        client = FakeClient(videos={"I0jBR1dg2AY": video_item("I0jBR1dg2AY", title="안유진 - 화이트")})
        collector = api_collect.Collector(client)
        collector.add_candidate({"video_id": "I0jBR1dg2AY", "title": "안유진 - 화이트"})
        self.assertEqual(collector.candidates, {})
        self.assertEqual(collector.publish(), 0)
        self.assertEqual(len(self.contents()), 1)

    def test_same_title_channel_date_is_one_record(self):
        self.paths["CONTENTS_PATH"].write_text(json.dumps([{
            "video_id": "AAAAAAAAAAA", "title": "안유진 - 화이트 (White)",
            "channel": "SBS Entertainment", "date": "2026-12-24", "group": "IVE",
        }], ensure_ascii=False), encoding="utf-8")
        client = FakeClient(videos={"BBBBBBBBBBB": video_item("BBBBBBBBBBB", title="안유진 - 화이트 (White)")})
        collector = api_collect.Collector(client)
        collector.add_candidate({"video_id": "BBBBBBBBBBB"})
        self.assertEqual(collector.publish(), 0)
        self.assertEqual(collector.stats["duplicate_title"], 1)

    def test_distinct_official_ids_are_both_kept(self):
        client = FakeClient(videos={
            "I0jBR1dg2AY": video_item("I0jBR1dg2AY", title="안유진 - 화이트 (White) (원곡 : 핑클)🎵",
                                      published="2026-12-24T15:00:00Z"),
            "vuiTfAzMrXo": video_item("vuiTfAzMrXo", title="MC 안유진 - 화이트 (White) #2026SBS가요대전",
                                      published="2026-12-25T02:00:00Z"),
        })
        collector = api_collect.Collector(client)
        collector.add_candidate({"video_id": "I0jBR1dg2AY"})
        collector.add_candidate({"video_id": "vuiTfAzMrXo"})
        self.assertEqual(collector.publish(), 2)
        self.assertEqual({row["video_id"] for row in self.contents()}, {"I0jBR1dg2AY", "vuiTfAzMrXo"})

    def test_second_run_is_idempotent(self):
        client = FakeClient(videos={"I0jBR1dg2AY": video_item("I0jBR1dg2AY", title="안유진 - 화이트")})
        first = api_collect.Collector(client)
        first.add_candidate({"video_id": "I0jBR1dg2AY"})
        self.assertEqual(first.publish(), 1)
        second = api_collect.Collector(client)
        second.add_candidate({"video_id": "I0jBR1dg2AY"})
        self.assertEqual(second.publish(), 0)
        self.assertEqual(len(self.contents()), 1)

    def test_url_and_id_forms_collapse_to_one_candidate(self):
        collector = api_collect.Collector(FakeClient())
        collector.add_candidate({"video_id": api.normalize_video_id(
            "https://www.youtube.com/watch?v=I0jBR1dg2AY&list=PL1&index=2")})
        collector.add_candidate({"video_id": api.normalize_video_id("https://youtu.be/I0jBR1dg2AY?t=30")})
        collector.add_candidate({"video_id": api.normalize_video_id("I0jBR1dg2AY")})
        self.assertEqual(list(collector.candidates), ["I0jBR1dg2AY"])


class CursorTest(CollectorTestCase):
    def test_search_rotates_and_wraps(self):
        client = FakeClient()
        collector = api_collect.Collector(client)
        collector.search_matrix(limit=3)
        cursor = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertEqual(cursor["query_index"], 3)
        self.assertEqual(cursor["query_total"], len(api_collect.QUERY_MATRIX))
        self.assertEqual(len(client.searches), 3)

        client2 = FakeClient()
        api_collect.Collector(client2).search_matrix(limit=2)
        self.assertEqual(client2.searches, list(api_collect.QUERY_MATRIX[3:5]))

    def test_cursor_wraps_at_the_end(self):
        self.paths["CURSOR_PATH"].write_text(json.dumps(
            {"query_index": len(api_collect.QUERY_MATRIX) - 1}), encoding="utf-8")
        client = FakeClient()
        api_collect.Collector(client).search_matrix(limit=2)
        self.assertEqual(client.searches, [api_collect.QUERY_MATRIX[-1], api_collect.QUERY_MATRIX[0]])
        cursor = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertEqual(cursor["query_index"], 1)

    def test_dry_run_writes_no_archive_and_no_cursor(self):
        client = FakeClient(videos={"I0jBR1dg2AY": video_item("I0jBR1dg2AY", title="안유진 - 화이트")})
        collector = api_collect.Collector(client, dry_run=True)
        collector.add_candidate({"video_id": "I0jBR1dg2AY"})
        self.assertEqual(collector.publish(), 0)
        self.assertEqual(self.contents(), [])
        collector.search_matrix(limit=1)
        self.assertFalse(self.paths["CURSOR_PATH"].exists())


class MatrixTest(unittest.TestCase):
    def test_matrix_covers_every_group_member_and_event_family(self):
        matrix = " | ".join(api_collect.QUERY_MATRIX)
        for token in ("IVE", "아이브", "KiiiKiii", "키키", "안유진", "YUJIN", "가을", "GAEUL",
                      "레이", "REI", "장원영", "WONYOUNG", "리즈", "LIZ", "이서", "LEESEO",
                      "지유", "JIYU", "이솔", "LEESOL", "수이", "SUI", "하음", "HAUM", "키야", "KYA",
                      "가요대전", "가요대축제", "가요대제전", "직캠", "풀캠", "페이스캠", "레드카펫",
                      "인터뷰", "비하인드", "리허설", "쇼츠", "스페셜 무대", "커버 무대", "수상 소감"):
            self.assertIn(token, matrix)

    def test_no_duplicate_queries(self):
        self.assertEqual(len(api_collect.QUERY_MATRIX), len(set(api_collect.QUERY_MATRIX)))


if __name__ == "__main__":
    unittest.main()


class DurationProvenanceTest(CollectorTestCase):
    def test_api_records_are_verified_with_the_data_api_source(self):
        record = api_collect.build_api_record(video_item("I0jBR1dg2AY", title="안유진 - 화이트"))
        self.assertEqual(record["duration_state"], "verified")
        self.assertEqual(record["duration_source"], "youtube-data-api")
        self.assertTrue(record["duration_verified_at"].endswith("Z"))

    def test_zero_length_premiere_keeps_no_fake_duration(self):
        record = api_collect.build_api_record(
            video_item("I0jBR1dg2AY", title="안유진 - 화이트", duration="P0D"))
        self.assertIsNone(record["duration"])
        self.assertNotIn("duration_state", record)

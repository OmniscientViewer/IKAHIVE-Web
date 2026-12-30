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
import collector_queries
import api_records
import youtube_api as api


def video_item(video_id: str, *, title: str, channel: str = "SBS Entertainment",
               published: str = "2026-12-24T15:00:00Z", duration: str = "PT3M12S",
               privacy: str = "public", description: str = "2026 SBS 가요대전") -> dict:
    return {
        "id": video_id,
        "snippet": {"title": title, "channelTitle": channel, "channelId": "UCmjNKt6kITwaZTqvWuaSPLg",
                    "description": description, "publishedAt": published},
        "contentDetails": {"duration": duration},
        "status": {"privacyStatus": privacy},
        "liveStreamingDetails": {},
    }


class FakeClient:
    def __init__(self, videos=None, search_items=None, upload_items=None, budget=10_000,
                 page_token=None):
        self.videos = videos or {}
        self.search_items = search_items or []
        self.upload_items = upload_items or []
        self.used = 0
        self.budget = budget
        self.calls = 0
        self.searches: list[str] = []
        self.page_token = page_token
        self.pages: list[str | None] = []

    @property
    def remaining(self):
        return max(0, self.budget - self.used)

    def video_details(self, video_ids):
        self.used += api.COST["videos"]
        self.calls += 1
        return {vid: self.videos[vid] for vid in video_ids if vid in self.videos}

    def search(self, query, max_results=25, page_token=None, published_after=None,
               published_before=None, order="date", channel_id=None):
        self.used += api.COST["search"]
        self.calls += 1
        self.searches.append(query)
        self.pages.append(page_token)
        payload = {"items": self.search_items}
        if self.page_token:
            payload["nextPageToken"] = self.page_token
        return payload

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
            "ON_AIR_PATH": root / "data" / "on-air.json",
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
        # The archive stores the Seoul day and keeps the exact upload instant.
        self.assertEqual(record["date"], "2026-12-25")
        self.assertEqual(record["published_at"], "2026-12-24T15:00:00Z")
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

    def test_a_running_stream_is_not_archived(self):
        # A live red carpet reports PT0S until it ends; the archive keeps only
        # finished videos, so the row is picked up on a later sweep instead.
        collector = api_collect.Collector(FakeClient())
        collector.add_candidate({"video_id": "muZvPT0U-u8"})
        client = FakeClient(videos={"muZvPT0U-u8": video_item(
            "muZvPT0U-u8", title="2026 GAYO DAEJEON 30 - DAY 2 Red Carpet", duration="PT0S")})
        self.assertIsNone(api_records.build_api_record(client.videos["muZvPT0U-u8"]))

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
            "channel": "SBS Entertainment", "date": "2026-12-25", "group": "IVE",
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
    def test_search_runs_the_queries_that_waited_longest(self):
        client = FakeClient()
        collector = api_collect.Collector(client)
        collector.search_matrix(limit=3)
        cursor = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertEqual(sorted(cursor["query_last_run"]), sorted(api_collect.QUERY_MATRIX[:3]))
        self.assertEqual(cursor["query_total"], len(api_collect.QUERY_MATRIX))
        self.assertEqual(len(client.searches), 3)

        client2 = FakeClient()
        api_collect.Collector(client2).search_matrix(limit=2)
        self.assertEqual(client2.searches, list(api_collect.QUERY_MATRIX[3:5]))

    def test_wide_search_shares_the_tail_with_the_keyword_net(self):
        client = FakeClient()
        api_collect.Collector(client).search_matrix(limit=10)
        self.assertEqual(len(client.searches), 10)
        core = client.searches[: 10 - api_collect.EXTENDED_SHARE]
        net = client.searches[10 - api_collect.EXTENDED_SHARE :]
        self.assertEqual(core, list(api_collect.QUERY_MATRIX[: len(core)]))
        self.assertTrue(all(query in collector_queries.EXTENDED_QUERIES for query in net))
        cursor = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertEqual(sorted(cursor["net_last_run"]), sorted(net))
        self.assertEqual(cursor["net_total"], len(collector_queries.EXTENDED_QUERIES))
        # The two cursors stay apart, so the net never ages a core query.
        self.assertEqual(set(cursor["query_last_run"]), set(core))

    def test_narrow_search_keeps_every_unit_for_the_core_matrix(self):
        client = FakeClient()
        api_collect.Collector(client).search_matrix(limit=2)
        self.assertEqual(client.searches, list(api_collect.QUERY_MATRIX[:2]))
        cursor = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertEqual(cursor["net_last_run"], {})

    def test_search_prefers_the_stalest_query(self):
        stale = "SBS 가요대전 IVE"
        cursor = {"query_last_run": {query: 2_000_000_000.0 for query in api_collect.QUERY_MATRIX}}
        cursor["query_last_run"][stale] = 1_000_000_000.0
        self.paths["CURSOR_PATH"].write_text(json.dumps(cursor), encoding="utf-8")
        client = FakeClient()
        api_collect.Collector(client).search_matrix(limit=1)
        self.assertEqual(client.searches, [stale])
        saved = json.loads(self.paths["CURSOR_PATH"].read_text(encoding="utf-8"))
        self.assertGreater(saved["query_last_run"][stale], 1_000_000_000.0)

    def test_dry_run_writes_no_archive_and_no_cursor(self):
        client = FakeClient(videos={"I0jBR1dg2AY": video_item("I0jBR1dg2AY", title="안유진 - 화이트")})
        collector = api_collect.Collector(client, dry_run=True)
        collector.add_candidate({"video_id": "I0jBR1dg2AY"})
        self.assertEqual(collector.publish(), 0)
        self.assertEqual(self.contents(), [])
        collector.search_matrix(limit=1)
        self.assertFalse(self.paths["CURSOR_PATH"].exists())


class FastUploadScopeTest(CollectorTestCase):
    """The ten-minute uploads check must touch only the handles it was given:
    every extra handle is a unit, and an unresolved one is a wasted lookup."""

    def test_handles_restrict_the_scan(self):
        seen = []
        collector = api_collect.Collector(FakeClient(), dry_run=True)
        collector.channel_uploads = lambda handles, per_channel=50: seen.extend(handles)
        saved_collector, saved_key = api_collect.Collector, api_collect.api_key
        api_collect.Collector = lambda client, dry_run=False: collector
        api_collect.api_key = lambda environ=None: "test-key"
        try:
            api_collect.main(["--uploads", "--handles", "@IVEstarship,@KiiiKiii_starship"])
        finally:
            api_collect.Collector, api_collect.api_key = saved_collector, saved_key
        self.assertEqual(seen, ["@IVEstarship", "@KiiiKiii_starship"])


class FastUploadRegistryTest(unittest.TestCase):
    def test_the_fast_path_handles_are_resolved(self):
        registry = json.loads((api_collect.ROOT / "data" / "youtube-channels.json").read_text(encoding="utf-8"))
        for handle in ("@IVEstarship", "@KiiiKiii_starship"):
            entry = registry.get(handle) or {}
            self.assertTrue(entry.get("uploads"), f"{handle} has no uploads playlist in the registry")


class BackfillReserveTest(CollectorTestCase):
    def test_backfill_stops_before_spending_the_details_reserve(self):
        client = FakeClient(budget=2600)
        api_collect.Collector(client).backfill(window_days=7)
        self.assertEqual(client.used, 2500)
        self.assertGreaterEqual(client.remaining, api_collect.DETAILS_RESERVE_UNITS)

    def test_search_stops_before_spending_the_details_reserve(self):
        client = FakeClient(budget=450)
        api_collect.Collector(client).search_matrix(limit=12)
        self.assertEqual(client.used, 300)
        self.assertGreaterEqual(client.remaining, api_collect.DETAILS_RESERVE_UNITS)

    def test_a_reserved_run_still_publishes_what_it_found(self):
        item = video_item("NEWVIDEO001", title="안유진 - 화이트 (White) (원곡 : 핑클)🎵")
        client = FakeClient(videos={"NEWVIDEO001": item},
                            search_items=[{"id": {"videoId": "NEWVIDEO001"},
                                           "snippet": {"title": item["snippet"]["title"],
                                                       "channelTitle": "SBS Entertainment",
                                                       "channelId": "UCmjNKt6kITwaZTqvWuaSPLg",
                                                       "publishedAt": "2026-12-24T15:00:00Z"}}],
                            budget=300)
        collector = api_collect.Collector(client)
        collector.backfill(window_days=7)
        self.assertEqual(client.used, 200)
        self.assertEqual(collector.publish(), 1)
        self.assertEqual([row["video_id"] for row in self.contents()], ["NEWVIDEO001"])


class BackfillCursorTest(CollectorTestCase):
    def test_cursor_advances_query_by_query_and_keeps_the_window(self):
        cursor_path = self.paths["CURSOR_PATH"]
        cursor_path.write_text(json.dumps({"backfill": {"window_end": "2026-12-20",
                                                        "query_index": 0, "page_token": None}}),
                               encoding="utf-8")
        client = FakeClient(budget=400)
        api_collect.Collector(client).backfill(window_days=7)
        cursor = json.loads(cursor_path.read_text(encoding="utf-8"))["backfill"]
        self.assertEqual(cursor["query_index"], 3)
        self.assertEqual(cursor["window_end"], "2026-12-20")
        self.assertFalse(cursor["completed"])

    def test_page_token_is_stored_so_the_next_run_resumes_mid_query(self):
        cursor_path = self.paths["CURSOR_PATH"]
        cursor_path.write_text(json.dumps({"backfill": {"window_end": "2026-12-20",
                                                        "query_index": 0, "page_token": None}}),
                               encoding="utf-8")
        client = FakeClient(budget=300, page_token="CAoQAA")
        api_collect.Collector(client).backfill(window_days=7)
        cursor = json.loads(cursor_path.read_text(encoding="utf-8"))["backfill"]
        self.assertEqual(cursor["query_index"], 0)
        self.assertEqual(cursor["page_token"], "CAoQAA")

        resumed = FakeClient(budget=300)
        api_collect.Collector(resumed).backfill(window_days=7)
        self.assertEqual(resumed.pages[0], "CAoQAA")

    def test_finished_window_moves_the_cursor_back_one_window(self):
        cursor_path = self.paths["CURSOR_PATH"]
        cursor_path.write_text(json.dumps({"backfill": {"window_end": "2026-12-20",
                                                        "query_index": 0, "page_token": None,
                                                        "queries": ["IVE"]}}),
                               encoding="utf-8")
        api_collect.Collector(FakeClient(budget=10_000)).backfill(window_days=7)
        cursor = json.loads(cursor_path.read_text(encoding="utf-8"))["backfill"]
        self.assertTrue(cursor["completed"])
        self.assertEqual(cursor["window_end"], "2026-12-13")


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
        # A stream that has not ended reports P0D. Archiving it would put a row
        # without a duration in the archive, so it waits for a later sweep.
        record = api_collect.build_api_record(
            video_item("I0jBR1dg2AY", title="안유진 - 화이트", duration="P0D"))
        self.assertIsNone(record)


class MeteredClient(FakeClient):
    """A client where each uploads-playlist read costs one unit."""

    def playlist_items(self, playlist_id, max_results=50, page_token=None):
        self.used += 1
        self.calls += 1
        return {"items": self.upload_items}


class UploadsReserveTest(CollectorTestCase):
    def test_the_sweep_keeps_units_for_the_publish_and_on_air_calls(self):
        handles = [f"@crew{i}" for i in range(5)]
        self.paths["CHANNELS_PATH"].write_text(
            json.dumps({h: {"uploads": "UU" + "b" * 22} for h in handles}), encoding="utf-8")
        client = MeteredClient(budget=5)
        collector = api_collect.Collector(client, dry_run=True)
        outcomes = collector.channel_uploads(handles, per_channel=1)
        self.assertGreaterEqual(client.remaining, 2)
        self.assertEqual(sum(1 for value in outcomes.values() if value == "checked"), 3)

    def test_the_reserve_grows_with_the_candidate_batches(self):
        handles = [f"@crew{i}" for i in range(4)]
        self.paths["CHANNELS_PATH"].write_text(
            json.dumps({h: {"uploads": "UU" + "b" * 22} for h in handles}), encoding="utf-8")
        client = MeteredClient(budget=4)
        collector = api_collect.Collector(client, dry_run=True)
        collector.candidates = {f"id{i}": {} for i in range(51)}
        outcomes = collector.channel_uploads(handles, per_channel=1)
        # 51 candidates need two batches, plus one for the on-air banner.
        self.assertGreaterEqual(client.remaining, 3)
        self.assertEqual(sum(1 for value in outcomes.values() if value == "checked"), 1)

    def test_a_cached_channel_does_not_need_the_resolution_unit(self):
        handles = ["@cached"]
        self.paths["CHANNELS_PATH"].write_text(
            json.dumps({"@cached": {"uploads": "UU" + "c" * 22}}), encoding="utf-8")
        client = MeteredClient(budget=3)
        collector = api_collect.Collector(client, dry_run=True)
        outcomes = collector.channel_uploads(handles, per_channel=1)
        self.assertEqual(outcomes, {"@cached": "checked"})
        self.assertEqual(client.remaining, 2)

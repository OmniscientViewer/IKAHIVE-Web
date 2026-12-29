"""The fan lane: who may publish, in which kind, and what is banned forever.

Four promises are pinned here.

1. A fan crew is a separate kind. It publishes into the archive, it is never
   official, and an unlisted id is still quarantined.
2. The Fan Contents tab is not fancam-only: every fan work about IVE or KiiiKiii
   enters already classified - 직캠, 팬 편집, 팬 창작물, 정보·분석, 무대 모음, 기타.
3. Relevance is proven by the title. A hashtag in the description is discovery,
   never evidence, because a multi-group crew tags every artist every time.
4. A fan's live broadcast, a re-upload of one and any edit cut from one are
   blocked forever: the id is remembered, held once, and never published again.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import api_collect
import api_records
import channel_registry
import fan_lane
import quarantine
import shorts_tabs
import quota_plan

ROOT = Path(__file__).resolve().parent
FAN_ID = "UCiKneqJRKYikYIK7tWb-N0w"  # Luz Liz, a fan crew held in quarantine until now
FAN_TITLE = "[4K] 261213 아이브 원영 (IVE Wonyoung) - 'REBEL HEART' 직캠"


def item(title: str, channel_id: str = FAN_ID, description: str = "IVE Wonyoung focus cam",
         live: dict | None = None, duration: str = "PT1M", published: str = "2026-12-13T09:00:00Z",
         video_id: str = "fanVideo001"):
    payload = {
        "id": video_id,
        "snippet": {
            "title": title,
            "description": description,
            "channelTitle": channel_registry.FAN_CHANNELS.get(channel_id, "unknown"),
            "channelId": channel_id,
            "publishedAt": published,
        },
        "contentDetails": {"duration": duration},
        "status": {"privacyStatus": "public"},
    }
    if live is not None:
        payload["liveStreamingDetails"] = live
    return payload


class FanChannelKindTest(unittest.TestCase):
    def test_a_fan_crew_is_its_own_kind(self):
        self.assertEqual(channel_registry.classify(FAN_ID), channel_registry.FAN)
        self.assertTrue(channel_registry.is_publishable(FAN_ID))
        self.assertFalse(channel_registry.is_official(FAN_ID))
        self.assertEqual(channel_registry.label_of(FAN_ID), "Luz Liz")

    def test_an_unlisted_channel_is_still_quarantined(self):
        self.assertEqual(channel_registry.classify("UCnotareviewedchannel00"), channel_registry.QUARANTINE)
        self.assertFalse(channel_registry.is_publishable("UCnotareviewedchannel00"))

    def test_a_reupload_channel_stays_quarantined(self):
        # 팬 재업로드 / 팬 편집 channels are the reason the fan kind exists.
        for channel_id in ("UCQP970WEadVV3rQZxL61sxg", "UC_25P_cVckNiZ-CtoWVjuMQ"):
            self.assertEqual(channel_registry.classify(channel_id), channel_registry.QUARANTINE)

    def test_the_registry_reports_the_fan_count(self):
        size = channel_registry.registry_size()
        self.assertEqual(size["fan"], len(channel_registry.FAN_CHANNELS))
        self.assertEqual(size["official"] + size["external"] + size["fan"] + size["quarantined"],
                         len(channel_registry.OFFICIAL_CHANNELS) + len(channel_registry.EXTERNAL_CHANNELS)
                         + len(channel_registry.FAN_CHANNELS) + len(channel_registry.QUARANTINED_CHANNELS))


class FanAdmissionTest(unittest.TestCase):
    def test_a_fancam_of_the_group_is_admitted(self):
        self.assertIsNone(fan_lane.refusal(FAN_TITLE, {}))

    def test_fan_content_beyond_fancams_is_admitted(self):
        # The tab is not a fancam tab; each of these is fan content about IVE.
        for title, kind in (
            ("아이브 2026 활동 총정리", "info"),
            ("IVE 무대 모음 | 2026", "stage"),
            ("아이브 팬메이드 패러디", "creative"),
            ("IVE 예쁜 장면 편집", "edit"),
            ("아이브 비하인드", "other"),
        ):
            decision = fan_lane.inspect(title, {})
            self.assertTrue(decision.ok, title)
            self.assertEqual(decision.kind, kind, title)

    def test_a_live_broadcast_is_refused(self):
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {"actualStartTime": "2026-12-13T09:00:00Z"}),
                         "fan-live")
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {"scheduledStartTime": "2026-12-20T09:00:00Z"}),
                         "fan-live")

    def test_a_clip_cut_from_a_fan_live_is_refused(self):
        self.assertEqual(fan_lane.refusal("아이브 원영 라방 하이라이트", {}), "fan-live-clip")
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {}, "라방에서 잘라낸 영상입니다"), "fan-live-clip")
        self.assertEqual(fan_lane.refusal("IVE 풀 라이브 다시보기", {}), "fan-live-clip")

    def test_a_concert_title_that_says_live_is_still_a_stage(self):
        for title in ("IVE 라이브 전체 직캠 4K", "IVE 콘서트 LIVE 4K", "KiiiKiii 풀 라이브 무대"):
            with self.subTest(title=title):
                self.assertIsNone(fan_lane.inspect(title).reason)

    def test_a_full_recording_of_a_platform_live_is_refused(self):
        for title in ("아이브 유튜브 라이브 전체", "KiiiKiii full live stream", "IVE 치지직 풀 라이브"):
            with self.subTest(title=title):
                self.assertEqual(fan_lane.inspect(title).reason, "fan-live-clip")

    def test_an_unrelated_upload_from_a_fan_channel_is_refused(self):
        self.assertEqual(fan_lane.refusal("오늘 날씨 어때", {}), "fan-title-unproven")

    def test_a_hashtag_in_the_description_is_not_evidence(self):
        # A multi-group channel lists every hashtag in every description.
        self.assertEqual(fan_lane.refusal("다른 그룹 직캠", {}, "#IVE #KiiiKiii #아이브 #키키"),
                         "fan-title-unproven")

    def test_a_group_word_needs_a_real_boundary(self):
        self.assertIsNone(fan_lane.relevance("LIVE STAGE 2026"))
        self.assertIsNone(fan_lane.relevance("DRIVE THRU"))
        self.assertIsNone(fan_lane.relevance("FIVE MINUTES OF FUN"))
        self.assertEqual(fan_lane.relevance("LIVE - IVE FAN CONCERT"), "IVE")

    def test_a_member_surname_is_not_a_member(self):
        # 이서진 and 이서현 are people, not 이서.
        self.assertIsNone(fan_lane.relevance("이서진 인터뷰"))
        self.assertIsNone(fan_lane.relevance("가을비 오는 날"))
        self.assertEqual(fan_lane.relevance("장원영 편집"), "IVE")


class FanBlockTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "fan-live-block.json"

    def tearDown(self):
        self.directory.cleanup()

    def test_a_block_is_written_once_and_read_back(self):
        self.assertEqual(fan_lane.block("abc123", "fan-live", path=self.path,
                                        channel_id=FAN_ID, title="IVE 라이브"), 1)
        self.assertEqual(fan_lane.block("abc123", "fan-live", path=self.path), 0)
        self.assertTrue(fan_lane.is_blocked("abc123", path=self.path))
        self.assertEqual(fan_lane.blocked_ids(path=self.path), {"abc123"})
        stored = json.loads(self.path.read_text(encoding="utf-8"))
        self.assertEqual(stored["items"][0]["channel_id"], FAN_ID)
        self.assertIn("blocked_at", stored["items"][0])

    def test_a_blocked_id_never_becomes_a_row_again(self):
        with mock.patch.object(api_records.fan_lane, "BLOCK_PATH", self.path), \
             mock.patch.object(api_records.fan_lane, "is_blocked",
                               lambda video_id: video_id == "fanVideo001"):
            self.assertEqual(api_records.rejection_reason(item(FAN_TITLE)), "off-topic")
            self.assertIsNone(api_records.build_api_record(item(FAN_TITLE)))


class FanRowTest(unittest.TestCase):
    def test_a_fan_fancam_becomes_a_fan_row(self):
        record = api_records.build_api_record(item(FAN_TITLE))
        self.assertIsNotNone(record)
        self.assertEqual(record["source_kind"], "fan")
        self.assertEqual(record["channel_id"], FAN_ID)
        self.assertEqual(record["group"], "IVE")
        self.assertEqual(record["member"], "장원영")
        self.assertEqual(record["duration_state"], "verified")
        self.assertEqual(record["fan_kind"], "fancam")

    def test_a_fan_edit_becomes_a_fan_row_with_its_kind(self):
        record = api_records.build_api_record(item("아이브 2026 활동 총정리", description="IVE recap"))
        self.assertIsNotNone(record)
        self.assertEqual(record["source_kind"], "fan")
        self.assertEqual(record["fan_kind"], "info")

    def test_a_fan_live_never_becomes_a_row(self):
        held = []
        blocked = []
        with mock.patch.object(api_records.quarantine, "hold_video",
                               lambda video_id, reason, **kw: held.append((video_id, reason))), \
             mock.patch.object(api_records.fan_lane, "block",
                               lambda video_id, reason, **kw: blocked.append((video_id, reason))):
            record = api_records.build_api_record(
                item("IVE 원영 라이브", live={"actualStartTime": "2026-12-13T09:00:00Z"}))
        self.assertIsNone(record)
        self.assertEqual(held, [("fanVideo001", "fan-live")])
        # Held once and also banned forever, so a later sweep cannot revive it.
        self.assertEqual(blocked, [("fanVideo001", "fan-live")])

    def test_a_keyword_in_the_description_alone_is_not_evidence(self):
        with mock.patch.object(api_records.quarantine, "hold_video", lambda *a, **kw: 0):
            with mock.patch.object(api_records.identity, "note_pending", lambda *a, **kw: 0):
                record = api_records.build_api_record(
                    item("다른 그룹 직캠", description="#IVE #KiiiKiii #아이브 #키키"))
        self.assertIsNone(record)

    def test_an_official_channel_is_not_touched_by_the_fan_gate(self):
        official = "UC-Fnix71vRP64WXeo0ikd0Q"
        record = api_records.build_api_record(item("IVE 'REBEL HEART' MV", channel_id=official,
                                                  description="IVE official music video"))
        self.assertIsNotNone(record)
        self.assertEqual(record["source_kind"], "official")
        self.assertIsNone(record.get("fan_kind"))

    def test_the_ytdlp_path_carries_the_same_kind(self):
        # The archive must not classify the same upload differently by collector.
        import collect_external
        candidate = {"video_id": "fanVideo002", "title": "IVE 무대 모음 2026",
                     "channel": "Luz Liz", "channel_id": FAN_ID, "duration": "PT2M"}
        with mock.patch.object(collect_external, "fetch_ytdlp_meta", lambda video_id: {}):
            record = collect_external.build_record(candidate, {"playable": True})
        self.assertIsNotNone(record)
        self.assertEqual(record["fan_kind"], "stage")


class FanShortsShelfTest(unittest.TestCase):
    def test_a_fan_row_is_never_filed_under_the_shorts_tab(self):
        record = {"video_id": "abc123", "title": "IVE 원영 직캠", "source_kind": "fan",
                  "url": "https://www.youtube.com/shorts/abc123", "shorts": True,
                  "shorts_bucket": "Official / Challenge"}
        shorts_tabs.apply_shorts_flag(record, format_probe={"shorts": True})
        self.assertFalse(record["shorts"])
        self.assertNotIn("shorts_bucket", record)
        self.assertEqual(record["url"], "https://www.youtube.com/watch?v=abc123")

    def test_the_archive_keeps_no_fan_row_in_the_shorts_tab(self):
        rows = json.loads((Path(__file__).resolve().parent / "contents.json").read_text(encoding="utf-8"))
        offenders = [row["video_id"] for row in rows
                     if str(row.get("source_kind") or "") == "fan" and (row.get("shorts") or row.get("shorts_bucket"))]
        self.assertEqual(offenders, [])


class FanRequeueTest(unittest.TestCase):
    def test_only_unknown_channel_holds_of_fan_crews_are_settled(self):
        queue = {"items": [
            {"video_id": "fan1", "channel_id": FAN_ID, "reason": "미등록 채널"},
            {"video_id": "fan2", "channel_id": FAN_ID, "reason": "팬 재업로드"},
            {"video_id": "other", "channel_id": "UCzd95ubjsLjmp6j-l0WbZeA", "reason": "미등록 채널"},
        ]}
        collector = api_collect.Collector(mock.Mock(), dry_run=True)
        with mock.patch.object(api_collect.quarantine, "load", lambda path=None: queue):
            self.assertEqual(collector.requeue_fan_holds(), 1)
        self.assertEqual(list(collector.candidates), ["fan1"])

    def test_a_hold_of_a_channel_reviewed_since_is_settled(self):
        # The channel was unknown when the upload was met; it is a reviewed
        # publisher now, so the backlog is settled instead of waiting forever.
        external = next(iter(channel_registry.EXTERNAL_CHANNELS))
        queue = {"items": [{"video_id": "ext1", "channel_id": external, "reason": "미등록 채널",
                            "title": "IVE 스튜디오 비하인드"}]}
        collector = api_collect.Collector(mock.Mock(), dry_run=True)
        with mock.patch.object(api_collect.quarantine, "load", lambda path=None: queue):
            self.assertEqual(collector.requeue_fan_holds(), 1)
        self.assertEqual(list(collector.candidates), ["ext1"])

    def test_an_unproven_fan_title_stays_held(self):
        # fan-title-unproven is re-read only when the evidence rule now proves the
        # group: re-submitting every other artist's fancam would waste units.
        queue = {"items": [
            {"video_id": "other1", "channel_id": FAN_ID, "reason": "fan-title-unproven",
             "title": "BABYMONSTER ASA 직캠"},
            {"video_id": "ours1", "channel_id": FAN_ID, "reason": "fan-title-unproven",
             "title": FAN_TITLE},
        ]}
        collector = api_collect.Collector(mock.Mock(), dry_run=True)
        with mock.patch.object(api_collect.quarantine, "load", lambda path=None: queue):
            self.assertEqual(collector.requeue_fan_holds(), 1)
        self.assertEqual(list(collector.candidates), ["ours1"])

    def test_an_examined_hold_leaves_the_queue_even_when_nothing_is_published(self):
        directory = tempfile.mkdtemp()
        path = Path(directory) / "quarantine.json"
        quarantine.hold([{"video_id": "fan1", "reason": "미등록 채널"}], path=path)
        target = path
        collector = api_collect.Collector(mock.Mock(), dry_run=False)
        collector.candidates = {"fan1": {"video_id": "fan1"}}
        collector.requeued = ["fan1"]
        collector.client.video_details.return_value = {
            "fan1": {"id": "fan1", "snippet": {"title": "다른 아티스트 직캠", "channelId": FAN_ID},
                     "contentDetails": {"duration": "PT1M"}, "status": {"privacyStatus": "public"}},
        }
        real_release = quarantine.release
        recorder = mock.Mock(side_effect=lambda ids, path=None: real_release(ids, path=path or target))
        with mock.patch.object(api_collect.quarantine, "release", recorder), \
                mock.patch.object(api_collect, "ON_AIR_PATH", Path(directory) / "on-air.json"):
            self.assertEqual(collector.publish(), 0)
        self.assertEqual(recorder.call_args.args[0], ["fan1"])
        self.assertEqual(quarantine.held_ids(path=path), set())

    def test_a_settled_hold_leaves_the_queue(self):
        directory = tempfile.mkdtemp()
        path = Path(directory) / "quarantine.json"
        quarantine.hold([{"video_id": "fan1", "reason": "미등록 채널"},
                         {"video_id": "fan2", "reason": "미등록 채널"}], path=path)
        self.assertEqual(quarantine.release(["fan1"], path=path), 1)
        self.assertEqual(quarantine.held_ids(path=path), {"fan2"})


class FanRotationTest(unittest.TestCase):
    def test_the_crew_waiting_longest_is_read_first(self):
        ids = ["A", "B", "C", "D"]
        self.assertEqual(api_collect.pick_fan_channels(ids, {}, 2), ["A", "B"])
        checked = {"A": "2026-12-29T10:00:00Z", "B": "2026-12-29T11:00:00Z"}
        self.assertEqual(api_collect.pick_fan_channels(ids, checked, 2), ["C", "D"])
        checked = {"A": "2026-12-29T10:00:00Z", "B": "2026-12-29T11:00:00Z",
                   "C": "2026-12-29T12:00:00Z", "D": "2026-12-29T13:00:00Z"}
        self.assertEqual(api_collect.pick_fan_channels(ids, checked, 2), ["A", "B"])

    def test_a_starved_group_is_preferred_at_the_waterline(self):
        ids = ["IVE1", "IVE2", "KIII1", "KIII2"]
        groups = {"IVE1": "IVE", "IVE2": "IVE", "KIII1": "KiiiKiii", "KIII2": "KiiiKiii"}
        checked = {"IVE1": "2026-12-29T10:00:00Z", "IVE2": "2026-12-29T10:00:00Z"}
        picked = api_collect.pick_fan_channels(ids, checked, 2, groups.get, ["IVE", "IVE"])
        self.assertEqual(picked[0], "KIII1")
        self.assertEqual(sorted(picked), ["KIII1", "KIII2"])

    def test_a_run_reads_two_newest_and_one_history_page(self):
        seen = []
        fake_client = mock.Mock()
        fake_client.playlist_items = lambda playlist, max_results=0, page_token=None: (
            seen.append(playlist), {"items": []})[1]
        collector = api_collect.Collector(fake_client, dry_run=True)
        with mock.patch.object(api_collect, "load_json", lambda path, default=None: {}), \
             mock.patch.object(api_collect, "save_json", lambda path, payload: None):
            collector.fan_uploads(per_run=2, min_interval=0)
        self.assertEqual(len(seen), 3)
        roster = sorted(channel_registry.FAN_CHANNELS)
        self.assertEqual(seen[:2], ["UU" + roster[0][2:], "UU" + roster[1][2:]])
        self.assertNotIn(seen[2], seen[:2])

    def test_history_pages_are_kept_per_channel(self):
        saved = {}
        fake_client = mock.Mock()
        fake_client.playlist_items = lambda playlist, max_results=0, page_token=None: {
            "items": [], "nextPageToken": f"next-{page_token or 'first'}"}
        collector = api_collect.Collector(fake_client, dry_run=False)
        cursor = {}
        with mock.patch.object(api_collect, "load_json", lambda path, default=None: cursor), \
             mock.patch.object(api_collect, "save_json", lambda path, payload: saved.update(payload)):
            collector.fan_history(channels=[FAN_ID], pages=1)
        self.assertEqual(saved["fan_history"][FAN_ID], "next-first")
        self.assertIn(FAN_ID, saved["fan_history_at"])

    def test_the_schedule_gate_respects_the_interval(self):
        collector = api_collect.Collector(mock.Mock(), dry_run=True)
        callback = mock.Mock(return_value={"items": []})
        collector.client.playlist_items = callback
        cursor = {"fan_at": "2999-01-01T00:00:00Z"}
        with mock.patch.object(api_collect, "load_json", lambda path, default=None: cursor):
            collector.fan_uploads(per_run=2, min_interval=175)
        self.assertEqual(callback.call_count, 0)

    def test_the_fan_lane_fits_the_published_quota_plan(self):
        plan = quota_plan.JOBS["fan_uploads"]
        self.assertEqual(plan["workflow"], "auto-sync")
        # Two newest reads plus one history page.
        self.assertGreaterEqual(plan["budget"], 3)
        self.assertLessEqual(plan["runs_per_day"] * (plan["budget"] + plan["detail"]), 24)
        self.assertTrue(quota_plan.check()["ok"], json.dumps(quota_plan.check(), ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()

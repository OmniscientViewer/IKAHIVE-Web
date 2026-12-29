"""The fan lane: who may publish, what must be refused, and what it costs.

Three promises are pinned here.

1. A fan crew is a separate kind. It publishes into the archive, it is never
   official, and an unlisted id is still quarantined.
2. A fan upload enters only when its own title is a fancam of the group, and a
   fan's live broadcast - or a clip cut from one - never enters at all.
3. The rotation stays inside the units ``quota_plan.py`` promised.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path
from unittest import mock

import api_collect
import api_records
import channel_registry
import fan_lane
import quota_plan

ROOT = Path(__file__).resolve().parent
FAN_ID = "UCiKneqJRKYikYIK7tWb-N0w"  # Luz Liz, a fan crew held in quarantine until now
FAN_TITLE = "[4K] 261213 아이브 원영 (IVE Wonyoung) - 'REBEL HEART' 직캠"


def item(title: str, channel_id: str = FAN_ID, description: str = "IVE Wonyoung focus cam",
         live: dict | None = None, duration: str = "PT1M", published: str = "2026-12-13T09:00:00Z"):
    payload = {
        "id": "fanVideo001",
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

    def test_a_live_broadcast_is_refused(self):
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {"actualStartTime": "2026-12-13T09:00:00Z"}),
                         "fan-live")
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {"scheduledStartTime": "2026-12-20T09:00:00Z"}),
                         "fan-live")

    def test_a_clip_cut_from_a_fan_live_is_refused(self):
        self.assertEqual(fan_lane.refusal("아이브 원영 라방 하이라이트", {}), "fan-live-clip")
        self.assertEqual(fan_lane.refusal(FAN_TITLE, {}, "라방에서 잘라낸 영상입니다"), "fan-live-clip")

    def test_a_plain_upload_from_a_fan_channel_is_refused(self):
        self.assertEqual(fan_lane.refusal("아이브 원영 브이로그", {}), "fan-not-fancam")
        self.assertEqual(fan_lane.refusal("오늘 날씨 어때", {}), "fan-not-fancam")


class FanRowTest(unittest.TestCase):
    def test_a_fan_fancam_becomes_a_fan_row(self):
        record = api_records.build_api_record(item(FAN_TITLE))
        self.assertIsNotNone(record)
        self.assertEqual(record["source_kind"], "fan")
        self.assertEqual(record["channel_id"], FAN_ID)
        self.assertEqual(record["group"], "IVE")
        self.assertEqual(record["member"], "장원영")
        self.assertEqual(record["duration_state"], "verified")

    def test_a_fan_live_never_becomes_a_row(self):
        held = []
        with mock.patch.object(api_records.quarantine, "hold_video",
                               lambda video_id, reason, **kw: held.append((video_id, reason))):
            record = api_records.build_api_record(
                item("IVE 원영 라이브", live={"actualStartTime": "2026-12-13T09:00:00Z"}))
        self.assertIsNone(record)
        self.assertEqual(held, [("fanVideo001", "fan-live")])

    def test_a_keyword_in_the_description_alone_is_not_evidence(self):
        # A multi-group channel lists every hashtag in every description.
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


class FanRotationTest(unittest.TestCase):
    def test_each_run_walks_two_channels_and_wraps(self):
        seen = []
        fake_client = mock.Mock()
        fake_client.playlist_items = lambda playlist, max_results=0: (
            seen.append(playlist), {"items": []})[1]
        collector = api_collect.Collector(fake_client, dry_run=True)
        with mock.patch.object(api_collect, "load_json", lambda path, default=None: {}), \
             mock.patch.object(api_collect, "save_json", lambda path, payload: None):
            collector.fan_uploads(per_run=2, min_interval=0)
            collector.fan_uploads(per_run=2, min_interval=0)
        ids = list(channel_registry.FAN_CHANNELS)
        self.assertEqual(seen[0], "UU" + ids[0][2:])
        self.assertEqual(seen[1], "UU" + ids[1][2:])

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
        self.assertLessEqual(plan["runs_per_day"] * (plan["budget"] + plan["detail"]), 24)
        self.assertTrue(quota_plan.check()["ok"], json.dumps(quota_plan.check(), ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()

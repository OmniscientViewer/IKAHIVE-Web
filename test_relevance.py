"""Filtering contracts for the second half of the gate: is the video about us?"""

import json
import unittest
from pathlib import Path
from unittest import mock

import api_records
import channel_registry
import collect_izone_shorts
import relevance

ROOT = Path(__file__).resolve().parent
IVE_CHANNEL = "UC-Fnix71vRP64WXeo0ikd0Q"
KBS_KPOP = "UCeLPm9yH_a_QH8n6445G-Ow"
FAN_CHANNEL = "UCQP970WEadVV3rQZxL61sxg"


def row(**kwargs):
    base = {"video_id": "abcdefghijk", "title": "", "description": "", "channel": "",
            "channel_id": "", "member": "", "group": "IVE", "category": ""}
    base.update(kwargs)
    return base


class RelevanceTest(unittest.TestCase):
    def test_official_channel_needs_no_group_word(self):
        verdict = relevance.check(row(channel_id=IVE_CHANNEL, title="DANCING ALONE", channel="KiiiKiii"))
        self.assertTrue(verdict.relevant)
        self.assertEqual(verdict.strength, relevance.STRONG)

    def test_external_channel_with_group_name_passes(self):
        verdict = relevance.check(row(channel_id=KBS_KPOP, channel="KBS Kpop",
                                     title="[K-Fancam] 아이브 가을 'Looks Can Kill'"))
        self.assertTrue(verdict.relevant)

    def test_external_channel_without_evidence_is_held(self):
        verdict = relevance.check(row(channel_id=KBS_KPOP, channel="KBS Kpop",
                                     title="2026 Music Bank Top 100 Stages", description="가을 노래 모음"))
        self.assertFalse(verdict.relevant)
        self.assertIn("evidence", verdict.reason)

    def test_fan_channel_is_never_relevant(self):
        verdict = relevance.check(row(channel_id=FAN_CHANNEL, channel="아이브", title="IVE 아이브 직캠"))
        self.assertFalse(verdict.relevant)
        self.assertIn("not approved", verdict.reason)

    def test_unregistered_channel_is_held(self):
        verdict = relevance.check(row(channel_id="UCnobody00000000000000", channel="누구", title="IVE 무대"))
        self.assertFalse(verdict.relevant)

    def test_izone_archive_row_survives(self):
        verdict = relevance.check(row(channel_id=KBS_KPOP, channel="KBS Kpop",
                                      title="IZ*ONE (아이즈원) - Sequence Dance Practice"))
        self.assertTrue(verdict.relevant)


class IzoneCollectorGateTest(unittest.TestCase):
    """collect_izone_shorts must decide by channel id, not by the uploaded name."""

    def build(self, channel_id, channel="official IZ*ONE", title="IZ*ONE (아이즈원) - Sequence"):
        player = {"details": {"title": title, "shortDescription": "안유진 장원영", "author": channel,
                              "channelId": channel_id, "lengthSeconds": "42"},
                  "micro": {"publishDate": "2020-12-01", "ownerChannelName": channel},
                  "playable": True}
        probe = {"shorts": True}
        candidate = {"video_id": "abcdefghijk", "title": title, "channel": channel, "description": ""}
        return player, probe, candidate

    def test_fan_channel_is_quarantined(self):
        player, probe, candidate = self.build(FAN_CHANNEL, channel="아이브")
        with mock.patch.object(collect_izone_shorts.quarantine, "hold_video") as held:
            self.assertIsNone(collect_izone_shorts.build_short_record(candidate, player, probe))
        self.assertTrue(held.called)
        self.assertEqual(held.call_args[0][0], "abcdefghijk")
        self.assertTrue(held.call_args[0][1])

    def test_missing_channel_id_is_quarantined(self):
        player, probe, candidate = self.build("")
        with mock.patch.object(collect_izone_shorts.quarantine, "hold_video") as held:
            self.assertIsNone(collect_izone_shorts.build_short_record(candidate, player, probe))
        self.assertTrue(held.called)

    def test_official_channel_row_carries_id_and_kind(self):
        player, probe, candidate = self.build("UCe_oTYByLWQYCUmgmOMU_xw")
        record = collect_izone_shorts.build_short_record(candidate, player, probe)
        self.assertIsNotNone(record)
        self.assertEqual(record["channel_id"], "UCe_oTYByLWQYCUmgmOMU_xw")
        self.assertEqual(record["source_kind"], channel_registry.OFFICIAL)
        self.assertEqual(record["category"], "official IZ*ONE")


class NewCollectorCannotPublishUnknownChannelsTest(unittest.TestCase):
    def test_api_records_refuses_unregistered_uploader(self):
        import api_records
        item = {
            "id": "abcdefghijk",
            "snippet": {"title": "IVE 아이브 'XOXZ'", "description": "안유진", "channelTitle": "아이브 팬채널",
                        "channelId": FAN_CHANNEL, "publishedAt": "2026-12-01T00:00:00Z"},
            "contentDetails": {"duration": "PT3M2S"},
            "status": {"privacyStatus": "public"},
        }
        with mock.patch("quarantine.hold_video") as held:
            self.assertIsNone(api_records.build_api_record(item))
        self.assertTrue(held.called)


if __name__ == "__main__":
    unittest.main()


class MultiActChannelTest(unittest.TestCase):
    """An agency uploads for every act it manages, so its name proves nothing."""

    def test_agency_upload_without_group_evidence_is_blocked(self):
        row = {
            "video_id": "aaaaaaaaaaa",
            "title": "CRAVITY 크래비티 'LOUDER' MV",
            "description": "CRAVITY Official http://twitter.com/CRAVITYstarship",
            "channel": "STARSHIP",
            "channel_id": "UC_agency_id",
            "group": "IVE",
            "member": "가을, 안유진",
        }
        with mock.patch.object(channel_registry, "classify", return_value=channel_registry.OFFICIAL), \
             mock.patch.object(channel_registry, "publisher_kind", return_value="agency"):
            self.assertTrue(relevance.blocks(row))

    def test_agency_upload_that_names_the_group_survives(self):
        row = {
            "video_id": "bbbbbbbbbbb",
            "title": "[펩시 X 아이브] 펩제라로 즐겨봐!",
            "description": "STARSHIP",
            "channel": "STARSHIP",
            "channel_id": "UC_agency_id",
            "group": "IVE",
        }
        with mock.patch.object(channel_registry, "classify", return_value=channel_registry.OFFICIAL), \
             mock.patch.object(channel_registry, "publisher_kind", return_value="agency"):
            verdict = relevance.check(row)
        self.assertTrue(verdict.relevant)
        self.assertEqual(verdict.groups, ("IVE",))


class SeriesEvidenceTest(unittest.TestCase):
    """A show proven once keeps its episodes, but never dictates their group."""

    def test_episode_without_its_own_evidence_rides_on_the_series(self):
        proven = {"video_id": "ccccccccccc", "title": "지구오락실2 EP.1", "description": "",
                  "channel": "tvN Joy", "channel_id": "UC_tvn", "group": "IVE",
                  "description_hashtags": ["#뿅뿅지구오락실2"], "member": "안유진"}
        sibling = {"video_id": "ddddddddddd", "title": "지구오락실2 EP.7", "description": "",
                   "channel": "tvN Joy", "channel_id": "UC_tvn", "group": "IVE",
                   "description_hashtags": ["#뿅뿅지구오락실2"], "member": None}
        with mock.patch.object(channel_registry, "classify", return_value=channel_registry.EXTERNAL):
            series = relevance.series_evidence([proven, sibling])
            self.assertTrue(relevance.check(sibling, series).relevant)

    def test_generic_hashtag_is_not_a_series(self):
        row = {"video_id": "eeeeeeeeeee", "title": "무대", "description": "",
               "description_hashtags": ["#Shorts"], "channel": "KBS Kpop",
               "channel_id": "UC_kbs", "group": "IVE"}
        self.assertEqual(relevance.series_key(row), "")


class IngestGateTest(unittest.TestCase):
    """A held video does not come back, and an agency name proves nothing at ingest."""

    def _item(self, video_id, title, channel_id="UCmjNKt6kITwaZTqvWuaSPLg",
              channel="SBS Entertainment", description="2026 SBS 가요대전"):
        return {
            "id": video_id,
            "snippet": {"title": title, "channelTitle": channel, "channelId": channel_id,
                        "description": description, "publishedAt": "2026-12-24T15:00:00Z"},
            "contentDetails": {"duration": "PT3M12S"},
            "status": {"privacyStatus": "public"},
            "liveStreamingDetails": {},
        }

    def tearDown(self):
        api_records._held = None

    def test_a_held_video_is_not_built_again(self):
        api_records._held = {"abcdefghijk"}
        self.assertIsNone(api_records.build_api_record(self._item("abcdefghijk", "IVE 아이브 무대")))

    def test_agency_channel_name_is_not_group_evidence(self):
        with mock.patch.object(channel_registry, "classify", return_value=channel_registry.OFFICIAL), \
             mock.patch.object(channel_registry, "publisher_kind", return_value="agency"), \
             mock.patch.object(api_records, "held_ids", return_value=set()):
            record = api_records.build_api_record(
                self._item("bbbbbbbbbbb", "CRAVITY 크래비티 'LOUDER' MV", channel="STARSHIP"))
        self.assertIsNone(record, "an agency upload about another act must not be published")

    def test_agency_upload_about_the_group_is_kept(self):
        with mock.patch.object(channel_registry, "classify", return_value=channel_registry.OFFICIAL), \
             mock.patch.object(channel_registry, "publisher_kind", return_value="agency"), \
             mock.patch.object(api_records, "held_ids", return_value=set()):
            record = api_records.build_api_record(
                self._item("ccccccccccc", "[펩시 X 아이브] 펩제라로 즐겨봐! 15s", channel="STARSHIP",
                           description="아이브와 함께하는 펩시"))
        self.assertIsNotNone(record)
        self.assertIn("IVE", record["group"])


class DeviceReportTest(unittest.TestCase):
    """The five rows the Galaxy S23+ run surfaced, as a fixed contract."""

    FAN_BUBBLE = "UCCAWHeiy1vOexwlLVz_lHWw"

    def rows(self):
        data = {}
        for name in ("contents.json", "videos.json", "youtube_lives.json"):
            for row in json.loads((ROOT / name).read_text(encoding="utf-8")):
                data[row["video_id"]] = row
        return data

    def held(self):
        payload = json.loads((ROOT / "data" / "quarantine.json").read_text(encoding="utf-8"))
        return {item["video_id"]: item for item in payload["items"]}

    def test_the_2016_word_game_and_the_multitap_clip_are_held(self):
        rows, held = self.rows(), self.held()
        for video_id in ("VFR8f2mo6jk", "-bPGTJWeoUo"):
            self.assertNotIn(video_id, rows)
            self.assertIn(video_id, held)
            self.assertTrue(held[video_id]["reason"].strip())

    def test_paid_bubble_reuploads_are_held(self):
        rows, held = self.rows(), self.held()
        for video_id in ("oDgSSqnkiFY", "Y1Nbpj_eWV8"):
            self.assertNotIn(video_id, rows, "a paid Bubble LIVE repost must not be listed")
            self.assertIn(video_id, held)

    def test_the_reupload_channel_is_quarantined_with_its_own_reason(self):
        self.assertEqual(channel_registry.classify(self.FAN_BUBBLE), channel_registry.QUARANTINE)
        self.assertIn("재업로드", channel_registry.quarantine_reason(self.FAN_BUBBLE))

    def test_a_paid_live_repost_is_refused_on_any_outside_channel(self):
        verdict = relevance.check(row(channel_id=KBS_KPOP, channel="KBS Kpop",
                                     title="[SUB] 260724 KiiiKiii Bubble LIVE, HAUM"))
        self.assertFalse(verdict.relevant)
        self.assertIn("Bubble", verdict.reason)

    def test_ordinary_broadcast_mention_of_a_paid_ad_is_kept(self):
        verdict = relevance.check(row(channel_id=KBS_KPOP, channel="KBS Kpop",
                                     title="키키의 이름으로 매점가요 랭킹을 접수하겠다 #유료광고포함 #인기가요"))
        self.assertTrue(verdict.relevant)

    def test_the_mirotic_broadcast_clips_are_still_archived(self):
        rows = self.rows()
        for video_id in ("Eb7LfphXmgc", "WHBO5jQANlc"):
            self.assertIn(video_id, rows, "a broadcaster clip is archived, not dropped")
            self.assertEqual(rows[video_id]["source_kind"], channel_registry.EXTERNAL)

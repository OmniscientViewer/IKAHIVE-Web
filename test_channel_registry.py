"""The archive may only publish what an allowed channel published.

These tests read the real archive files. If a fan channel, an impostor, another
artist or an unreviewed channel ever reaches ``contents.json`` again, one of them
fails, and the failure names the channel id.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts import classify_uploaders
import api_records
import channel_registry as registry
import quarantine

ROOT = Path(__file__).resolve().parent
SOURCES = ("contents.json", "videos.json", "youtube_lives.json")
SHORTS_LABELS = {"Official / Challenge", "Stage", "Variety", "Behind / Teaser"}

FAN_CHANNEL = "UCQP970WEadVV3rQZxL61sxg"        # 아이브 (@아이브ii), fan re-upload
IMPOSTOR_CHANNEL = "UCjsKeCQnZFP7dTM0pdu3MZw"   # STARSHIP Ent (@starship_notofficial)
OFFICIAL_CHANNEL = "UC-Fnix71vRP64WXeo0ikd0Q"   # IVE (@ivestarship)


def rows(name: str) -> list[dict]:
    parsed = json.loads((ROOT / name).read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def api_item(channel_id: str, channel: str, title: str = "IVE 아이브 'ATTENTION' MV") -> dict:
    return {
        "id": "AAAAAAAAAAA",
        "snippet": {
            "title": title,
            "description": "IVE 공식 뮤직비디오",
            "channelId": channel_id,
            "channelTitle": channel,
            "publishedAt": "2026-12-20T09:00:00Z",
        },
        "contentDetails": {"duration": "PT3M20S"},
        "status": {"privacyStatus": "public"},
    }


class RegistryTest(unittest.TestCase):
    def test_the_lists_do_not_overlap(self):
        official = set(registry.OFFICIAL_CHANNELS)
        external = set(registry.EXTERNAL_CHANNELS)
        held = set(registry.QUARANTINED_CHANNELS)
        self.assertEqual(official & external, set())
        self.assertEqual(official & held, set())
        self.assertEqual(external & held, set())

    def test_an_unlisted_channel_is_quarantined(self):
        self.assertEqual(registry.classify("UCnobodyhasreviewedthis"), registry.QUARANTINE)
        self.assertEqual(registry.classify(""), registry.QUARANTINE)
        self.assertFalse(registry.is_publishable(None))

    def test_the_group_channels_are_official(self):
        self.assertEqual(registry.group_of(OFFICIAL_CHANNEL), "IVE")
        self.assertEqual(registry.group_of("UCaHwGJXFb28TekZMf7iFg5Q"), "KiiiKiii")
        self.assertTrue(registry.is_official(OFFICIAL_CHANNEL))

    def test_a_broadcaster_is_external_not_official(self):
        kbs = "UCeLPm9yH_a_QH8n6445G-Ow"
        self.assertEqual(registry.classify(kbs), registry.EXTERNAL)
        self.assertTrue(registry.is_publishable(kbs))
        self.assertFalse(registry.is_official(kbs))

    def test_a_fan_reupload_or_impostor_channel_is_never_publishable(self):
        for channel_id in (FAN_CHANNEL, IMPOSTOR_CHANNEL):
            self.assertEqual(registry.classify(channel_id), registry.QUARANTINE)
            self.assertTrue(registry.quarantine_reason(channel_id))


class PublishedRowsTest(unittest.TestCase):
    def test_every_row_names_the_uploader_that_published_it(self):
        for name in SOURCES:
            for row in rows(name):
                channel_id = row.get("channel_id")
                self.assertTrue(channel_id, f"{name} {row.get('video_id')} has no channel_id")
                self.assertIn(
                    registry.classify(channel_id),
                    {registry.OFFICIAL, registry.EXTERNAL, registry.FAN},
                    f"{name} {row.get('video_id')} comes from {channel_id} ({row.get('channel')})",
                )

    def test_source_kind_matches_the_registry(self):
        for name in SOURCES:
            for row in rows(name):
                self.assertEqual(row.get("source_kind"), registry.classify(row.get("channel_id")),
                                 f"{name} {row.get('video_id')}")

    def test_no_row_from_a_held_channel_is_published(self):
        held = set(registry.QUARANTINED_CHANNELS)
        for name in SOURCES:
            leaked = [row for row in rows(name) if row.get("channel_id") in held]
            self.assertEqual(leaked, [], name)

    def test_the_held_rows_are_kept_in_the_quarantine_file(self):
        payload = json.loads((ROOT / "data" / "quarantine.json").read_text(encoding="utf-8"))
        items = payload.get("items") or []
        self.assertGreater(len(items), 0)
        published = {row.get("video_id") for name in SOURCES for row in rows(name)}
        for item in items:
            self.assertTrue(item.get("reason"), item.get("video_id"))
            self.assertNotIn(item["video_id"], published)
            # Existing archived rows must retain their full snapshots. Newly
            # declined candidates have not been published or constructed yet,
            # so they preserve verified discovery metadata instead.
            if item.get("source") in SOURCES:
                self.assertTrue(item.get("row"), item["video_id"])
                self.assertEqual(item["row"].get("video_id"), item["video_id"])
            elif item.get("row"):
                self.assertEqual(item["row"].get("video_id"), item["video_id"])
            else:
                self.assertIn(item.get("source"), {"api", "collect_external"})
                for field in ("channel_id", "channel", "title", "held_at"):
                    self.assertTrue(item.get(field), f"{item['video_id']}: {field}")
        self.assertEqual(len({item["video_id"] for item in items}), len(items))

    def test_an_outside_row_is_filed_under_its_publisher(self):
        uploaders = json.loads((ROOT / "data" / "uploader-map.json").read_text(encoding="utf-8"))["videos"]
        for name in SOURCES:
            for row in rows(name):
                if row.get("source_kind") != registry.EXTERNAL:
                    continue
                verified = uploaders[row["video_id"]]["channel"].strip()
                self.assertEqual(row.get("category"), verified,
                                 f"{name} {row.get('video_id')} {row.get('category')}")
                self.assertNotIn(row.get("category"), {"Official", "IVE", "KiiiKiii"})

    def test_an_official_row_keeps_its_series(self):
        series = {row.get("category") for name in SOURCES for row in rows(name)
                  if row.get("source_kind") == registry.OFFICIAL}
        self.assertTrue(series & {"IVE STAGE", "KK'stage", "IVE SPECIAL CLIP"}, series)

    def test_every_short_uses_one_of_the_four_tabs(self):
        for row in rows("contents.json"):
            if row.get("shorts"):
                self.assertIn(row.get("shorts_bucket"), SHORTS_LABELS, row.get("video_id"))

    def test_no_row_is_lost_against_the_uploader_map(self):
        uploaders = json.loads((ROOT / "data" / "uploader-map.json").read_text(encoding="utf-8"))["videos"]
        published = {row.get("video_id") for name in SOURCES for row in rows(name)}
        held = quarantine.held_ids()
        self.assertEqual(published & held, set())
        unknown = published - set(uploaders)
        self.assertEqual(unknown, set(), "published rows without a verified uploader")


class QuarantineRetentionTest(unittest.TestCase):
    def test_a_published_row_is_removed_from_the_quarantine_queue(self):
        items = [{"video_id": "AAAAAAAAAAA"}, {"video_id": "BBBBBBBBBBB"}]
        held = classify_uploaders.retain_quarantine(items, {"AAAAAAAAAAA"}, [{"video_id": "CCCCCCCCCCC"}])
        self.assertEqual([item["video_id"] for item in held], ["BBBBBBBBBBB", "CCCCCCCCCCC"])

    def test_metadata_only_rediscovery_preserves_the_original_archive_row(self):
        original = {"video_id": "AAAAAAAAAAA", "reason": "hold", "source": "contents.json",
                    "row": {"video_id": "AAAAAAAAAAA", "title": "original", "duration": 60}}
        candidate = {"video_id": "AAAAAAAAAAA", "reason": "new hold", "source": "api",
                     "channel_id": FAN_CHANNEL, "title": "rediscovered"}
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "quarantine.json"
            quarantine.hold([original], path)
            quarantine.hold([candidate], path)
            entries = quarantine.load(path)["items"]
            self.assertEqual(len(entries), 1)
            self.assertEqual(entries[0]["source"], original["source"])
            self.assertEqual(entries[0]["row"], original["row"])
            self.assertEqual(entries[0]["reason"], candidate["reason"])


class CollectorGateTest(unittest.TestCase):
    def test_a_fan_upload_is_held_instead_of_published(self):
        with mock.patch.object(quarantine, "hold_video") as held:
            record = api_records.build_api_record(api_item(FAN_CHANNEL, "아이브"))
        self.assertIsNone(record)
        held.assert_called_once()

    def test_an_impostor_channel_is_held(self):
        with mock.patch.object(quarantine, "hold_video") as held:
            record = api_records.build_api_record(api_item(IMPOSTOR_CHANNEL, "STARSHIP Ent"))
        self.assertIsNone(record)
        held.assert_called_once()

    def test_an_official_upload_is_published_with_its_uploader(self):
        record = api_records.build_api_record(api_item(OFFICIAL_CHANNEL, "IVE"))
        self.assertIsNotNone(record)
        self.assertEqual(record["channel_id"], OFFICIAL_CHANNEL)
        self.assertEqual(record["source_kind"], registry.OFFICIAL)
        self.assertEqual(record["category"], "IVE")

    def test_a_broadcaster_upload_is_published_as_external(self):
        kbs = "UCeLPm9yH_a_QH8n6445G-Ow"
        record = api_records.build_api_record(api_item(kbs, "KBS Kpop"))
        self.assertIsNotNone(record)
        self.assertEqual(record["source_kind"], registry.EXTERNAL)
        self.assertEqual(record["category"], "KBS Kpop")
        self.assertNotEqual(record["category"], "Official")


if __name__ == "__main__":
    unittest.main()

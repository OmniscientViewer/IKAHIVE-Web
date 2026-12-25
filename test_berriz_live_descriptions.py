"""Berriz live records keep the original description the collector reads."""

import json
import unittest
from pathlib import Path

import fetch_videos
from description_hashtags import original_hashtags

ROOT = Path(__file__).resolve().parent
VIDEOS = ROOT / "videos.json"
CATALOG = ROOT / "catalog.json"

ORIGINAL = "#ive #아이브 #gaeul #가을 #berriz #live\n#christmas #크리스마스\n@IVEstarship"


def info(**overrides):
    entry = {
        "id": "D4asTEZuNI8",
        "title": "261224 메리크리스마스❤️ || 가을 Berriz Live",
        "description": ORIGINAL,
        "channel": "전지적시청자의시점",
        "channel_id": "UCrc2h8rVQ8reval5l8bYzcw",
        "duration": 1070,
    }
    entry.update(overrides)
    return entry


class BuildRecordTest(unittest.TestCase):
    def test_record_keeps_the_original_description(self):
        record = fetch_videos.build_record(info())
        self.assertEqual(record["description"], ORIGINAL)

    def test_record_stores_the_hashtags_of_that_description(self):
        record = fetch_videos.build_record(info())
        self.assertEqual(record["description_hashtags"], original_hashtags(record["title"], ORIGINAL))
        self.assertIn("#berriz", record["description_hashtags"])
        self.assertIn("#크리스마스", record["description_hashtags"])

    def test_a_video_without_a_description_stays_empty(self):
        record = fetch_videos.build_record(info(description=""))
        self.assertEqual(record["description"], "")
        self.assertEqual(record["description_hashtags"], [])

    def test_members_are_still_detected_from_the_description(self):
        record = fetch_videos.build_record(info(description="가을 라이브"))
        self.assertEqual(record["member"], "가을")


class StoredDataTest(unittest.TestCase):
    def setUp(self):
        self.videos = json.loads(VIDEOS.read_text(encoding="utf-8"))
        self.catalog = json.loads(CATALOG.read_text(encoding="utf-8"))

    def test_every_stored_record_has_the_description_field(self):
        missing = [video["video_id"] for video in self.videos if "description" not in video]
        self.assertEqual(missing, [])

    def test_catalog_shows_the_same_description_as_the_source(self):
        items = {item["id"]: item for item in self.catalog if item.get("type") == "berriz_live"}
        self.assertEqual(len(items), len(self.videos))
        for video in self.videos:
            item = items.get(video["video_id"])
            self.assertIsNotNone(item, video["video_id"])
            self.assertEqual(item["description"], video["description"])
            self.assertEqual(item["content"], video["description"])

    def test_stored_hashtags_match_the_stored_text(self):
        for video in self.videos:
            self.assertEqual(
                video["description_hashtags"],
                original_hashtags(video["title"], video["description"]) if video["description"] else [],
                video["video_id"],
            )


if __name__ == "__main__":
    unittest.main()

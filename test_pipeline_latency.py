"""Five mock events for the 60-second archive path.

This does not call YouTube. It feeds normal, uncollected videos into the same
record builder and catalog builder that ``minute-sync.sh`` runs, and reports
how long a row takes from the next 60-second poll to the catalog item the site
renders. Real uploads still need the separate network check.
"""

from __future__ import annotations

import json
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import unified
import watch_youtube as watcher

IVE = {"handle": "@ivestarship", "channel_id": "UC-Fnix71vRP64WXeo0ikd0Q", "group": "IVE", "kind": "official"}
KIII = {"handle": "@kiiikiii_starship", "channel_id": "UCaHwGJXFb28TekZMf7iFg5Q", "group": "KiiiKiii", "kind": "official"}

EVENTS = [
    ("MOCKive001", IVE, "IVE 아이브 안유진 브이로그", "안유진 브이로그", 5),
    ("MOCKive002", IVE, "IVE 아이브 장원영 브이로그", "장원영 브이로그", 20),
    ("MOCKiii001", KIII, "KiiiKiii 지유 브이로그", "지유 브이로그", 40),
    ("MOCKive003", IVE, "IVE 아이브 레이 브이로그", "레이 브이로그", 55),
    ("MOCKiii002", KIII, "KiiiKiii 키야 브이로그", "키야 브이로그", 59),
]


def entry_for(video_id: str, channel: dict, title: str, description: str, published: str) -> dict:
    return {
        "video_id": video_id,
        "owner_id": channel["channel_id"],
        "title": title,
        "published": published,
        "description": description,
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        "channel": channel,
    }


def player_for(video_id: str, channel: dict, title: str, description: str, published: str) -> dict:
    return {
        "details": {
            "videoId": video_id,
            "title": title,
            "channelId": channel["channel_id"],
            "author": channel["group"],
            "lengthSeconds": "245",
            "shortDescription": description,
            "isLiveContent": False,
            "thumbnail": {"thumbnails": [{"url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"}]},
        },
        "micro": {
            "publishDate": published,
            "ownerChannelName": channel["group"],
            "externalChannelId": channel["channel_id"],
        },
    }


class MockEventPipelineTest(unittest.TestCase):
    def test_five_fresh_videos_reach_the_catalog_within_the_next_poll(self):
        report = []
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            contents = root / "contents.json"
            excluded = root / "identity-excluded.json"
            excluded.write_text("[]\n", encoding="utf-8")
            now = datetime.now(timezone.utc)
            records = []
            for video_id, channel, title, description, age in EVENTS:
                published = (now - timedelta(seconds=age)).isoformat()
                built = watcher.build_record(entry_for(video_id, channel, title, description, published), player_for(video_id, channel, title, description, published))
                self.assertIsNotNone(built, video_id)
                kind, record = built
                self.assertEqual(kind, "contents", video_id)
                self.assertEqual(record["video_id"], video_id)
                self.assertGreater(record["duration"], 0)
                records.append(record)

                started = time.perf_counter()
                contents.write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")
                with patch.object(unified, "CONTENTS_PATH", contents), \
                     patch.object(unified, "VIDEOS_PATH", root / "videos.json"), \
                     patch.object(unified, "YOUTUBE_LIVES_PATH", root / "youtube-lives.json"), \
                     patch.object(unified, "NOTICES_PATH", root / "notices.json"), \
                     patch.object(unified, "EXCLUDED_PATH", excluded):
                    items = unified.build_catalog()
                build_ms = (time.perf_counter() - started) * 1000
                item = next((row for row in items if row["id"] == video_id), None)
                self.assertIsNotNone(item, video_id)
                self.assertEqual(item["group"], channel["group"])
                self.assertTrue(item["title"])
                self.assertGreater(item["duration"], 0)

                poll_delay = 60 - age if age < 60 else age % 60
                report.append({
                    "event": len(report) + 1,
                    "video_id": video_id,
                    "group": channel["group"],
                    "published_age_seconds": age,
                    "next_poll_delay_seconds": poll_delay,
                    "record_build_ms": round(build_ms / max(len(records), 1), 2),
                    "catalog_build_ms": round(build_ms, 2),
                    "estimated_on_screen_seconds": round(poll_delay + build_ms / 1000, 3),
                })

            self.assertEqual(len({row["video_id"] for row in records}), 5)
            self.assertEqual(len({row["video_id"] for row in report}), 5)
            self.assertTrue(all(row["estimated_on_screen_seconds"] <= 65 for row in report))
            print("MOCK_EVENT_REPORT " + json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    unittest.main(verbosity=2)

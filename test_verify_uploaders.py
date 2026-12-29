"""The fan requeue records the rows it just released for one unit.

It ran ``verify_uploaders.py --budget 60`` over 6,889 archived ids, which needs 138
units and failed the step after the release had already been decided. The script
now asks only about ids the map does not cover, and merges instead of replacing.
"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "scripts"))

import verify_uploaders  # noqa: E402

REVIEWED = "UCv0FaHj6c0QW3h0nBPRU4KQ"
OTHER = "UC-Fnix71vRP64WXeo0ikd0Q"


class FakeClient:
    def __init__(self, details, channels=None):
        self.details = details
        self.channels = channels or {}
        self.requested: list[list[str]] = []
        self.calls = 0
        self.used = 0

    def video_details(self, ids):
        ids = list(ids)
        self.requested.append(ids)
        self.calls += 1
        self.used += 1
        return {vid: self.details[vid] for vid in ids if vid in self.details}

    def channel(self, channel_id):
        return self.channels.get(channel_id)


def detail(channel_id, channel, title="clip"):
    return {
        "snippet": {"channelId": channel_id, "channelTitle": channel, "title": title},
        "contentDetails": {"duration": "PT3M2S"},
    }


def archive(directory: Path, ids):
    (directory / "data").mkdir(parents=True, exist_ok=True)
    rows = [{"video_id": vid, "title": f"row {vid}"} for vid in ids]
    (directory / "contents.json").write_text(json.dumps(rows), encoding="utf-8")
    (directory / "videos.json").write_text("[]", encoding="utf-8")
    (directory / "youtube_lives.json").write_text("[]", encoding="utf-8")


class IncrementalVerifyTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(tempfile.mkdtemp())
        archive(self.directory, ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"])
        (self.directory / "data" / "uploader-map.json").write_text(json.dumps({
            "generated_at": "2026-12-28T00:00:00Z",
            "videos": {
                "AAAAAAAAAAA": {"channel_id": OTHER, "channel": "IVE"},
                "BBBBBBBBBBB": {"channel_id": OTHER, "channel": "IVE"},
            },
        }), encoding="utf-8")
        (self.directory / "data" / "uploader-audit.json").write_text(json.dumps({
            "generated_at": "2026-12-28T00:00:00Z",
            "videos": {
                "AAAAAAAAAAA": {"channel_id": OTHER, "channel": "IVE", "title": "a",
                                "published_at": "", "duration": 1},
                "BBBBBBBBBBB": {"channel_id": OTHER, "channel": "IVE", "title": "b",
                                "published_at": "", "duration": 1},
            },
            "channels": {OTHER: {"channel_id": OTHER, "title": "IVE", "handle": "", "country": "",
                                 "published_at": "", "uploads": 1}},
        }), encoding="utf-8")
        self.client = FakeClient(
            {"CCCCCCCCCCC": detail(REVIEWED, "KOCOWA TV")},
            {REVIEWED: {"id": REVIEWED, "snippet": {"title": "KOCOWA TV"}, "statistics": {"videoCount": 9}}},
        )

    def test_only_the_unmapped_id_costs_a_unit(self):
        verify_uploaders.verify(self.directory, self.client)
        self.assertEqual(self.client.requested, [["CCCCCCCCCCC"]])
        self.assertEqual(self.client.used, 1)

    def test_the_map_keeps_what_it_had_and_gains_the_new_row(self):
        verify_uploaders.verify(self.directory, self.client)
        written = json.loads((self.directory / "data" / "uploader-map.json").read_text(encoding="utf-8"))
        self.assertEqual(written["videos"]["CCCCCCCCCCC"], {"channel_id": REVIEWED, "channel": "KOCOWA TV"})
        self.assertEqual(written["videos"]["AAAAAAAAAAA"]["channel_id"], OTHER)

    def test_the_audit_summary_counts_the_whole_archive(self):
        payload = verify_uploaders.verify(self.directory, self.client)
        self.assertEqual(payload["summary"]["unique_ids"], 3)
        self.assertEqual(payload["summary"]["resolved"], 3)
        self.assertEqual(payload["summary"]["missing"], 0)
        self.assertEqual(payload["channels"][REVIEWED]["title"], "KOCOWA TV")

    def test_nothing_to_verify_makes_no_call(self):
        verify_uploaders.verify(self.directory, self.client)
        again = FakeClient({})
        verify_uploaders.verify(self.directory, again)
        self.assertEqual(again.requested, [])
        written = json.loads((self.directory / "data" / "uploader-map.json").read_text(encoding="utf-8"))
        self.assertEqual(len(written["videos"]), 3)

    def test_all_rereads_every_id(self):
        verify_uploaders.verify(self.directory, self.client, everything=True)
        self.assertEqual(sorted(self.client.requested[0]), ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"])

    def test_the_map_survives_a_repo_without_an_audit_snapshot(self):
        # The requeue runner checks out a tree where data/uploader-audit.json is
        # absent; seeding the merged evidence from it alone left a 129 byte map.
        (self.directory / "data" / "uploader-audit.json").unlink()
        verify_uploaders.verify(self.directory, self.client)
        written = json.loads((self.directory / "data" / "uploader-map.json").read_text(encoding="utf-8"))
        self.assertEqual(sorted(written["videos"]), ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"])
        self.assertEqual(written["videos"]["BBBBBBBBBBB"], {"channel_id": OTHER, "channel": "IVE"})

    def test_an_incremental_run_leaves_the_review_snapshot_alone(self):
        before = (self.directory / "data" / "uploader-audit.json").read_text(encoding="utf-8")
        verify_uploaders.verify(self.directory, self.client)
        self.assertEqual((self.directory / "data" / "uploader-audit.json").read_text(encoding="utf-8"), before)

    def test_channels_list_asks_only_about_the_new_uploader(self):
        asked: list[str] = []
        self.client.channel = lambda channel_id: asked.append(channel_id) or {
            "id": channel_id, "snippet": {"title": "KOCOWA TV"}, "statistics": {"videoCount": 9}}
        verify_uploaders.verify(self.directory, self.client)
        self.assertEqual(asked, [REVIEWED])


if __name__ == "__main__":
    unittest.main()

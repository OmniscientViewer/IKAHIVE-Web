"""The live banner reads a published state file, not the Data API.

Three promises are pinned here.

1. The collector writes what YouTube said about the group channels while it is
   already sweeping them, so the banner costs no extra units and no visitor can
   spend the ingest budget.
2. A state only lives while a later sweep confirms it: an ended stream leaves at
   once, an unanswered id leaves after the time to live, and a finished replay
   belongs to the archive.
3. The channels the collector watches are the channels the route shows.
"""

from __future__ import annotations

import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import api_collect

ROOT = Path(__file__).resolve().parent
LIVE = "UC-Fnix71vRP64WXeo0ikd0Q"


def broadcast(video_id: str = "liveVideo01", *, live: dict | None = None,
              title: str = "IVE LIVE", channel_id: str = LIVE) -> dict:
    payload = {
        "id": video_id,
        "snippet": {"title": title, "channelId": channel_id, "channelTitle": "IVE",
                    "publishedAt": "2026-12-29T09:00:00Z", "liveBroadcastContent": "live"},
        "status": {"privacyStatus": "public", "embeddable": True},
        "contentDetails": {"duration": "P0D"},
    }
    if live is not None:
        payload["liveStreamingDetails"] = live
    return payload


class WriteOnAirTest(unittest.TestCase):
    def setUp(self):
        self.path = Path(tempfile.mkdtemp()) / "on-air.json"

    def read(self) -> dict:
        return json.loads(self.path.read_text(encoding="utf-8"))

    def test_a_live_broadcast_is_recorded_with_a_millisecond_stamp(self):
        state = broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z", "concurrentViewers": "1200"})
        self.assertEqual(api_collect.write_on_air([state], path=self.path, now=1000.0), 1)
        stored = self.read()
        self.assertEqual(stored["checked"], 1_000_000)
        self.assertEqual([item["id"] for item in stored["items"]], ["liveVideo01"])
        self.assertEqual(stored["channels"], list(api_collect.ON_AIR_CHANNEL_IDS))

    def test_an_ended_stream_leaves_at_once(self):
        state = broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z"})
        api_collect.write_on_air([state], path=self.path, now=1000.0)
        ended = broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z",
                                "actualEndTime": "2026-12-29T10:00:00Z"})
        self.assertEqual(api_collect.write_on_air([ended], path=self.path, now=1100.0), 0)
        self.assertEqual(self.read()["items"], [])

    def test_an_id_youtube_no_longer_calls_live_is_dropped(self):
        api_collect.write_on_air([broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z"})],
                                 path=self.path, now=1000.0)
        # The same id came back as an ordinary upload: the replay is the archive's.
        plain = broadcast()
        self.assertEqual(api_collect.write_on_air([plain], seen=["liveVideo01"],
                                                  path=self.path, now=1100.0), 0)
        self.assertEqual(self.read()["items"], [])

    def test_an_unconfirmed_state_expires(self):
        api_collect.write_on_air([broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z"})],
                                 path=self.path, now=1000.0)
        later = 1000.0 + api_collect.ON_AIR_TTL_SECONDS + 1
        self.assertEqual(api_collect.write_on_air([], path=self.path, now=later), 0)
        self.assertEqual(self.read()["items"], [])

    def test_a_scheduled_stream_is_recorded(self):
        upcoming = broadcast(live={"scheduledStartTime": "2026-12-29T12:00:00Z"})
        upcoming["snippet"]["liveBroadcastContent"] = "upcoming"
        api_collect.write_on_air([upcoming], path=self.path, now=1000.0)
        self.assertEqual([item["id"] for item in self.read()["items"]], ["liveVideo01"])


class CallTimePathTest(unittest.TestCase):
    def test_a_patched_path_is_used_without_passing_it(self):
        # The default used to bind the module constant at import, so a test (or a
        # local run) wrote the repository copy while it thought it was isolated.
        directory = Path(tempfile.mkdtemp())
        path = directory / "on-air.json"
        with mock.patch.object(api_collect, "ON_AIR_PATH", path):
            api_collect.write_on_air([broadcast(live={"actualStartTime": "2026-12-29T09:00:00Z"})])
        self.assertEqual(len(json.loads(path.read_text(encoding="utf-8"))["items"]), 1)


class RefreshOnAirTest(unittest.TestCase):
    def test_one_call_covers_every_watched_channel(self):
        directory = Path(tempfile.mkdtemp())
        path = directory / "on-air.json"
        client = mock.Mock()
        client.video_details.return_value = {
            "iveLive0001": broadcast("iveLive0001", live={"actualStartTime": "2026-12-29T09:00:00Z"}),
            "kiiiLive001": broadcast("kiiiLive001", channel_id="UCaHwGJXFb28TekZMf7iFg5Q",
                                     live={"actualStartTime": "2026-12-29T09:30:00Z"}),
        }
        collector = api_collect.Collector(client, dry_run=False)
        collector.on_air_ids = ["iveLive0001", "kiiiLive001"]
        with mock.patch.object(api_collect, "ON_AIR_PATH", path):
            self.assertEqual(collector.refresh_on_air(), 2)
        client.video_details.assert_called_once_with(["iveLive0001", "kiiiLive001"])
        self.assertEqual(len(json.loads(path.read_text(encoding="utf-8"))["items"]), 2)

    def test_a_sweep_without_a_watched_channel_spends_nothing(self):
        client = mock.Mock()
        collector = api_collect.Collector(client, dry_run=False)
        self.assertEqual(collector.refresh_on_air(), 0)
        client.video_details.assert_not_called()


class RouteChannelTest(unittest.TestCase):
    def test_the_route_shows_the_channels_the_collector_watches(self):
        route = (ROOT / "app" / "api" / "on-air" / "route.ts").read_text(encoding="utf-8")
        shown = set(re.findall(r'"(UC[\w-]{22})"', route.split("const SOURCE")[0]))
        self.assertEqual(shown, set(api_collect.ON_AIR_CHANNEL_IDS))

    def test_the_route_reads_the_published_state_instead_of_the_api(self):
        route = (ROOT / "app" / "api" / "on-air" / "route.ts").read_text(encoding="utf-8")
        self.assertIn("data/on-air.json", route)
        self.assertNotIn("googleapis.com", route)


if __name__ == "__main__":
    unittest.main()

"""Radar discovery: the Data API path, its quota gate, and the scraper fallback."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import collector_queries
import watch_youtube
import youtube_api


def search_payload(*video_ids: str) -> dict:
    return {"items": [
        {"id": {"videoId": video_id},
         "snippet": {"title": f"IVE stage {video_id}", "channelTitle": "SBSKPOP",
                     "channelId": "UCS_hnpJLQTvBkqALgapi_4g", "description": "", "publishedAt": "2026-12-25T00:00:00Z"}}
        for video_id in video_ids
    ]}


class RadarApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cursor_path = Path(self.tmp.name) / "collector-cursor.json"
        self.patches = [
            mock.patch.object(watch_youtube, "RADAR_CURSOR_PATH", self.cursor_path),
            mock.patch.object(watch_youtube, "RADAR_MIN_INTERVAL", 60),
            mock.patch.object(watch_youtube, "RADAR_QUERIES_PER_RUN", 2),
            mock.patch.dict(os.environ, {"YOUTUBE_API_KEY": "test-key"}),
        ]
        for patch in self.patches:
            patch.start()
        self.client = mock.Mock()
        self.client.used = 200
        self.client.search.return_value = search_payload("I0jBR1dg2AY", "vuiTfAzMrXo")
        self.client_patch = mock.patch.object(watch_youtube.youtube_api, "Client", return_value=self.client)
        self.client_patch.start()

    def tearDown(self):
        self.client_patch.stop()
        for patch in reversed(self.patches):
            patch.stop()
        self.tmp.cleanup()

    def test_without_a_key_the_scraper_path_stays_available(self):
        with mock.patch.dict(os.environ, {"YOUTUBE_API_KEY": ""}):
            self.assertIsNone(watch_youtube.api_keyword_uploads(40))

    def test_two_matrix_queries_per_run_and_a_saved_cursor(self):
        found = watch_youtube.api_keyword_uploads(40)
        self.assertEqual(len(found), 2)
        self.assertEqual([call.args[0] for call in self.client.search.call_args_list],
                         list(collector_queries.QUERY_MATRIX[:2]))
        cursor = json.loads(self.cursor_path.read_text(encoding="utf-8"))
        self.assertEqual(sorted(cursor["query_last_run"]), sorted(collector_queries.QUERY_MATRIX[:2]))
        self.assertIn("radar_at", cursor)

    def test_the_gate_blocks_a_second_run_inside_the_interval(self):
        watch_youtube.api_keyword_uploads(40)
        self.client.reset_mock()
        self.assertEqual(watch_youtube.api_keyword_uploads(40), [])
        self.client.search.assert_not_called()

    def test_the_next_run_continues_the_matrix(self):
        watch_youtube.api_keyword_uploads(40)
        cursor = json.loads(self.cursor_path.read_text(encoding="utf-8"))
        cursor["radar_at"] = "2020-01-01T00:00:00Z"
        self.cursor_path.write_text(json.dumps(cursor), encoding="utf-8")
        self.client.reset_mock()
        watch_youtube.api_keyword_uploads(40)
        self.assertEqual([call.args[0] for call in self.client.search.call_args_list],
                         list(collector_queries.QUERY_MATRIX[2:4]))

    def test_a_quota_refusal_stops_without_raising(self):
        self.client.search.side_effect = youtube_api.BudgetError("no units left")
        self.assertEqual(watch_youtube.api_keyword_uploads(40), [])

    def test_details_use_videos_list_not_the_player(self):
        with mock.patch.dict(os.environ, {"YOUTUBE_API_KEY": "test-key"}):
            details_client = mock.Mock()
            details_client.video_details.return_value = {"I0jBR1dg2AY": {"id": "I0jBR1dg2AY"}}
            with mock.patch.object(watch_youtube.youtube_api, "Client", return_value=details_client):
                found = watch_youtube.api_video_details(["I0jBR1dg2AY"])
        self.assertEqual(found, {"I0jBR1dg2AY": {"id": "I0jBR1dg2AY"}})
        details_client.video_details.assert_called_once_with(["I0jBR1dg2AY"])

    def test_details_are_skipped_without_a_key(self):
        with mock.patch.dict(os.environ, {"YOUTUBE_API_KEY": ""}):
            self.assertEqual(watch_youtube.api_video_details(["I0jBR1dg2AY"]), {})


if __name__ == "__main__":
    unittest.main()

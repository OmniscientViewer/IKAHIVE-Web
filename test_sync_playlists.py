#!/usr/bin/env python3
"""Playlist membership must come from the Data API, never from titles."""
import io
import json
import pathlib
import tempfile
import unittest
import urllib.parse
from datetime import datetime, timezone

import sync_playlists as playlists

NOW = datetime(2026, 12, 25, 9, 0, tzinfo=timezone.utc)


def response(payload: dict):
    class Fake:
        def __enter__(self):
            return io.BytesIO(json.dumps(payload).encode("utf-8"))

        def __exit__(self, *args):
            return False
    return Fake()


def fake_api(routes: list):
    """routes is a list of (endpoint, params-subset, payload); every call is recorded."""
    calls: list[tuple[str, dict]] = []

    def opener(url: str, timeout: int = 25):
        parsed = urllib.parse.urlparse(url)
        endpoint = parsed.path.rsplit("/", 1)[-1]
        params = dict(urllib.parse.parse_qsl(parsed.query))
        calls.append((endpoint, params))
        for want_endpoint, want_params, payload in routes:
            if endpoint == want_endpoint and all(params.get(k) == v for k, v in want_params.items()):
                return response(payload)
        return response({"items": []})

    opener.calls = calls  # type: ignore[attr-defined]
    return opener


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name)
        (self.root / "contents.json").write_text(json.dumps([
            {"video_id": "v1"}, {"video_id": "v2"}, {"video_id": "v3"}, {"video_id": "v4"},
        ]), encoding="utf-8")
        (self.root / "videos.json").write_text(json.dumps([{"video_id": "v1"}]), encoding="utf-8")
        (self.root / "youtube_lives.json").write_text(json.dumps([]), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def routes(self):
        return [
            ("videos", {"id": "v1,v2,v3,v4"}, {"items": [
                {"id": "v1", "snippet": {"channelId": "UC1"}},
                {"id": "v2", "snippet": {"channelId": "UC1"}},
                {"id": "v3", "snippet": {"channelId": "UC2"}},
                {"id": "v4", "snippet": {"channelId": "UC2"}},
            ]}),
            ("playlists", {"channelId": "UC1"}, {"items": [
                {"id": "PL_series", "snippet": {"title": "가을의 온도", "channelTitle": "IVE"},
                 "contentDetails": {"itemCount": 12}},
                {"id": "UU_uploads", "snippet": {"title": "Uploads", "channelTitle": "IVE"},
                 "contentDetails": {"itemCount": 900}},
                {"id": "PL_single", "snippet": {"title": "한 개짜리", "channelTitle": "IVE"},
                 "contentDetails": {"itemCount": 1}},
            ]}),
            ("playlists", {"channelId": "UC2"}, {"items": [
                {"id": "PL_other", "snippet": {"title": "잇(eat)솔", "channelTitle": "KiiiKiii"},
                 "contentDetails": {"itemCount": 5}},
            ]}),
            ("playlistItems", {"playlistId": "PL_series"}, {"items": [
                {"contentDetails": {"videoId": "v1"}}, {"contentDetails": {"videoId": "v2"}},
                {"contentDetails": {"videoId": "outside"}},
            ]}),
            ("playlistItems", {"playlistId": "PL_other"}, {"items": [
                {"contentDetails": {"videoId": "v3"}}, {"contentDetails": {"videoId": "v4"}},
            ]}),
        ]

    def test_builds_membership_from_the_api_only(self):
        data = playlists.build(self.root, "key", now=NOW, opener=fake_api(self.routes()))
        titles = {item["title"]: item for item in data["playlists"]}
        self.assertEqual(sorted(titles), ["가을의 온도", "잇(eat)솔"])
        self.assertEqual(titles["가을의 온도"]["videos"], ["v1", "v2"], "only our videos are kept")
        self.assertEqual(data["provider"], "youtube-data-api")
        self.assertEqual(data["records"], 4)

    def test_uploads_and_single_video_playlists_are_not_keywords(self):
        data = playlists.build(self.root, "key", now=NOW, opener=fake_api(self.routes()))
        ids = {item["id"] for item in data["playlists"]}
        self.assertNotIn("UU_uploads", ids)
        self.assertNotIn("PL_single", ids)

    def test_a_video_can_belong_to_several_playlists(self):
        routes = [(endpoint, params, payload) for endpoint, params, payload in self.routes()
                  if not (endpoint == "playlistItems" and params.get("playlistId") == "PL_other")]
        routes.append(("playlistItems", {"playlistId": "PL_other"}, {"items": [
            {"contentDetails": {"videoId": "v1"}}, {"contentDetails": {"videoId": "v4"}},
        ]}))
        data = playlists.build(self.root, "key", now=NOW, opener=fake_api(routes))
        members = {item["title"]: item["videos"] for item in data["playlists"]}
        self.assertEqual(members["가을의 온도"], ["v1", "v2"])
        self.assertEqual(members["잇(eat)솔"], ["v1", "v4"])

    def test_api_failure_keeps_the_previous_file(self):
        output = self.root / playlists.OUTPUT_FILE
        output.parent.mkdir(parents=True)
        output.write_text(json.dumps({"playlists": [{"id": "PL_old", "title": "old", "videos": ["v1", "v2"]}]}),
                          encoding="utf-8")

        def broken(url, timeout: int = 25):
            raise playlists.PlaylistLookupError("quota")

        with self.assertRaises(playlists.PlaylistLookupError):
            playlists.build(self.root, "key", now=NOW, opener=broken)
        self.assertEqual(json.loads(output.read_text(encoding="utf-8"))["playlists"][0]["id"], "PL_old")

    def test_audit_flags_uploads_lists_and_thin_playlists(self):
        output = self.root / playlists.OUTPUT_FILE
        output.parent.mkdir(parents=True)
        output.write_text(json.dumps({"playlists": [
            {"id": "UU_bad", "title": "Uploads", "videos": ["v1", "v2"]},
            {"id": "PL_thin", "title": "thin", "videos": ["v1"]},
            {"id": "PL_ok", "title": "ok", "videos": ["v1", "v2"]},
        ]}), encoding="utf-8")
        report = playlists.audit(self.root)
        self.assertEqual(report["playlists"], 3)
        self.assertEqual(len(report["problems"]), 2)
        self.assertEqual(report["multi_membership"], 2)


if __name__ == "__main__":
    unittest.main()

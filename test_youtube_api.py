"""Unit tests for the YouTube Data API client (no network)."""

from __future__ import annotations

import io
import json
import unittest
import urllib.error

import youtube_api as api


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class Opener:
    """Records calls and replays queued payloads or errors."""

    def __init__(self, *results):
        self.results = list(results)
        self.urls = []

    def __call__(self, url, timeout=0):
        self.urls.append(url)
        result = self.results.pop(0) if self.results else {"items": []}
        if isinstance(result, Exception):
            raise result
        return FakeResponse(json.dumps(result).encode())


def http_error(code: int, body: str = "{}") -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://example", code, "err", {}, io.BytesIO(body.encode()))


class NormalizeVideoIdTest(unittest.TestCase):
    def test_accepts_bare_ids_and_every_public_url_shape(self):
        video_id = "I0jBR1dg2AY"
        for value in (
            video_id,
            f"https://www.youtube.com/watch?v={video_id}",
            f"https://youtube.com/watch?v={video_id}&list=PL123&index=4&t=42s",
            f"https://m.youtube.com/watch?app=desktop&v={video_id}",
            f"https://youtu.be/{video_id}?si=tracking",
            f"https://www.youtube.com/shorts/{video_id}",
            f"https://www.youtube.com/live/{video_id}?feature=share",
            f"https://www.youtube.com/embed/{video_id}?start=30",
            f"https://www.youtube.com/v/{video_id}",
        ):
            self.assertEqual(api.normalize_video_id(value), video_id, value)

    def test_rejects_noise(self):
        for value in ("", None, "abc", "https://www.youtube.com/@IVEstarship",
                      "https://www.youtube.com/playlist?list=PL123"):
            self.assertIsNone(api.normalize_video_id(value), value)


class ParseDurationTest(unittest.TestCase):
    def test_iso8601_seconds(self):
        self.assertEqual(api.parse_duration("PT2S"), 2)
        self.assertEqual(api.parse_duration("PT1M30S"), 90)
        self.assertEqual(api.parse_duration("PT52M20S"), 3140)
        self.assertEqual(api.parse_duration("PT1H5M30S"), 3930)
        self.assertEqual(api.parse_duration("P1DT2H"), 93600)

    def test_placeholders_are_not_answers(self):
        for value in ("P0D", "PT0S", "", None, "n/a", 42):
            self.assertIsNone(api.parse_duration(value), value)


class UploadsPlaylistTest(unittest.TestCase):
    def test_prefers_the_api_value(self):
        channel = {"id": "UC" + "a" * 22,
                   "contentDetails": {"relatedPlaylists": {"uploads": "UU" + "a" * 22}}}
        self.assertEqual(api.uploads_playlist(channel), "UU" + "a" * 22)

    def test_derives_uu_from_uc(self):
        self.assertEqual(api.uploads_playlist({"id": "UC" + "b" * 22}), "UU" + "b" * 22)

    def test_unknown_shape(self):
        self.assertIsNone(api.uploads_playlist({}))
        self.assertIsNone(api.uploads_playlist(None))


class BudgetTest(unittest.TestCase):
    def test_search_costs_one_hundred_units(self):
        client = api.Client("key", budget=250, opener=Opener())
        client.search("IVE")
        self.assertEqual(client.used, 100)
        client.search("아이브")
        self.assertEqual(client.used, 200)
        with self.assertRaises(api.BudgetError):
            client.search("KiiiKiii")
        self.assertEqual(client.used, 200)

    def test_details_batch_fifty_ids_per_unit(self):
        ids = [f"vid{i:08d}" for i in range(120)]
        payload = {"items": [{"id": video_id} for video_id in ids[:50]]}
        opener = Opener(payload, {"items": []}, {"items": []})
        client = api.Client("key", budget=10, opener=opener)
        found = client.video_details(ids)
        self.assertEqual(client.used, 3)
        self.assertEqual(len(found), 50)
        self.assertIn("id=vid00000000%2C", opener.urls[0])

    def test_empty_key_is_rejected(self):
        with self.assertRaises(api.ApiError):
            api.Client("")

    def test_key_is_never_printed(self):
        client = api.Client("secret-value", budget=1000, opener=Opener(http_error(403, "quota")))
        with self.assertRaises(api.ApiError) as caught:
            client.search("IVE")
        self.assertNotIn("secret-value", str(caught.exception))


class ErrorHandlingTest(unittest.TestCase):
    def test_quota_refusal_stops_immediately(self):
        client = api.Client("key", budget=1000, opener=Opener(http_error(403, "quotaExceeded")),
                            sleep=lambda _s: None)
        with self.assertRaises(api.ApiError):
            client.search("IVE")

    def test_server_error_is_retried(self):
        opener = Opener(http_error(503), {"items": [{"id": {"videoId": "I0jBR1dg2AY"}}]})
        client = api.Client("key", budget=1000, opener=opener, sleep=lambda _s: None)
        payload = client.search("IVE")
        self.assertEqual(len(payload["items"]), 1)
        self.assertEqual(len(opener.urls), 2)

    def test_network_failure_surfaces(self):
        client = api.Client("key", budget=1000, opener=Opener(urllib.error.URLError("down"),
                                                             urllib.error.URLError("down"),
                                                             urllib.error.URLError("down")),
                            sleep=lambda _s: None)
        with self.assertRaises(api.ApiError):
            client.channel(handle="@IVEstarship")


class CandidateTest(unittest.TestCase):
    def test_search_item_becomes_a_candidate(self):
        item = {
            "id": {"videoId": "I0jBR1dg2AY"},
            "snippet": {"title": "안유진 - 화이트", "channelTitle": "SBS Entertainment",
                        "channelId": "UC1", "description": "d", "publishedAt": "2026-12-24T15:00:00Z"},
        }
        candidate = api.candidate_from_search(item)
        self.assertEqual(candidate["video_id"], "I0jBR1dg2AY")
        self.assertEqual(candidate["channel"], "SBS Entertainment")
        self.assertEqual(candidate["published_at"], "2026-12-24T15:00:00Z")

    def test_search_item_without_video_id_is_dropped(self):
        self.assertIsNone(api.candidate_from_search({"id": {"channelId": "UC1"}, "snippet": {}}))

    def test_playlist_item_uses_content_details(self):
        item = {
            "contentDetails": {"videoId": "6e5ArgQv6bk"},
            "snippet": {"title": "MC 티저", "channelTitle": "SBS Entertainment",
                        "videoOwnerChannelTitle": "SBS Entertainment", "publishedAt": "2026-12-24T10:00:00Z"},
        }
        candidate = api.candidate_from_playlist_item(item)
        self.assertEqual(candidate["video_id"], "6e5ArgQv6bk")
        self.assertEqual(candidate["channel"], "SBS Entertainment")


if __name__ == "__main__":
    unittest.main()

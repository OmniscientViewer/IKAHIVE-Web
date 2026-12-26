import json
import unittest
from unittest import mock

import youtube_duration
from scripts import verify_playability as playability


def item(video_id="aaaaaaaaaaa", **overrides):
    base = {
        "id": video_id,
        "snippet": {"publishedAt": "2026-12-24T13:00:00Z"},
        "status": {"privacyStatus": "public", "uploadStatus": "processed", "embeddable": True},
        "contentDetails": {"duration": "PT2M48S"},
    }
    for key, value in overrides.items():
        base[key] = value
    return base


class ClassifyTest(unittest.TestCase):
    def test_a_public_embeddable_video_is_playable(self):
        found = playability.classify(item())
        self.assertEqual(found["state"], playability.PUBLIC)
        self.assertEqual(found["playback"], playability.PLAYABLE)
        self.assertEqual(found["duration"], 168)

    def test_an_embed_disabled_video_stays_but_offers_youtube(self):
        found = playability.classify(item(status={"privacyStatus": "public", "embeddable": False}))
        self.assertEqual(found["playback"], playability.YOUTUBE_ONLY)
        self.assertIn("embedding", found["reason"])

    def test_a_video_blocked_in_korea_offers_youtube(self):
        found = playability.classify(item(contentDetails={"duration": "PT2M48S",
                                                          "regionRestriction": {"blocked": ["KR", "JP"]}}))
        self.assertEqual(found["playback"], playability.YOUTUBE_ONLY)
        self.assertIn("Korea", found["reason"])

    def test_an_allow_list_without_korea_offers_youtube(self):
        found = playability.classify(item(contentDetails={"duration": "PT2M48S",
                                                          "regionRestriction": {"allowed": ["US", "JP"]}}))
        self.assertEqual(found["playback"], playability.YOUTUBE_ONLY)

    def test_a_private_video_is_held_not_published(self):
        found = playability.classify(item(status={"privacyStatus": "private"}))
        self.assertEqual(found["state"], playability.PRIVATE)
        self.assertIsNone(found["playback"])

    def test_a_deleted_upload_is_held(self):
        found = playability.classify(item(status={"privacyStatus": "public", "uploadStatus": "deleted"}))
        self.assertEqual(found["state"], playability.DELETED)

    def test_an_id_missing_from_a_batch_decides_nothing(self):
        found = playability.classify(None, missing=True)
        self.assertEqual(found["state"], playability.UNKNOWN)
        self.assertIsNone(found["playback"])


class ApplyTest(unittest.TestCase):
    def rows(self):
        return {"contents.json": [
            {"video_id": "aaaaaaaaaaa", "title": "재생 가능", "published_at": "2026-12-24", "duration": None},
            {"video_id": "bbbbbbbbbbb", "title": "임베드 차단", "published_at": "2026-12-24T01:00:00Z",
             "duration": 100},
            {"video_id": "ccccccccccc", "title": "비공개", "published_at": "2026-12-24T01:00:00Z"},
            {"video_id": "ddddddddddd", "title": "확인 불가", "published_at": "2026-12-24T01:00:00Z"},
        ]}

    def outcomes(self):
        return {
            "aaaaaaaaaaa": playability.classify(item("aaaaaaaaaaa")),
            "bbbbbbbbbbb": playability.classify(item("bbbbbbbbbbb", status={"privacyStatus": "public", "embeddable": False})),
            "ccccccccccc": playability.classify(item("ccccccccccc", status={"privacyStatus": "private"})),
            "ddddddddddd": playability.classify(None, missing=True),
        }

    def test_apply_keeps_embeds_blocked_and_holds_private_rows(self):
        rows = self.rows()
        held = []
        with mock.patch.object(playability.quarantine, "hold_video",
                               lambda video_id, reason, **kw: held.append((video_id, reason)) or 1):
            counts = playability.apply(rows, self.outcomes())
        self.assertEqual([video_id for video_id, _ in held], ["ccccccccccc"])
        self.assertIn("privacyStatus private", held[0][1])
        kept = {row["video_id"]: row for row in rows["contents.json"]}
        self.assertNotIn("ccccccccccc", kept)
        self.assertEqual(kept["bbbbbbbbbbb"]["playback"], playability.YOUTUBE_ONLY)
        self.assertNotIn("playback", kept["aaaaaaaaaaa"])
        # the API publish time replaces a date-only placeholder, and the length
        # comes from contentDetails only
        self.assertEqual(kept["aaaaaaaaaaa"]["published_at"], "2026-12-24T13:00:00Z")
        self.assertEqual(kept["aaaaaaaaaaa"]["duration"], 168)
        # an unanswered id is left exactly as it was
        self.assertEqual(kept["ddddddddddd"]["published_at"], "2026-12-24T01:00:00Z")
        self.assertEqual(counts["held"], 1)
        self.assertEqual(counts["left"], 1)

    def test_a_failed_lookup_keeps_the_stored_archive(self):
        def opener(*_args, **_kwargs):
            raise youtube_duration.DurationLookupError("quota")
        with self.assertRaises(youtube_duration.DurationLookupError):
            playability.fetch(["aaaaaaaaaaa"], "key", opener=opener)


class FetchTest(unittest.TestCase):
    class Response:
        def __init__(self, payload):
            self.payload = json.dumps(payload).encode()

        def read(self):
            return self.payload

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def test_one_batch_reports_every_requested_id(self):
        payload = {"items": [item("aaaaaaaaaaa"), item("bbbbbbbbbbb")]}
        seen = []

        def opener(url, timeout=25):
            seen.append(url)
            return self.Response(payload)

        outcomes = playability.fetch(["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"], "key", opener=opener)
        self.assertEqual(set(outcomes), {"aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"})
        self.assertEqual(outcomes["ccccccccccc"]["state"], playability.UNKNOWN)
        self.assertIn("part=status%2CcontentDetails%2Csnippet", seen[0])


if __name__ == "__main__":
    unittest.main()

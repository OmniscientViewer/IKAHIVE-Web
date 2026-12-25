import json
import tempfile
import unittest
from pathlib import Path

import pending_verification as pending


def api_item(video_id: str, title: str, published: str = "2026-12-24T15:30:00Z") -> dict:
    return {
        "id": video_id,
        "snippet": {"title": title, "channelTitle": "SBSKPOP X INKIGAYO",
                    "channelId": "UCS_hnpJLQTvBkqALgapi_4g",
                    "description": "#IVE", "publishedAt": published},
        "contentDetails": {"duration": "PT3M12S"},
        "status": {"privacyStatus": "public"},
    }


class FakeClient:
    def __init__(self, items):
        self.items = items
        self.batches = []

    def video_details(self, video_ids):
        self.batches.append(list(video_ids))
        return {video_id: self.items[video_id] for video_id in video_ids if video_id in self.items}


class PendingVerificationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.saved = {name: getattr(pending, name) for name in
                      ("QUEUE_PATH", "CONTENTS_PATH", "VIDEOS_PATH", "YOUTUBE_LIVES_PATH")}
        pending.QUEUE_PATH = root / "pending.json"
        pending.CONTENTS_PATH = root / "contents.json"
        pending.VIDEOS_PATH = root / "videos.json"
        pending.YOUTUBE_LIVES_PATH = root / "lives.json"
        for path in (pending.CONTENTS_PATH, pending.VIDEOS_PATH, pending.YOUTUBE_LIVES_PATH):
            path.write_text("[]\n", encoding="utf-8")
        self.rebuilt = 0
        self.saved_rebuild = pending.rebuild_catalog
        pending.rebuild_catalog = lambda: self.rebuilt + 1

    def tearDown(self):
        for name, value in self.saved.items():
            setattr(pending, name, value)
        pending.rebuild_catalog = self.saved_rebuild
        self.tmp.cleanup()

    def test_enqueue_keeps_first_seen(self):
        self.assertEqual(pending.enqueue([{"video_id": "aaaaaaaaaaa", "title": "t"}], "test"), 1)
        first = pending.load_queue()[0]["first_seen"]
        self.assertEqual(pending.enqueue([{"video_id": "aaaaaaaaaaa", "title": "t"}], "test"), 0)
        self.assertEqual(pending.load_queue()[0]["first_seen"], first)

    def test_drain_archives_verified_and_keeps_the_rest(self):
        pending.enqueue([{"video_id": "aaaaaaaaaaa"}, {"video_id": "bbbbbbbbbbb"}], "test")
        client = FakeClient({"aaaaaaaaaaa": api_item("aaaaaaaaaaa", "IVE 아이브 'REBEL HEART'")})
        stats = pending.drain(client, budget=10)
        self.assertEqual(stats["checked"], 2)
        self.assertEqual(stats["added"], 1)
        self.assertEqual(stats["kept"], 1)
        rows = json.loads(pending.CONTENTS_PATH.read_text(encoding="utf-8"))
        self.assertEqual([row["video_id"] for row in rows], ["aaaaaaaaaaa"])
        self.assertEqual(rows[0]["date"], "2026-12-25")
        remaining = pending.load_queue()
        self.assertEqual([item["video_id"] for item in remaining], ["bbbbbbbbbbb"])
        self.assertEqual(remaining[0]["attempts"], 1)

    def test_unverifiable_rows_are_kept_not_deleted(self):
        pending.enqueue([{"video_id": "ccccccccccc"}], "test")
        client = FakeClient({})
        for _ in range(pending.MAX_ATTEMPTS):
            pending.drain(client, budget=10)
        queue = pending.load_queue()
        self.assertEqual(len(queue), 1)
        self.assertEqual(queue[0]["state"], "unverifiable")

    def test_a_settled_row_costs_no_units(self):
        pending.enqueue([{"video_id": "ddddddddddd"}], "test")
        client = FakeClient({})
        for _ in range(pending.MAX_ATTEMPTS):
            pending.drain(client, budget=10)
        calls = len(client.batches)
        stats = pending.drain(client, budget=10)
        self.assertEqual(len(client.batches), calls)
        self.assertEqual(stats["settled"], 1)
        self.assertEqual(stats["checked"], 0)
        self.assertEqual([item["video_id"] for item in pending.load_queue()], ["ddddddddddd"])

    def test_off_topic_answer_settles_after_one_unit(self):
        pending.enqueue([{"video_id": "eeeeeeeeeee"}], "test")
        off_topic = api_item("eeeeeeeeeee", "Another group's stage")
        off_topic["snippet"]["description"] = ""
        off_topic["snippet"]["channelTitle"] = "MUSIC SHOW"
        client = FakeClient({"eeeeeeeeeee": off_topic})
        stats = pending.drain(client, budget=10)
        self.assertEqual(stats["rejected"], 1)
        self.assertEqual(stats["checked"], 1)
        queue = pending.load_queue()
        self.assertEqual(queue[0]["state"], "rejected")
        self.assertEqual(queue[0]["reason"], "off-topic")
        calls = len(client.batches)
        pending.drain(client, budget=10)
        self.assertEqual(len(client.batches), calls, "a settled id must not be re-read")

    def test_running_stream_stays_queued_until_it_has_a_length(self):
        pending.enqueue([{"video_id": "fffffffffff"}], "test")
        live = api_item("fffffffffff", "IVE 아이브 'REBEL HEART' LIVE")
        live["contentDetails"] = {"duration": "P0D"}
        client = FakeClient({"fffffffffff": live})
        stats = pending.drain(client, budget=10)
        self.assertEqual(stats["rejected"], 0)
        self.assertEqual(stats["kept"], 1)
        queue = pending.load_queue()
        self.assertEqual(queue[0]["state"], "pending")
        self.assertEqual(queue[0]["reason"], "no-duration")

    def test_never_checked_ids_are_asked_before_the_retries(self):
        ids = [f"{index:011d}" for index in range(60)]
        pending.enqueue([{"video_id": video_id} for video_id in ids], "test")
        pending.drain(FakeClient({}), budget=1)  # 50 ids, all fail, all now carry attempts
        client = FakeClient({})
        pending.drain(client, budget=1)
        self.assertEqual(client.batches[0][:10], ids[50:],
                         "the queue must move past the ids that already failed")

    def test_known_video_is_not_added_twice(self):
        pending.CONTENTS_PATH.write_text(json.dumps([{
            "video_id": "aaaaaaaaaaa", "title": "IVE 아이브 'REBEL HEART'", "date": "2026-12-25",
            "channel": "SBSKPOP X INKIGAYO", "group": "IVE",
        }]), encoding="utf-8")
        pending.enqueue([{"video_id": "aaaaaaaaaaa"}], "test")
        stats = pending.drain(FakeClient({"aaaaaaaaaaa": api_item("aaaaaaaaaaa", "IVE 아이브 'REBEL HEART'")}), budget=10)
        self.assertEqual(stats["skipped_known"], 1)
        self.assertEqual(stats["added"], 0)

    def test_prune_drops_only_archived_ids(self):
        pending.enqueue([{"video_id": "aaaaaaaaaaa"}, {"video_id": "bbbbbbbbbbb"}], "test")
        self.assertEqual(pending.prune(["aaaaaaaaaaa"]), 1)
        self.assertEqual([item["video_id"] for item in pending.load_queue()], ["bbbbbbbbbbb"])

    def test_budget_caps_the_number_of_calls(self):
        ids = [{"video_id": f"{index:011d}"} for index in range(120)]
        pending.enqueue(ids, "test")
        client = FakeClient({})
        pending.drain(client, budget=1)
        self.assertEqual(len(client.batches), 1)
        self.assertEqual(len(client.batches[0]), 50)


if __name__ == "__main__":
    unittest.main()

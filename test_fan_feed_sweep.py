"""Fan feed sweep: free discovery that hands ids to the verified drain."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

import pending_verification as pending  # noqa: E402
import fan_feed_sweep  # noqa: E402

CREW_A = "UCME0Hl3TSqu6YjtWiF7mrbA"
CREW_B = "UCiKneqJRKYikYIK7tWb-N0w"
KNOWN = "knownVideo1"
FRESH = "freshVideo2"
BLOCKED = "blockedVid3"


class Sweep(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.saved = {name: getattr(fan_feed_sweep, name)
                      for name in ("CONTENTS", "VIDEOS", "LIVES")}
        self.saved_queue = pending.QUEUE_PATH
        fan_feed_sweep.CONTENTS = root / "contents.json"
        fan_feed_sweep.VIDEOS = root / "videos.json"
        fan_feed_sweep.LIVES = root / "lives.json"
        pending.QUEUE_PATH = root / "pending.json"
        fan_feed_sweep.CONTENTS.write_text(f'[{{"video_id": "{KNOWN}"}}]', encoding="utf-8")
        fan_feed_sweep.VIDEOS.write_text("[]", encoding="utf-8")
        fan_feed_sweep.LIVES.write_text("[]", encoding="utf-8")

    def tearDown(self):
        for name, value in self.saved.items():
            setattr(fan_feed_sweep, name, value)
        pending.QUEUE_PATH = self.saved_queue
        self.tmp.cleanup()

    def reader(self, entries):
        def read(channel_id):
            if channel_id not in entries:
                return channel_id, None  # what feed_channel returns for a 503
            return channel_id, entries[channel_id]
        return read

    def test_new_ids_are_queued_once_and_known_ones_skipped(self):
        reader = self.reader({
            CREW_A: [{"video_id": KNOWN, "title": "IVE 직캠"},
                     {"video_id": FRESH, "title": "IVE 아이브 직캠"}],
            CREW_B: [{"video_id": FRESH, "title": "IVE 아이브 직캠"}],
        })
        report = fan_feed_sweep.sweep(roster={CREW_A: "A", CREW_B: "B"}, reader=reader)
        self.assertEqual(report["discovered"], 1)
        self.assertEqual(report["queued"], 1)
        queued = pending.load_queue()
        self.assertEqual([item["video_id"] for item in queued], [FRESH])
        self.assertEqual(queued[0]["source"], "fan-rss")
        self.assertEqual(queued[0]["channel"], "A")

    def test_blocked_ids_never_return_and_feed_outage_is_reported(self):
        reader = self.reader({CREW_A: [{"video_id": BLOCKED, "title": "IVE 라이브"}]})
        report = fan_feed_sweep.sweep(roster={CREW_A: "A", CREW_B: "B"}, reader=reader,
                                      blocked={BLOCKED})
        self.assertEqual(report["failed"], 1)
        self.assertEqual(report["discovered"], 0)
        self.assertEqual(pending.load_queue(), [])

    def test_limit_bounds_one_run(self):
        entries = {CREW_A: [{"video_id": f"fresh{i:07d}", "title": "IVE 직캠"} for i in range(20)]}
        report = fan_feed_sweep.sweep(limit=5, roster={CREW_A: "A"},
                                      reader=self.reader(entries))
        self.assertEqual(report["discovered"], 20)
        self.assertEqual(report["queued"], 5)
        self.assertEqual(report["truncated"], 15)
        self.assertEqual(len(pending.load_queue()), 5)

    def test_dry_run_queues_nothing(self):
        entries = {CREW_A: [{"video_id": FRESH, "title": "IVE 직캠"}]}
        report = fan_feed_sweep.sweep(dry_run=True, roster={CREW_A: "A"},
                                      reader=self.reader(entries))
        self.assertEqual(report["queued"], 0)
        self.assertEqual(pending.load_queue(), [])


if __name__ == "__main__":
    unittest.main()

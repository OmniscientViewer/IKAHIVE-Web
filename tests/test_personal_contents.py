import unittest
from scripts.sync_personal_contents import build_record, merge_records, CHANNELS

class PersonalContentsTests(unittest.TestCase):
    def setUp(self):
        self.cid = next(iter(CHANNELS))
        self.info = dict(channel_id=self.cid, id="abcdefghijk", title="공식 영상", upload_date="20261223", availability="public", duration=50)

    def test_identity_publication_and_thumbnail(self):
        row = build_record(self.info, self.cid, False)
        self.assertEqual(row["member"], "가을")
        self.assertEqual(row["date"], "2026-12-23")
        self.assertEqual(row["thumbnail_url"], "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg")
        self.assertIsNone(build_record({**self.info, "channel_id":"other"}, self.cid, False))
        self.assertIsNone(build_record({**self.info, "upload_date":"20260230"}, self.cid, False))
        self.assertIsNone(build_record({**self.info, "availability":"private"}, self.cid, False))

    def test_shorts_and_no_destructive_overwrite(self):
        row = build_record(self.info, self.cid, True)
        self.assertTrue(row["shorts"])
        self.assertTrue(row["url"].endswith("/shorts/abcdefghijk"))
        old = [{"video_id":"old", "date":"2025-01-01"}, {"video_id":row["video_id"],"date":"2026-01-01"}]
        merged = merge_records(old,[row])
        self.assertEqual(len(merged),2)
        self.assertEqual(merged[0]["date"],"2026-12-23")
        self.assertEqual(merged[1]["video_id"],"old")
        self.assertEqual(merge_records(old,[]),sorted(old,key=lambda r:r["date"],reverse=True))

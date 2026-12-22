import unittest
from unittest.mock import patch
import watch_youtube as w


class WatcherTests(unittest.TestCase):
    def setUp(self):
        sleep = patch.object(w.time, "sleep")
        sleep.start()
        self.addCleanup(sleep.stop)
        for name in ("sync_notices", "rebuild_catalog", "prepend_records",
                     "load_records", "load_shorts_ids", "fetch_feed"):
            mock = patch.object(w, name)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)
        self.load_records.return_value = []
        self.load_shorts_ids.return_value = set()

    @patch.object(w, "scan_appearance_radar")
    def test_quiet(self, radar):
        self.fetch_feed.return_value = ({}, [{"video_id": "abcdefghijk"}])
        self.load_records.return_value = [{"video_id": "abcdefghijk"}]
        w.main()
        radar.assert_called_once()
        self.rebuild_catalog.assert_called_once()

    @patch.object(w, "scan_appearance_radar")
    def test_rss_down(self, radar):
        self.fetch_feed.side_effect = TimeoutError()
        w.main()
        radar.assert_called_once()

    @patch.object(w, "passes_filter", return_value=True)
    @patch.object(w, "extract_entries")
    def test_search(self, extract, allowed):
        row = dict(id="abcdefghijk", title="IVE", upload_date="20261222")
        extract.side_effect = [TimeoutError(), [], [row], [row], [row]]
        result = w.latest_keyword_uploads(40)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["upload_date"], "20261222")

    @patch.object(w, "fetch_radar_player")
    @patch.object(w, "latest_keyword_uploads")
    def test_seen(self, search, fetch):
        self.load_records.return_value = [{"video_id": "abcdefghijk"}]
        search.return_value = self.load_records.return_value
        self.assertEqual(w.scan_appearance_radar(), 0)
        fetch.assert_not_called()

    def test_upload_date(self):
        record = {}
        w.fill_upload_date(record, "20261222")
        self.assertEqual(record, dict(date="2026-12-22", published_at="2026-12-22"))

    def test_invalid_date(self):
        for value in (None, "20260230", "unknown"):
            record = {}
            w.fill_upload_date(record, value)
            self.assertEqual(record, {})

    def test_existing_timestamp(self):
        record = dict(published_at="2026-12-21T11:10:00Z")
        w.fill_upload_date(record, "20261222")
        self.assertEqual(record["published_at"], "2026-12-21T11:10:00Z")

    def test_feed_recovers(self):
        feed = ({}, [{"video_id": "abcdefghijk"}])
        self.fetch_feed.side_effect = [TimeoutError(), ({}, []), feed]
        self.assertEqual(w.reliable_feed({}), feed)
        self.assertEqual(self.fetch_feed.call_count, 3)

    @patch.object(w, "extract_entries", return_value=[])
    def test_empty_search_bounded(self, extract):
        self.assertEqual(w.latest_keyword_uploads(40), [])
        self.assertEqual(extract.call_count, 2 * len(w.RADAR_QUERIES))

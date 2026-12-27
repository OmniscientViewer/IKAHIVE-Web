"""The full operator audit walks every uploads page and names real gaps."""

import json
import tempfile
import unittest
from pathlib import Path

from scripts import audit_berriz_uploads


class FakeClient:
    def __init__(self, pages):
        self.pages = pages

    def playlist_items(self, playlist_id, max_results=50, page_token=None):
        index = int(page_token or 0)
        return {
            "items": [{"contentDetails": {"videoId": video_id}} for video_id in self.pages[index]],
            "nextPageToken": str(index + 1) if index + 1 < len(self.pages) else None,
        }


class AuditTest(unittest.TestCase):
    def test_it_pages_through_all_uploads_and_reports_missing_episodes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "videos.json").write_text(json.dumps([
                {"video_id": "AAAAAAAAAAA", "channel_id": audit_berriz_uploads.OPERATOR_CHANNEL_ID},
            ]), encoding="utf-8")
            (root / "data").mkdir()
            (root / "data" / "youtube-channels.json").write_text(json.dumps({
                "@Omniscient_Viewpoint": {"uploads": "UU-test", "id": audit_berriz_uploads.OPERATOR_CHANNEL_ID},
            }), encoding="utf-8")
            report = audit_berriz_uploads.audit(FakeClient([["AAAAAAAAAAA", "BBBBBBBBBBB"], ["CCCCCCCCCCC"]]), root)
        self.assertEqual(report["uploads"], 3)
        self.assertEqual(report["archive"], 1)
        self.assertEqual(report["missing"], ["BBBBBBBBBBB", "CCCCCCCCCCC"])
        self.assertFalse(report["covered"])

    def test_a_foreign_row_does_not_count_as_a_covered_episode(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "videos.json").write_text(json.dumps([
                {"video_id": "AAAAAAAAAAA", "channel_id": "UCaHwGJXFb28TekZMf7iFg5Q"},
            ]), encoding="utf-8")
            (root / "data").mkdir()
            (root / "data" / "youtube-channels.json").write_text("{}", encoding="utf-8")
            report = audit_berriz_uploads.audit(FakeClient([["AAAAAAAAAAA"]]), root)
        self.assertEqual(report["missing"], ["AAAAAAAAAAA"])


if __name__ == "__main__":
    unittest.main()

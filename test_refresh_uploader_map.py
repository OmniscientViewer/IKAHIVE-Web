import json
import tempfile
import unittest
from pathlib import Path
from scripts.refresh_uploader_map import refresh

ID = "Ax9e4D-BMUM"
CHANNEL = "UC-Fnix71vRP64WXeo0ikd0Q"
class FakeClient:
    def video_details(self, ids):
        assert ids == [ID]
        return {ID: {"snippet":{"channelId":CHANNEL,"channelTitle":"IVE"}}}

class MapTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "data").mkdir()
        self.map = self.root / "data/uploader-map.json"
        self.map.write_text('{"videos":{}}')
        self.file = self.root / "contents.json"
        self.row = {"video_id": ID, "title":"unchanged", "shorts":True, "category":"IVE'S WEEK"}
        self.file.write_text(json.dumps([self.row]))
        for name in ("videos.json", "youtube_lives.json"):
            (self.root / name).write_text("[]")
    def tearDown(self): self.temp.cleanup()
    def test_missing_owner_blocks_without_writing(self):
        with self.assertRaises(ValueError): refresh(self.root)
        self.assertEqual(json.loads(self.file.read_text()), [self.row])
        self.assertEqual(json.loads(self.map.read_text())["videos"], {})
    def test_exact_id_repair_preserves_fields(self):
        refresh(self.root, FakeClient())
        row = json.loads(self.file.read_text())[0]
        self.assertEqual({k:row[k] for k in self.row}, self.row)
        self.assertEqual(row["channel_id"], CHANNEL)
        self.assertEqual(row["source_kind"], "official")
        refresh(self.root, check=True)
    def test_uncommitted_evidence_blocks_publication(self):
        row = dict(self.row, channel="IVE", channel_id=CHANNEL, source_kind="official")
        self.file.write_text(json.dumps([row]))
        with self.assertRaises(ValueError): refresh(self.root, check=True)
        self.assertEqual(json.loads(self.map.read_text())["videos"], {})
        refresh(self.root)
        refresh(self.root, check=True)

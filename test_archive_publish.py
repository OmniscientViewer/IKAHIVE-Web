"""The publisher applies queued collector output and remembers what it applied."""

from __future__ import annotations

import importlib
import json
import os
import subprocess
import tempfile
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))


def row(video_id, title="t"):
    return {"video_id": video_id, "title": title, "date": "2027-01-01", "duration": 10}


class PublisherTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        (self.root / "contents.json").write_text(json.dumps([row("a")]), encoding="utf-8")
        (self.root / "data").mkdir()
        self._commit("base")
        os.environ["ARCHIVE_ROOT"] = str(self.root)
        import archive_publish
        self.publisher = importlib.reload(archive_publish)

    def tearDown(self):
        os.environ.pop("ARCHIVE_ROOT", None)

    def _commit(self, message):
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "add", "-A"], check=True)
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-qm", message], check=True)

    def _queue(self, run_id, ops, workflow="Auto sync"):
        pending = self.root / ".pending-patches" / str(run_id)
        pending.mkdir(parents=True)
        (pending / "patch.json").write_text(json.dumps(
            {"schema": 1, "message": f"run {run_id}", "files": ops}), encoding="utf-8")
        index = {"patches": [{"run": run_id, "workflow": workflow, "created_at": "2027-01-01T00:00:00Z",
                              "path": str(pending / "patch.json")}]}
        (self.root / ".pending-patches" / "index.json").write_text(json.dumps(index), encoding="utf-8")

    def test_applies_queued_patch_and_commits(self):
        self._queue(1, {"contents.json": {"mode": "rows", "key": "video_id",
                                          "add": [row("b")], "update": [], "remove": []}})
        report = self.publisher.apply_all()
        self.assertEqual(report["rows"], 1)
        self.publisher.commit("Publish")
        ids = [r["video_id"] for r in json.loads((self.root / "contents.json").read_text())]
        self.assertEqual(ids, ["a", "b"])
        self.assertEqual(subprocess.run(["git", "-C", str(self.root), "status", "--porcelain", "--",
                                         "contents.json", "data"],
                                        capture_output=True, text=True).stdout, "")

    def test_bad_patch_does_not_stop_the_batch_and_is_not_marked_applied(self):
        good = self.root / ".pending-patches" / "2"
        good.mkdir(parents=True)
        (good / "patch.json").write_text(json.dumps(
            {"files": {"contents.json": {"mode": "rows", "key": "video_id",
                                         "add": [row("c")], "update": [], "remove": []}}}), encoding="utf-8")
        broken = self.root / ".pending-patches" / "3"
        broken.mkdir(parents=True)
        (broken / "patch.json").write_text("{not json", encoding="utf-8")
        index = {"patches": [
            {"run": 2, "workflow": "Auto sync", "created_at": "2027-01-01T00:00:00Z",
             "path": str(good / "patch.json")},
            {"run": 3, "workflow": "Update videos", "created_at": "2027-01-01T00:01:00Z",
             "path": str(broken / "patch.json")},
        ]}
        (self.root / ".pending-patches" / "index.json").write_text(json.dumps(index), encoding="utf-8")
        report = self.publisher.apply_all()
        self.assertEqual([item["run"] for item in report["failed"]], [3])
        self.publisher.mark_applied({str(item["run"]) for item in report["failed"]})
        applied = json.loads((self.root / "data" / "apply-state.json").read_text())["applied"]
        self.assertIn("2", applied)
        self.assertNotIn("3", applied)

    def test_invalid_archive_is_not_committed(self):
        (self.root / "contents.json").write_text(json.dumps([row("a"), row("a")]), encoding="utf-8")
        result = self.publisher.commit("Publish")
        self.assertFalse(result["committed"])
        self.assertTrue(result["problems"])

    def test_commit_is_a_noop_when_nothing_changed(self):
        result = self.publisher.commit("Publish")
        self.assertEqual(result.get("reason"), "nothing-to-commit")


if __name__ == "__main__":
    unittest.main()

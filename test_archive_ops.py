"""The publisher's merge rules, exercised without the network or a real archive."""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))

import archive_ops


def row(video_id, title="t", **extra):
    return {"video_id": video_id, "title": title, "date": "2027-01-01", "duration": 10, **extra}


class RowMergeTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        (self.root / "contents.json").write_text(json.dumps([row("a"), row("b")]), encoding="utf-8")
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "add", "-A"], check=True)
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-qm", "base"], check=True)
        self.base = subprocess.run(["git", "-C", str(self.root), "rev-parse", "HEAD"],
                                   capture_output=True, text=True).stdout.strip()

    def test_capture_and_apply_add_update_remove(self):
        sha = self.base
        # collector adds c, edits a, drops b
        (self.root / "contents.json").write_text(
            json.dumps([row("a", "edited"), row("c")]), encoding="utf-8")
        patch = archive_ops.capture(self.root, sha, "msg", self.root / ".ops")
        self.assertEqual(patch["files"]["contents.json"]["add"], [row("c")])
        self.assertEqual(patch["files"]["contents.json"]["update"], [row("a", "edited")])
        self.assertEqual(patch["files"]["contents.json"]["remove"], ["b"])

        # publisher applies on top of a main that already moved
        (self.root / "contents.json").write_text(
            json.dumps([row("a"), row("b"), row("d")]), encoding="utf-8")
        archive_ops.apply_patch(self.root, patch)
        rows = {r["video_id"]: r for r in json.loads((self.root / "contents.json").read_text())}
        self.assertEqual(sorted(rows), ["a", "c", "d"])
        self.assertEqual(rows["a"]["title"], "edited")

    def test_apply_is_idempotent(self):
        patch = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                             "add": [row("c")], "update": [], "remove": []}}}
        archive_ops.apply_patch(self.root, patch)
        archive_ops.apply_patch(self.root, patch)
        ids = [r["video_id"] for r in json.loads((self.root / "contents.json").read_text())]
        self.assertEqual(ids, ["a", "b", "c"])

    def test_two_patches_on_different_rows_both_land(self):
        one = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                           "add": [row("x")], "update": [], "remove": []}}}
        two = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                           "add": [row("y")], "update": [], "remove": []}}}
        archive_ops.apply_patch(self.root, one)
        archive_ops.apply_patch(self.root, two)
        ids = [r["video_id"] for r in json.loads((self.root / "contents.json").read_text())]
        self.assertEqual(ids, ["a", "b", "x", "y"])

    def test_conflicting_same_row_update_keeps_current(self):
        one = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                           "add": [], "update": [row("a", "first")], "remove": []}}}
        two = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                           "add": [], "update": [row("a", "second")], "remove": []}}}
        first = archive_ops.apply_patch(self.root, one)
        second = archive_ops.apply_patch(self.root, two)
        rows = {r["video_id"]: r for r in json.loads((self.root / "contents.json").read_text())}
        self.assertEqual(rows["a"]["title"], "first")
        self.assertEqual(first["conflicts"], [])
        self.assertTrue(second["conflicts"])
        self.assertEqual(second["conflicts"][0]["field"], "title")

    def test_stale_group_update_keeps_current_classification(self):
        (self.root / "contents.json").write_text(
            json.dumps([row("a", "t", group="KiiiKiii"), row("b")]), encoding="utf-8")
        patch = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                             "add": [], "update": [row("a", "edited", group="IVE")],
                                             "remove": []}}}
        result = archive_ops.apply_patch(self.root, patch)
        rows = {r["video_id"]: r for r in json.loads((self.root / "contents.json").read_text())}
        self.assertEqual(rows["a"]["title"], "edited")
        self.assertEqual(rows["a"]["group"], "KiiiKiii")
        self.assertEqual(result["conflicts"][0]["field"], "group")

    def test_stale_remove_does_not_drop_changed_row(self):
        (self.root / "contents.json").write_text(
            json.dumps([row("a", "newer"), row("b")]), encoding="utf-8")
        patch = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                             "add": [], "update": [], "remove": ["a"]}}}
        result = archive_ops.apply_patch(self.root, patch)
        ids = [r["video_id"] for r in json.loads((self.root / "contents.json").read_text())]
        self.assertIn("a", ids)
        self.assertEqual(result["conflicts"][0]["reason"], "current-changed")

    def test_update_without_a_base_is_not_written(self):
        patch = {"files": {"contents.json": {"mode": "rows", "key": "video_id",
                                             "add": [], "update": [row("a", "stale")], "remove": []}}}
        result = archive_ops.apply_patch(self.root, patch)
        rows = {r["video_id"]: r for r in json.loads((self.root / "contents.json").read_text())}
        self.assertEqual(rows["a"]["title"], "t")
        self.assertEqual(result["conflicts"][0]["reason"], "base-unavailable")

    def test_add_never_overwrites_an_existing_row(self):
        patch = {"base": self.base, "files": {"contents.json": {"mode": "rows", "key": "video_id",
                                             "add": [row("a", "stale")], "update": [], "remove": []}}}
        result = archive_ops.apply_patch(self.root, patch)
        rows = {r["video_id"]: r for r in json.loads((self.root / "contents.json").read_text())}
        self.assertEqual(rows["a"]["title"], "t")
        self.assertTrue(result["conflicts"])


class ContainerTest(unittest.TestCase):
    def test_items_container_keeps_meta_and_recomputes_count(self):
        root = Path(tempfile.mkdtemp())
        (root / "data").mkdir()
        (root / "data" / "queue.json").write_text(json.dumps(
            {"updated_at": "2026-12-31T00:00:00Z", "count": 1, "items": [row("a")]}), encoding="utf-8")
        subprocess.run(["git", "init", "-q", str(root)], check=True)
        subprocess.run(["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "add", "-A"], check=True)
        subprocess.run(["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-qm", "base"], check=True)
        base = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"],
                              capture_output=True, text=True).stdout.strip()
        patch = {"base": base, "files": {"data/queue.json": {"mode": "rows", "key": "video_id", "add": [row("b")],
                                               "update": [], "remove": [],
                                               "meta": {"updated_at": "2027-01-01T00:00:00Z"}}}}
        archive_ops.apply_patch(root, patch)
        payload = json.loads((root / "data" / "queue.json").read_text())
        self.assertEqual(payload["count"], 2)
        self.assertEqual(payload["updated_at"], "2027-01-01T00:00:00Z")
        self.assertEqual([r["video_id"] for r in payload["items"]], ["a", "b"])

    def test_small_opaque_file_is_replaced_whole(self):
        root = Path(tempfile.mkdtemp())
        (root / "data").mkdir()
        (root / "data" / "chart-rankings.json").write_text(json.dumps({"a": 1}), encoding="utf-8")
        subprocess.run(["git", "init", "-q", str(root)], check=True)
        subprocess.run(["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "add", "-A"], check=True)
        subprocess.run(["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-qm", "base"], check=True)
        base = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"],
                              capture_output=True, text=True).stdout.strip()
        patch = {"base": base, "files": {"data/chart-rankings.json": {"mode": "replace", "content": {"a": 2}}}}
        archive_ops.apply_patch(root, patch)
        self.assertEqual(json.loads((root / "data" / "chart-rankings.json").read_text()), {"a": 2})

    def test_oversized_replacement_is_refused(self):
        # A file with no stable row key cannot be shipped as row operations, and
        # shipping it whole would not fit the artifact budget.
        big = {f"key-{i}": "x" * 200 for i in range(20000)}
        with self.assertRaises(ValueError):
            archive_ops.file_ops("data/huge.json", big, None)


class VerifyTest(unittest.TestCase):
    def test_duplicate_and_bad_duration_are_reported(self):
        root = Path(tempfile.mkdtemp())
        (root / "contents.json").write_text(json.dumps(
            [row("a"), row("a"), row("b", duration="10:00")]), encoding="utf-8")
        found = archive_ops.problems(root)
        self.assertTrue(any("duplicate" in line for line in found))
        self.assertTrue(any("duration" in line for line in found))

    def test_clean_archive_passes(self):
        root = Path(tempfile.mkdtemp())
        (root / "contents.json").write_text(json.dumps([row("a"), row("b")]), encoding="utf-8")
        self.assertEqual(archive_ops.problems(root), [])


if __name__ == "__main__":
    unittest.main()

"""End to end: two collectors that used to collide, and a push that gets rejected."""

from __future__ import annotations

import importlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))

import archive_ops


def row(video_id, title="t"):
    return {"video_id": video_id, "title": title, "date": "2027-01-01", "duration": 10}


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), "-c", "user.name=t", "-c", "user.email=t@t", *args],
                          capture_output=True, text=True, check=True)


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.remote = self.tmp / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.remote)], check=True)
        seed = self._clone("seed")
        (seed / "contents.json").write_text(json.dumps([row("base")]), encoding="utf-8")
        (seed / "data").mkdir(exist_ok=True)
        git(seed, "add", "-A")
        git(seed, "commit", "-qm", "base")
        git(seed, "push", "-q", "origin", "main")
        self.base = git(seed, "rev-parse", "HEAD").stdout.strip()

    def _clone(self, name):
        target = self.tmp / name
        subprocess.run(["git", "clone", "-q", str(self.remote), str(target)], check=True)
        return target

    def _collector(self, name, rows):
        work = self._clone(name)
        (work / "contents.json").write_text(json.dumps([row("base")] + rows), encoding="utf-8")
        patch = archive_ops.capture(work, self.base, f"{name} collected", work / ".archive-ops")
        return patch

    def _publisher(self, patches, name="publisher"):
        work = self._clone(name)
        os.environ["ARCHIVE_ROOT"] = str(work)
        import archive_publish
        publisher = importlib.reload(archive_publish)
        # The temp repo has neither the derived rebuild scripts nor the audit.
        publisher.VALIDATE = []
        publisher.REGENERATE = []
        pending = work / ".pending-patches"
        entries = []
        for index, patch in enumerate(patches):
            directory = pending / str(index)
            directory.mkdir(parents=True)
            (directory / "patch.json").write_text(json.dumps(patch), encoding="utf-8")
            entries.append({"run": index, "workflow": "test", "created_at": f"2027-01-01T00:0{index}:00Z",
                            "path": str(directory / "patch.json")})
        (pending / "index.json").write_text(json.dumps({"patches": entries}), encoding="utf-8")
        return work, publisher

    def tearDown(self):
        os.environ.pop("ARCHIVE_ROOT", None)

    def _remote_ids(self):
        text = git(self.remote, "show", "main:contents.json").stdout
        return [row["video_id"] for row in json.loads(text)]

    def test_two_collectors_from_the_same_base_both_land(self):
        one = self._collector("a", [row("from-a")])
        two = self._collector("b", [row("from-b")])
        work, publisher = self._publisher([one, two])
        self.assertEqual(publisher.apply_all()["rows"], 2)
        self.assertTrue(publisher.commit("Publish")["committed"])
        self.assertTrue(publisher.push()["pushed"])
        self.assertEqual(sorted(self._remote_ids()), ["base", "from-a", "from-b"])

    def test_rejected_push_reapplies_and_still_lands(self):
        patch = self._collector("a", [row("from-a")])
        work, publisher = self._publisher([patch])
        publisher.apply_all()
        publisher.commit("Publish")
        # Someone else lands a commit after the publisher committed locally.
        other = self._clone("other")
        (other / "contents.json").write_text(
            json.dumps([row("base"), row("from-other")]), encoding="utf-8")
        git(other, "commit", "-qam", "other")
        git(other, "push", "-q", "origin", "main")
        self.assertTrue(publisher.push()["pushed"])
        self.assertEqual(sorted(self._remote_ids()), ["base", "from-a", "from-other"])

    def test_reapplied_patch_keeps_the_published_row(self):
        patch = self._collector("a", [row("from-a", "first")])
        work, publisher = self._publisher([patch])
        publisher.apply_all()
        publisher.commit("Publish")
        publisher.push()
        # A second publisher run applies the same run id again; nothing duplicates.
        work2, publisher2 = self._publisher([patch], "publisher2")
        publisher2.apply_all()
        self.assertFalse(publisher2.commit("Publish")["committed"])
        self.assertEqual(sorted(self._remote_ids()), ["base", "from-a"])


if __name__ == "__main__":
    unittest.main()

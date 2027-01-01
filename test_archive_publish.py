"""The publisher applies queued collector output and remembers what it applied."""

from __future__ import annotations

import importlib
import io
import json
import os
import subprocess
import tempfile
import sys
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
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

    def _api(self, handler):
        server = HTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        os.environ["GITHUB_REPOSITORY"] = "o/r"
        os.environ["GITHUB_TOKEN"] = "secret-token"
        self.addCleanup(os.environ.pop, "GITHUB_REPOSITORY", None)
        self.addCleanup(os.environ.pop, "GITHUB_TOKEN", None)
        self.publisher.API = f"http://127.0.0.1:{server.server_address[1]}"

    def test_tracked_names_match_the_real_workflow_names(self):
        repo = Path(__file__).resolve().parent
        rotation = (repo / ".github/workflows/audit-rotation.yml").read_text(encoding="utf-8")
        rotation_name = next(line.split(":", 1)[1].strip() for line in rotation.splitlines()
                             if line.startswith("name:"))
        self.assertIn(rotation_name, self.publisher.TRACKED)

        publisher = (repo / ".github/workflows/archive-publish.yml").read_text(encoding="utf-8")
        for name in self.publisher.TRACKED:
            self.assertIn(f"      - {name}", publisher)

    def test_regeneration_reapplies_reviewed_classifications(self):
        repo = Path(__file__).resolve().parent
        self.assertIn(["python", "scripts/apply_classification_overrides.py"],
                      self.publisher.REGENERATE)
        (self.root / "catalog.json").write_text(json.dumps(
            [{"id": "a", "group": "IVE", "member": "가을", "members": ["가을"]}]),
            encoding="utf-8")
        (self.root / "data" / "classification-overrides.json").write_text(json.dumps({
            "schema": 1,
            "rows": {"a": {"group": "KiiiKiii", "member": "이솔", "members": ["이솔"]}},
        }), encoding="utf-8")
        subprocess.run([sys.executable, str(repo / "scripts/apply_classification_overrides.py")],
                       check=True, env={**os.environ, "ARCHIVE_ROOT": str(self.root)},
                       capture_output=True, text=True)
        contents = json.loads((self.root / "contents.json").read_text(encoding="utf-8"))
        catalog = json.loads((self.root / "catalog.json").read_text(encoding="utf-8"))
        self.assertEqual(contents[0]["group"], "KiiiKiii")
        self.assertEqual(contents[0]["member"], "이솔")
        self.assertEqual(catalog[0]["members"], ["이솔"])


    def test_prune_deletes_applied_patch_artifacts_and_keeps_the_rest(self):
        deleted = []
        listing = {"artifacts": [
            {"id": 101, "name": "archive-ops", "created_at": "2027-01-01T00:00:00Z",
             "workflow_run": {"id": 11}},
            {"id": 102, "name": "archive-ops", "created_at": "2027-01-01T00:00:00Z",
             "workflow_run": {"id": 12}},
            {"id": 103, "name": "screenshots", "created_at": "2027-01-01T00:00:00Z",
             "workflow_run": {"id": 13}},
            {"id": 104, "name": "archive-ops", "created_at": "2020-01-01T00:00:00Z",
             "workflow_run": {"id": 14}},
        ]}

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps(listing).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_DELETE(self):
                deleted.append(int(self.path.rsplit("/", 1)[-1]))
                self.send_response(204)
                self.end_headers()

            def log_message(self, *args):
                pass

        (self.root / "data" / "apply-state.json").write_text(
            json.dumps({"applied": {"11": {"workflow": "Auto sync"}}}), encoding="utf-8")
        self._api(Handler)

        self.assertEqual(self.publisher.prune(keep_hours=48), {"deleted": 1})
        self.assertEqual(deleted, [101])
        self.assertNotIn(104, deleted)

    def test_artifact_download_keeps_the_token_off_the_redirect(self):
        seen = {}

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path == "/repos/o/r/actions/runs/42/artifacts":
                    body = json.dumps({"artifacts": [{"id": 7, "name": "archive-ops", "expired": False}]}).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                if self.path == "/repos/o/r/actions/artifacts/7/zip":
                    seen["api_auth"] = self.headers.get("Authorization")
                    self.send_response(302)
                    self.send_header("Location", "/blob/zip")
                    self.end_headers()
                    return
                assert self.path == "/blob/zip", self.path
                seen["blob_auth"] = self.headers.get("Authorization")
                buffer = io.BytesIO()
                with zipfile.ZipFile(buffer, "w") as bundle:
                    bundle.writestr("patch.json", json.dumps({"schema": 1, "message": "m", "files": []}))
                blob = buffer.getvalue()
                self.send_response(200)
                self.send_header("Content-Length", str(len(blob)))
                self.end_headers()
                self.wfile.write(blob)

            def log_message(self, *args):
                pass

        self._api(Handler)

        path = self.publisher.download_patch({"id": 42})

        self.assertIsNotNone(path)
        self.assertEqual(seen["api_auth"], "Bearer secret-token")
        self.assertIsNone(seen["blob_auth"])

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

    def test_applied_state_is_committed_with_the_publish(self):
        self._queue(7, {})
        self.publisher.apply_all()
        self.assertTrue(self.publisher.mark_applied())
        result = self.publisher.commit("Publish")
        self.assertTrue(result["committed"])
        committed = subprocess.run(
            ["git", "-C", str(self.root), "show", "HEAD:data/apply-state.json"],
            capture_output=True, text=True, check=True).stdout
        self.assertIn('"7"', committed)
        self.assertFalse(self.publisher.mark_applied())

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

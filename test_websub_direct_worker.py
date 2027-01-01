import fcntl
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from scripts.websub_direct_worker import Worker, decode_event, handler_for, run_script
import time


TOKEN = "test-token"
VIDEO = "aaaaaaaaaaa"


class DirectWorkerTest(unittest.TestCase):
    def test_strict_payload_and_dedupe(self):
        self.assertEqual(decode_event(json.dumps({"videos": [VIDEO, VIDEO]}).encode()), [VIDEO])
        for bad in [b"", b"[]", b'{"videos":[]}', b'{"videos":["bad"]}', b'{"videos":["aaaaaaaaaaa"],"command":"x"}',
                    json.dumps({"videos": [VIDEO] * 21}).encode()]:
            with self.subTest(body=bad):
                with self.assertRaises(ValueError):
                    decode_event(bad)

    def test_both_existing_scripts_must_succeed_and_share_one_deadline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".git").mkdir()
            calls = []
            def run(root, script, env, deadline):
                calls.append((script, env, deadline))
                return True
            with patch.dict(os.environ, {"WEBSUB_DIRECT_TOKEN": TOKEN}):
                self.assertTrue(Worker(root, run).ingest([VIDEO]))
            self.assertEqual([c[0] for c in calls], [
                "scripts/websub_ingest.sh",
                "scripts/publish_websub_patch.sh",
                "scripts/publish_content_feed.sh",
            ])
            self.assertEqual(calls[0][2], calls[1][2])
            self.assertEqual(calls[1][2], calls[2][2])
            self.assertEqual(json.loads(calls[0][1]["WEBSUB_VIDEO_IDS"]), [VIDEO])
            self.assertEqual(calls[0][1]["GITHUB_REF"], "refs/heads/main")
            self.assertNotIn("WEBSUB_DIRECT_TOKEN", calls[0][1])

    def test_collect_or_publish_failure_is_not_acknowledged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".git").mkdir()
            calls = []
            def fail_collect(root, script, env, deadline):
                calls.append(script)
                return False
            self.assertFalse(Worker(root, fail_collect).ingest([VIDEO]))
            self.assertEqual(calls, ["scripts/websub_ingest.sh"])
            archive_calls = []
            def fail_archive(root, script, env, deadline):
                archive_calls.append(script)
                return not script.endswith("publish_websub_patch.sh")
            self.assertFalse(Worker(root, fail_archive).ingest([VIDEO]))
            self.assertEqual(archive_calls, ["scripts/websub_ingest.sh", "scripts/publish_websub_patch.sh"])
            self.assertFalse(Worker(root, lambda r,s,e,d: s.endswith("websub_ingest.sh")).ingest([VIDEO]))

    def test_locked_checkout_does_not_start_another_pipeline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".git").mkdir()
            with (root / ".git/ikahive-direct.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.assertFalse(Worker(root, lambda *args: self.fail("busy pipeline started")).ingest([VIDEO]))

    def test_process_deadline(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "slow.sh").write_text("sleep 30\n")
            start = time.monotonic()
            self.assertFalse(run_script(root, "slow.sh", dict(os.environ), start + .1))
            self.assertLess(time.monotonic() - start, 2)


class DirectHttpTest(unittest.TestCase):
    def setUp(self):
        self.received = []
        self.ok = True
        def mock_ingest(ids):
            self.received.append(ids)
            return self.ok
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(TOKEN, mock_ingest))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def post(self, token=TOKEN, body=None, content_type="application/json"):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request("POST", "/ingest", body=body or json.dumps({"videos":[VIDEO]}),
                         headers={"Authorization":"Bearer "+token,"Content-Type":content_type})
            response = conn.getresponse()
            response.read()
            return response.status
        finally:
            conn.close()

    def test_auth_payload_and_success(self):
        self.assertEqual(self.post(token="wrong"), 401)
        self.assertEqual(self.post(body='{"videos":["bad"]}'), 400)
        self.assertEqual(self.post(content_type="text/plain"), 415)
        self.assertEqual(self.received, [])
        self.assertEqual(self.post(), 204)
        self.assertEqual(self.received, [[VIDEO]])

    def test_failure_returns_retryable_status(self):
        self.ok = False
        self.assertEqual(self.post(), 503)
        self.assertEqual(self.received, [[VIDEO]])

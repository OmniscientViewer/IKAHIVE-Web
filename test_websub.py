import json
import tempfile
import unittest
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

import websub


class FakeResponse:
    def __init__(self, status, body=""):
        self.status = status
        self._body = body.encode("utf-8")

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class LeaseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.saved = websub.LEASE_PATH
        websub.LEASE_PATH = Path(self.tmp.name) / "leases.json"

    def tearDown(self):
        websub.LEASE_PATH = self.saved
        self.tmp.cleanup()

    def test_missing_lease_is_due(self):
        pairs = [("@IVEstarship", "UC-Fnix71vRP64WXeo0ikd0Q")]
        self.assertEqual(websub.due_for_renewal(pairs, {}), pairs)

    def test_fresh_lease_is_not_due(self):
        pairs = [("@IVEstarship", "UC-Fnix71vRP64WXeo0ikd0Q")]
        far = (datetime.now(timezone.utc) + timedelta(days=4)).strftime("%Y-%m-%dT%H:%M:%SZ")
        leases = {"UC-Fnix71vRP64WXeo0ikd0Q": {"status": "subscribed", "expires_at": far}}
        self.assertEqual(websub.due_for_renewal(pairs, leases), [])

    def test_expiring_lease_is_due(self):
        pairs = [("@IVEstarship", "UC-Fnix71vRP64WXeo0ikd0Q")]
        soon = (datetime.now(timezone.utc) + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
        leases = {"UC-Fnix71vRP64WXeo0ikd0Q": {"status": "subscribed", "expires_at": soon}}
        self.assertEqual(websub.due_for_renewal(pairs, leases), pairs)

    def test_failed_lease_is_due(self):
        pairs = [("@IVEstarship", "UC-Fnix71vRP64WXeo0ikd0Q")]
        leases = {"UC-Fnix71vRP64WXeo0ikd0Q": {"status": "failed"}}
        self.assertEqual(websub.due_for_renewal(pairs, leases), pairs)

    def test_lease_round_trip(self):
        websub.save_leases({"UC-Fnix71vRP64WXeo0ikd0Q": {"handle": "@IVEstarship", "status": "subscribed"}})
        saved = json.loads(websub.LEASE_PATH.read_text(encoding="utf-8"))
        self.assertIn("updated_at", saved)
        self.assertEqual(websub.load_leases()["leases"]["UC-Fnix71vRP64WXeo0ikd0Q"]["handle"], "@IVEstarship")

    def test_subscribe_body_is_signed(self):
        raw = websub.form_body("subscribe", "https://ikahive.kr/api/youtube-hub", "UC-Fnix71vRP64WXeo0ikd0Q", "s3cret", "tok").decode()
        fields = {key: values[0] for key, values in urllib.parse.parse_qs(raw).items()}
        self.assertEqual(fields["hub.mode"], "subscribe")
        self.assertEqual(fields["hub.secret"], "s3cret")
        self.assertEqual(fields["hub.verify_token"], "tok")
        self.assertEqual(fields["hub.topic"], websub.TOPIC.format(channel_id="UC-Fnix71vRP64WXeo0ikd0Q"))
        self.assertEqual(fields["hub.lease_seconds"], str(websub.LEASE_SECONDS))

    def test_unsubscribe_body_has_no_secret(self):
        raw = websub.form_body("unsubscribe", "https://ikahive.kr/api/youtube-hub", "UC-Fnix71vRP64WXeo0ikd0Q", "s3cret", "tok").decode()
        self.assertNotIn("hub.secret", urllib.parse.parse_qs(raw))


class CallbackTest(unittest.TestCase):
    def test_echo_means_the_callback_works(self):
        seen = {}

        def opener(request, timeout=0):
            seen["url"] = request.full_url
            challenge = request.full_url.split("hub.challenge=")[1].split("&")[0]
            return FakeResponse(200, challenge)

        original = websub.urllib.request.urlopen
        websub.urllib.request.urlopen = opener
        try:
            result = websub.verify_callback("https://ikahive.kr/api/youtube-hub")
        finally:
            websub.urllib.request.urlopen = original
        self.assertTrue(result["ok"])
        self.assertIn("hub.topic=", seen["url"])

    def test_wrong_echo_fails(self):
        original = websub.urllib.request.urlopen
        websub.urllib.request.urlopen = lambda request, timeout=0: FakeResponse(200, "not-the-challenge")
        try:
            result = websub.verify_callback("https://ikahive.kr/api/youtube-hub")
        finally:
            websub.urllib.request.urlopen = original
        self.assertFalse(result["ok"])


if __name__ == "__main__":
    unittest.main()

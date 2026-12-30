import json
import tempfile
import unittest
import urllib.error
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

import websub


class FakeResponse:
    def __init__(self, status, body="", headers=None):
        self.status = status
        self._body = body.encode("utf-8")
        self.headers = headers or {}

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class EchoOpener:
    """Answers like the live route: echoes whatever challenge it was sent."""

    def __init__(self):
        self.url = None

    def open(self, request, timeout=0):
        self.url = request.full_url
        challenge = request.full_url.split("hub.challenge=")[1].split("&")[0]
        return FakeResponse(200, challenge)


class FakeOpener:
    def __init__(self, response=None, error=None):
        self.response = response
        self.error = error
        self.url = None

    def open(self, request, timeout=0):
        self.url = request.full_url
        if self.error:
            raise self.error
        return self.response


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
    def challenge_of(self, url: str) -> str:
        return url.split("hub.challenge=")[1].split("&")[0]

    def test_echo_means_the_callback_works(self):
        opener = EchoOpener()
        result = websub.verify_callback("https://www.ikahive.kr/api/youtube-hub", opener=opener)
        self.assertTrue(result["ok"], result)
        self.assertIn("hub.topic=", opener.url)

    def test_wrong_echo_fails(self):
        opener = FakeOpener(response=FakeResponse(200, "not-the-challenge"))
        result = websub.verify_callback("https://www.ikahive.kr/api/youtube-hub", opener=opener)
        self.assertFalse(result["ok"])

    def test_a_redirect_is_a_failure(self):
        # The live apex answers 308 to https://www.ikahive.kr; a hub rejects that.
        error = urllib.error.HTTPError(
            "https://ikahive.kr/api/youtube-hub", 308, "Permanent Redirect",
            {"Location": "https://www.ikahive.kr/api/youtube-hub"}, None,
        )
        opener = FakeOpener(error=error)
        result = websub.verify_callback("https://ikahive.kr/api/youtube-hub", opener=opener)
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], 308)
        self.assertIn("www.ikahive.kr", result["redirect"])


class ChannelCoverageTest(unittest.TestCase):
    def test_fan_and_external_channels_join_the_lease_set(self):
        import channel_registry
        pairs = websub.all_channel_pairs()
        ids = [channel_id for _, channel_id in pairs]
        self.assertEqual(len(ids), len(set(ids)), "a channel must not be leased twice")
        fan_id = next(iter(channel_registry.FAN_CHANNELS))
        external_id = next(iter(channel_registry.EXTERNAL_CATALOG))
        self.assertIn(fan_id, ids, "approved fan crews must be reachable by WebSub")
        self.assertIn(external_id, ids, "verified external channels must be reachable by WebSub")
        self.assertGreater(len(ids), len(websub.all_handles()), "the lease set must grow past the RSS registry")

    def test_quarantined_channels_are_never_leased(self):
        import channel_registry
        ids = {channel_id for _, channel_id in websub.all_channel_pairs()}
        self.assertFalse(ids & set(channel_registry.QUARANTINED_CHANNELS), "quarantine must stay out of WebSub")


if __name__ == "__main__":
    unittest.main()

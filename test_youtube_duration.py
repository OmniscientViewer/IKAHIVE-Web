"""Regression tests for the authoritative duration pipeline (issue #30)."""
from __future__ import annotations

import io
import json
import pathlib
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone

import youtube_duration as duration

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def payload(items):
    return FakeResponse(json.dumps({"items": items}).encode("utf-8"))


def item(video_id, value="PT7M", **overrides):
    base = {
        "id": video_id,
        "contentDetails": {"duration": value},
        "status": {"privacyStatus": "public", "uploadStatus": "processed"},
    }
    base.update(overrides)
    return base


class ParseDurationTest(unittest.TestCase):
    def test_seconds_minutes_hours(self):
        cases = {
            "PT1S": 1, "PT2S": 2, "PT59S": 59, "PT1M": 60, "PT2M7S": 127,
            "PT59M59S": 3599, "PT1H": 3600, "PT1H5M30S": 3930, "PT52M20S": 3140,
            "P1DT2H": 93600, "PT0S": 0,
        }
        for value, expected in cases.items():
            self.assertEqual(duration.parse_duration(value), expected, value)

    def test_rejects_estimates_and_garbage(self):
        for value in (None, "", "7:32", "PT", "P", "2 minutes", "T1H", 127):
            self.assertIsNone(duration.parse_duration(value), value)

    def test_format_matches_youtube_style(self):
        self.assertEqual(duration.format_duration(2), "0:02")
        self.assertEqual(duration.format_duration(127), "2:07")
        self.assertEqual(duration.format_duration(3140), "52:20")
        self.assertEqual(duration.format_duration(3930), "1:05:30")
        self.assertIsNone(duration.format_duration(None))


class ClassifyTest(unittest.TestCase):
    def test_finished_video(self):
        self.assertEqual(duration.classify(item("a", "PT2S")), {"state": "verified", "seconds": 2})

    def test_running_live(self):
        live = {"liveStreamingDetails": {"actualStartTime": "2026-12-24T09:00:00Z"}}
        self.assertEqual(duration.classify(item("b", "P0D", **live))["state"], "live")

    def test_finalized_live_uses_the_final_upload_duration(self):
        live = {"liveStreamingDetails": {"actualStartTime": "2026-12-24T09:00:00Z",
                                        "actualEndTime": "2026-12-24T11:30:00Z"}}
        self.assertEqual(duration.classify(item("c", "PT2H30M", **live)),
                         {"state": "verified", "seconds": 9000})

    def test_upcoming(self):
        upcoming = {"status": {"privacyStatus": "public", "uploadStatus": "uploaded"},
                    "liveStreamingDetails": {"scheduledStartTime": "2026-12-25T09:00:00Z"},
                    "contentDetails": {}}
        self.assertEqual(duration.classify(item("d", "P0D", **upcoming))["state"], "upcoming")

    def test_unavailable_variants(self):
        self.assertEqual(duration.classify(item("e", "PT5M", status={"privacyStatus": "private"}))["state"], "unavailable")
        self.assertEqual(duration.classify(item("f", "PT5M", status={"uploadStatus": "deleted"}))["state"], "unavailable")

    def test_an_absent_id_is_transient_not_unavailable(self):
        # The API omits ids it cannot answer for: a partial page, a quota cut
        # batch, or a deleted video. Only explicit status signals may clear a
        # verified duration, so an absent id must stay ambiguous.
        self.assertEqual(duration.classify(None, missing=True)["state"], "transient")
        self.assertEqual(duration.classify(item("g", "P0D"))["state"], "transient")


class BatchLookupTest(unittest.TestCase):
    def test_batches_of_fifty_and_deduplication(self):
        requested = []

        def opener(url, timeout=25):
            requested.append(url)
            ids = url.split("id=")[1].split("&")[0].split("%2C")
            return payload([item(video_id) for video_id in ids])

        ids = [f"vid{index:03d}" for index in range(120)] + ["vid000"]
        outcomes = duration.lookup(ids, "key", opener=opener)
        self.assertEqual(len(requested), 3)
        self.assertEqual(len(outcomes), 120)
        self.assertTrue(all(outcome["state"] == "verified" for outcome in outcomes.values()))

    def test_retry_after_transient_failure(self):
        attempts = {"count": 0}

        def opener(url, timeout=25):
            attempts["count"] += 1
            if attempts["count"] == 1:
                raise urllib.error.URLError("temporary")
            return payload([item("vid")])

        page = duration.fetch_page(["vid"], "key", opener=opener)
        self.assertEqual(page["items"][0]["id"], "vid")
        self.assertEqual(attempts["count"], 2)

    def test_quota_error_is_not_retried_into_silence(self):
        def opener(url, timeout=25):
            raise urllib.error.HTTPError(url, 403, "quota", {}, io.BytesIO(b""))

        with self.assertRaises(duration.DurationLookupError):
            duration.fetch_page(["vid"], "key", opener=opener)


class MergePolicyTest(unittest.TestCase):
    def test_verified_sets_source_and_timestamp(self):
        record = {"video_id": "a", "duration": None}
        stamp = "2026-12-24T12:00:00Z"
        self.assertTrue(duration.merge(record, {"state": "verified", "seconds": 2}, stamp))
        self.assertEqual(record["duration"], 2)
        self.assertEqual(record["duration_state"], "verified")
        self.assertEqual(record["duration_source"], "youtube-data-api")
        self.assertEqual(record["duration_verified_at"], stamp)
        self.assertFalse(duration.merge(record, {"state": "verified", "seconds": 2}, stamp))

    def test_live_hides_but_remembers_the_last_verified_value(self):
        record = {"video_id": "b", "duration": 9000, "duration_state": "verified"}
        duration.merge(record, {"state": "live", "seconds": None}, "2026-12-25T00:00:00Z")
        self.assertIsNone(record["duration"])
        self.assertEqual(record["duration_last_verified"], 9000)
        self.assertEqual(record["duration_state"], "live")

    def test_unavailable_never_invents(self):
        record = {"video_id": "c"}
        duration.merge(record, {"state": "unavailable", "seconds": None}, "2026-12-25T00:00:00Z")
        self.assertIsNone(record["duration"])
        self.assertEqual(record["duration_state"], "unavailable")

    def test_transient_outcome_keeps_the_verified_value(self):
        record = {"video_id": "t", "duration": 1070, "duration_state": "verified",
                  "duration_source": "youtube-data-api", "duration_verified_at": "2026-12-24T14:15:55Z"}
        stamp = "2026-12-25T00:00:00Z"
        self.assertTrue(duration.merge(record, {"state": "transient", "seconds": None}, stamp))
        self.assertEqual(record["duration"], 1070)
        self.assertEqual(record["duration_state"], "verified")
        self.assertEqual(record["duration_source"], "youtube-data-api")
        self.assertEqual(record["duration_check_failed_at"], stamp)

    def test_missing_outcome_leaves_the_record_untouched(self):
        record = {"video_id": "d", "duration": 42}
        before = dict(record)
        self.assertFalse(duration.merge(record, None, "2026-12-25T00:00:00Z"))
        self.assertEqual(record, before)


class RunTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, records):
        (self.root / name).write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")

    def read(self, name):
        return json.loads((self.root / name).read_text(encoding="utf-8"))

    def test_publishes_verified_durations_and_hides_live(self):
        self.write("videos.json", [{"video_id": "a", "duration": None},
                                   {"video_id": "live1", "duration": 0}])
        self.write("youtube_lives.json", [{"video_id": "live1", "duration": 0}])
        self.write("contents.json", [{"video_id": "a", "duration": None}])

        def fake_lookup(ids, key, max_requests=40):
            return {"a": {"state": "verified", "seconds": 2},
                    "live1": {"state": "live", "seconds": None}}

        report = duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                             max_requests=5, now=NOW, lookup_fn=fake_lookup)
        self.assertTrue(report["published"])
        self.assertEqual(report["problems"], [])
        self.assertEqual(self.read("contents.json")[0]["duration"], 2)
        self.assertEqual(self.read("youtube_lives.json")[0]["duration_state"], "live")
        self.assertIsNone(self.read("youtube_lives.json")[0]["duration"])

    def test_publish_mirrors_the_catalog_badge(self):
        self.write("videos.json", [{"video_id": "a", "duration": None, "duration_state": "live"}])
        self.write("youtube_lives.json", [])
        self.write("contents.json", [{"video_id": "a", "duration": None}])
        self.write("catalog.json", [{"id": "a", "video_id": "a", "type": "contents", "duration": 408},
                                    {"id": "post", "type": "notice", "duration": None}])

        def fake_lookup(ids, key, max_requests=40):
            return {"a": {"state": "verified", "seconds": 409}}

        report = duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                             max_requests=5, now=NOW, lookup_fn=fake_lookup)
        self.assertTrue(report["published"])
        self.assertEqual(report["catalog_updated"], 1)
        rows = {row["id"]: row for row in self.read("catalog.json")}
        self.assertEqual(rows["a"]["duration"], 409, "the badge follows the verified dataset")
        self.assertIsNone(rows["post"]["duration"], "a notice keeps its empty badge")

    def test_catalog_only_drift_is_repaired_without_a_lookup(self):
        fresh = {"duration": 409, "duration_state": "verified", "duration_source": "youtube-data-api",
                 "duration_verified_at": "2026-12-24T11:00:00Z"}
        self.write("videos.json", [{"video_id": "a", **fresh}])
        self.write("youtube_lives.json", [])
        self.write("contents.json", [{"video_id": "a", **fresh}])
        self.write("catalog.json", [{"id": "a", "video_id": "a", "type": "contents", "duration": 408}])

        report = duration.run(self.root, None, apply=True, dry_run=False, refresh_all=False,
                              max_requests=5, now=NOW)
        self.assertTrue(report["published"])
        self.assertEqual(report["catalog_updated"], 1)
        self.assertEqual(self.read("catalog.json")[0]["duration"], 409)

    def test_audit_reports_catalog_drift(self):
        self.write("videos.json", [{"video_id": "a", "duration": 409, "duration_state": "verified"}])
        self.write("catalog.json", [{"id": "a", "video_id": "a", "duration": 408}])
        report = duration.audit(self.root, NOW)
        self.assertEqual(report["catalog_drift"], ["a: catalog 408 != dataset 409"])
        self.assertTrue(report["problems"])

    def test_budget_exhausted_ids_are_deferred_not_failed(self):
        self.write("videos.json", [{"video_id": "a", "duration": 90},
                                   {"video_id": "b", "duration": 240}])
        self.write("youtube_lives.json", [])
        self.write("contents.json", [])

        def partial(ids, key, max_requests=40):
            return {"a": {"state": "verified", "seconds": 91, "source": "youtube-data-api"}}

        report = duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                              max_requests=1, now=NOW, lookup_fn=partial)
        self.assertTrue(report["published"])
        self.assertEqual(report["verified"], 1)
        self.assertEqual(report["deferred"], 1)
        self.assertEqual(report["errors"], 0)
        rows = {row["video_id"]: row for row in self.read("videos.json")}
        self.assertEqual(rows["a"]["duration"], 91)
        self.assertEqual(rows["b"]["duration"], 240, "an unqueried id keeps its last verified value")

    def test_api_failure_preserves_last_verified_values(self):
        self.write("videos.json", [{"video_id": "a", "duration": 127, "duration_state": "live"}])
        self.write("youtube_lives.json", [])
        self.write("contents.json", [])

        def failing(ids, key, max_requests=40):
            raise duration.DurationLookupError("quota")

        report = duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                             max_requests=5, now=NOW, lookup_fn=failing)
        self.assertFalse(report["published"])
        self.assertEqual(report["errors"], 1)
        self.assertEqual(self.read("videos.json")[0]["duration"], 127)
        self.assertEqual(sorted(self.read("videos.json")[0]),
                         ["duration", "duration_state", "video_id"], "a failed lookup adds no fields")

    def test_missing_api_key_keeps_the_dataset(self):
        self.write("videos.json", [{"video_id": "a", "duration": None}])
        report = duration.run(self.root, None, apply=True, dry_run=False, refresh_all=False,
                              max_requests=5, now=NOW)
        self.assertFalse(report["published"])
        self.assertIn("YOUTUBE_API_KEY", report["note"])

    def test_fresh_verified_records_are_not_re_requested(self):
        self.write("videos.json", [{"video_id": "a", "duration": 2, "duration_state": "verified",
                                    "duration_verified_at": "2026-12-24T00:00:00Z",
                                    "duration_source": "youtube-data-api"}])
        calls = []

        def fake_lookup(ids, key, max_requests=40):
            calls.append(list(ids))
            return {}

        report = duration.run(self.root, "key", apply=True, dry_run=True, refresh_all=False,
                              max_requests=5, now=NOW, lookup_fn=fake_lookup)
        self.assertEqual(calls, [])
        self.assertEqual(report["candidates"], 0)

    def test_stale_records_are_re_requested(self):
        old = (NOW - timedelta(days=45)).isoformat().replace("+00:00", "Z")
        self.write("videos.json", [{"video_id": "a", "duration": 2, "duration_state": "verified",
                                    "duration_verified_at": old, "duration_source": "youtube-data-api"}])
        calls = []

        def fake_lookup(ids, key, max_requests=40):
            calls.append(list(ids))
            return {"a": {"state": "verified", "seconds": 3}}

        duration.run(self.root, "key", apply=True, dry_run=True, refresh_all=False,
                     max_requests=5, now=NOW, lookup_fn=fake_lookup)
        self.assertEqual(calls, [["a"]])

    def test_dry_run_never_writes(self):
        self.write("videos.json", [{"video_id": "a", "duration": None}])
        before = (self.root / "videos.json").read_text(encoding="utf-8")
        duration.run(self.root, "key", apply=True, dry_run=True, refresh_all=False,
                     max_requests=5, now=NOW,
                     lookup_fn=lambda ids, key, max_requests=40: {"a": {"state": "verified", "seconds": 2}})
        self.assertEqual((self.root / "videos.json").read_text(encoding="utf-8"), before)

    def test_duplicate_ids_are_updated_together(self):
        self.write("videos.json", [{"video_id": "dup", "duration": 1}])
        self.write("contents.json", [{"video_id": "dup", "duration": 1}])
        duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                     max_requests=5, now=NOW,
                     lookup_fn=lambda ids, key, max_requests=40: {"dup": {"state": "verified", "seconds": 300}})
        self.assertEqual(self.read("videos.json")[0]["duration"], 300)
        self.assertEqual(self.read("contents.json")[0]["duration"], 300)

    def test_validation_rejects_every_bad_shape(self):
        problems = duration.validate([
            {"video_id": "a", "duration": "2:07"},
            {"video_id": "b", "duration": -1},
            {"video_id": "c", "duration": None, "duration_state": "verified"},
            {"video_id": "d", "duration": 10, "duration_state": "live"},
            {"video_id": "e", "duration": 10, "duration_source": "thumbnail-ocr"},
            {"duration": 10},
        ])
        self.assertEqual(len(problems), 6, problems)

    def test_invalid_dataset_is_never_published(self):
        self.write("videos.json", [{"video_id": "a", "duration": None}])
        original = duration.validate
        duration.validate = lambda records: ["boom"]
        try:
            report = duration.run(self.root, "key", apply=True, dry_run=False, refresh_all=False,
                                  max_requests=5, now=NOW,
                                  lookup_fn=lambda ids, key, max_requests=40: {"a": {"state": "verified", "seconds": 127}})
        finally:
            duration.validate = original
        self.assertEqual(report["problems"], ["boom"])
        self.assertFalse(report["published"])
        self.assertIsNone(self.read("videos.json")[0]["duration"])

    def test_audit_reports_missing_and_duplicates(self):
        self.write("videos.json", [{"video_id": "a", "duration": None}, {"video_id": "dup", "duration": 5}])
        self.write("youtube_lives.json", [{"video_id": "dup", "duration": 5}])
        result = duration.audit(self.root, now=NOW)
        self.assertEqual(result["records"], 3)
        self.assertEqual(result["missing"], 1)
        self.assertEqual(result["duplicates"], {"dup": 2})


if __name__ == "__main__":
    unittest.main()

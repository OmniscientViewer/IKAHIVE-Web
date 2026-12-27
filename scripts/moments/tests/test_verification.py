from __future__ import annotations

import copy
import json
import unittest
from datetime import datetime, timezone

from scripts.moments.permissions import load_registry
from scripts.moments.verify import DATA, load_dataset, verify_dataset, verify_media_files

NOW = datetime(2026, 12, 27, 3, 0, tzinfo=timezone.utc)


class ArchiveVerificationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.dataset = load_dataset()
        cls.registry = load_registry(DATA / "permission-registry.json")

    def test_preview_archive_verifies(self) -> None:
        report = verify_dataset(self.dataset, self.registry, NOW)
        self.assertTrue(report["ok"], report["failures"][:3])
        self.assertEqual(report["verified_posts"], 27)
        self.assertEqual(report["posts"], 27)
        self.assertEqual(report["images"], 79)
        self.assertEqual(report["groups"], {"IVE": 13, "KiiiKiii": 14})
        self.assertEqual(report["sources"], {"instagram": 13, "x": 8, "berriz": 6})
        self.assertEqual(report["duplicate_images"], [])
        self.assertEqual(len(report["pending_grants"]), 6)

    def test_preview_report_stays_unpublishable_as_live(self) -> None:
        live = copy.deepcopy(self.dataset)
        live["data_mode"] = "live"
        report = verify_dataset(live, self.registry, NOW, check_files=False)
        self.assertFalse(report["ok"])
        reasons = " ".join(reason for failure in report["failures"] for reason in failure["reasons"])
        self.assertIn("preview", reasons)

    def test_missing_original_is_a_failure(self) -> None:
        broken = copy.deepcopy(self.dataset)
        broken["posts"][0]["media"][0]["original"]["path"] = "/moments-media/missing/original-01.svg"
        problems = verify_media_files(broken["posts"][0])
        self.assertTrue(problems)
        report = verify_dataset(broken, self.registry, NOW)
        self.assertFalse(report["ok"])

    def test_duplicate_id_and_duplicate_post_are_failures(self) -> None:
        duplicate_id = copy.deepcopy(self.dataset)
        duplicate_id["posts"].append(copy.deepcopy(duplicate_id["posts"][0]))
        report = verify_dataset(duplicate_id, self.registry, NOW, check_files=False)
        self.assertFalse(report["ok"])

        duplicate_post = copy.deepcopy(self.dataset)
        clone = copy.deepcopy(duplicate_post["posts"][0])
        clone["id"] = "mom-instagram-ive-clone"
        duplicate_post["posts"].append(clone)
        report = verify_dataset(duplicate_post, self.registry, NOW, check_files=False)
        self.assertFalse(report["ok"])
        joined = " ".join(reason for failure in report["failures"] for reason in failure["reasons"])
        self.assertIn("duplicate post not removed", joined)

    def test_future_upload_is_only_a_warning(self) -> None:
        dataset = copy.deepcopy(self.dataset)
        dataset["posts"][0]["posted_at"] = "2030-01-01T09:00:00+09:00"
        dataset["posts"][0]["date"] = "2030-01-01"
        report = verify_dataset(dataset, self.registry, NOW, check_files=False)
        self.assertTrue(any("future" in warning["reason"] for warning in report["warnings"]))

    def test_published_verification_file_matches_the_gate(self) -> None:
        path = DATA / "verification.json"
        if not path.exists():
            self.skipTest("verification.json is written by the refresh job")
        stored = json.loads(path.read_text(encoding="utf-8"))
        report = verify_dataset(self.dataset, self.registry, NOW)
        for key in ("data_mode", "posts", "verified_posts", "images", "groups", "sources", "duplicate_images", "failures"):
            self.assertEqual(stored[key], report[key], key)


if __name__ == "__main__":
    unittest.main()

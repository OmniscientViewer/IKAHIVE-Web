from __future__ import annotations

import copy
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from scripts.moments.model import (
    GROUPS,
    MEMBER_GROUP,
    SOURCES,
    duplicate_key,
    image_dimensions,
    normalize_account,
    normalize_member,
    parse_instant,
    validate_post,
)
from scripts.moments.verify import DATA, PUBLIC, load_dataset, verify_media_files

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.dataset = load_dataset()

    def test_every_stored_row_passes_the_contract(self) -> None:
        self.assertEqual(self.dataset["schema"], 1)
        self.assertEqual(self.dataset["data_mode"], "preview")
        self.assertEqual(len(self.dataset["posts"]), 27)
        for post in self.dataset["posts"]:
            self.assertEqual(validate_post(post, "preview"), [], post["id"])

    def test_media_files_keep_their_recorded_bytes(self) -> None:
        for post in self.dataset["posts"]:
            self.assertEqual(verify_media_files(post), [], post["id"])

    def test_originals_are_never_transcoded_and_thumbs_are_separate(self) -> None:
        images = [image for post in self.dataset["posts"] for image in post["media"]]
        self.assertEqual(len(images), 79)
        for image in images:
            original, thumb = image["original"], image["thumb"]
            self.assertFalse(original["transcoded"])
            self.assertEqual(original["mime"], "image/svg+xml")
            self.assertNotEqual(original["path"], thumb["path"])
            self.assertNotEqual(original["sha256"], thumb["sha256"])
            self.assertLess(thumb["width"] * thumb["height"], original["width"] * original["height"])
            self.assertGreaterEqual(max(original["width"], original["height"]), 1000)
            dimensions = image_dimensions(PUBLIC / original["path"].lstrip("/"))
            self.assertEqual(dimensions, (original["width"], original["height"]))

    def test_rows_cover_both_groups_and_all_sources(self) -> None:
        self.assertEqual(GROUPS, ("IVE", "KiiiKiii"))
        self.assertEqual(tuple(SOURCES), ("instagram", "x", "berriz"))
        groups = {post["group"] for post in self.dataset["posts"]}
        sources = {post["source"] for post in self.dataset["posts"]}
        self.assertEqual(groups, {"IVE", "KiiiKiii"})
        self.assertEqual(sources, set(SOURCES))
        for post in self.dataset["posts"]:
            for member in post["members"]:
                self.assertEqual(MEMBER_GROUP[member], post["group"])

    def test_preview_rows_claim_no_original_url(self) -> None:
        for post in self.dataset["posts"]:
            self.assertIsNone(post["post_url"])
            self.assertTrue(post["preview"])
            for image in post["media"]:
                self.assertIsNone(image["original"]["source_url"])
                self.assertTrue(image["original"]["placeholder"])


class ModelTest(unittest.TestCase):
    def test_account_and_member_normalisation(self) -> None:
        self.assertEqual(normalize_account(" @IVEStarship "), "ivestarship")
        self.assertEqual(normalize_member("Wonyoung"), "장원영")
        self.assertEqual(normalize_member("장원영"), "장원영")
        self.assertIsNone(normalize_member("unknown"))

    def test_instants_need_an_offset(self) -> None:
        self.assertIsNotNone(parse_instant("2026-12-24T09:10:00+09:00"))
        self.assertIsNone(parse_instant("2026-12-24T09:10:00"))

    def test_kst_day_boundary(self) -> None:
        instant = parse_instant("2026-12-24T00:30:00+09:00")
        self.assertIsNotNone(instant)
        self.assertEqual(instant.astimezone(timezone.utc).isoformat(), "2026-12-23T15:30:00+00:00")

    def test_duplicate_key_normalises_the_post_url(self) -> None:
        post = {
            "post_url": "https://www.instagram.com/p/Ccase1/?igsh=abc",
            "source": "instagram",
            "account": "ivestarship",
            "source_ref": "Ccase1",
        }
        other = dict(post, post_url="https://www.instagram.com/p/Ccase1/")
        self.assertEqual(duplicate_key(post), duplicate_key(other))

    def test_missing_media_fails(self) -> None:
        dataset = json.loads((DATA / "photos.json").read_text(encoding="utf-8"))
        post = copy.deepcopy(dataset["posts"][0])
        post["media"] = []
        self.assertTrue(validate_post(post, "preview"))

    def test_contract_fixture_is_reachable(self) -> None:
        payload = json.loads((FIXTURES / "contract-cases.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["schema"], 1)
        self.assertGreaterEqual(len(payload["cases"]), 15)


class ClockTest(unittest.TestCase):
    def test_fixture_instants_are_in_the_past(self) -> None:
        now = datetime(2026, 12, 27, tzinfo=timezone.utc)
        payload = json.loads((FIXTURES / "contract-cases.json").read_text(encoding="utf-8"))
        for case in payload["cases"]:
            instant = parse_instant(case["post"]["posted_at"])
            self.assertIsNotNone(instant)
            self.assertLess(instant, now, case["name"])


if __name__ == "__main__":
    unittest.main()

"""Missing-description recovery must not confuse a failed lookup with an empty text."""

import unittest

from scripts import backfill_missing_descriptions as backfill


class ApplyDescriptionTest(unittest.TestCase):
    def test_a_row_without_a_description_is_a_target(self):
        self.assertTrue(backfill.needs_description({"video_id": "bt2UulRQD0c"}))
        self.assertTrue(backfill.needs_description({"video_id": "x", "description": None, "description_hashtags": []}))

    def test_an_empty_stored_description_is_not_a_target(self):
        self.assertFalse(backfill.needs_description(
            {"video_id": "x", "description": "", "description_hashtags": []}))

    def test_a_filled_lookup_sets_the_description_and_hashtags(self):
        row = {"video_id": "bt2UulRQD0c", "title": "261227 || 이솔,지유,수이 Berriz Live"}
        self.assertTrue(backfill.apply_description(row, "#kiiikiii #키키 #berriz #live\n@KiiiKiii_starship", "youtube-data-api"))
        self.assertEqual(row["description"], "#kiiikiii #키키 #berriz #live\n@KiiiKiii_starship")
        self.assertEqual(row["description_hashtags"], ["#kiiikiii", "#키키", "#berriz", "#live"])
        self.assertEqual(row["description_state"], "verified")
        self.assertEqual(row["description_source"], "youtube-data-api")

    def test_a_failed_lookup_is_not_an_empty_description(self):
        row = {"video_id": "bt2UulRQD0c", "title": "x"}
        self.assertFalse(backfill.apply_description(row, None, "youtube-data-api"))
        self.assertNotIn("description", row)

    def test_a_good_description_is_not_overwritten_with_empty(self):
        row = {"video_id": "x", "title": "x", "description": "real text", "description_hashtags": []}
        self.assertFalse(backfill.apply_description(row, "", "youtube-data-api"))
        self.assertEqual(row["description"], "real text")

    def test_a_genuinely_empty_description_is_recorded_as_empty(self):
        row = {"video_id": "x", "title": "x"}
        self.assertTrue(backfill.apply_description(row, "", "youtube-data-api"))
        self.assertEqual(row["description_state"], "empty")


if __name__ == "__main__":
    unittest.main()

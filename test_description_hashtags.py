import json
import unittest
from pathlib import Path

from description_hashtags import apply_description_hashtags, original_hashtags

FIXTURE = Path(__file__).resolve().parent / "tests" / "fixtures" / "description-hashtags.json"


class HashtagTest(unittest.TestCase):
    def test_shared_fixture_matches(self):
        for row in json.loads(FIXTURE.read_text(encoding="utf-8")):
            self.assertEqual(
                original_hashtags(row["input"]["title"], row["input"]["description"]),
                row["expected"],
                row["input"],
            )

    def test_url_fragments_are_not_hashtags(self):
        self.assertEqual(original_hashtags("t", "https://youtu.be/abc#frag"), [])
        self.assertEqual(original_hashtags("t", "www.example.com/#hash"), [])

    def test_duplicates_keep_first_spelling(self):
        self.assertEqual(original_hashtags("", "#IVE #ive #IVE"), ["#IVE"])

    def test_digit_only_tags_are_dropped(self):
        self.assertEqual(original_hashtags("", "#123 #IVE"), ["#IVE"])

    def test_existing_field_is_not_overwritten(self):
        record = {"title": "t", "description": "#IVE", "description_hashtags": ["#kept"]}
        apply_description_hashtags(record)
        self.assertEqual(record["description_hashtags"], ["#kept"])

    def test_empty_record_gets_an_empty_list(self):
        record = apply_description_hashtags({"title": "", "description": ""})
        self.assertEqual(record["description_hashtags"], [])


if __name__ == "__main__":
    unittest.main()

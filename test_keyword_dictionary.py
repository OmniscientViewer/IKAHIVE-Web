import json
import unittest
from pathlib import Path

import collector_queries as queries
import keyword_dictionary as dictionary

ROOT = Path(__file__).resolve().parent


class DictionaryBuildTest(unittest.TestCase):
    def setUp(self):
        self.payload = dictionary.build()

    def test_every_group_has_a_multilingual_spelling(self):
        rows = [row for row in self.payload["queries"] if row["kind"] == "multilingual"]
        self.assertTrue(rows)
        for group in dictionary.GROUPS:
            self.assertTrue(any(row["query"].startswith(group) for row in rows), group)

    def test_families_survive_the_cap(self):
        counts = self.payload["counts"]
        for kind in ("event", "album", "song", "multilingual", "combo", "ad", "predebut"):
            self.assertGreater(counts.get(kind, 0), 0, f"{kind} was crowded out of the cap")

    def test_cap_is_respected(self):
        self.assertLessEqual(len(self.payload["queries"]), dictionary.EXTENDED_CAP)
        for kind, limit in dictionary.FAMILY_CAP.items():
            self.assertLessEqual(self.payload["counts"].get(kind, 0), limit)

    def test_queries_are_unique_and_usable(self):
        seen = set()
        for row in self.payload["queries"]:
            query = row["query"]
            self.assertNotIn(query.lower(), seen)
            seen.add(query.lower())
            self.assertGreaterEqual(len(query), dictionary.MIN_QUERY)
            self.assertLessEqual(len(query), dictionary.MAX_QUERY)
            self.assertNotIn("\n", query)
            self.assertIn(row["kind"], dictionary.FAMILY_CAP)
            self.assertIn(row["source"], {"seed", "music-archive", "title-scan"})

    def test_build_is_deterministic(self):
        again = dictionary.build(now=self.payload["generated_at"])
        self.assertEqual([row["query"] for row in again["queries"]],
                         [row["query"] for row in self.payload["queries"]])

    def test_albums_and_songs_come_from_the_music_archive(self):
        music = json.loads((ROOT / "data" / "music-archive.json").read_text(encoding="utf-8"))
        album = next(item for item in music["albums"] if item.get("group") in dictionary.GROUPS)
        titles = {row["query"] for row in self.payload["queries"]}
        self.assertIn(f"{album['title']} {album['group']}", titles)

    def test_noise_is_cleaned_out(self):
        self.assertEqual(dictionary.clean("  [4K] #IVE https://youtu.be/x "), "")
        self.assertEqual(dictionary.clean("가요대전 IVE (Full)"), "가요대전 IVE")


class StoredDictionaryTest(unittest.TestCase):
    def test_checked_in_file_matches_a_fresh_build(self):
        self.assertEqual(
            dictionary.main(["--check"]),
            0,
            "data/keyword-dictionary.json is stale; run keyword_dictionary.py --apply",
        )

    def test_extended_pool_is_disjoint_from_the_core_matrix(self):
        self.assertFalse(set(queries.EXTENDED_QUERIES) & set(queries.QUERY_MATRIX))
        self.assertEqual(len(queries.ALL_QUERIES), len(queries.QUERY_MATRIX) + len(queries.EXTENDED_QUERIES))

    def test_extended_queries_are_their_own_kind(self):
        for query in queries.EXTENDED_QUERIES:
            self.assertEqual(queries.kind_of(query), "extended")
            self.assertIn("extended", queries.KIND_INTERVAL_HOURS)

    def test_slow_rotation_reaches_every_extended_query(self):
        last_run: dict = {}
        now = 1_800_000_000.0
        seen: list[str] = []
        for day in range(60):
            for slot in range(3):
                stamp = now + day * 86400 + slot * 3600
                picked = queries.next_queries(3, last_run, stamp, pool="extended")
                last_run = queries.mark_run(last_run, picked, stamp)
                seen.extend(picked)
        self.assertEqual(set(seen), set(queries.EXTENDED_QUERIES))
        # Fairness: nothing runs twice before everything ran once.
        first_cycle = seen[: len(queries.EXTENDED_QUERIES)]
        self.assertEqual(len(set(first_cycle)), len(first_cycle))


if __name__ == "__main__":
    unittest.main()

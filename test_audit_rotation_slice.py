"""The 30-day audit rotation must be a partition of the uploads roster."""

import unittest

import api_collect
from scripts import audit_rotation_slice as rotation


class SliceTest(unittest.TestCase):
    def test_slices_partition_the_roster(self):
        parts = 6
        seen = []
        for index in range(parts):
            seen.extend(rotation.slice_for(index, parts))
        self.assertEqual(sorted(seen), sorted(rotation.roster()))
        self.assertEqual(len(seen), len(set(seen)), "a channel appears in two slices")

    def test_index_is_deterministic_and_wraps(self):
        self.assertEqual(rotation.slice_for(7, 6), rotation.slice_for(1, 6))

    def test_roster_matches_the_uploads_sweep(self):
        self.assertEqual(rotation.roster(), list(dict.fromkeys(api_collect.UPLOAD_HANDLES)))

    def test_bad_parts_are_refused(self):
        with self.assertRaises(ValueError):
            rotation.slice_for(0, 0)


if __name__ == "__main__":
    unittest.main()

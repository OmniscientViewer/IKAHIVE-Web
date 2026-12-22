import unittest
from live_metrics import merge


class History(unittest.TestCase):
    def test_overwrite_within_minute(self):
        first = merge([], [("mv", "IVE", "a", 10)], 60000)
        rows = merge(first, [("mv", "IVE", "a", 12)], 62000)
        self.assertEqual(rows[0]["points"], [[62000, 12]])

    def test_no_synthetic_points(self):
        first = merge([], [("melon", "IVE", "a", 2)], 60000)
        self.assertEqual(merge(first, [], 120000)[0]["points"], [[60000, 2]])
        self.assertEqual(merge(first, [], 90000000), [])

    def test_independent_sources(self):
        rows = merge([], [("melon", "IVE", "a", 1), ("flo", "IVE", "a", 1)], 60000)
        self.assertEqual(len(rows), 2)

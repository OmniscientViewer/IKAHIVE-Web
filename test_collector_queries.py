import unittest

import collector_queries as queries

DAY = 24 * 3600


class QueryPriorityTest(unittest.TestCase):
    def simulate(self, days: int, per_run: int) -> tuple[list[str], dict]:
        last_run: dict = {}
        picked: list[str] = []
        now = 1_800_000_000.0
        for hour in range(days * 24):
            selection = queries.next_queries(per_run, last_run, now + hour * 3600)
            picked.extend(selection)
            last_run = queries.mark_run(last_run, selection, now + hour * 3600)
        return picked, last_run

    def test_every_query_runs_within_its_interval(self):
        picked, last_run = self.simulate(days=7, per_run=2)
        self.assertEqual(set(picked), set(queries.QUERY_MATRIX))
        ages = {query: age for _, query, age in queries.coverage_report(last_run, 1_800_000_000.0 + 7 * DAY)}
        for query, age in ages.items():
            interval = queries.KIND_INTERVAL_HOURS[queries.kind_of(query)]
            self.assertLessEqual(age or 0, interval * 1.2, f"{query} waited {age}h")

    def test_event_queries_lead(self):
        picked, _ = self.simulate(days=7, per_run=2)
        kinds = [queries.kind_of(query) for query in picked]
        event_share = kinds.count("event") / len(kinds)
        self.assertGreater(event_share, 0.6)

    def test_never_run_queries_come_first(self):
        selection = queries.next_queries(3, {}, 1_800_000_000.0)
        self.assertEqual(selection, list(queries.QUERY_MATRIX[:3]))

    def test_just_run_queries_wait(self):
        now = 1_800_000_000.0
        first = queries.next_queries(2, {}, now)
        last_run = queries.mark_run({}, first, now)
        second = queries.next_queries(2, last_run, now + 60)
        self.assertFalse(set(first) & set(second))

    def test_kind_classification_is_complete(self):
        for query in queries.QUERY_MATRIX:
            self.assertIn(queries.kind_of(query), queries.KIND_INTERVAL_HOURS)
        self.assertEqual(queries.kind_of("SBS 가요대전 IVE"), "event")
        self.assertEqual(queries.kind_of("IVE"), "group")
        self.assertEqual(queries.kind_of("장원영"), "member")


if __name__ == "__main__":
    unittest.main()

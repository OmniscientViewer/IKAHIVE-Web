import unittest

import quota_plan


class QuotaPlanTest(unittest.TestCase):
    def test_plan_stays_under_the_free_tier(self):
        report = quota_plan.check()
        self.assertTrue(report["ok"], report)
        self.assertLessEqual(report["planned"], quota_plan.DAILY_CAP)
        self.assertGreaterEqual(report["margin"], quota_plan.MARGIN)

    def test_every_job_is_counted_once_per_day(self):
        self.assertEqual(set(quota_plan.JOBS), {
            "radar", "websub", "uploads", "search", "backfill", "fast_uploads", "rss_fallback",
            "duration", "playlists", "pending", "pending_hourly", "repair", "event_audit", "mv_views",
            "berriz_audit", "fan_uploads", "recent24h", "audit_rotation",
        })
        for name, job in quota_plan.JOBS.items():
            self.assertGreater(job["runs_per_day"], 0, name)
            self.assertGreaterEqual(job["budget"], 0, name)

    def test_radar_budget_covers_two_searches(self):
        # Two searches cost 200 units; the budget must allow them.
        self.assertGreaterEqual(quota_plan.JOBS["radar"]["budget"], 200)

    def test_a_repair_re_run_still_fits(self):
        # Re-running only the small repair jobs must not push the day over.
        planned = quota_plan.total() + quota_plan.job_total("pending") + quota_plan.job_total("repair")
        self.assertLessEqual(planned, quota_plan.DAILY_CAP)

    def test_a_full_second_daily_sweep_is_not_assumed(self):
        # The plan covers one scheduled sweep. A manual re-run of the whole
        # update job is expected to wait for the quota reset, which is why the
        # cap is documented rather than silently exceeded.
        second_sweep = sum(quota_plan.job_total(name) for name in ("uploads", "search", "backfill"))
        self.assertGreater(quota_plan.total() + second_sweep, quota_plan.DAILY_CAP)


if __name__ == "__main__":
    unittest.main()

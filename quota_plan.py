"""The one place the daily Data API budget is decided.

Every workflow takes its unit caps from here, so the sum of all caps can be
checked against the free quota instead of being re-added by hand. A run that
would cross the cap is a plan bug, not a runtime surprise.

    python3 quota_plan.py            # human readable plan
    python3 quota_plan.py --check    # exit 1 when the plan is over budget
    python3 quota_plan.py --github-env >> "$GITHUB_ENV"
"""

from __future__ import annotations

import argparse
import json
import sys

DAILY_CAP = 10_000
# Room for a workflow re-run, a manual dispatch, and YouTube counting a call
# that timed out on our side.
MARGIN = 700

# runs_per_day x (budget + detail) is the worst case a job can spend.
JOBS = {
    # The near-real-time paths (WebSub, the 5-minute uploads sweep and the hourly
    # all-channel recheck) now carry discovery, so the rotating search matrix can
    # run every two hours instead of every hour without delaying an upload.
    "radar": {"runs_per_day": 12, "budget": 200, "detail": 10, "workflow": "auto-sync"},
    "websub": {"runs_per_day": 1, "budget": 100, "detail": 0, "workflow": "auto-sync"},
    # Page one of every official and reviewed external channel, every hour: the
    # exact "recent 24 hours" recheck. 50 channels cost 50 units, five
    # videos.list batches save up to 250 candidates, the on-air banner costs one,
    # and one unit is spare.
    "recent24h": {"runs_per_day": 24, "budget": 57, "detail": 0, "workflow": "recent-recheck"},
    # One sixth of the roster four pages deep each day, so the whole roster is
    # audited over the last 30 days inside a week.
    "audit_rotation": {"runs_per_day": 1, "budget": 50, "detail": 0, "workflow": "audit-rotation"},
    "uploads": {"runs_per_day": 1, "budget": 400, "detail": 0, "workflow": "update-videos"},
    "search": {"runs_per_day": 1, "budget": 1000, "detail": 0, "workflow": "update-videos"},
    "backfill": {"runs_per_day": 1, "budget": 1200, "detail": 0, "workflow": "update-videos"},
    # New uploads before old history: two group channels plus the Berriz
    # operator on every second tick cost three playlist reads per run, plus one
    # videos.list that also refreshes the live banner (measured cadence: about 40
    # runs a day, not the 144 a five-minute cron would suggest).
    "fast_uploads": {"runs_per_day": 40, "budget": 6, "detail": 0, "workflow": "auto-sync"},
    # Channels whose RSS feed answered 503, read through the uploads playlist
    # instead. One unit per channel, at most once an hour.
    "rss_fallback": {"runs_per_day": 24, "budget": 24, "detail": 0, "workflow": "auto-sync"},
    # Two fan crews per run, every three hours: the eight channels are swept twice a day.
    "fan_uploads": {"runs_per_day": 8, "budget": 3, "detail": 0, "workflow": "auto-sync"},
    "duration": {"runs_per_day": 1, "budget": 200, "detail": 0, "workflow": "update-videos"},
    "playlists": {"runs_per_day": 1, "budget": 300, "detail": 0, "workflow": "update-videos"},
    "pending": {"runs_per_day": 1, "budget": 100, "detail": 0, "workflow": "update-videos"},
    "pending_hourly": {"runs_per_day": 24, "budget": 2, "detail": 0, "workflow": "auto-sync"},
    "repair": {"runs_per_day": 1, "budget": 8, "detail": 0, "workflow": "update-videos"},
    # 19 official MVs fit one videos.list call; the hourly refresh is 1 unit.
    "mv_views": {"runs_per_day": 24, "budget": 1, "detail": 0, "workflow": "sync-mv-views"},
    # The three December shows are audited against the broadcaster uploads
    # playlists, a page at a time, and the gaps go to the verification queue.
    "event_audit": {"runs_per_day": 1, "budget": 20, "detail": 0, "workflow": "update-videos"},
    # Optional release check: twenty pages of the operator uploads playlist.
    "berriz_audit": {"runs_per_day": 1, "budget": 20, "detail": 0, "workflow": "berriz-audit"},
}


def job_total(name: str) -> int:
    job = JOBS[name]
    return job["runs_per_day"] * (job["budget"] + job["detail"])


def total() -> int:
    return sum(job_total(name) for name in JOBS)


def check() -> dict:
    used = total()
    return {
        "daily_cap": DAILY_CAP,
        "planned": used,
        "margin": DAILY_CAP - used,
        "required_margin": MARGIN,
        "ok": DAILY_CAP - used >= MARGIN,
        "jobs": {name: job_total(name) for name in JOBS},
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--github-env", action="store_true")
    args = parser.parse_args(argv)
    report = check()
    if args.github_env:
        print(f"RADAR_BUDGET={JOBS['radar']['budget']}")
        print(f"RADAR_DETAIL_BUDGET={JOBS['radar']['detail']}")
        print(f"SEARCH_BUDGET={JOBS['search']['budget']}")
        print(f"BACKFILL_BUDGET={JOBS['backfill']['budget']}")
        return 0
    print(json.dumps(report, ensure_ascii=False))
    if args.check and not report["ok"]:
        print("daily quota plan exceeds the free tier", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

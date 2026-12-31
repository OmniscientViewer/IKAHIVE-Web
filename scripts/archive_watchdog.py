"""Notice when collection stops and start it again without a human.

The publisher retries a failed apply, but nothing notices a collector that has
not run for two hours, a patch that nobody applied, or a publisher that keeps
failing. This job reads the Actions API, compares it with the applied-runs state
and the newest archive date, and dispatches whatever is missing. It writes the
verdict to ``data/collection-health.json`` through the same operations hand-off,
so the single writer still owns the commit.

Exit codes: 0 healthy, 2 recovery dispatched, 3 recovery needed but not allowed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(os.environ.get("ARCHIVE_ROOT") or Path(__file__).resolve().parents[1]).resolve()
HEALTH = ROOT / "data" / "collection-health.json"
API = "https://api.github.com"

# How long a lane may stay silent before it is restarted, in minutes. The
# scheduled values are what GitHub actually delivers, not what the cron asks for.
LANES = {
    "Auto sync": {"cron": 5, "stale_after": 90, "workflow": "auto-sync.yml"},
    "Recent 24h recheck": {"cron": 60, "stale_after": 180, "workflow": "recent-recheck.yml"},
    "Update videos": {"cron": 1440, "stale_after": 1560, "workflow": "update-videos.yml"},
    "Audit rotation": {"cron": 1440, "stale_after": 1560, "workflow": "audit-rotation.yml"},
    "Sync charts": {"cron": 240, "stale_after": 480, "workflow": "sync-charts.yml"},
    "Sync MV views": {"cron": 180, "stale_after": 360, "workflow": "sync-mv-views.yml"},
}
PATCH_STALE_MINUTES = 20
PUBLISH_STALE_MINUTES = 45


def token() -> str:
    return os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""


def repository() -> str:
    return os.environ.get("GITHUB_REPOSITORY", "")


def api(path: str, method: str = "GET", payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(f"{API}{path}", data=data, method=method, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token()}",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "archive-watchdog",
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read().decode("utf-8")
        return json.loads(body) if body else {}


def parse(value: str) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def evaluate(runs: list[dict], applied: dict, newest_date: str, now: datetime,
             last_publish: str = "") -> dict:
    """Decide what to restart. Pure function so the rules can be tested."""
    last_success = {}
    for run in runs:
        if run.get("conclusion") != "success":
            continue
        name = run.get("name")
        created = parse(run.get("created_at", ""))
        if not name or not created:
            continue
        if name not in last_success or created > last_success[name]:
            last_success[name] = created

    actions, lanes = [], {}
    for name, config in LANES.items():
        seen = last_success.get(name)
        age = (now - seen).total_seconds() / 60 if seen else None
        stale = age is None or age > config["stale_after"]
        lanes[name] = {"minutes_since_success": None if age is None else round(age),
                       "stale_after_minutes": config["stale_after"], "stale": stale}
        if stale:
            actions.append({"action": "dispatch", "workflow": config["workflow"],
                            "reason": f"{name} silent for {age if age is None else round(age)} minutes"})

    unapplied = []
    for run in runs:
        if run.get("conclusion") not in ("success", "failure"):
            continue
        created = parse(run.get("created_at", ""))
        if not created or (now - created) < timedelta(minutes=PATCH_STALE_MINUTES):
            continue
        if str(run.get("id")) in applied:
            continue
        if not run.get("has_patch"):
            continue
        unapplied.append({"run": run.get("id"), "workflow": run.get("name"),
                          "minutes": round((now - created).total_seconds() / 60)})
    if unapplied:
        actions.append({"action": "dispatch", "workflow": "archive-publish.yml",
                        "reason": f"{len(unapplied)} collected patch(es) waiting more than "
                                  f"{PATCH_STALE_MINUTES} minutes"})

    published = parse(last_publish)
    if published is None:
        publish_age = None
    else:
        publish_age = round((now - published).total_seconds() / 60)
    if published is not None and publish_age > PUBLISH_STALE_MINUTES and unapplied:
        actions.append({"action": "dispatch", "workflow": "archive-publish.yml",
                        "reason": f"last publish {publish_age} minutes ago"})

    lag = None
    if newest_date:
        try:
            lag = (now.date() - datetime.fromisoformat(newest_date).date()).days
        except ValueError:
            lag = None
    if lag is not None and lag > 1:
        actions.append({"action": "dispatch", "workflow": "update-videos.yml",
                        "reason": f"newest archive row is {lag} days old"})

    status = "degraded" if actions else "healthy"
    return {"status": status, "lanes": lanes, "unapplied": unapplied,
            "publish_age_minutes": publish_age, "archive_lag_days": lag,
            "actions": actions}


def newest_date() -> str:
    rows = load(ROOT / "contents.json", [])
    dates = [str(row.get("date", ""))[:10] for row in rows if isinstance(row, dict)]
    return max(dates) if dates else ""


def runs_with_patches(hours: int) -> list[dict]:
    """Runs in the window, annotated with whether they uploaded an archive patch."""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    runs, page = [], 1
    while page <= 5:
        listing = api(f"/repos/{repository()}/actions/runs?per_page=100&page={page}")
        items = listing.get("workflow_runs") or []
        if not items:
            break
        stop = False
        for run in items:
            created = parse(run.get("created_at", ""))
            if created and created < cutoff:
                stop = True
                break
            artifacts = api(f"/repos/{repository()}/actions/runs/{run['id']}/artifacts").get("artifacts") or []
            run["has_patch"] = any(a.get("name") == "archive-ops" and not a.get("expired") for a in artifacts)
            runs.append(run)
        if stop:
            break
        page += 1
    return runs


def dispatch(workflow: str) -> dict:
    try:
        api(f"/repos/{repository()}/actions/workflows/{workflow}/dispatches", "POST",
            {"ref": "main"})
        return {"workflow": workflow, "dispatched": True}
    except urllib.error.HTTPError as error:
        return {"workflow": workflow, "dispatched": False, "error": f"HTTP {error.code}"}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--hours", type=int, default=6)
    args = parser.parse_args(argv)

    state = load(ROOT / "data" / "apply-state.json", {})
    report = evaluate(runs_with_patches(args.hours), state.get("applied", {}), newest_date(),
                      datetime.now(timezone.utc), state.get("last_publish_at", ""))
    if not args.dry_run:
        report["dispatched"] = [dispatch(action["workflow"]) for action in report["actions"]]
    report["checked_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(json.dumps(report, ensure_ascii=False))

    previous = load(HEALTH, {})
    if args.dry_run:
        return 0
    if report["status"] != previous.get("status") or not previous:
        write_health(report)
    if report["status"] != "healthy":
        return 2
    return 0


def write_health(report: dict) -> None:
    """Hand the verdict to the publisher; this job never commits."""
    payload = {
        "updated_at": report["checked_at"],
        "status": report["status"],
        "lanes": report["lanes"],
        "unapplied": report["unapplied"],
        "archive_lag_days": report["archive_lag_days"],
        "publish_age_minutes": report["publish_age_minutes"],
    }
    health = ROOT / "data" / "collection-health.json"
    health.parent.mkdir(parents=True, exist_ok=True)
    health.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    import subprocess
    subprocess.run([sys.executable, str(ROOT / "scripts" / "archive_ops.py"), "capture",
                    "--root", str(ROOT), "--base", "HEAD", "--out", str(ROOT / ".archive-ops"),
                    "--message", "Record collection health"], check=False)


if __name__ == "__main__":
    sys.exit(main())

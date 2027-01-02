"""The only job that writes the archive. Collectors hand it operations documents.

Three responsibilities:

``collect``  download the operations artifact of every collector run that this
             repository has not applied yet. Runs are found through the Actions
             API, so a patch that could not be applied earlier is still there
             (artifacts live for a week) and is retried by the next schedule.
``apply``    merge the pending documents into the current checkout in completion
             order, regenerate the derived tables, and refuse to commit when the
             archive invariants fail.
``push``     commit once and push; if main moved, re-apply the same documents on
             top of the new main instead of rebasing text. Nothing is lost when
             a push fails: the documents stay pending in the state file.

    python scripts/archive_publish.py collect --since-hours 26
    python scripts/archive_publish.py apply
    python scripts/archive_publish.py push
"""

from __future__ import annotations

import argparse
import io
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(os.environ.get("ARCHIVE_ROOT") or Path(__file__).resolve().parents[1]).resolve()
sys.path.insert(0, str(ROOT / "scripts"))

import archive_ops  # noqa: E402

STATE = ROOT / "data" / "apply-state.json"  # noqa: E305
PENDING = ROOT / ".pending-patches"
ARTIFACT = "archive-ops"
API = "https://api.github.com"
# Jobs whose commits this publisher replaces. A run of any of them that produced
# an archive-ops artifact is a patch this repository must apply.
TRACKED = [
    "Auto sync",
    "Update videos",
    "Recent 24h recheck",
    "Audit rotation",
    "Audit recovery",
    "Fan requeue",
    "Sync charts",
    "Sync MV views",
    "Data repair",
    "Repair dates",
    "WebSub renew",
    "Berriz audit",
]
# Rebuilt from the applied source rows, never shipped by a collector.
REGENERATE = [
    ["python", "unified.py"],
    ["python", "scripts/apply_classification_overrides.py"],
    # Rows that break the classification rules are held here, not at build time.
    ["node", "scripts/quarantine_misclassified.mjs"],
]


def read(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def token() -> str:
    return os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""


def api(path: str):
    request = urllib.request.Request(f"{API}{path}", headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token()}",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "archive-publish",
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def repository() -> str:
    return os.environ.get("GITHUB_REPOSITORY", "")


def state() -> dict:
    payload = read(STATE, {})
    payload.setdefault("applied", {})
    return payload


def save_state(payload: dict) -> None:
    payload["updated_at"] = archive_ops.utcnow()
    write(STATE, payload)


def recent_runs(since_hours: int, only_run: str = "") -> list[dict]:
    if only_run:
        return [api(f"/repos/{repository()}/actions/runs/{only_run}")]
    from datetime import datetime, timedelta, timezone
    cutoff = datetime.now(timezone.utc) - timedelta(hours=since_hours)
    runs, page = [], 1
    while page <= 5:
        listing = api(f"/repos/{repository()}/actions/runs?per_page=100&page={page}")
        items = listing.get("workflow_runs") or []
        if not items:
            break
        stop = False
        for run in items:
            created = run.get("created_at", "")
            if created and datetime.fromisoformat(created.replace("Z", "+00:00")) < cutoff:
                stop = True
                break
            runs.append(run)
        if stop:
            break
        page += 1
    return [run for run in runs if run.get("name") in TRACKED]


def download_patch(run: dict) -> Path | None:
    artifacts = api(f"/repos/{repository()}/actions/runs/{run['id']}/artifacts").get("artifacts") or []
    match = next((a for a in artifacts if a.get("name") == ARTIFACT and not a.get("expired")), None)
    if not match:
        return None
    request = urllib.request.Request(f"{API}/repos/{repository()}/actions/artifacts/{match['id']}/zip",
                                     headers={"User-Agent": "archive-publish"})
    # The zip endpoint answers with a redirect to pre-signed blob storage, which
    # rejects any Authorization header. Keep the token on the API host only.
    request.add_unredirected_header("Authorization", f"Bearer {token()}")
    with urllib.request.urlopen(request, timeout=60) as response:
        blob = response.read()
    target = PENDING / str(run["id"])
    target.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(blob)) as bundle:
        for member in bundle.namelist():
            if member.endswith("patch.json"):
                (target / "patch.json").write_bytes(bundle.read(member))
                return target / "patch.json"
    return None


def delete_artifact(artifact_id: int) -> None:
    request = urllib.request.Request(
        f"{API}/repos/{repository()}/actions/artifacts/{artifact_id}",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "archive-publish"},
        method="DELETE",
    )
    request.add_unredirected_header("Authorization", f"Bearer {token()}")
    with urllib.request.urlopen(request, timeout=30):
        pass


def prune(keep_hours: int = 48) -> dict:
    """Delete patch artifacts whose run is already applied.

    Never delete an unapplied patch: a failed validation or push must leave the
    collector handoff retryable. ``keep_hours`` is accepted for CLI
    compatibility; GitHub's own artifact expiry handles abandoned runs.
    """
    applied = state()["applied"]
    deleted, page = [], 1
    while page <= 10:
        items = api(f"/repos/{repository()}/actions/artifacts?per_page=100&page={page}").get("artifacts") or []
        if not items:
            break
        for artifact in items:
            if artifact.get("name") != ARTIFACT:
                continue
            run_id = str((artifact.get("workflow_run") or {}).get("id") or "")
            if run_id in applied:
                delete_artifact(artifact["id"])
                deleted.append(artifact["id"])
        if len(items) < 100:
            break
        page += 1
    return {"deleted": len(deleted)}


def collect(since_hours: int, only_run: str = "") -> dict:
    applied = state()["applied"]
    PENDING.mkdir(parents=True, exist_ok=True)
    found, skipped = [], []
    for run in recent_runs(since_hours, only_run):
        if run.get("conclusion") not in ("success", "failure", "cancelled"):
            continue
        if str(run["id"]) in applied:
            continue
        patch = download_patch(run)
        if patch is None:
            skipped.append({"run": run["id"], "workflow": run.get("name"), "reason": "no-artifact"})
            continue
        found.append({"run": run["id"], "workflow": run.get("name"), "created_at": run.get("created_at"),
                      "path": str(patch)})
    found.sort(key=lambda item: (item["created_at"] or "", item["run"]))
    write(PENDING / "index.json", {"patches": found, "skipped": skipped})
    return {"pending": len(found), "skipped": skipped}


def pending_index() -> dict:
    return read(PENDING / "index.json", {"patches": []})


def apply_all(dry_run: bool = False) -> dict:
    index = pending_index()
    report = {"applied": [], "failed": [], "rows": 0, "conflicts": 0}
    for entry in index.get("patches", []):
        patch = read(Path(entry["path"]), None)
        if not patch:
            report["failed"].append({"run": entry["run"], "reason": "unreadable-patch"})
            continue
        if dry_run:
            report["applied"].append({"run": entry["run"], "dry_run": True,
                                      "files": sorted(patch.get("files") or {})})
            continue
        try:
            result = archive_ops.apply_patch(ROOT, patch)
        except Exception as error:  # noqa: BLE001 - a bad patch must not stop the others
            report["failed"].append({"run": entry["run"], "reason": str(error)})
            continue
        rows = sum(stat.get("added", 0) + stat.get("updated", 0) + stat.get("removed", 0)
                   for stat in result["files"].values())
        conflicts = result.get("conflicts") or []
        report["rows"] += rows
        report["conflicts"] += len(conflicts)
        report["applied"].append({"run": entry["run"], "workflow": entry["workflow"],
                                  "message": patch.get("message", ""), "rows": rows,
                                  "conflicts": conflicts,
                                  "files": sorted(result["files"])})
    return report


def regenerate() -> dict:
    report = {}
    for command in REGENERATE:
        done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        report[" ".join(command)] = {"returncode": done.returncode,
                                     "tail": (done.stdout or done.stderr or "").strip().splitlines()[-3:]}
        if done.returncode != 0:
            raise RuntimeError(f"{command} failed: {done.stderr[-400:]}")
    return report


def commit(message: str) -> dict:
    problems = archive_ops.problems(ROOT)
    if problems:
        return {"committed": False, "problems": problems}
    # apply-state.json is deliberately excluded from collector patches, but the
    # publisher must commit it so the next checkout knows which runs landed.
    staged = [rel for rel in archive_ops.changed_paths(ROOT)
              if archive_ops.in_scope(rel) or rel == "data/apply-state.json"]
    if not staged:
        return {"committed": False, "reason": "nothing-to-commit"}
    subprocess.run(["git", "-C", str(ROOT), "add", "-A", "--", *staged], check=True)
    staged = subprocess.run(["git", "-C", str(ROOT), "diff", "--cached", "--quiet"], capture_output=True)
    if staged.returncode == 0:
        return {"committed": False, "reason": "nothing-to-commit"}
    subprocess.run(["git", "-C", str(ROOT), "-c", "user.name=archive-publisher",
                    "-c", "user.email=archive-publisher@users.noreply.github.com",
                    "commit", "-m", message], check=True, capture_output=True)
    return {"committed": True}


def push(attempts: int = 3) -> dict:
    """Push, and on rejection re-apply the same pending documents on the new main."""
    for attempt in range(1, attempts + 1):
        done = subprocess.run(["git", "-C", str(ROOT), "push", "origin", "HEAD:main"],
                              capture_output=True, text=True)
        if done.returncode == 0:
            return {"pushed": True, "attempt": attempt}
        subprocess.run(["git", "-C", str(ROOT), "fetch", "-q", "origin", "main"], check=False)
        subprocess.run(["git", "-C", str(ROOT), "reset", "-q", "--hard", "FETCH_HEAD"], check=False)
        report = apply_all()
        regenerate()
        mark_applied({str(item["run"]) for item in report.get("failed", [])})
        commit(summary_message())
    return {"pushed": False, "attempt": attempts}


def publish_local(patch_path: Path, message: str, attempts: int = 3) -> dict:
    """Apply one local collector patch and push it through the same writer path.

    The WebSub direct worker produces ``.archive-ops/patch.json`` but does not
    upload a GitHub artifact. Reuse the publisher's validation and retry rules
    so that a direct-worker event is visible on main before the feed is built.
    """
    patch = read(patch_path, None)
    if not patch:
        return {"ok": False, "reason": "unreadable-patch"}

    if not (patch.get("files") or {}):
        return {"ok": True, "committed": False, "reason": "nothing-to-commit"}

    def apply(regenerate_derived: bool) -> dict:
        result = archive_ops.apply_patch(ROOT, patch)
        if regenerate_derived:
            regenerate()
        return result

    # The direct collector has already rebuilt catalog.json from the same
    # rows. Avoid a second full rebuild on the common no-race path; a retry
    # against newer main must regenerate it.
    result = apply(regenerate_derived=False)
    conflicts = result.get("conflicts") or []
    committed = commit(message)
    if not committed.get("committed"):
        if committed.get("reason") == "nothing-to-commit":
            return {"ok": True, "conflicts": conflicts, **committed}
        return {"ok": False, "conflicts": conflicts, **committed}

    for attempt in range(1, attempts + 1):
        pushed = subprocess.run(["git", "-C", str(ROOT), "push", "origin", "HEAD:main"],
                                capture_output=True, text=True)
        if pushed.returncode == 0:
            return {"ok": True, "committed": True, "pushed": True, "attempt": attempt,
                    "conflicts": conflicts}
        subprocess.run(["git", "-C", str(ROOT), "fetch", "-q", "origin", "main"], check=False)
        subprocess.run(["git", "-C", str(ROOT), "reset", "-q", "--hard", "FETCH_HEAD"], check=False)
        retried = apply(regenerate_derived=True)
        conflicts = retried.get("conflicts") or []
        result = commit(message)
        if not result.get("committed"):
            if result.get("reason") == "nothing-to-commit":
                return {"ok": True, "committed": False, "pushed": False,
                        "attempt": attempt, "reason": "already-applied",
                        "conflicts": conflicts}
            return {"ok": False, "pushed": False, "attempt": attempt,
                    "conflicts": conflicts, **result}
    return {"ok": False, "committed": True, "pushed": False, "attempt": attempts}


def summary_message() -> str:
    index = pending_index()
    lines = ["Publish collected archive changes", ""]
    for entry in index.get("patches", []):
        lines.append(f"- {entry.get('workflow')}: run {entry.get('run')}")
    return "\n".join(lines)


def mark_applied(failed: set[str] | None = None) -> bool:
    payload = state()
    index = pending_index()
    failed = failed or set()
    changed = False
    for entry in index.get("patches", []):
        run = str(entry["run"])
        if run in failed or run in payload["applied"]:
            continue
        payload["applied"][run] = {"workflow": entry.get("workflow"),
                                   "at": archive_ops.utcnow()}
        changed = True
    if not changed:
        return False
    # Artifacts expire after a week; keeping a few thousand run ids is enough
    # to stop replay without growing this committed file forever.
    if len(payload["applied"]) > 5000:
        newest = sorted(payload["applied"].items(), key=lambda item: item[1].get("at") or "")[-5000:]
        payload["applied"] = dict(newest)
    payload["last_publish_at"] = archive_ops.utcnow()
    save_state(payload)
    return True


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    col = sub.add_parser("collect")
    col.add_argument("--since-hours", type=int, default=26)
    col.add_argument("--run-id", default="")
    app = sub.add_parser("apply")
    app.add_argument("--dry-run", action="store_true")
    push_cmd = sub.add_parser("push")
    push_cmd.add_argument("--message", default="")
    push_cmd.add_argument("--attempts", type=int, default=3)
    local_cmd = sub.add_parser("publish-local")
    local_cmd.add_argument("--patch", type=Path, default=Path(".archive-ops/patch.json"))
    local_cmd.add_argument("--message", default="Publish verified WebSub upload IDs")
    local_cmd.add_argument("--attempts", type=int, default=3)
    prune_cmd = sub.add_parser("prune")
    prune_cmd.add_argument("--keep-hours", type=int, default=48)
    args = parser.parse_args(argv)

    if args.command == "collect":
        print(json.dumps(collect(args.since_hours, args.run_id), ensure_ascii=False))
        return 0
    if args.command == "prune":
        print(json.dumps(prune(args.keep_hours), ensure_ascii=False))
        return 0
    if args.command == "publish-local":
        report = publish_local(args.patch, args.message, args.attempts)
        print(json.dumps(report, ensure_ascii=False))
        return 0 if report.get("ok") else 1
    if args.command == "apply":
        report = apply_all(args.dry_run)
        if not args.dry_run and report["applied"]:
            regenerate()
        write(PENDING / "report.json", report)
        print(json.dumps(report, ensure_ascii=False))
        return 0 if not report["failed"] else 1
    report = read(PENDING / "report.json", {})
    mark_applied({str(item["run"]) for item in report.get("failed", [])})
    result = commit(args.message or summary_message())
    if not result.get("committed"):
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result.get("reason") == "nothing-to-commit" else 1
    pushed = push(args.attempts)
    print(json.dumps({**result, **pushed}, ensure_ascii=False))
    return 0 if pushed["pushed"] else 1


if __name__ == "__main__":
    sys.exit(main())

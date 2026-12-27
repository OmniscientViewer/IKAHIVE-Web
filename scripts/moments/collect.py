"""IKAHIVE Moments collector CLI.

Photo collection is separate from the video pipeline: it uses its own tokens,
its own state file and its own media directory, so a Moments run can never touch
YouTube or Berriz video data.

    python3 -m scripts.moments.collect --mode preview --write
    python3 -m scripts.moments.collect --mode live --source instagram \
        --group IVE --input export.json --dry-run
    python3 -m scripts.moments.verify --strict

A live write only happens after every new row passes the permission gate, the
downloaded bytes keep their original quality, and the merged dataset verifies.
Any failure leaves the previous ``data/moments/photos.json`` untouched.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import adapters
from .adapters import AdapterError, NeedsConsent, NeedsCredentials
from .model import SOURCES, validate_post
from .permissions import check_permission, load_registry
from .seed_preview import build_dataset, write_dataset, write_media
from .sources import dedupe_posts
from .verify import DATA, PUBLIC, ROOT, load_dataset, verify_dataset

STATE = DATA / "collector-state.json"
FAILURES = DATA / "collector-failures.json"


def _load_sources() -> dict[str, Any]:
    return json.loads((DATA / "sources.json").read_text(encoding="utf-8"))


def grant_for(source: str, group: str, account: str | None = None) -> str:
    registry = load_registry(DATA / "permission-registry.json")
    payload = _load_sources()
    accounts = next((entry["official_accounts"] for entry in payload["sources"] if entry["id"] == source), [])
    for entry in accounts:
        if entry["group"] != group:
            continue
        if account and entry["account"].lower() != account.lower():
            continue
        grant = registry.by_id(entry.get("permission_grant"))
        if grant is not None:
            return str(grant["id"])
    raise AdapterError(f"no permission grant is registered for {source}/{group}/{account or 'default'}")


def _atomic_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def _fail(summary: dict[str, Any], reason: str) -> int:
    summary.update({"ok": False, "finished_at": datetime.now(timezone.utc).isoformat(), "error": reason})
    _atomic_json(FAILURES, summary)
    print(f"collection failed: {reason}", file=sys.stderr)
    print("previous data/moments/photos.json was not changed", file=sys.stderr)
    return 1


def collect_preview(write: bool) -> int:
    dataset = build_dataset()
    if write:
        write_media(dataset)
        write_dataset(dataset)
    photos = sum(len(post["media"]) for post in dataset["posts"])
    print(f"preview: {len(dataset['posts'])} posts, {photos} stills" + (" written" if write else " (dry run)"))
    return 0


def collect_live(args: argparse.Namespace) -> int:
    registry = load_registry(DATA / "permission-registry.json")
    existing = load_dataset()
    account = args.account
    permission_ref = args.permission_ref or grant_for(args.source, args.group, account)

    started = datetime.now(timezone.utc).isoformat()
    summary: dict[str, Any] = {
        "schema": 1,
        "started_at": started,
        "source": args.source,
        "group": args.group,
        "permission_ref": permission_ref,
        "dry_run": bool(args.dry_run),
        "rejected": [],
        "accepted": [],
    }

    try:
        payload = json.loads(Path(args.input).read_text(encoding="utf-8")) if args.input else adapters.FETCHERS[args.source](
            account or "", args.allow_network, args.limit
        )
    except NeedsConsent as error:
        return _fail(summary, str(error))
    except NeedsCredentials as error:
        return _fail(summary, str(error))
    except (AdapterError, OSError, ValueError) as error:
        return _fail(summary, f"payload could not be read: {error}")

    account = account or payload.get("account")
    if not account:
        return _fail(summary, "account is required")

    try:
        candidates = adapters.parse_payload(args.source, payload, args.group, permission_ref)
    except AdapterError as error:
        return _fail(summary, f"adapter refused the payload: {error}")

    if args.limit:
        candidates = candidates[: args.limit]

    accepted: list[dict[str, Any]] = []
    staged_folders: list[Path] = []
    for candidate in candidates:
        verdict = check_permission(candidate, registry, "live")
        if verdict.status == "rejected":
            summary["rejected"].append({"id": candidate.get("id"), "reasons": list(verdict.reasons)})
            continue
        if args.dry_run:
            summary["accepted"].append(
                {
                    "id": candidate.get("id"),
                    "group": candidate.get("group"),
                    "members": candidate.get("members"),
                    "images": len(candidate.get("media", []) or []),
                    "verdict": verdict.status,
                }
            )
            continue
        destination = PUBLIC / "moments-media" / str(candidate["id"]).removeprefix("mom-")
        try:
            adapters.download_originals(candidate, destination)
        except (AdapterError, OSError) as error:
            summary["rejected"].append({"id": candidate.get("id"), "reasons": [f"download: {error}"]})
            continue
        staged_folders.append(destination)
        problems = validate_post(candidate, "live")
        if problems:
            summary["rejected"].append({"id": candidate.get("id"), "reasons": problems})
            shutil.rmtree(destination, ignore_errors=True)
            staged_folders.pop()
            continue
        accepted.append(candidate)
        summary["accepted"].append(
            {"id": candidate.get("id"), "group": candidate.get("group"), "members": candidate.get("members"), "images": len(candidate.get("media", []) or [])}
        )

    if args.dry_run:
        _atomic_json(STATE, {**summary, "ok": True, "finished_at": datetime.now(timezone.utc).isoformat()})
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        print(f"dry run: {len(summary['accepted'])} accepted, {len(summary['rejected'])} rejected")
        return 0

    base_posts = list(existing.get("posts", []) or [])
    if existing.get("data_mode") == "preview":
        if not args.prune_preview:
            for folder in staged_folders:
                shutil.rmtree(folder, ignore_errors=True)
            return _fail(summary, "live collection over a preview dataset needs --prune-preview")
        base_posts = []
    if not accepted and not args.keep_existing:
        for folder in staged_folders:
            shutil.rmtree(folder, ignore_errors=True)
        return _fail(summary, "no row survived the permission gate; nothing to publish")

    combined, merges, conflicts = dedupe_posts(base_posts + accepted)
    dataset = {
        "schema": 1,
        "data_mode": "live",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "posts": sorted(combined, key=lambda row: str(row.get("posted_at")), reverse=True),
    }
    if conflicts:
        for folder in staged_folders:
            shutil.rmtree(folder, ignore_errors=True)
        return _fail(summary, f"{len(conflicts)} post identity conflict(s)")

    report = verify_dataset(dataset, registry)
    summary.update(
        {
            "posts": len(dataset["posts"]),
            "merges": merges,
            "verification": {key: report[key] for key in ("ok", "verified_posts", "images", "failures", "warnings")},
        }
    )
    if not report["ok"]:
        for folder in staged_folders:
            shutil.rmtree(folder, ignore_errors=True)
        summary["verification_failures"] = report["failures"]
        return _fail(summary, "the merged dataset did not verify")

    if args.write:
        write_dataset(dataset)
        _atomic_json(DATA / "verification.json", report)
        _atomic_json(STATE, {**summary, "ok": True, "finished_at": datetime.now(timezone.utc).isoformat()})
        if FAILURES.exists():
            FAILURES.unlink()
        print(f"live dataset written: {len(dataset['posts'])} posts, {report['images']} images")
    else:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        print("verified; pass --write to publish")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="IKAHIVE Moments photo collector")
    parser.add_argument("--mode", choices=("preview", "live"), default="preview")
    parser.add_argument("--source", choices=tuple(SOURCES))
    parser.add_argument("--group", choices=("IVE", "KiiiKiii"))
    parser.add_argument("--account")
    parser.add_argument("--permission-ref")
    parser.add_argument("--input", help="payload JSON from the platform or an official export")
    parser.add_argument("--limit", type=int, default=30)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--prune-preview", action="store_true", help="drop preview stills when the first live rows land")
    parser.add_argument("--allow-network", action="store_true", help="required for live API calls")
    parser.add_argument("--keep-existing", action="store_true", help="keep the stored rows when no new row passes")
    args = parser.parse_args(argv)

    if args.mode == "preview":
        if not args.write:
            print("preview mode is a dry run unless --write is passed")
        return collect_preview(args.write)
    if not args.source or not args.group:
        parser.error("--source and --group are required for live collection")
    return collect_live(args)


if __name__ == "__main__":
    sys.exit(main())

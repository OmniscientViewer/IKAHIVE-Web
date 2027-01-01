"""Hand a collector's archive changes to the one job that is allowed to commit.

A collector job still writes the archive files it owns, but it no longer pushes
them. It describes what changed as a small operations document (rows added,
rows updated, rows removed, or a whole replacement for a small state file) and
uploads that document as a run artifact. ``archive-publish.yml`` applies every
pending document on top of the current main in a single commit, so two
collectors can never fight over the same file and a failed push never throws a
collection away.

The operations document is deliberately row shaped. ``contents.json`` is 25 MB;
shipping the file would blow the free artifact quota and make the merge textual
again. Rows are keyed by their stable id, so applying a document twice is a
no-op and applying two documents that touch different rows always succeeds.

    python scripts/archive_ops.py capture --base <sha> --message "..." --out .archive-ops
    python scripts/archive_ops.py apply --patch .archive-ops/patch.json
    python scripts/archive_ops.py verify
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = 1
ROW_KEYS = ("video_id", "id", "post_id", "channel_id")
# A whole-file replacement above this size would not fit the artifact budget.
MAX_REPLACE_BYTES = 2_000_000
# Files this repo rebuilds from their source of truth after applying a patch.
DERIVED = {"catalog.json"}
# Only these top-level shapes are archive data worth shipping.
ARCHIVE_SUFFIX = ".json"
# Scratch space and the publisher's own bookkeeping never travel as a patch.
EXCLUDE_PREFIXES = (".archive-ops/", ".pending-patches/", ".git/")
EXCLUDE_FILES = {"data/apply-state.json"}


def in_scope(rel: str) -> bool:
    if rel in EXCLUDE_FILES or any(rel.startswith(prefix) for prefix in EXCLUDE_PREFIXES):
        return False
    return rel.endswith(ARCHIVE_SUFFIX) and ("/" not in rel or rel.startswith("data/"))


def utcnow() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path: Path):
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError:
        return None


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=1)
        handle.write("\n")
    os.replace(tmp, path)


def git(root: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)


def base_content(root: Path, base: str, rel: str):
    if not base:
        return None
    done = git(root, "show", f"{base}:{rel}")
    if done.returncode != 0:
        return None
    try:
        return json.loads(done.stdout)
    except json.JSONDecodeError:
        return None


def row_key(rows) -> str | None:
    if not isinstance(rows, list) or not rows:
        return None
    for candidate in ROW_KEYS:
        if all(isinstance(row, dict) and isinstance(row.get(candidate), str) and row.get(candidate) for row in rows):
            return candidate
    return None


def container(payload):
    """Return (kind, rows, meta) for the shapes this archive uses."""
    if isinstance(payload, list):
        return "list", payload, {}
    if isinstance(payload, dict) and isinstance(payload.get("items"), list):
        meta = {k: v for k, v in payload.items() if k != "items"}
        return "items", payload["items"], meta
    return "opaque", None, {}


def diff_rows(base_rows, theirs_rows, key: str):
    """Rows added, changed or dropped between the base commit and the job output."""
    base = {row[key]: row for row in base_rows or [] if isinstance(row, dict) and row.get(key)}
    theirs = {row[key]: row for row in theirs_rows or [] if isinstance(row, dict) and row.get(key)}
    add = [row for ident, row in theirs.items() if ident not in base]
    update = [row for ident, row in theirs.items() if ident in base and row != base[ident]]
    remove = [ident for ident in base if ident not in theirs]
    return add, update, remove


def file_ops(rel: str, theirs, base) -> dict | None:
    """Describe one file's change, or return None when nothing changed."""
    if theirs is None:
        return None
    kind, rows, meta = container(theirs)
    if kind in ("list", "items"):
        key = row_key(rows)
        if key:
            _, base_rows, base_meta = container(base) if base is not None else ("list", [], {})
            add, update, remove = diff_rows(base_rows, rows, key)
            meta_changed = meta != base_meta
            if not (add or update or remove or meta_changed):
                return None
            ops = {"mode": "rows", "key": key, "add": add, "update": update, "remove": remove}
            if meta:
                ops["meta"] = meta
            return ops
    if base is not None and theirs == base:
        return None
    encoded = json.dumps(theirs, ensure_ascii=False)
    if len(encoded.encode("utf-8")) > MAX_REPLACE_BYTES:
        raise ValueError(f"{rel} changed but is too large to ship as a replacement")
    return {"mode": "replace", "content": theirs}


def capture(root: Path, base: str, message: str, out: Path, paths=None, run=None) -> dict:
    changed = paths if paths is not None else changed_paths(root)
    files, skipped = {}, []
    for rel in changed:
        if rel in DERIVED:
            skipped.append({"path": rel, "reason": "derived"})
            continue
        if not in_scope(rel):
            continue
        theirs = read_json(root / rel)
        if theirs is None:
            skipped.append({"path": rel, "reason": "missing"})
            continue
        ops = file_ops(rel, theirs, base_content(root, base, rel))
        if ops:
            files[rel] = ops
    patch = {
        "schema": SCHEMA,
        "kind": "archive-ops",
        "created_at": utcnow(),
        "base": base,
        "message": message,
        "run": run or {},
        "files": files,
        "skipped": skipped,
    }
    write_json(out / "patch.json", patch)
    return patch


def changed_paths(root: Path) -> list[str]:
    done = git(root, "status", "--porcelain", "--untracked-files=all")
    paths = []
    for line in done.stdout.splitlines():
        if len(line) < 4:
            continue
        rel = line[3:].strip().strip('"')
        if " -> " in rel:
            rel = rel.split(" -> ", 1)[1]
        paths.append(rel)
    return paths


def apply_file(root: Path, rel: str, ops: dict) -> dict:
    path = root / rel
    stats = {"added": 0, "updated": 0, "removed": 0, "replaced": False}
    if ops["mode"] == "replace":
        current = read_json(path)
        if current != ops["content"]:
            write_json(path, ops["content"])
            stats["replaced"] = True
        return stats
    payload = read_json(path)
    if payload is None:
        payload = [] if not ops.get("meta") else {"items": []}
    kind, rows, meta = container(payload)
    if kind == "opaque":
        payload, rows, kind = [], [], "list"
    key = ops["key"]
    index = {row[key]: i for i, row in enumerate(rows) if isinstance(row, dict) and row.get(key)}
    for ident in ops.get("remove", []):
        if ident in index:
            rows[index[ident]] = None
            stats["removed"] += 1
    rows = [row for row in rows if row is not None]
    index = {row[key]: i for i, row in enumerate(rows) if isinstance(row, dict) and row.get(key)}
    for row in ops.get("add", []):
        ident = row.get(key)
        if not ident:
            continue
        if ident in index:
            continue
        rows.append(row)
        index[ident] = len(rows) - 1
        stats["added"] += 1
    for row in ops.get("update", []):
        ident = row.get(key)
        if not ident:
            continue
        if ident in index:
            if rows[index[ident]] != row:
                rows[index[ident]] = row
                stats["updated"] += 1
        else:
            rows.append(row)
            index[ident] = len(rows) - 1
            stats["added"] += 1
    if kind == "items":
        merged = dict(ops.get("meta") or meta)
        merged.pop("items", None)
        merged["items"] = rows
        merged["count"] = len(rows)
        payload = merged
    else:
        payload = rows
    write_json(path, payload)
    return stats


def apply_patch(root: Path, patch: dict) -> dict:
    result = {"files": {}, "message": patch.get("message", "")}
    for rel, ops in (patch.get("files") or {}).items():
        result["files"][rel] = apply_file(root, rel, ops)
    return result


def problems(root: Path) -> list[str]:
    """Cheap invariants the publisher refuses to commit without."""
    found = []
    for rel in ("contents.json", "videos.json", "youtube_lives.json"):
        payload = read_json(root / rel)
        if payload is None:
            continue
        _, rows, _ = container(payload)
        ids = [row.get("video_id") for row in rows if isinstance(row, dict)]
        if any(not ident for ident in ids):
            found.append(f"{rel}: row without video_id")
        if len(ids) != len(set(ids)):
            found.append(f"{rel}: duplicate video_id")
        for row in rows:
            if not isinstance(row, dict):
                found.append(f"{rel}: non-object row")
                break
            if not str(row.get("title") or "").strip():
                found.append(f"{rel}: row {row.get('video_id')} without title")
                break
            duration = row.get("duration")
            if duration is not None and not isinstance(duration, int):
                found.append(f"{rel}: row {row.get('video_id')} duration is not seconds")
                break
    return found


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    cap = sub.add_parser("capture")
    cap.add_argument("--root", type=Path, default=Path.cwd())
    cap.add_argument("--base", default="HEAD")
    cap.add_argument("--message", default="Collect archive changes")
    cap.add_argument("--out", type=Path, default=Path(".archive-ops"))
    cap.add_argument("--run-id", default=os.environ.get("GITHUB_RUN_ID", ""))
    cap.add_argument("--workflow", default=os.environ.get("GITHUB_WORKFLOW", ""))
    cap.add_argument("--sha", default=os.environ.get("GITHUB_SHA", ""))
    app = sub.add_parser("apply")
    app.add_argument("--root", type=Path, default=Path.cwd())
    app.add_argument("--patch", type=Path, required=True)
    ver = sub.add_parser("verify")
    ver.add_argument("--root", type=Path, default=Path.cwd())
    args = parser.parse_args(argv)

    if args.command == "capture":
        run = {"id": args.run_id, "workflow": args.workflow, "sha": args.sha}
        patch = capture(args.root, args.base, args.message, args.out, run=run)
        count = sum(len(v.get("add", [])) + len(v.get("update", [])) + len(v.get("remove", []))
                    for v in patch["files"].values())
        print(json.dumps({"files": sorted(patch["files"]), "rows": count,
                          "skipped": patch["skipped"], "out": str(args.out)}, ensure_ascii=False))
        return 0
    if args.command == "apply":
        patch = json.loads(args.patch.read_text(encoding="utf-8"))
        print(json.dumps(apply_patch(args.root, patch), ensure_ascii=False))
        return 0
    found = problems(args.root)
    print(json.dumps({"problems": found}, ensure_ascii=False))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())

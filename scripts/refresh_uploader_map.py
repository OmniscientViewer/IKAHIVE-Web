"""Persist the uploader evidence supplied by existing verified ingest paths.

No API calls in routine ingestion. A one-off QA-only repair can resolve missing
legacy evidence by exact video ID; it never deletes records or guesses an owner.
"""
from __future__ import annotations
import argparse
import json
import sys
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import channel_registry as registry
from youtube_api import Client, api_key
from unified import rebuild_catalog

SOURCES = ("contents.json", "videos.json", "youtube_lives.json")

def refresh(root: Path, client=None, *, check=False):
    map_path = root / "data/uploader-map.json"
    payload = json.loads(map_path.read_text())
    evidence = payload["videos"]
    archives = {name: json.loads((root / name).read_text()) for name in SOURCES}
    missing = {str(row["video_id"]) for rows in archives.values() for row in rows
               if not row.get("channel_id") or row["video_id"] not in evidence}
    # Repair verifies the exact IDs, even those with pre-existing source_kind.
    if client and len(missing) > 50:
        raise ValueError(f"More than 50 legacy IDs need review ({len(missing)})")
    resolved = client.video_details(sorted(missing)) if client and missing else {}
    pending = []
    changed = set()
    map_changed = False
    for name, rows in archives.items():
        for row in rows:
            vid = row["video_id"]
            old = evidence.get(vid)
            api = (resolved.get(vid) or {}).get("snippet") or {}
            if client and vid in missing and not api:
                pending.append(vid)
                continue
            cid = api.get("channelId") or row.get("channel_id")
            label = str(api.get("channelTitle") or (old or {}).get("channel") or row.get("channel") or "").strip()
            kind = registry.classify(cid)
            if not registry.is_publishable(cid) or not label or (old and old["channel_id"] != cid):
                pending.append(vid)
                continue
            if not old:
                # Non-repair mode may register only a row accepted by the
                # existing collector gate; no title/name-based owner guesses.
                if not api and row.get("source_kind") != kind:
                    pending.append(vid)
                    continue
                evidence[vid] = {"channel_id": cid, "channel": label}
                map_changed = True
            else:
                label = str(old["channel"]).strip()
            updates = {"channel_id": cid, "source_kind": kind}
            if not row.get("channel"):
                updates["channel"] = label
            if kind == registry.EXTERNAL:
                updates["category"] = label
            if any(row.get(k) != v for k, v in updates.items()):
                row.update(updates)
                changed.add(name)
    if pending:
        raise ValueError("Unverified uploader IDs; archive publication blocked: " + ", ".join(pending))
    if check and (changed or map_changed):
        raise ValueError("Archive uploader map is not committed with the records")
    for name in changed:
        (root / name).write_text(json.dumps(archives[name], ensure_ascii=False, indent=2) + "\n")
    if map_changed:
        payload["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        map_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    return len(missing), changed

if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--repair", action="store_true")
    args.add_argument("--check", action="store_true")
    args.add_argument("--root", type=Path, default=ROOT)
    opts = args.parse_args()
    client = None
    if opts.repair:
        key = api_key()
        if not key:
            sys.exit("No existing YouTube API key; cannot verify legacy uploader IDs")
        client = Client(key, budget=1)
    count, changed = refresh(opts.root, client, check=opts.check)
    if changed and opts.root == ROOT:
        rebuild_catalog()
    print("Uploader map verified:", count, "new evidence IDs;", sorted(changed))

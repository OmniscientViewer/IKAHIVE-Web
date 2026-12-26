"""Reconcile only publisher evidence missing from the checked-in archive.

Use verified videos.list snippet fields, never a guessed channel. Existing evidence
and normal source rows are retained. Unpublishable rows go to the existing
quarantine with their complete original record. A bounded run fails closed if
the API produces no results or if unexpectedly many rows would be held.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import channel_registry as registry
import quarantine
import unified
from berriz_source import blocked_berriz_record
from wonyoung_guard import blocked_wonyoung_record
from youtube_api import Client, api_key

SOURCES = ("contents.json", "videos.json", "youtube_lives.json")
MAX_NEW_IDS = 100
MAX_HELD = 10

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def save(path, value, compact=False):
    path.write_text(json.dumps(value, ensure_ascii=False, **(
        {"separators": (",", ":")} if compact else {"indent": 2})) + "\n", encoding="utf-8")

def complete(entry):
    return bool(entry and entry.get("channel_id") and entry.get("channel"))

def missing_ids(sources, mapping):
    return sorted({row["video_id"] for rows in sources.values() for row in rows
                   if not complete(mapping.get(row["video_id"]))})

def reconcile(sources, mapping, details, already_held):
    mapping = dict(mapping)
    for vid in missing_ids(sources, mapping):
        item = details.get(vid) or {}
        snippet = item.get("snippet") or {}
        channel_id = str(snippet.get("channelId") or "").strip()
        channel = str(snippet.get("channelTitle") or "").strip()
        if item.get("id") == vid and channel_id and channel:
            mapping[vid] = {"channel_id": channel_id, "channel": channel}
    result, held = {}, []
    changed = 0
    for name, rows in sources.items():
        kept = []
        for original in rows:
            row = dict(original)
            vid = row["video_id"]
            entry = mapping.get(vid)
            reason = None
            if vid in already_held:
                reason = "Previously held publisher/video"
            elif not complete(entry):
                reason = "YouTube videos.list did not return verified uploader evidence"
            else:
                row.update(channel_id=entry["channel_id"], channel=entry["channel"])
                kind = registry.classify(entry["channel_id"])
                row["source_kind"] = kind
                if kind == registry.QUARANTINE:
                    reason = registry.quarantine_reason(entry["channel_id"])
                elif blocked_berriz_record(row) or blocked_wonyoung_record(row):
                    reason = "Existing archive source exclusion policy"
                elif (details.get(vid) or {}).get("status", {}).get("privacyStatus") not in (None, "public"):
                    reason = "YouTube reports a non-public video"
                elif kind == registry.EXTERNAL:
                    row["category"] = entry["channel"].strip()
            if reason:
                held.append({"video_id": vid, "reason": reason, "channel_id": row.get("channel_id") or "",
                             "channel": row.get("channel") or "", "source": name, "title": row.get("title") or "",
                             "held_at": quarantine.iso_now(), "row": original})
            else:
                changed += row != original
                kept.append(row)
        result[name] = kept
    if len(held) > MAX_HELD:
        raise RuntimeError(f"Unexpectedly many held rows ({len(held)}); manual review required")
    return result, mapping, held, changed

def main():
    sources = {name: load(ROOT / name) for name in SOURCES}
    map_path = ROOT / "data/uploader-map.json"
    payload = load(map_path)
    missing = missing_ids(sources, payload["videos"])
    if len(missing) > MAX_NEW_IDS:
        raise RuntimeError(f"Unexpectedly many unverified video IDs: {len(missing)}")
    details = {}
    if missing:
        key = api_key()
        if not key:
            raise RuntimeError("YOUTUBE_API_KEY unavailable")
        client = Client(key, budget=2)
        details = client.video_details(missing)
        if not details:
            raise RuntimeError("API returned no details; refusing to alter archive")
        print(f"API verified {len(details)}/{len(missing)} IDs, units={client.used}")
    result, mapping, held, changed = reconcile(sources, payload["videos"], details, quarantine.held_ids())
    print(f"Metadata corrected: {changed}; new map entries: {len(mapping)-len(payload['videos'])}; held: {len(held)}")
    for item in held:
        print(f"HELD {item['video_id']}: {item['reason']}")
    for name, rows in result.items():
        if rows != sources[name]:
            save(ROOT / name, rows)
    if mapping != payload["videos"]:
        save(map_path, {**payload, "generated_at": quarantine.iso_now(), "videos": mapping}, compact=True)
    if held:
        quarantine.hold(held)
    catalog = unified.build_catalog()
    expected = {row["video_id"] for rows in result.values() for row in rows}
    actual = {row["id"] for row in catalog if row["type"] != "notice"}
    if actual != expected:
        raise RuntimeError(f"Catalog/source mismatch: missing={sorted(expected-actual)}, extra={sorted(actual-expected)}")
    if load(ROOT / "catalog.json") != catalog:
        save(ROOT / "catalog.json", catalog)

if __name__ == "__main__":
    main()

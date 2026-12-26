#!/usr/bin/env python3
"""What the YouTube Data API says about a row's playback (device follow-up).

A player that fails on a phone is not proof that the video is gone: the app embeds
the official player, so a private upload, an embed-disabled upload or a clip the
uploader blocked in Korea all look the same from the device - a black frame. The
only authority on those three states is ``videos.list``:

    part=status,contentDetails,snippet

* ``status.privacyStatus`` / ``status.uploadStatus`` decide whether the video may
  be listed at all; a private or deleted upload is held, never silently dropped in
  the client.
* ``status.embeddable`` and ``contentDetails.regionRestriction`` decide whether the
  official player can start in Korea. Those rows stay in the archive with
  ``playback: youtube_only`` so the detail screen can offer the YouTube link
  instead of an empty frame.
* ``snippet.publishedAt`` is the only accepted source for a publish time, and
  ``contentDetails.duration`` the only accepted source for a length.
* An API failure (quota, network, auth) or an id missing from a batch proves
  nothing, so the last verified state is kept.

    python3 scripts/verify_playability.py --ids aaaaaaaaaaa,bbbbbbbbbbb
    python3 scripts/verify_playability.py --apply --limit 600
    python3 scripts/verify_playability.py --apply --max-requests 130 --report-only
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import quarantine  # noqa: E402
import youtube_duration  # noqa: E402

REPORT = ROOT / "data" / "playability.json"
DATASETS = ("contents.json", "videos.json", "youtube_lives.json")
API = "youtube-data-api"
PARTS = "status,contentDetails,snippet"
REGION = "KR"

PUBLIC = "public"
UNLISTED = "unlisted"
PRIVATE = "private"
DELETED = "deleted"
UNKNOWN = "unknown"
PLAYABLE = "playable"
YOUTUBE_ONLY = "youtube_only"


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_rows() -> dict[str, list[dict]]:
    return {name: json.loads((ROOT / name).read_text(encoding="utf-8"))
            for name in DATASETS if (ROOT / name).exists()}


def load_report() -> dict:
    try:
        return json.loads(REPORT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"checked_at": None, "api": API, "videos": {}}


def classify(item: dict | None, missing: bool = False) -> dict:
    """Map one ``videos.list`` item to the states this project cares about."""
    if missing or item is None:
        # A deleted upload and a cut batch look identical, so nothing is decided.
        return {"state": UNKNOWN, "playback": None, "reason": "id missing from the response"}
    status = item.get("status") or {}
    details = item.get("contentDetails") or {}
    snippet = item.get("snippet") or {}
    facts = {
        "published_at": snippet.get("publishedAt"),
        "duration": youtube_duration.parse_duration(details.get("duration")),
        "embeddable": status.get("embeddable"),
        "blocked_in": (details.get("regionRestriction") or {}).get("blocked") or [],
        "allowed_in": (details.get("regionRestriction") or {}).get("allowed"),
    }
    if status.get("uploadStatus") in {"deleted", "rejected", "failed"}:
        return {**facts, "state": DELETED, "playback": None, "reason": f"uploadStatus {status.get('uploadStatus')}"}
    if status.get("privacyStatus") == "private":
        return {**facts, "state": PRIVATE, "playback": None, "reason": "privacyStatus private"}
    blocked = [code for code in facts["blocked_in"] if isinstance(code, str)]
    allowed = facts["allowed_in"]
    if REGION in {code.upper() for code in blocked}:
        return {**facts, "state": UNLISTED if status.get("privacyStatus") == "unlisted" else PUBLIC,
                "playback": YOUTUBE_ONLY, "reason": "the uploader blocked playback in Korea"}
    if isinstance(allowed, list) and allowed and REGION not in {code.upper() for code in allowed if isinstance(code, str)}:
        return {**facts, "state": PUBLIC, "playback": YOUTUBE_ONLY, "reason": "not in the uploader's allowed regions"}
    if facts["embeddable"] is False:
        return {**facts, "state": UNLISTED if status.get("privacyStatus") == "unlisted" else PUBLIC,
                "playback": YOUTUBE_ONLY, "reason": "the uploader disabled embedding"}
    return {**facts, "state": PUBLIC if status.get("privacyStatus") != "unlisted" else UNLISTED,
            "playback": PLAYABLE, "reason": ""}


def fetch(ids: list[str], api_key: str, opener=__import__("urllib.request", fromlist=["urlopen"]).urlopen) -> dict[str, dict]:
    """Batch 50 ids per request. Raises DurationLookupError if the API cannot answer."""
    outcomes: dict[str, dict] = {}
    for batch in youtube_duration.chunked([vid for vid in dict.fromkeys(ids) if vid]):
        payload = youtube_duration.fetch_page(batch, api_key, parts=PARTS, opener=opener)
        found = {item.get("id"): item for item in payload.get("items") or []}
        for video_id in batch:
            outcomes[video_id] = classify(found.get(video_id), missing=video_id not in found)
    return outcomes


def wanted_ids(rows: dict[str, list[dict]], limit: int = 0) -> list[str]:
    # Unchecked first, then the oldest check: a run with a small budget still
    # moves the whole archive forward instead of re-checking the same rows.
    report = load_report().get("videos") or {}
    known = [(report.get(row["video_id"], {}).get("checked_at") or "", row["video_id"])
             for name in rows for row in rows[name]]
    ids = [vid for _, vid in sorted(known)]
    return ids[:limit] if limit else ids


def apply(rows: dict[str, list[dict]], outcomes: dict[str, dict]) -> dict[str, int]:
    counts = {"held": 0, "youtube_only": 0, "playable": 0, "dates": 0, "durations": 0, "left": 0}
    kept: dict[str, list[dict]] = {}
    for name, items in rows.items():
        keep: list[dict] = []
        for row in items:
            found = outcomes.get(row["video_id"])
            if not found:
                keep.append(row)
                continue
            if found["state"] in {PRIVATE, DELETED}:
                quarantine.hold_video(row["video_id"], f"YouTube API: {found['reason']}",
                                      channel_id=row.get("channel_id", ""), channel=row.get("channel", ""),
                                      source=name, title=row.get("title", ""), row=row)
                counts["held"] += 1
                continue
            if found["state"] == UNKNOWN:
                counts["left"] += 1
                keep.append(row)
                continue
            if found["playback"] == YOUTUBE_ONLY:
                if row.get("playback") != YOUTUBE_ONLY:
                    counts["youtube_only"] += 1
                row["playback"] = YOUTUBE_ONLY
                row["playback_reason"] = found["reason"]
            else:
                if row.pop("playback", None) is not None:
                    counts["playable"] += 1
                row.pop("playback_reason", None)
            published = str(found.get("published_at") or "")
            if published and not str(row.get("published_at") or "") == published:
                row["published_at"] = published
                counts["dates"] += 1
            if found.get("duration") and not row.get("duration"):
                row["duration"] = found["duration"]
                counts["durations"] += 1
            keep.append(row)
        kept[name] = keep
    rows.clear()
    rows.update(kept)
    return counts


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ids", default="", help="comma separated ids instead of the whole archive")
    parser.add_argument("--limit", type=int, default=0, help="check at most this many rows")
    parser.add_argument("--max-requests", type=int, default=140)
    parser.add_argument("--apply", action="store_true", help="write the archive; default is report only")
    parser.add_argument("--report-only", action="store_true", help="record the API answers without touching rows")
    args = parser.parse_args(argv)

    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        print("YOUTUBE_API_KEY is required: this check has no offline substitute.", file=sys.stderr)
        return 2

    rows = load_rows()
    ids = [part.strip() for part in args.ids.split(",") if part.strip()] or wanted_ids(rows, args.limit)
    budget = max(1, args.max_requests) * youtube_duration.BATCH_SIZE
    ids = ids[:budget]
    try:
        outcomes = fetch(ids, api_key)
    except youtube_duration.DurationLookupError as error:
        print(f"kept the stored archive: {error}", file=sys.stderr)
        return 1

    report = load_report()
    checked_at = iso_now()
    for video_id, found in outcomes.items():
        report["videos"][video_id] = {**found, "checked_at": checked_at}
    report["checked_at"] = checked_at
    report["api"] = API
    report["counts"] = {state: sum(1 for item in report["videos"].values() if item.get("state") == state)
                        for state in (PUBLIC, UNLISTED, PRIVATE, DELETED, UNKNOWN)}

    counts = apply(rows, outcomes) if args.apply and not args.report_only else {}
    if args.apply and not args.report_only:
        for name, items in rows.items():
            (ROOT / name).write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(json.dumps({"checked": len(outcomes), "counts": report["counts"], "applied": counts}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

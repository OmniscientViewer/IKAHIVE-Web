#!/usr/bin/env python3
"""Authoritative playback durations from the YouTube Data API (issue #30).

The only accepted source for a duration is ``videos.list`` with
``part=contentDetails`` for the exact video id, normalised to integer seconds.
Titles, thumbnails, OCR, descriptions, broadcast lengths, summed clips and model
estimates are never used.

Policy encoded here:
  * live / upcoming / unavailable videos hide the badge instead of inventing one;
  * a transient API failure keeps the last verified value untouched;
  * already verified values are reused until they are stale or the video changes;
  * writes are atomic and only happen after the whole dataset validates.

    python3 youtube_duration.py --apply            # verify and publish
    python3 youtube_duration.py --audit            # report only
    python3 youtube_duration.py --apply --dry-run  # show the plan
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_URL = "https://www.googleapis.com/youtube/v3/videos"
DATASET_FILES = ("videos.json", "youtube_lives.json", "contents.json")
CATALOG_FILE = "catalog.json"
BATCH_SIZE = 50
STALE_AFTER_DAYS = 30
DEFAULT_MAX_REQUESTS = 40

VERIFIED = "verified"
LIVE = "live"
TRANSIENT = "transient"
UPCOMING = "upcoming"
UNAVAILABLE = "unavailable"
SOURCE = "youtube-data-api"
PLAYER_SOURCE = "yt-dlp-player"
VALID_SOURCES = {SOURCE, PLAYER_SOURCE}

_DURATION = re.compile(
    r"^P(?:(?P<days>\d+)D)?(?:T(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?)?$"
)


class DurationLookupError(RuntimeError):
    """The API could not answer at all (quota, network, auth). Keep the old data."""


def parse_duration(value: str | None) -> int | None:
    """ISO 8601 duration -> integer seconds. 'PT2S' -> 2, 'P1DT2H' -> 93600."""
    if not isinstance(value, str):
        return None
    match = _DURATION.match(value.strip())
    if not match:
        return None
    parts = {name: int(number or 0) for name, number in match.groupdict().items()}
    total = parts["days"] * 86400 + parts["hours"] * 3600 + parts["minutes"] * 60 + parts["seconds"]
    if not any(parts.values()) and value.strip() not in {"PT0S", "P0D"}:
        return None
    return total


def format_duration(seconds: int | None) -> str | None:
    """0:02, 2:07, 52:20, 1:05:30 (the same shape the web and Android clients render)."""
    if seconds is None or isinstance(seconds, bool) or not isinstance(seconds, (int, float)):
        return None
    total = max(0, int(seconds))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def chunked(items: list[str], size: int = BATCH_SIZE) -> list[list[str]]:
    return [items[index:index + size] for index in range(0, len(items), size)]


def classify(item: dict | None, missing: bool = False) -> dict:
    """Map one videos.list item to a duration outcome."""
    if missing or item is None:
        # An id absent from the response is ambiguous: a partial page, a quota
        # cut batch, or a deleted video. Wiping a verified value on ambiguity is
        # how durations disappeared before, so the record is left untouched.
        return {"state": TRANSIENT, "seconds": None}
    status = item.get("status") or {}
    live = item.get("liveStreamingDetails") or {}
    if status.get("uploadStatus") in {"deleted", "rejected", "failed"}:
        return {"state": UNAVAILABLE, "seconds": None}
    if status.get("privacyStatus") in {"private"}:
        return {"state": UNAVAILABLE, "seconds": None}
    if live.get("actualStartTime") and not live.get("actualEndTime"):
        return {"state": LIVE, "seconds": None}
    if status.get("privacyStatus") == "public" and not live.get("actualStartTime") and live.get("scheduledStartTime"):
        return {"state": UPCOMING, "seconds": None}
    seconds = parse_duration((item.get("contentDetails") or {}).get("duration"))
    if not seconds:
        # P0D/PT0S is the placeholder YouTube reports before a stream is finalized.
        # That is not an answer, so it must not overwrite a verified value.
        return {"state": TRANSIENT, "seconds": None}
    return {"state": VERIFIED, "seconds": seconds}


def fetch_page(ids: list[str], api_key: str, timeout: int = 25, retries: int = 3,
               opener=urllib.request.urlopen, parts: str = "contentDetails,status,liveStreamingDetails") -> dict:
    query = urllib.parse.urlencode({
        "part": parts,
        "id": ",".join(ids),
        "maxResults": str(BATCH_SIZE),
        "key": api_key,
    })
    last: Exception | None = None
    for attempt in range(retries):
        try:
            with opener(f"{API_URL}?{query}", timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            if error.code in {400, 401, 403}:
                raise DurationLookupError(f"API rejected the request ({error.code})") from error
            last = error
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last = error
        if attempt + 1 < retries:
            import time
            time.sleep(1.5 * (attempt + 1))
    raise DurationLookupError(f"YouTube Data API unavailable: {last}")


def lookup(video_ids: list[str], api_key: str, max_requests: int = DEFAULT_MAX_REQUESTS,
           opener=urllib.request.urlopen) -> dict[str, dict]:
    """Batch up to 50 ids per request and return {video_id: outcome}."""
    outcomes: dict[str, dict] = {}
    batches = chunked([vid for vid in dict.fromkeys(video_ids) if vid])
    for batch in batches[:max_requests]:
        payload = fetch_page(batch, api_key, opener=opener)
        found = {item.get("id"): item for item in payload.get("items") or []}
        for video_id in batch:
            outcomes[video_id] = classify(found.get(video_id), missing=video_id not in found)
    return outcomes


def needs_verification(record: dict, now: datetime, refresh_all: bool = False,
                       provider: str = SOURCE, only_missing: bool = False) -> bool:
    if not record.get("video_id"):
        return False
    if only_missing:
        return record.get("duration") is None
    if refresh_all:
        return True
    if provider == SOURCE and record.get("duration_source") not in {None, SOURCE}:
        # values measured by the player are always re-checked against the Data API
        return True
    return is_stale(record, now)


def player_outcome(video_id: str, extractor=None) -> dict | None:
    """Measured playback duration from the public player (fallback for the Data API)."""
    if extractor is None:
        import yt_dlp
        options = {"quiet": True, "no_warnings": True, "skip_download": True, "noplaylist": True}
        with yt_dlp.YoutubeDL(options) as downloader:
            return player_outcome(video_id, extractor=lambda: downloader.extract_info(
                f"https://www.youtube.com/watch?v={video_id}", download=False))
    try:
        info = extractor() if callable(extractor) else extractor
    except Exception:  # noqa: BLE001 - a per-video failure must not abort the batch
        return None
    if not info:
        return {"state": UNAVAILABLE, "seconds": None, "source": PLAYER_SOURCE}
    status = info.get("live_status")
    if status == "is_live":
        return {"state": LIVE, "seconds": None, "source": PLAYER_SOURCE}
    if status in {"is_upcoming", "post_live"} and not info.get("duration"):
        state = UPCOMING if status == "is_upcoming" else LIVE
        return {"state": state, "seconds": None, "source": PLAYER_SOURCE}
    seconds = info.get("duration")
    if isinstance(seconds, (int, float)) and seconds > 0:
        return {"state": VERIFIED, "seconds": int(round(seconds)), "source": PLAYER_SOURCE}
    return {"state": UNAVAILABLE, "seconds": None, "source": PLAYER_SOURCE}


def lookup_player(video_ids: list[str], measure=player_outcome) -> dict[str, dict]:
    outcomes: dict[str, dict] = {}
    for video_id in dict.fromkeys(video_ids):
        outcome = measure(video_id)
        if outcome is not None:
            outcomes[video_id] = outcome
    return outcomes


def is_stale(record: dict, now: datetime, max_age_days: int = STALE_AFTER_DAYS) -> bool:
    if record.get("duration_state") != VERIFIED:
        return True
    verified = record.get("duration_verified_at")
    if not isinstance(verified, str):
        return True
    try:
        stamp = datetime.fromisoformat(verified.replace("Z", "+00:00"))
    except ValueError:
        return True
    return (now - stamp).days >= max_age_days


def merge(record: dict, outcome: dict | None, stamp: str) -> bool:
    """Apply one outcome. Returns True when the record changed."""
    if outcome is None:
        return False
    state, seconds = outcome["state"], outcome["seconds"]
    source = outcome.get("source", SOURCE)
    before = json.dumps(record, sort_keys=True)
    if state == VERIFIED:
        record["duration"] = seconds
        record["duration_state"] = VERIFIED
        record["duration_source"] = source
        record["duration_verified_at"] = stamp
        record.pop("duration_check_failed_at", None)
    elif state in {LIVE, UPCOMING}:
        if record.get("duration") is not None:
            record["duration_last_verified"] = record["duration"]
        record["duration"] = None
        record["duration_state"] = state
        record["duration_source"] = source
        record["duration_verified_at"] = stamp
    elif state == TRANSIENT:  # no usable answer: keep the stored value and try again later
        record["duration_check_failed_at"] = stamp
    else:  # unavailable: never invent a value, keep the last verified one on the record
        if record.get("duration") is not None:
            record["duration_last_verified"] = record["duration"]
        record["duration"] = None
        record["duration_state"] = UNAVAILABLE
        record["duration_source"] = source
        record["duration_verified_at"] = stamp
    return json.dumps(record, sort_keys=True) != before


def load(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save_atomic(path: pathlib.Path, data) -> None:
    """Publish atomically so a client never reads a half-written dataset."""
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    handle, temp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    with os.fdopen(handle, "w", encoding="utf-8") as stream:
        stream.write(payload)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp, path)


def _authoritative_durations(records: list[dict]) -> dict[str, int | None]:
    return {record["video_id"]: record.get("duration") for record in records if record.get("video_id")}


def sync_catalog(catalog: list[dict], records: list[dict]) -> int:
    """Mirror the dataset duration onto the catalog index; the badge is never its own source."""
    authoritative = _authoritative_durations(records)
    updated = 0
    for item in catalog if isinstance(catalog, list) else []:
        key = item.get("video_id") or item.get("id")
        if key in authoritative and item.get("duration") != authoritative[key]:
            item["duration"] = authoritative[key]
            updated += 1
    return updated


def catalog_drift(catalog: list[dict], records: list[dict]) -> list[str]:
    authoritative = _authoritative_durations(records)
    drift: list[str] = []
    for item in catalog if isinstance(catalog, list) else []:
        key = item.get("video_id") or item.get("id")
        if key in authoritative and item.get("duration") != authoritative[key]:
            drift.append(f"{key}: catalog {item.get('duration')} != dataset {authoritative[key]}")
    return drift


def validate(records: list[dict]) -> list[str]:
    problems: list[str] = []
    for record in records:
        video_id = record.get("video_id")
        duration = record.get("duration")
        if not video_id:
            problems.append("record without video_id")
            continue
        if duration is not None and (not isinstance(duration, int) or isinstance(duration, bool) or duration < 0):
            problems.append(f"{video_id}: duration must be null or a non-negative integer")
        if record.get("duration_state") == VERIFIED and duration is None:
            problems.append(f"{video_id}: verified state without a duration")
        if duration is not None and record.get("duration_state") not in {None, VERIFIED}:
            problems.append(f"{video_id}: hidden state {record.get('duration_state')} still shows a duration")
        if duration is not None and record.get("duration_source") not in {None, *VALID_SOURCES}:
            problems.append(f"{video_id}: unexpected duration source {record.get('duration_source')}")
    return problems


def run(root: pathlib.Path, api_key: str | None, *, apply: bool, dry_run: bool,
        refresh_all: bool, max_requests: int, now: datetime | None = None,
        lookup_fn=lookup, provider: str = SOURCE, only_missing: bool = False,
        ids: list[str] | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    stamp = now.replace(microsecond=0).isoformat().replace("+00:00", "Z")
    files = {name: load(root / name) for name in DATASET_FILES if (root / name).exists()}
    targets: dict[str, list[dict]] = {}
    all_records: list[dict] = []
    for name, data in files.items():
        for record in data if isinstance(data, list) else []:
            all_records.append(record)
            if ids and record.get("video_id") not in ids:
                continue
            if needs_verification(record, now, refresh_all, provider, only_missing):
                targets.setdefault(record["video_id"], []).append(record)

    report = {
        "generated_at": stamp,
        "provider": provider,
        "records": len(all_records),
        "candidates": len(targets),
        "verified": 0, "hidden_live": 0, "hidden_upcoming": 0, "unavailable": 0,
        "unchanged": 0, "deferred": 0, "errors": 0, "published": False, "dry_run": dry_run,
        "batches": (len(targets) + BATCH_SIZE - 1) // BATCH_SIZE,
    }
    catalog_path = root / CATALOG_FILE
    catalog = load(catalog_path) if catalog_path.exists() else None

    def publish() -> None:
        report["problems"] = validate(all_records)
        if not (apply and not dry_run and not report["problems"]):
            return
        for name, data in files.items():
            save_atomic(root / name, data)
        if catalog is not None:
            report["catalog_updated"] = sync_catalog(catalog, all_records)
            if report["catalog_updated"]:
                save_atomic(catalog_path, catalog)
        report["published"] = True

    if not targets:
        publish()
        return report
    if provider == SOURCE and not api_key:
        report["errors"] = len(targets)
        report["note"] = "YOUTUBE_API_KEY is not set; existing durations were preserved"
        report["problems"] = validate(all_records)
        return report

    try:
        if provider == SOURCE:
            outcomes = lookup_fn(list(targets), api_key, max_requests=max_requests)
        else:
            outcomes = lookup_player(list(targets)[:max_requests])
    except DurationLookupError as error:
        report["errors"] = len(targets)
        report["note"] = f"{error}; existing durations were preserved"
        report["problems"] = validate(all_records)
        return report

    for video_id, records in targets.items():
        outcome = outcomes.get(video_id)
        if outcome is None:
            # the batch budget ran out before this id was queried; the stored value stays
            report["deferred"] += 1
            continue
        changed = False
        for record in records:
            changed = merge(record, outcome, stamp) or changed
        state = outcome["state"]
        key = {VERIFIED: "verified", LIVE: "hidden_live", UPCOMING: "hidden_upcoming",
               UNAVAILABLE: "unavailable", TRANSIENT: "deferred"}[state]
        report[key] += 1
        if not changed:
            report["unchanged"] += 1

    publish()
    return report


def audit(root: pathlib.Path, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    records: list[dict] = []
    seen: dict[str, int] = {}
    for name in DATASET_FILES:
        path = root / name
        if not path.exists():
            continue
        data = load(path)
        for record in data if isinstance(data, list) else []:
            records.append(record)
            seen[record.get("video_id")] = seen.get(record.get("video_id"), 0) + 1
    catalog_path = root / CATALOG_FILE
    drift = catalog_drift(load(catalog_path), records) if catalog_path.exists() else []
    missing = [r for r in records if r.get("duration") is None]
    stale = [r for r in records if is_stale(r, now) and r.get("video_id")]
    duplicates = {vid: count for vid, count in seen.items() if vid and count > 1}
    return {
        "records": len(records),
        "verified": sum(1 for r in records if r.get("duration_state") == VERIFIED),
        "missing": len(missing),
        "stale": len(stale),
        "duplicates": duplicates,
        "without_source": sum(1 for r in records if r.get("duration") is not None and not r.get("duration_source")),
        "catalog_drift": drift,
        "problems": validate(records) + drift,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", type=pathlib.Path)
    parser.add_argument("--apply", action="store_true", help="write verified durations back")
    parser.add_argument("--audit", action="store_true", help="report only, never write")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--refresh-all", action="store_true", help="re-verify every id")
    parser.add_argument("--max-requests", type=int, default=DEFAULT_MAX_REQUESTS)
    parser.add_argument("--provider", choices=["api", "player"], default="api",
                        help="api = YouTube Data API (authoritative), player = measured fallback")
    parser.add_argument("--only-missing", action="store_true",
                        help="only records that currently show no duration")
    parser.add_argument("--ids", nargs="*", default=None, help="restrict to these video ids")
    args = parser.parse_args(argv)

    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip() or None
    if args.audit:
        print(json.dumps(audit(args.root), ensure_ascii=False, indent=2))
        return 0
    report = run(args.root, api_key, apply=args.apply, dry_run=args.dry_run,
                 refresh_all=args.refresh_all, max_requests=args.max_requests,
                 provider=SOURCE if args.provider == "api" else PLAYER_SOURCE,
                 only_missing=args.only_missing, ids=args.ids)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if report["problems"]:
        print(f"validation failed with {len(report['problems'])} problems", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Original YouTube descriptions and hashtags from the Data API (issue #32).

``snippet.description`` is the only accepted source of an original description.
The text is stored verbatim: line breaks, links and channel hashtags are never
rewritten, translated or generated.

Policy encoded here:
  * a non-empty description is never replaced by an empty or unavailable answer;
  * a transient API failure keeps the last known good text and records a
    ``description_check_failed_at`` retry marker;
  * an answer of "this video really has no description" is recorded as
    ``description_state: empty`` so an empty description stays distinguishable
    from a failed lookup;
  * hashtags are extracted from the stored text (title + description) into
    ``description_hashtags`` so every platform renders the same list without a
    second metadata store;
  * writes are atomic and only happen after the whole dataset validates.

    python3 youtube_description.py --apply            # fill missing descriptions
    python3 youtube_description.py --audit            # report only
    python3 youtube_description.py --apply --refresh  # re-read every record
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from youtube_duration import BATCH_SIZE, DurationLookupError, chunked, load, save_atomic

API_URL = "https://www.googleapis.com/youtube/v3/videos"
DATASET_FILES = ("videos.json", "youtube_lives.json", "contents.json")
DEFAULT_MAX_REQUESTS = 40

VERIFIED = "verified"
EMPTY = "empty"
UNAVAILABLE = "unavailable"
SOURCE = "youtube-data-api"
MAX_HASHTAGS = 12

_HASHTAG = re.compile(r"#([^\s#]+)")


def clean_description(value) -> str:
    """Trim outer whitespace only; inner text and line breaks stay untouched."""
    if not isinstance(value, str):
        return ""
    return value.replace("\r\n", "\n").strip()


def extract_hashtags(description: str | None, title: str | None = None, limit: int = MAX_HASHTAGS) -> list[str]:
    """Original hashtags, in source order, without duplicates or numbers."""
    tags: list[str] = []
    seen: set[str] = set()
    for source in (description or "", title or ""):
        for match in _HASHTAG.finditer(source):
            body = match.group(1).strip(".,;:!?)]}\"'")
            if not body or body.isdigit():
                continue
            if not re.search(r"[\w가-힣]", body):
                continue
            tag = f"#{body}"
            key = tag.casefold()
            if key in seen:
                continue
            seen.add(key)
            tags.append(tag)
            if len(tags) >= limit:
                return tags
    return tags


def classify(item: dict | None, missing: bool = False) -> dict:
    """Map one videos.list item to a description outcome."""
    if missing or item is None:
        return {"state": UNAVAILABLE, "text": ""}
    status = item.get("status") or {}
    if status.get("uploadStatus") in {"deleted", "rejected", "failed"}:
        return {"state": UNAVAILABLE, "text": ""}
    if status.get("privacyStatus") == "private":
        return {"state": UNAVAILABLE, "text": ""}
    snippet = item.get("snippet") or {}
    text = clean_description(snippet.get("description"))
    return {"state": VERIFIED if text else EMPTY, "text": text}


def fetch_page(ids: list[str], api_key: str, timeout: int = 25, retries: int = 3,
               opener=urllib.request.urlopen) -> dict:
    query = urllib.parse.urlencode({
        "part": "snippet,status",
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
    outcomes: dict[str, dict] = {}
    batches = chunked([vid for vid in dict.fromkeys(video_ids) if vid])
    for batch in batches[:max_requests]:
        payload = fetch_page(batch, api_key, opener=opener)
        found = {item.get("id"): item for item in payload.get("items") or []}
        for video_id in batch:
            outcomes[video_id] = classify(found.get(video_id), missing=video_id not in found)
    return outcomes


def needs_verification(record: dict, refresh: bool = False) -> bool:
    if not record.get("video_id"):
        return False
    if refresh:
        return True
    state = record.get("description_state")
    if state in {EMPTY, UNAVAILABLE}:
        # The API already answered for this record; an empty description stays
        # empty instead of being re-asked on every run.
        return False
    # Legacy rows collected before this field existed, and rows with no text,
    # each get exactly one authoritative read.
    return state != VERIFIED


def merge(record: dict, outcome: dict | None, stamp: str) -> bool:
    """Apply one outcome, never losing a known good description."""
    if outcome is None:
        return False
    before = json.dumps(record, sort_keys=True)
    state, text = outcome["state"], outcome["text"]
    if state == VERIFIED:
        record["description"] = text
        record["description_state"] = VERIFIED
        record["description_source"] = SOURCE
        record["description_verified_at"] = stamp
        record["description_hashtags"] = extract_hashtags(text, record.get("title"))
        record.pop("description_check_failed_at", None)
    elif state == EMPTY:
        if not clean_description(record.get("description")):
            record["description"] = ""
        record["description_state"] = EMPTY
        record["description_source"] = SOURCE
        record["description_verified_at"] = stamp
        record.pop("description_check_failed_at", None)
    else:  # unavailable: keep whatever text is already known
        record.setdefault("description", "")
        record["description_state"] = UNAVAILABLE
        record.pop("description_check_failed_at", None)
    return json.dumps(record, sort_keys=True) != before


def validate(records: list[dict]) -> list[str]:
    problems: list[str] = []
    for record in records:
        video_id = record.get("video_id")
        if not video_id:
            problems.append("record without video_id")
            continue
        description = record.get("description")
        if description is not None and not isinstance(description, str):
            problems.append(f"{video_id}: description must be text")
        hashtags = record.get("description_hashtags")
        if hashtags is not None and not (
            isinstance(hashtags, list) and all(isinstance(tag, str) for tag in hashtags)
        ):
            problems.append(f"{video_id}: description_hashtags must be a list of strings")
        state = record.get("description_state")
        if state is not None and state not in {VERIFIED, EMPTY, UNAVAILABLE}:
            problems.append(f"{video_id}: unexpected description state {state}")
        if state == VERIFIED and not clean_description(description):
            problems.append(f"{video_id}: verified description state without text")
    return problems


def audit(root: pathlib.Path) -> dict:
    """Current coverage of the canonical dataset."""
    report = {"generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
              "files": {}, "records": 0, "missing": 0, "empty": 0, "with_hashtags": 0}
    for name in DATASET_FILES:
        path = root / name
        if not path.exists():
            continue
        rows = load(path)
        rows = rows if isinstance(rows, list) else []
        missing = [row.get("video_id") for row in rows if not clean_description(row.get("description"))]
        report["files"][name] = {"records": len(rows), "missing_description": len(missing)}
        report["records"] += len(rows)
        report["missing"] += len(missing)
        report["empty"] += sum(1 for row in rows if row.get("description_state") == EMPTY)
        report["with_hashtags"] += sum(1 for row in rows if row.get("description_hashtags"))
    return report


def run(root: pathlib.Path, api_key: str | None, *, apply: bool, refresh: bool = False,
        max_requests: int = DEFAULT_MAX_REQUESTS, now: datetime | None = None,
        lookup_fn=lookup) -> dict:
    now = now or datetime.now(timezone.utc)
    stamp = now.replace(microsecond=0).isoformat().replace("+00:00", "Z")
    files = {name: load(root / name) for name in DATASET_FILES if (root / name).exists()}
    all_records: list[dict] = []
    targets: dict[str, list[dict]] = {}
    for name, data in files.items():
        for record in data if isinstance(data, list) else []:
            all_records.append(record)
            if needs_verification(record, refresh):
                targets.setdefault(record["video_id"], []).append(record)

    report = {
        "generated_at": stamp,
        "records": len(all_records),
        "candidates": len(targets),
        "verified": 0,
        "empty": 0,
        "unavailable": 0,
        "unchanged": 0,
        "errors": 0,
        "published": False,
        "problems": [],
    }
    if not targets:
        report["problems"] = validate(all_records)
        return report
    if not api_key:
        report["errors"] = len(targets)
        report["problems"] = validate(all_records)
        report["skipped"] = "no YOUTUBE_API_KEY"
        return report

    outcomes = lookup_fn(list(targets), api_key, max_requests=max_requests)
    changed_files: set[str] = set()
    for video_id, records in targets.items():
        outcome = outcomes.get(video_id)
        for record in records:
            if outcome is None:
                report["errors"] += 1
                record["description_check_failed_at"] = stamp
                continue
            if merge(record, outcome, stamp):
                changed_files.add(next(name for name, data in files.items() if record in data))
                report[outcome["state"]] = report.get(outcome["state"], 0) + 1
            else:
                report["unchanged"] += 1

    report["problems"] = validate(all_records)
    if apply and changed_files and not report["problems"]:
        for name in sorted(changed_files):
            save_atomic(root / name, files[name])
        report["published"] = True
        report["published_files"] = sorted(changed_files)
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=str(pathlib.Path(__file__).resolve().parent))
    parser.add_argument("--apply", action="store_true", help="write the dataset after it validates")
    parser.add_argument("--audit", action="store_true", help="report coverage only")
    parser.add_argument("--refresh", action="store_true", help="re-read every description, not just missing ones")
    parser.add_argument("--max-requests", type=int, default=DEFAULT_MAX_REQUESTS)
    parser.add_argument("--json", action="store_true", help="print the report as JSON")
    args = parser.parse_args(argv)

    root = pathlib.Path(args.root)
    if args.audit:
        report = audit(root)
    else:
        report = run(root, os_key(), apply=args.apply, refresh=args.refresh, max_requests=args.max_requests)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(json.dumps(report, ensure_ascii=False))
    if report.get("problems"):
        return 1
    return 0


def os_key() -> str | None:
    import os
    key = os.environ.get("YOUTUBE_API_KEY") or ""
    return key.strip() or None


if __name__ == "__main__":
    sys.exit(main())

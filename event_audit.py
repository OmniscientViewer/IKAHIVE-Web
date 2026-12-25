"""Compare one award show or festival against the archive, video by video.

A year-end show is published as a dozen separate uploads across four or five
broadcaster channels, on the night and the next morning, and the titles rarely
say which group is on stage. A search cannot prove the set is complete, so this
walks the uploads playlist of each channel over the event window and asks the
question the other way round: which uploads exist that the archive does not
hold?

Missing ids go to the verification queue, where ``pending_verification.py
--drain`` builds the records from ``videos.list`` (1 unit per 50 ids). Nothing
is fetched twice and nothing is guessed from a title.

    python3 event_audit.py --event "SBS 가요대전" --date 2026-12-25
    python3 event_audit.py --year-end          # the three December shows
    python3 event_audit.py --event "MAMA" --date 2026-11-29 --dry-run
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

import pending_verification
from collect_external import load_records, title_fingerprint
from youtube_api import COST, ApiError, BudgetError

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
CHANNELS_PATH = ROOT / "data" / "youtube-channels.json"
CURSOR_PATH = ROOT / "data" / "collector-cursor.json"

# The show is on stage one night and the clips land through the next morning, so
# the window is the event day plus the day after; a re-upload can trail by one
# more day, which the archive already covers through its own radar.
WINDOW_BEFORE_DAYS = 1
WINDOW_AFTER_DAYS = 2
MAX_PAGES = 4

# Each show is published by its own broadcaster, so only those uploads playlists
# are read. Reading all of them for every show would be the same cost as a
# search for a worse answer.
SHOW_CHANNELS = {
    "SBS 가요대전": ("@SBSKPOP", "@SBSKPOP_ZOOM", "@SBSenter.official"),
    "KBS 가요대축제": ("@KBSKpop",),
    "MBC 가요대제전": ("@MBCkpop",),
    "골든디스크": ("@SBSKPOP", "@SBSenter.official"),
    "MAMA": ("@MnetMAMA", "@Mnet"),
}

YEAR_END_SHOWS = ("SBS 가요대전", "KBS 가요대축제", "MBC 가요대제전")

# A title carries the show's own words, or the group, or nothing we can judge.
GROUP_WORDS = re.compile(r"(IVE|아이브|KiiiKiii|키키|안유진|가을|레이|장원영|리즈|이서|지유|이솔|수이|하음|키야)", re.IGNORECASE)


def show_keywords(show: str) -> list[str]:
    """Words that identify the show inside a title, broadcaster-agnostic."""
    words = [word for word in re.split(r"\s+", show) if len(word) > 1]
    extra = {
        "SBS 가요대전": ["가요대전", "GAYO", "SBS"],
        "KBS 가요대축제": ["가요대축제", "GAYO", "KBS"],
        "MBC 가요대제전": ["가요대제전", "GAYO", "MBC"],
        "골든디스크": ["골든디스크", "GOLDEN DISC"],
        "MAMA": ["MAMA"],
    }.get(show, [])
    return [*words, *extra]


def matches(title: str, keywords, groups: bool = True) -> bool:
    upper = str(title or "").upper()
    if any(word.upper() in upper for word in keywords):
        return True
    return bool(groups and GROUP_WORDS.search(title or ""))


def window(day: date) -> tuple[date, date]:
    return day - timedelta(days=WINDOW_BEFORE_DAYS), day + timedelta(days=WINDOW_AFTER_DAYS)


def archive_rows(contents: list, show: str, start: date, end: date) -> list[dict]:
    keywords = show_keywords(show)
    rows = []
    for row in contents:
        if not isinstance(row, dict):
            continue
        when = str(row.get("date") or "")
        if not (start.isoformat() <= when <= end.isoformat()):
            continue
        if matches(row.get("title"), keywords):
            rows.append(row)
    return rows


def known(contents: list) -> tuple[set[str], set[str]]:
    ids = {str(row.get("video_id")) for row in contents if isinstance(row, dict) and row.get("video_id")}
    prints = {print_key for row in contents if isinstance(row, dict) and (print_key := title_fingerprint(row))}
    return ids, prints


def audit(client, show: str, day: date, contents=None, channels=None, dry_run: bool = False) -> dict:
    contents = contents if contents is not None else load_records(CONTENTS_PATH)
    registry = channels if channels is not None else json.loads(CHANNELS_PATH.read_text(encoding="utf-8"))
    start, end = window(day)
    keywords = show_keywords(show)
    have_ids, have_prints = known(contents)
    report = {
        "show": show,
        "date": day.isoformat(),
        "window": [start.isoformat(), end.isoformat()],
        "archive_rows": len(archive_rows(contents, show, start, end)),
        "channels": [],
        "uploads": 0,
        "missing": [],
        "units": 0,
    }
    missing: list[dict] = []
    for handle in SHOW_CHANNELS.get(show, ()):
        entry = registry.get(handle) or {}
        uploads = entry.get("uploads")
        if not uploads:
            report["channels"].append({"handle": handle, "state": "unknown-channel"})
            continue
        state = {"handle": handle, "pages": 0, "uploads": 0, "candidates": 0}
        token = None
        for _ in range(MAX_PAGES):
            try:
                payload = client.playlist_items(uploads, max_results=50, page_token=token)
            except BudgetError as error:
                state["state"] = f"budget-stop: {error}"
                break
            except ApiError as error:
                state["state"] = f"error: {error}"
                break
            report["units"] += COST["playlistItems"]
            state["pages"] += 1
            items = payload.get("items") or []
            oldest = None
            for item in items:
                snippet = item.get("snippet") or {}
                published = str(snippet.get("publishedAt") or "")
                when = published[:10]
                oldest = when or oldest
                state["uploads"] += 1
                report["uploads"] += 1
                if not when or not (start.isoformat() <= when <= end.isoformat()):
                    continue
                title = str(snippet.get("title") or "")
                if not matches(title, keywords):
                    continue
                state["candidates"] += 1
                video_id = (item.get("contentDetails") or {}).get("videoId") or snippet.get("resourceId", {}).get("videoId")
                if not video_id or video_id in have_ids:
                    continue
                fingerprint = title_fingerprint({
                    "title": title,
                    "channel": snippet.get("channelTitle") or handle,
                    "published_at": published,
                })
                if fingerprint and fingerprint in have_prints:
                    continue
                missing.append({
                    "video_id": video_id,
                    "title": title,
                    "channel": snippet.get("channelTitle") or handle,
                    "published_at": published,
                    "show": show,
                })
                have_ids.add(video_id)
            token = payload.get("nextPageToken")
            if not token or (oldest and oldest < start.isoformat()):
                break
        report["channels"].append(state)

    report["missing"] = missing
    report["missing_count"] = len(missing)
    if missing and not dry_run:
        report["enqueued"] = pending_verification.enqueue(missing, source=f"event-audit:{show}", reason="event-gap")
        stamp = {"at": pending_verification.iso_now(), "show": show, "missing": len(missing), "units": report["units"]}
        cursor = json.loads(CURSOR_PATH.read_text(encoding="utf-8")) if CURSOR_PATH.is_file() else {}
        history = list(cursor.get("event_audit") or [])[-19:]
        cursor["event_audit"] = [*history, stamp]
        CURSOR_PATH.write_text(json.dumps(cursor, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", help="show name, e.g. \"SBS 가요대전\"")
    parser.add_argument("--year-end", action="store_true", help="audit the three December shows")
    parser.add_argument("--date", help="event day, YYYY-MM-DD (default: the newest archive row for the show)")
    parser.add_argument("--budget", type=int, default=60)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    shows = list(YEAR_END_SHOWS) if args.year_end else ([args.event] if args.event else [])
    if not shows:
        parser.error("pass --event or --year-end")

    import youtube_api

    key = youtube_api.api_key()
    if not key:
        print("YOUTUBE_API_KEY is not set; nothing audited", file=sys.stderr)
        return 0
    client = youtube_api.Client(key, budget=max(1, args.budget))
    contents = load_records(CONTENTS_PATH)
    reports = []
    for show in shows:
        day = date.fromisoformat(args.date) if args.date else newest_day(contents, show)
        if not day:
            reports.append({"show": show, "state": "no-archive-row"})
            continue
        try:
            reports.append(audit(client, show, day, contents=contents, dry_run=args.dry_run))
        except BudgetError as error:
            reports.append({"show": show, "state": f"budget-stop: {error}"})
            break
    print(json.dumps({"reports": reports, "units": sum(item.get("units", 0) for item in reports)}, ensure_ascii=False))
    return 0


def newest_day(contents: list, show: str) -> date | None:
    days = [
        str(row.get("date"))
        for row in contents
        if isinstance(row, dict) and matches(row.get("title"), show_keywords(show))
    ]
    days = [day for day in days if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day or "")]
    if not days:
        return None
    try:
        return date.fromisoformat(max(days))
    except ValueError:
        return None


if __name__ == "__main__":
    sys.exit(main())

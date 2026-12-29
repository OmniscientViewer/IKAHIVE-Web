"""Backfill the uploads of the reviewed non-agency channels.

The survey finds a publisher; ``data/external-channels.json`` records that a
person reviewed it; this script is what actually moves that publisher's work
into the archive. It walks the channel itself (not a search result), keeps only
uploads the shared identification layer accepts, and builds each row through
``collect_external.build_record`` so the same gates apply as in organic
collection: identity, quarantine, blocked re-uploads, duration and date.

    python3 scripts/backfill_external_channels.py                  # dry run
    python3 scripts/backfill_external_channels.py --apply --per-channel 6
    python3 scripts/backfill_external_channels.py --channel UCsVcseUYbYjldc-XgcsiEbg

Nothing is published without a date and a positive duration, and an id that is
already anywhere in the archive is never re-added.
"""

from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import collect_external  # noqa: E402
import identity  # noqa: E402
from shorts_tabs import apply_shorts_flag, load_shorts_ids  # noqa: E402
from unified import rebuild_catalog  # noqa: E402
from watch_youtube import prepend_records  # noqa: E402

CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "data" / "external-backfill.json"

QUERIES = ("IVE", "아이브", "KiiiKiii", "키키")
# A blocked watch page is retried a bounded number of times per run so one
# hostile publisher cannot stall the whole backfill.
MAX_BLOCKED = 6


def channel_uploads(channel_id: str, limit: int) -> list[dict]:
    """Matching uploads of one channel, newest first, without duplicates."""
    yt_dlp = collect_external.yt_dlp_module()
    options = collect_external.ydl_options(limit)
    rows: list[dict] = []
    seen: set[str] = set()
    for query in QUERIES:
        url = f"https://www.youtube.com/channel/{channel_id}/search?query={query}"
        try:
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(url, download=False)
        except Exception as error:  # one failed query must not stop the channel
            print(f"::warning::search failed {channel_id} {query}: {error}", file=sys.stderr)
            continue
        for entry in collect_external.flatten_entries(info):
            if entry["channel_id"] != channel_id or entry["video_id"] in seen:
                continue
            if not identity.verify(entry["title"], "", "").ok:
                continue
            seen.add(entry["video_id"])
            rows.append(entry)
    return rows[:limit]


def enrich(candidate: dict) -> tuple[dict, dict | None, dict]:
    """Watch page plus full metadata, so duration and date never come from a guess."""
    player = collect_external.fetch_player(candidate["video_id"])
    meta = collect_external.fetch_ytdlp_meta(candidate["video_id"])
    filled = {
        **candidate,
        "duration": meta.get("duration") or candidate.get("duration"),
        "description": str(meta.get("description") or candidate.get("description") or ""),
        "channel": str(meta.get("channel") or candidate.get("channel") or ""),
    }
    return filled, player, meta


def run(channels: list[str], per_channel: int, apply: bool) -> dict:
    contents = collect_external.load_records(CONTENTS_PATH)
    videos = collect_external.load_records(VIDEOS_PATH)
    lives = collect_external.load_records(LIVES_PATH)
    known = collect_external.known_ids(contents, videos, lives)
    prints = collect_external.known_fingerprints(contents, videos, lives)
    shorts_ids = load_shorts_ids()

    report = {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "channels": {}}
    picked: list[tuple[str, dict]] = []
    for channel_id in channels:
        entry = channel_registry.catalog_entry(channel_id)
        label = str(entry.get("label") or channel_registry.label_of(channel_id, channel_id))
        if channel_registry.classify(channel_id) != channel_registry.EXTERNAL:
            report["channels"][channel_id] = {"label": label, "error": "not a reviewed external channel"}
            continue
        uploads = channel_uploads(channel_id, per_channel * 3)
        fresh = [row for row in uploads if row["video_id"] not in known]
        report["channels"][channel_id] = {
            "label": label,
            "role": channel_registry.role_of(channel_id),
            "matched": len(uploads),
            "fresh": len(fresh),
            "added": 0,
            "blocked": 0,
        }
        for row in fresh[:per_channel]:
            known.add(row["video_id"])
            picked.append((channel_id, row))

    enriched: dict[str, tuple[dict, dict | None, dict]] = {}
    if picked:
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = {pool.submit(enrich, row): row["video_id"] for _channel, row in picked}
            for future in futures:
                video_id = futures[future]
                try:
                    enriched[video_id] = future.result()
                except Exception as error:
                    print(f"::warning::lookup failed {video_id}: {error}", file=sys.stderr)

    added: list[dict] = []
    blocked_by_channel: dict[str, int] = {}
    for channel_id, row in picked:
        if blocked_by_channel.get(channel_id, 0) >= MAX_BLOCKED:
            continue
        filled, player, _meta = enriched.get(row["video_id"], (row, None, {}))
        if player is None:
            blocked_by_channel[channel_id] = blocked_by_channel.get(channel_id, 0) + 1
            report["channels"][channel_id]["blocked"] += 1
            continue
        record = collect_external.build_record(filled, player)
        if not record or not record.get("date"):
            continue
        if not isinstance(record.get("duration"), int) or record["duration"] <= 0:
            continue
        fingerprint = collect_external.title_fingerprint(record)
        if record["video_id"] in {item["video_id"] for item in added} or (fingerprint and fingerprint in prints):
            continue
        apply_shorts_flag(record, shorts_ids)
        added.append(record)
        if fingerprint:
            prints.add(fingerprint)
        report["channels"][channel_id]["added"] += 1

    for channel_id, row in report["channels"].items():
        print(f"{row.get('label')}: matched {row.get('matched')} fresh {row.get('fresh')} added {row.get('added')} blocked {row.get('blocked')}")
    report["added"] = len(added)
    report["channels_scanned"] = len(channels)
    if apply and added:
        prepend_records(CONTENTS_PATH, added)
        rebuild_catalog()
    report["applied"] = bool(apply and added)
    report["rows"] = [
        {"video_id": row["video_id"], "channel": row.get("channel"), "date": row.get("date"), "title": row.get("title")}
        for row in added
    ]
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"added {len(added)} (applied={report['applied']})")
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", nargs="*", default=[], help="channel ids (default: the reviewed catalog)")
    parser.add_argument("--per-channel", type=int, default=6)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    channels = args.channel or sorted(channel_registry.EXTERNAL_CATALOG)
    if not channels:
        print("no reviewed external channels", file=sys.stderr)
        return 2
    run(channels, max(1, args.per_channel), args.apply)
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Ask YouTube who actually uploaded every archived video.

The archive stores a channel *name* on a few hundred rows and nothing on the
rest, and a name is not evidence: ``STARSHIP`` uploads for every act it manages
and a fan re-upload can call itself ``IVE``. This script records the uploader
that YouTube reports (``snippet.channelId``) for every video id in the three
source files, plus the channel identity behind each id, so the archive can be
classified by publisher instead of by guesswork.

One ``videos.list`` call covers 50 ids and one ``channels.list`` call covers one
channel, so the whole archive costs a little over a hundred units.

    python scripts/verify_uploaders.py                 # writes data/uploader-audit.json
    python scripts/verify_uploaders.py --budget 900    # raise the unit ceiling
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from youtube_api import ApiError, Client, api_key, parse_duration  # noqa: E402
SOURCES = ("contents.json", "videos.json", "youtube_lives.json")
OUT_PATH = ROOT / "data" / "uploader-audit.json"


def load_rows() -> list[dict]:
    rows: list[dict] = []
    for name in SOURCES:
        parsed = json.loads((ROOT / name).read_text(encoding="utf-8"))
        if isinstance(parsed, list):
            rows.extend(row for row in parsed if isinstance(row, dict))
    return rows


def video_ids(rows: list[dict]) -> list[str]:
    seen: dict[str, None] = {}
    for row in rows:
        value = str(row.get("video_id") or "").strip()
        if value:
            seen.setdefault(value, None)
    return list(seen)


def channel_record(item: dict) -> dict:
    snippet = item.get("snippet") or {}
    statistics = item.get("statistics") or {}
    return {
        "channel_id": item.get("id"),
        "title": snippet.get("title") or "",
        "handle": snippet.get("customUrl") or "",
        "country": snippet.get("country") or "",
        "published_at": snippet.get("publishedAt") or "",
        "uploads": int(statistics.get("videoCount") or 0),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(OUT_PATH))
    parser.add_argument("--budget", type=int, default=400)
    parser.add_argument("--limit", type=int, default=0, help="stop after this many ids (smoke run)")
    args = parser.parse_args(argv)

    key = api_key()
    if not key:
        raise SystemExit("YOUTUBE_API_KEY is not set")
    client = Client(key, budget=args.budget)

    rows = load_rows()
    ids = video_ids(rows)
    if args.limit:
        ids = ids[: args.limit]
    print(f"archived rows {len(rows)}, unique ids {len(ids)}")

    details = client.video_details(ids)
    print(f"videos.list answered for {len(details)}/{len(ids)} ids in {client.calls} calls, {client.used} units")

    videos: dict[str, dict] = {}
    missing: list[str] = []
    for video_id in ids:
        item = details.get(video_id)
        if not item:
            missing.append(video_id)
            continue
        snippet = item.get("snippet") or {}
        videos[video_id] = {
            "channel_id": snippet.get("channelId") or "",
            "channel": snippet.get("channelTitle") or "",
            "title": snippet.get("title") or "",
            "published_at": snippet.get("publishedAt") or "",
            "duration": parse_duration((item.get("contentDetails") or {}).get("duration")),
        }

    uploaders = sorted({row["channel_id"] for row in videos.values() if row["channel_id"]})
    print(f"distinct uploaders {len(uploaders)}")

    channels: dict[str, dict] = {}
    for channel_id in uploaders:
        try:
            item = client.channel(channel_id=channel_id)
        except ApiError as error:
            print(f"channels.list failed for {channel_id}: {error}")
            continue
        if item:
            channels[channel_id] = channel_record(item)

    counts: dict[str, int] = {}
    titles: dict[str, str] = {}
    for row in videos.values():
        channel_id = row["channel_id"]
        counts[channel_id] = counts.get(channel_id, 0) + 1
        titles.setdefault(channel_id, row["channel"])
    by_channel = [
        {
            "channel_id": channel_id,
            "title": (channels.get(channel_id) or {}).get("title") or titles.get(channel_id, ""),
            "handle": (channels.get(channel_id) or {}).get("handle") or "",
            "videos": total,
        }
        for channel_id, total in sorted(counts.items(), key=lambda kv: -kv[1])
    ]

    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "units_used": client.used,
        "videos": videos,
        "channels": channels,
        "summary": {
            "archived_rows": len(rows),
            "unique_ids": len(ids),
            "resolved": len(videos),
            "missing": len(missing),
            "missing_ids": missing[:50],
            "distinct_uploaders": len(uploaders),
            "by_channel": by_channel,
        },
    }
    out = Path(args.out)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {out} ({out.stat().st_size} bytes)")

    # The archive only needs the uploader per video; the rest of the audit is for
    # the human review that decides which channels are allowed.
    compact = {
        "generated_at": payload["generated_at"],
        "videos": {vid: {"channel_id": row["channel_id"], "channel": row["channel"]} for vid, row in videos.items()},
    }
    map_path = ROOT / "data" / "uploader-map.json"
    map_path.write_text(json.dumps(compact, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {map_path} ({map_path.stat().st_size} bytes)")

    for entry in by_channel:
        print(f"  {entry['videos']:5d}  {entry['channel_id']}  {entry['title']}  {entry['handle']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

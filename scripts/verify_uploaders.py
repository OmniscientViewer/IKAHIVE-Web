"""Ask YouTube who actually uploaded every archived video.

The archive stores a channel *name* on a few hundred rows and nothing on the
rest, and a name is not evidence: ``STARSHIP`` uploads for every act it manages
and a fan re-upload can call itself ``IVE``. This script records the uploader
that YouTube reports (``snippet.channelId``) for every video id in the three
source files, plus the channel identity behind each id, so the archive can be
classified by publisher instead of by guesswork.

One ``videos.list`` call covers 50 ids and one ``channels.list`` call covers one
channel, so the whole archive costs a little over a hundred units.

Only ids the map does not cover are asked about, so the manual fan requeue can
record the rows it just released for one unit instead of re-reading the archive.
``--all`` re-reads everything.

    python scripts/verify_uploaders.py                 # writes data/uploader-audit.json
    python scripts/verify_uploaders.py --budget 900    # raise the unit ceiling
    python scripts/verify_uploaders.py --all           # re-read every archived id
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
MAP_PATH = ROOT / "data" / "uploader-map.json"


def load_rows(root: Path = ROOT) -> list[dict]:
    rows: list[dict] = []
    for name in SOURCES:
        parsed = json.loads((root / name).read_text(encoding="utf-8"))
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


def verify(root: Path, client, *, everything: bool = False, limit: int = 0,
           out: Path | None = None) -> dict:
    rows = load_rows(root)
    archived = video_ids(rows)
    out_path = Path(out) if out else root / "data" / "uploader-audit.json"
    map_path = root / "data" / "uploader-map.json"
    previous = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}
    covered = (json.loads(map_path.read_text(encoding="utf-8")).get("videos") or {}) if map_path.exists() else {}

    ids = archived if everything else [vid for vid in archived if not (covered.get(vid) or {}).get("channel_id")]
    if limit:
        ids = ids[:limit]
    print(f"archived rows {len(rows)}, ids to verify {len(ids)} of {len(archived)}")
    if not ids:
        print("every archived id already has an uploader; nothing to ask")
        return previous

    details = client.video_details(ids)
    print(f"videos.list answered for {len(details)}/{len(ids)} ids in {client.calls} calls, {client.used} units")

    # Seed from the map, not only the audit: the audit is a full-archive snapshot
    # that may be absent, and seeding from it alone truncated the map to the ids a
    # requeue had just verified.
    videos: dict[str, dict] = {}
    for video_id, row in covered.items():
        videos[video_id] = {"channel_id": row.get("channel_id") or "", "channel": row.get("channel") or ""}
    for video_id, row in (previous.get("videos") or {}).items():
        videos.setdefault(video_id, row)
    for video_id in ids:
        item = details.get(video_id)
        if not item:
            continue
        snippet = item.get("snippet") or {}
        videos[video_id] = {
            "channel_id": snippet.get("channelId") or "",
            "channel": snippet.get("channelTitle") or "",
            "title": snippet.get("title") or "",
            "published_at": snippet.get("publishedAt") or "",
            "duration": parse_duration((item.get("contentDetails") or {}).get("duration")),
        }

    channels: dict[str, dict] = dict(previous.get("channels") or {})
    uploaders = sorted({videos[vid]["channel_id"] for vid in ids if videos.get(vid, {}).get("channel_id")})
    print(f"distinct uploaders {len(uploaders)}")

    for channel_id in [cid for cid in uploaders if cid not in channels]:
        try:
            item = client.channel(channel_id=channel_id)
        except ApiError as error:
            print(f"channels.list failed for {channel_id}: {error}")
            continue
        if item:
            channels[channel_id] = channel_record(item)

    missing = [vid for vid in archived if vid not in videos]
    counts: dict[str, int] = {}
    titles: dict[str, str] = {}
    for video_id in archived:
        if video_id not in videos:
            continue
        row = videos[video_id]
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
            "unique_ids": len(archived),
            "resolved": len(videos),
            "missing": len(missing),
            "missing_ids": missing[:50],
            "distinct_uploaders": len(uploaders),
            "by_channel": by_channel,
        },
    }
    # The audit is the review snapshot of the whole archive. A requeue verifies a
    # handful of ids, and writing those over the snapshot would leave a file that
    # claims the rest of the archive has no uploader.
    if everything or len(ids) == len(archived):
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {out_path} ({out_path.stat().st_size} bytes)")

    # The archive only needs the uploader per video; the rest of the audit is for
    # the human review that decides which channels are allowed.
    compact = {
        "generated_at": payload["generated_at"],
        "videos": {vid: {"channel_id": row["channel_id"], "channel": row["channel"]} for vid, row in videos.items()},
    }
    map_path.write_text(json.dumps(compact, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {map_path} ({map_path.stat().st_size} bytes)")

    for entry in by_channel:
        print(f"  {entry['videos']:5d}  {entry['channel_id']}  {entry['title']}  {entry['handle']}")
    return payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(OUT_PATH))
    parser.add_argument("--budget", type=int, default=400)
    parser.add_argument("--limit", type=int, default=0, help="stop after this many ids (smoke run)")
    parser.add_argument("--all", action="store_true",
                        help="re-read every archived id instead of only the ones the map lacks")
    args = parser.parse_args(argv)

    key = api_key()
    if not key:
        raise SystemExit("YOUTUBE_API_KEY is not set")
    client = Client(key, budget=args.budget)
    verify(ROOT, client, everything=args.all, limit=args.limit, out=Path(args.out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

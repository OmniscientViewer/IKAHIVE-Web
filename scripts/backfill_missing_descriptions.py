"""Fill missing ``description`` / ``description_hashtags`` for archive rows.

A row without those fields makes the web, the Android app and the paired feeds
disagree, so the archive is repaired at the source.

Lookup order:
  1. YouTube Data API ``videos.list`` snippet.description (1 unit per 50 ids).
  2. ``--player`` yt-dlp extraction, for local or fallback recovery.

Rules:
  * A failed lookup (network, quota, missing item) is NOT an empty description.
  * A stored non-empty description is never overwritten with an empty one.
  * ``description_state`` records whether the text is ``verified`` or ``empty``.

    python3 scripts/backfill_missing_descriptions.py --report
    python3 scripts/backfill_missing_descriptions.py --apply
    python3 scripts/backfill_missing_descriptions.py --player --apply
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from description_hashtags import original_hashtags  # noqa: E402

PATHS = [ROOT / "contents.json", ROOT / "videos.json", ROOT / "youtube_lives.json"]
API = "https://www.googleapis.com/youtube/v3/videos"
PLAYER_SOURCE = "yt-dlp-player"
API_SOURCE = "youtube-data-api"


def needs_description(row: dict) -> bool:
    return row.get("video_id") is not None and (
        row.get("description") is None or row.get("description_hashtags") is None
    )


def apply_description(row: dict, text, source: str) -> bool:
    if not isinstance(text, str):
        return False
    existing = row.get("description")
    if isinstance(existing, str) and existing.strip() and not text.strip():
        return False
    row["description"] = text
    row["description_hashtags"] = original_hashtags(row.get("title"), text)
    row["description_state"] = "verified" if text.strip() else "empty"
    row["description_source"] = source
    return True


def fetch_api(ids: list[str], key: str) -> dict[str, str]:
    found: dict[str, str] = {}
    for start in range(0, len(ids), 50):
        batch = ids[start:start + 50]
        query = urllib.parse.urlencode({"part": "snippet", "id": ",".join(batch), "key": key, "maxResults": 50})
        with urllib.request.urlopen(f"{API}?{query}", timeout=30) as response:
            data = json.load(response)
        for item in data.get("items", []):
            snippet = item.get("snippet") or {}
            if "description" in snippet:
                found[item["id"]] = str(snippet.get("description") or "")
    return found


def fetch_player(video_id: str) -> str | None:
    result = subprocess.run(
        [sys.executable, "-m", "yt_dlp", "--no-warnings", "--skip-download",
         "--print", "%(description)s", f"https://www.youtube.com/watch?v={video_id}"],
        capture_output=True, text=True, timeout=120,
    )
    if result.returncode != 0:
        return None
    return result.stdout.rstrip("\n")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--report", action="store_true")
    parser.add_argument("--player", action="store_true", help="use yt-dlp instead of the Data API")
    args = parser.parse_args(argv)

    loaded = {}
    for path in PATHS:
        if path.exists():
            loaded[path] = json.loads(path.read_text(encoding="utf-8"))
    targets = {path: [row for row in rows if needs_description(row)] for path, rows in loaded.items()}
    ids = sorted({row["video_id"] for rows in targets.values() for row in rows})

    if not ids:
        print(json.dumps({"targets": 0, "filled": 0, "failed": 0, "applied": bool(args.apply)}, ensure_ascii=False))
        return 0
    if not args.apply:
        per_file = {path.name: len(rows) for path, rows in targets.items() if rows}
        print(json.dumps({"targets": len(ids), "ids": ids, "files": per_file, "applied": False}, ensure_ascii=False))
        return 0

    if args.player:
        source, found = PLAYER_SOURCE, {video_id: fetch_player(video_id) for video_id in ids}
    else:
        key = os.environ.get("YOUTUBE_API_KEY")
        if not key:
            print("YOUTUBE_API_KEY is not set; use --player for a local fallback", file=sys.stderr)
            return 2
        source, found = API_SOURCE, fetch_api(ids, key)

    report = {}
    for path, rows in targets.items():
        filled = failed = 0
        for row in rows:
            text = found.get(row["video_id"])
            if apply_description(row, text, source):
                filled += 1
            else:
                failed += 1
        report[path.name] = {"targets": len(rows), "filled": filled, "failed": failed}
        if args.apply and filled:
            path.write_text(json.dumps(loaded[path], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    total = {key: sum(part[key] for part in report.values()) for key in ("targets", "filled", "failed")}
    print(json.dumps({**total, "source": source, "files": report, "applied": bool(args.apply)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Compare the operator's complete uploads playlist with videos.json.

The daily ``api_collect.py --uploads`` sweep reads only the newest page. This
audit walks every page so a release can prove that no older Berriz episode is
missing, and ``--repair`` sends the missing ids through the normal API collector
instead of writing rows by hand.

    python3 scripts/audit_berriz_uploads.py --check
    python3 scripts/audit_berriz_uploads.py --repair --budget 50
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api_collect import Collector, load_json  # noqa: E402
from berriz_source import OPERATOR_CHANNEL_ID  # noqa: E402
from youtube_api import Client, api_key  # noqa: E402

def archive_ids(root: Path = ROOT) -> set[str]:
    """The operator episodes must be in videos.json, not merely somewhere."""
    rows = load_json(root / "videos.json", [])
    return {str(row["video_id"]) for row in rows
            if isinstance(row, dict) and row.get("video_id")
            and row.get("channel_id") == OPERATOR_CHANNEL_ID}


def all_upload_ids(client: Client, playlist_id: str, max_pages: int = 20) -> list[str]:
    ids: list[str] = []
    token = None
    for _ in range(max_pages):
        payload = client.playlist_items(playlist_id, max_results=50, page_token=token)
        for item in payload.get("items") or []:
            video_id = ((item.get("contentDetails") or {}).get("videoId")
                        or ((item.get("snippet") or {}).get("resourceId") or {}).get("videoId"))
            if isinstance(video_id, str) and video_id not in ids:
                ids.append(video_id)
        token = payload.get("nextPageToken")
        if not token:
            break
    return ids


def audit(client: Client, root: Path = ROOT) -> dict:
    registry = load_json(root / "data" / "youtube-channels.json", {})
    entry = registry.get("@Omniscient_Viewpoint") or {}
    playlist = entry.get("uploads") or ("UU" + OPERATOR_CHANNEL_ID[2:])
    uploads = all_upload_ids(client, playlist)
    known = archive_ids(root)
    missing = [video_id for video_id in uploads if video_id not in known]
    return {
        "playlist": playlist,
        "uploads": len(uploads),
        "archive": len(known),
        "missing": missing,
        "covered": not missing,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report only (default)")
    parser.add_argument("--repair", action="store_true", help="publish missing uploads through the API collector")
    parser.add_argument("--budget", type=int, default=50)
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args(argv)

    key = api_key()
    if not key:
        print("YOUTUBE_API_KEY is not set; the full upload audit needs the Data API", file=sys.stderr)
        return 2
    client = Client(key, budget=args.budget)
    report = audit(client, args.root)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not args.repair or report["covered"]:
        return 0 if report["covered"] else 1

    collector = Collector(client)
    for video_id in report["missing"]:
        collector.add_candidate({"video_id": video_id})
    added = collector.publish(event_only=True)
    print(f"published {added} missing operator uploads")
    return 0


if __name__ == "__main__":
    sys.exit(main())

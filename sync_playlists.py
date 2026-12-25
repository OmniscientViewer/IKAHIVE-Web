#!/usr/bin/env python3
"""Real YouTube playlist membership for the keyword row (issue #21).

Membership is taken only from the Data API:

    videos.list?part=snippet&id=...            -> channelId per video
    playlists.list?part=snippet,contentDetails -> playlists of that channel
    playlistItems.list?part=contentDetails     -> video ids inside each playlist

Nothing is inferred from titles, descriptions, or channel names. Uploads,
liked-video and watch-later lists are not a classification, so they are skipped,
and a playlist needs at least two of our videos before it becomes a keyword.

    python3 sync_playlists.py --apply
    python3 sync_playlists.py --audit
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_ROOT = "https://www.googleapis.com/youtube/v3"
DATASET_FILES = ("videos.json", "youtube_lives.json", "contents.json")
OUTPUT_FILE = "data/youtube-playlists.json"
PAGE = 50
MIN_VIDEOS = 2
SKIP_PREFIXES = ("UU", "LL", "WL", "FL")
PROVIDER = "youtube-data-api"


class PlaylistLookupError(RuntimeError):
    """The API could not answer; existing playlist data must be kept."""


def chunked(items: list[str], size: int = PAGE):
    for index in range(0, len(items), size):
        yield items[index:index + size]


def api_get(endpoint: str, params: dict, api_key: str, *, timeout: int = 25, retries: int = 3,
            opener=urllib.request.urlopen) -> dict:
    query = urllib.parse.urlencode({**params, "key": api_key})
    last: Exception | None = None
    for attempt in range(retries):
        try:
            with opener(f"{API_ROOT}/{endpoint}?{query}", timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            if error.code in {400, 401, 403, 404}:
                raise PlaylistLookupError(f"{endpoint} rejected the request ({error.code})") from error
            last = error
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last = error
        if attempt + 1 < retries:
            time.sleep(1.5 * (attempt + 1))
    raise PlaylistLookupError(f"{endpoint} unavailable: {last}")


def is_classification_playlist(playlist_id: str) -> bool:
    return not str(playlist_id).startswith(SKIP_PREFIXES)


def collect_video_ids(root: pathlib.Path) -> list[str]:
    ids: list[str] = []
    for name in DATASET_FILES:
        path = root / name
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for record in data if isinstance(data, list) else []:
            video_id = record.get("video_id")
            if video_id and video_id not in ids:
                ids.append(video_id)
    return ids


def channel_ids_for(video_ids: list[str], api_key: str, *, max_requests: int, opener=urllib.request.urlopen) -> dict[str, str]:
    """{video_id: channel_id} from videos.list; the API is the only source."""
    owners: dict[str, str] = {}
    for batch in list(chunked(video_ids))[:max_requests]:
        payload = api_get("videos", {"part": "snippet", "id": ",".join(batch), "maxResults": str(PAGE)},
                          api_key, opener=opener)
        for item in payload.get("items") or []:
            channel = (item.get("snippet") or {}).get("channelId")
            if item.get("id") and channel:
                owners[item["id"]] = channel
    return owners


def playlists_for_channel(channel_id: str, api_key: str, *, max_requests: int, opener=urllib.request.urlopen) -> list[dict]:
    found: list[dict] = []
    page_token: str | None = None
    for _ in range(max_requests):
        params = {"part": "snippet,contentDetails", "channelId": channel_id, "maxResults": str(PAGE)}
        if page_token:
            params["pageToken"] = page_token
        payload = api_get("playlists", params, api_key, opener=opener)
        for item in payload.get("items") or []:
            playlist_id = item.get("id") or ""
            if not is_classification_playlist(playlist_id):
                continue
            snippet = item.get("snippet") or {}
            found.append({
                "id": playlist_id,
                "title": (snippet.get("title") or "").strip(),
                "channel": (snippet.get("channelTitle") or "").strip(),
                "channel_id": channel_id,
                "item_count": int((item.get("contentDetails") or {}).get("itemCount") or 0),
            })
        page_token = payload.get("nextPageToken")
        if not page_token:
            break
    return found


def video_ids_in_playlist(playlist_id: str, api_key: str, *, max_requests: int, opener=urllib.request.urlopen) -> list[str]:
    ids: list[str] = []
    page_token: str | None = None
    for _ in range(max_requests):
        params = {"part": "contentDetails", "playlistId": playlist_id, "maxResults": str(PAGE)}
        if page_token:
            params["pageToken"] = page_token
        payload = api_get("playlistItems", params, api_key, opener=opener)
        for item in payload.get("items") or []:
            video_id = ((item.get("contentDetails") or {}).get("videoId"))
            if video_id:
                ids.append(video_id)
        page_token = payload.get("nextPageToken")
        if not page_token:
            break
    return ids


def build(root: pathlib.Path, api_key: str, *, max_requests: int = 300, max_playlists: int = 80,
          now: datetime | None = None, opener=urllib.request.urlopen) -> dict:
    now = now or datetime.now(timezone.utc)
    video_ids = collect_video_ids(root)
    wanted = set(video_ids)
    owners = channel_ids_for(video_ids, api_key, max_requests=max_requests, opener=opener)
    channels = list(dict.fromkeys(owners.values()))

    playlists: list[dict] = []
    spent = 0
    for channel_id in channels:
        if spent >= max_requests:
            break
        for playlist in playlists_for_channel(channel_id, api_key, max_requests=4, opener=opener):
            spent += 1
            if playlist["item_count"] < MIN_VIDEOS:
                continue
            if len(playlists) >= max_playlists:
                break
            members = [vid for vid in video_ids_in_playlist(playlist["id"], api_key, max_requests=20, opener=opener)
                       if vid in wanted]
            spent += 1
            if len(members) < MIN_VIDEOS:
                continue
            playlists.append({**playlist, "videos": members})

    playlists.sort(key=lambda item: (-len(item["videos"]), item["title"], item["id"]))
    return {
        "generated_at": now.replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "provider": PROVIDER,
        "records": len(video_ids),
        "channels": len(channels),
        "playlists": playlists,
    }


def save_atomic(path: pathlib.Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    handle, temp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    with os.fdopen(handle, "w", encoding="utf-8") as stream:
        stream.write(payload)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp, path)


def audit(root: pathlib.Path) -> dict:
    path = root / OUTPUT_FILE
    if not path.exists():
        return {"playlists": 0, "videos": 0, "duplicates": {}, "problems": ["playlist file missing"]}
    data = json.loads(path.read_text(encoding="utf-8"))
    playlists = data.get("playlists") or []
    seen: dict[str, int] = {}
    problems: list[str] = []
    for playlist in playlists:
        if not playlist.get("id"):
            problems.append("playlist without an id")
        if not playlist.get("title"):
            problems.append(f"{playlist.get('id')}: playlist without a title")
        if len(playlist.get("videos") or []) < MIN_VIDEOS:
            problems.append(f"{playlist.get('id')}: fewer than {MIN_VIDEOS} videos")
        if not is_classification_playlist(playlist.get("id") or ""):
            problems.append(f"{playlist.get('id')}: uploads/likes list is not a classification")
        for video_id in playlist.get("videos") or []:
            seen[video_id] = seen.get(video_id, 0) + 1
    return {
        "playlists": len(playlists),
        "videos": len(seen),
        "multi_membership": sum(1 for count in seen.values() if count > 1),
        "duplicates": {vid: count for vid, count in seen.items() if count > 1 and count > len(playlists)},
        "problems": problems,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", type=pathlib.Path)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--audit", action="store_true")
    parser.add_argument("--max-requests", type=int, default=300)
    parser.add_argument("--max-playlists", type=int, default=80)
    args = parser.parse_args(argv)

    if args.audit:
        print(json.dumps(audit(args.root), ensure_ascii=False, indent=2))
        return 0

    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip() or None
    if not api_key:
        print(json.dumps({"published": False, "note": "YOUTUBE_API_KEY is not set; playlist data was preserved"},
                         ensure_ascii=False, indent=2))
        return 1
    try:
        data = build(args.root, api_key, max_requests=args.max_requests, max_playlists=args.max_playlists)
    except PlaylistLookupError as error:
        print(json.dumps({"published": False, "note": f"{error}; playlist data was preserved"}, ensure_ascii=False, indent=2))
        return 1
    report = {"published": False, **{key: data[key] for key in ("generated_at", "records", "channels")},
              "playlists": len(data["playlists"])}
    if args.apply:
        save_atomic(args.root / OUTPUT_FILE, data)
        report["published"] = True
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

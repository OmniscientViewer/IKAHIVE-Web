"""YouTube Data API v3 client for archive discovery.

Discovery runs on the official API because the hosted runners are blocked by
YouTube's bot check as soon as a scraper asks for a watch page. RSS feeds stay as
the free, near-real-time channel source, and this module keeps every call inside
an explicit unit budget so a scheduled run can never drain the daily quota.

Cost model (YouTube Data API v3):
  search.list ............ 100 units
  channels.list ............ 1 unit
  playlistItems.list ....... 1 unit per 50 items
  videos.list .............. 1 unit per 50 ids
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

API_ROOT = "https://www.googleapis.com/youtube/v3"
COST = {
    "search": 100,
    "channels": 1,
    "playlistItems": 1,
    "videos": 1,
}
DEFAULT_DAILY_UNITS = 10_000
MAX_IDS_PER_CALL = 50

_VIDEO_ID = re.compile(r"^[\w-]{11}$")
_URL_ID = re.compile(
    r"(?:youtu\.be/|/watch\?(?:[^#]*&)?v=|/shorts/|/live/|/embed/|/v/)([\w-]{11})"
)
_ISO_DURATION = re.compile(
    r"^P(?:(?P<days>\d+)D)?(?:T(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?)?$"
)


class ApiError(RuntimeError):
    """The API answered with a refusal (auth, quota, malformed request)."""


class BudgetError(RuntimeError):
    """The next call would exceed the unit budget for this run."""


def api_key(environ=None) -> str | None:
    value = (environ if environ is not None else os.environ).get("YOUTUBE_API_KEY", "")
    value = str(value or "").strip()
    return value or None


def normalize_video_id(value: str | None) -> str | None:
    """Accept a bare id or any public YouTube URL shape and return the id.

    ``watch?v=``, ``youtu.be/``, ``/shorts/``, ``/live/``, ``/embed/`` and ``/v/``
    all collapse to the same 11-character id; tracking, playlist and start-time
    parameters are dropped so one video can never be stored twice.
    """
    text = str(value or "").strip()
    if not text:
        return None
    if _VIDEO_ID.match(text):
        return text
    match = _URL_ID.search(text)
    if match:
        return match.group(1)
    return None


def parse_duration(value: str | None) -> int | None:
    """ISO 8601 duration -> integer seconds (``PT2S`` -> 2, ``P1DT2H`` -> 93600)."""
    if not isinstance(value, str):
        return None
    match = _ISO_DURATION.match(value.strip())
    if not match:
        return None
    parts = {name: int(number or 0) for name, number in match.groupdict().items()}
    total = parts["days"] * 86400 + parts["hours"] * 3600 + parts["minutes"] * 60 + parts["seconds"]
    return total or None


def chunked(values, size: int = MAX_IDS_PER_CALL):
    unique = list(dict.fromkeys(item for item in values if item))
    for start in range(0, len(unique), size):
        yield unique[start:start + size]


class Client:
    """Quota-aware client. ``budget`` is the number of units this run may spend."""

    def __init__(self, key: str, budget: int = DEFAULT_DAILY_UNITS, opener=None, timeout: int = 25,
                 retries: int = 3, sleep=time.sleep):
        if not key:
            raise ApiError("YOUTUBE_API_KEY is not set")
        self.key = key
        self.budget = max(0, int(budget))
        self.used = 0
        self.calls = 0
        self.opener = opener or urllib.request.urlopen
        self.timeout = timeout
        self.retries = retries
        self.sleep = sleep

    @property
    def remaining(self) -> int:
        return max(0, self.budget - self.used)

    def _get(self, endpoint: str, params: dict) -> dict:
        query = urllib.parse.urlencode({**params, "key": self.key})
        url = f"{API_ROOT}/{endpoint}?{query}"
        last: Exception | None = None
        for attempt in range(self.retries):
            try:
                with self.opener(url, timeout=self.timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except urllib.error.HTTPError as error:
                body = ""
                try:
                    body = error.read().decode("utf-8", "replace")[:400]
                except Exception:  # noqa: BLE001 - the body is only for the message
                    body = ""
                if error.code in {400, 401, 403}:
                    raise ApiError(f"{endpoint} rejected ({error.code}): {body}") from error
                last = error
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
                last = error
            if attempt + 1 < self.retries:
                self.sleep(1.5 * (attempt + 1))
        raise ApiError(f"{endpoint} unavailable: {last}")

    def spend(self, units: int) -> None:
        if self.used + units > self.budget:
            raise BudgetError(f"needs {units} units, {self.remaining} left of {self.budget}")
        self.used += units
        self.calls += 1

    # -- endpoints ---------------------------------------------------------

    def search(self, query: str, max_results: int = 25, page_token: str | None = None,
               published_after: str | None = None, published_before: str | None = None,
               order: str = "date", channel_id: str | None = None) -> dict:
        self.spend(COST["search"])
        params = {
            "part": "snippet",
            "q": query,
            "type": "video",
            "maxResults": str(max(1, min(50, max_results))),
            "order": order,
            "regionCode": "KR",
            "relevanceLanguage": "ko",
        }
        if page_token:
            params["pageToken"] = page_token
        if published_after:
            params["publishedAfter"] = published_after
        if published_before:
            params["publishedBefore"] = published_before
        if channel_id:
            params["channelId"] = channel_id
        return self._get("search", params)

    def channel(self, handle: str | None = None, channel_id: str | None = None) -> dict | None:
        self.spend(COST["channels"])
        params = {"part": "contentDetails,snippet"}
        if channel_id:
            params["id"] = channel_id
        else:
            params["forHandle"] = str(handle or "").lstrip("@")
        items = self._get("channels", params).get("items") or []
        return items[0] if items else None

    def playlist_items(self, playlist_id: str, max_results: int = 50,
                       page_token: str | None = None) -> dict:
        self.spend(COST["playlistItems"])
        params = {
            "part": "snippet,contentDetails",
            "playlistId": playlist_id,
            "maxResults": str(max(1, min(50, max_results))),
        }
        if page_token:
            params["pageToken"] = page_token
        return self._get("playlistItems", params)

    def videos(self, video_ids) -> dict:
        self.spend(COST["videos"])
        params = {
            "part": "snippet,contentDetails,status,liveStreamingDetails",
            "id": ",".join(video_ids),
            "maxResults": str(MAX_IDS_PER_CALL),
        }
        return self._get("videos", params)

    def video_details(self, video_ids) -> dict[str, dict]:
        """``videos.list`` in 50-id batches, keyed by id."""
        found: dict[str, dict] = {}
        for batch in chunked(video_ids):
            for item in self._get_items("videos", {
                "part": "snippet,contentDetails,status,liveStreamingDetails",
                "id": ",".join(batch),
                "maxResults": str(MAX_IDS_PER_CALL),
            }):
                video_id = item.get("id")
                if video_id:
                    found[video_id] = item
        return found

    def _get_items(self, endpoint: str, params: dict) -> list[dict]:
        self.spend(COST[endpoint])
        return self._get(endpoint, params).get("items") or []


def uploads_playlist(channel: dict | None) -> str | None:
    """The uploads playlist id (``UC…`` -> ``UU…``) for a channels.list item."""
    playlist = (((channel or {}).get("contentDetails") or {}).get("relatedPlaylists") or {}).get("uploads")
    if playlist:
        return playlist
    channel_id = str((channel or {}).get("id") or "")
    if channel_id.startswith("UC") and len(channel_id) == 24:
        return "UU" + channel_id[2:]
    return None


def candidate_from_search(item: dict) -> dict | None:
    """search.list item -> the flat candidate shape the collectors consume."""
    video_id = normalize_video_id((((item.get("id") or {}).get("videoId")) or ""))
    snippet = item.get("snippet") or {}
    if not video_id:
        return None
    return {
        "video_id": video_id,
        "title": str(snippet.get("title") or "").strip(),
        "channel": str(snippet.get("channelTitle") or "").strip(),
        "channel_id": str(snippet.get("channelId") or "").strip(),
        "description": str(snippet.get("description") or ""),
        "published_at": str(snippet.get("publishedAt") or ""),
    }


def candidate_from_playlist_item(item: dict) -> dict | None:
    snippet = item.get("snippet") or {}
    video_id = normalize_video_id(
        ((item.get("contentDetails") or {}).get("videoId"))
        or (((snippet.get("resourceId") or {}).get("videoId")))
    )
    if not video_id:
        return None
    return {
        "video_id": video_id,
        "title": str(snippet.get("title") or "").strip(),
        "channel": str(snippet.get("channelTitle") or snippet.get("videoOwnerChannelTitle") or "").strip(),
        "channel_id": str(snippet.get("channelId") or snippet.get("videoOwnerChannelId") or "").strip(),
        "description": str(snippet.get("description") or ""),
        "published_at": str(snippet.get("publishedAt") or ""),
    }

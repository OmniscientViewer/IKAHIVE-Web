"""Fetch the title exactly as Korean YouTube displays it."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request

KR_ACCEPT_LANGUAGE = "ko-KR,ko;q=0.9"
KR_CLIENT = {
    "clientName": "WEB",
    "clientVersion": "2.20251219.01.00",
    "hl": "ko",
    "gl": "KR",
}
KR_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept-Language": KR_ACCEPT_LANGUAGE,
    "Origin": "https://www.youtube.com",
}
UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}


def korean_player_payload(video_id: str) -> bytes:
    return json.dumps({"context": {"client": KR_CLIENT}, "videoId": video_id}).encode()


def korean_innertube_request(endpoint: str, video_id: str) -> urllib.request.Request:
    return urllib.request.Request(
        f"https://www.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false&hl=ko&gl=KR",
        data=korean_player_payload(video_id),
        headers={
            **KR_HEADERS,
            "Content-Type": "application/json",
        },
    )


def korean_player_request(video_id: str) -> urllib.request.Request:
    return korean_innertube_request("player", video_id)


def korean_next_request(video_id: str) -> urllib.request.Request:
    return korean_innertube_request("next", video_id)


def fetch_korean_json(request_factory, video_id: str, attempts: int = 3) -> dict | None:
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request_factory(video_id), timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            if isinstance(data, dict):
                return data
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            time.sleep(0.8 * (attempt + 1))
    if last_error:
        print(f"skip korean youtube: {video_id} ({last_error})")
    return None


def fetch_korean_player(video_id: str, attempts: int = 3) -> dict | None:
    return fetch_korean_json(korean_player_request, video_id, attempts)


def fetch_korean_next(video_id: str, attempts: int = 3) -> dict | None:
    return fetch_korean_json(korean_next_request, video_id, attempts)


def usable_title(title: object) -> str | None:
    if not isinstance(title, str) or not title or title.lower() in UNAVAILABLE_TITLES:
        return None
    return title


def korean_title_from_player(data: dict | None) -> str | None:
    if not data:
        return None
    return usable_title((data.get("videoDetails") or {}).get("title"))


def korean_title_from_next(data: dict | None) -> str | None:
    if not data:
        return None
    contents = (
        ((data.get("contents") or {}).get("twoColumnWatchNextResults") or {})
        .get("results", {})
        .get("results", {})
        .get("contents")
        or []
    )
    for item in contents:
        runs = ((item.get("videoPrimaryInfoRenderer") or {}).get("title") or {}).get("runs")
        if not isinstance(runs, list):
            continue
        title = "".join(str(run.get("text") or "") for run in runs if isinstance(run, dict))
        usable = usable_title(title)
        if usable:
            return usable
    return None


def usable_channel(name: object) -> str | None:
    if not isinstance(name, str):
        return None
    channel = name.strip()
    if not channel or channel.lower() in UNAVAILABLE_TITLES:
        return None
    return channel


def korean_channel_from_player(data: dict | None) -> str | None:
    if not data:
        return None
    details = data.get("videoDetails") or {}
    micro = ((data.get("microformat") or {}).get("playerMicroformatRenderer") or {})
    return usable_channel(details.get("author") or micro.get("ownerChannelName"))


def first_collaborator_channel(owner: dict) -> str | None:
    found: list[str] = []

    def walk(node: object) -> None:
        if isinstance(node, dict):
            item = node.get("listItemViewModel")
            if isinstance(item, dict):
                title = (item.get("title") or {}).get("content")
                channel = usable_channel(title)
                if channel:
                    found.append(channel)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(owner)
    return found[0] if found else None


def korean_channel_from_owner(owner: dict) -> str | None:
    runs = (owner.get("title") or {}).get("runs")
    if isinstance(runs, list):
        name = "".join(str(run.get("text") or "") for run in runs if isinstance(run, dict))
        channel = usable_channel(name)
        if channel:
            return channel
    collaborator = first_collaborator_channel(owner)
    if collaborator:
        return collaborator
    return usable_channel((owner.get("attributedTitle") or {}).get("content"))


def korean_channel_from_next(data: dict | None) -> str | None:
    if not data:
        return None
    contents = (
        ((data.get("contents") or {}).get("twoColumnWatchNextResults") or {})
        .get("results", {})
        .get("results", {})
        .get("contents")
        or []
    )
    for item in contents:
        owner = ((item.get("videoSecondaryInfoRenderer") or {}).get("owner") or {}).get("videoOwnerRenderer") or {}
        channel = korean_channel_from_owner(owner)
        if channel:
            return channel
    return None


def fetch_korean_title(video_id: str) -> str | None:
    title = korean_title_from_player(fetch_korean_player(video_id))
    if title:
        return title
    return korean_title_from_next(fetch_korean_next(video_id))


def fetch_korean_channel(video_id: str) -> str | None:
    channel = korean_channel_from_player(fetch_korean_player(video_id))
    if channel:
        return channel
    return korean_channel_from_next(fetch_korean_next(video_id))

"""Consume signed WebSub dispatch IDs via the normal API collector gate.

The caller persists the quota reservation before making the API call; missed,
held, live, or unavailable IDs are still recovered by the regular collectors.
"""
from __future__ import annotations
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api_collect import Collector
from youtube_api import Client, api_key


def ids_from_payload(payload: str) -> list[str]:
    values = json.loads(payload)
    if not isinstance(values, list):
        raise ValueError("expected video ID array")
    return list(dict.fromkeys(v for v in values[:20] if isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_-]{11}", v)))


def collect(payload: str, client: Client) -> int:
    collector = Collector(client)
    for video_id in ids_from_payload(payload):
        collector.add_candidate({"video_id": video_id})
    return collector.publish(event_only=True)


if __name__ == "__main__":
    key = api_key()
    if not key:
        sys.exit("YOUTUBE_API_KEY missing; scheduled recovery stays enabled")
    # Reserve exactly one unit before this call, including on transient failure.
    # Do not retry the network call under the same reservation.
    client = Client(key, budget=1, retries=1, timeout=8)
    print("WebSub additions:", collect(os.environ.get("WEBSUB_VIDEO_IDS", "[]"), client))

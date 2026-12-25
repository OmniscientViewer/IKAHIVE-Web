"""Manage WebSub (PubSubHubbub) leases for the official YouTube channels.

RSS polling stays the ingest path; a lease only shortens the delay before the
next poll. YouTube's hub requires a public HTTPS callback that answers the
verification challenge, which ``app/api/youtube-hub`` does, so this script never
runs inside the archive jobs.

    WEBSUB_CALLBACK_URL=https://ikahive.kr/api/youtube-hub \
    YOUTUBE_HUB_SECRET=... python3 websub.py --subscribe --dry-run
    WEBSUB_CALLBACK_URL=... python3 websub.py --renew
    WEBSUB_CALLBACK_URL=... python3 websub.py --unsubscribe
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

HUB_URL = "https://pubsubhubbub.appspot.com/subscribe"
TOPIC = "https://www.youtube.com/xml/feeds/videos.xml?channel_id={channel_id}"
CHANNELS_PATH = Path(__file__).resolve().parent / "data" / "youtube-channels.json"
LEASE_SECONDS = 432000  # YouTube grants up to five days
DEFAULT_HANDLES = ("@IVEstarship", "@KiiiKiii_official", "@Omniscient_Viewpoint")


def load_channels() -> dict:
    try:
        parsed = json.loads(CHANNELS_PATH.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def channel_ids(handles) -> list[tuple[str, str]]:
    registry = load_channels()
    pairs: list[tuple[str, str]] = []
    for handle in handles:
        channel_id = (registry.get(handle) or {}).get("id")
        if channel_id:
            pairs.append((handle, channel_id))
        else:
            print(f"skip {handle}: no channel id yet (run api_collect.py --uploads first)", file=sys.stderr)
    return pairs


def form_body(mode: str, callback: str, channel_id: str, secret: str, verify_token: str) -> bytes:
    fields = {
        "hub.mode": mode,
        "hub.topic": TOPIC.format(channel_id=channel_id),
        "hub.callback": callback,
        "hub.verify": "async",
        "hub.lease_seconds": str(LEASE_SECONDS),
    }
    if mode != "unsubscribe":
        fields["hub.secret"] = secret
        fields["hub.verify_token"] = verify_token
    return urllib.parse.urlencode(fields).encode("utf-8")


def post(body: bytes, opener=urllib.request.urlopen, timeout: int = 20) -> int:
    request = urllib.request.Request(
        HUB_URL, data=body, method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with opener(request, timeout=timeout) as response:
        return response.status


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--subscribe", action="store_true")
    group.add_argument("--renew", action="store_true")
    group.add_argument("--unsubscribe", action="store_true")
    parser.add_argument("--handle", action="append", default=None, help="channel handle (repeatable)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    callback = os.environ.get("WEBSUB_CALLBACK_URL", "").strip()
    secret = os.environ.get("YOUTUBE_HUB_SECRET", "").strip()
    verify_token = os.environ.get("WEBSUB_VERIFY_TOKEN", "").strip() or "ikahive"
    if not args.dry_run and not callback.startswith("https://"):
        print("WEBSUB_CALLBACK_URL must be a public https URL", file=sys.stderr)
        return 2
    if not args.dry_run and args.unsubscribe is False and not secret:
        print("YOUTUBE_HUB_SECRET is required for a signed subscription", file=sys.stderr)
        return 2

    mode = "subscribe" if args.subscribe or args.renew else "unsubscribe"
    pairs = channel_ids(args.handle or DEFAULT_HANDLES)
    if not pairs:
        print("no channels to manage", file=sys.stderr)
        return 1
    failures = 0
    for handle, channel_id in pairs:
        body = form_body(mode, callback or "https://example.invalid/callback", channel_id, secret, verify_token)
        if args.dry_run:
            print(f"dry-run {mode} {handle} ({channel_id})")
            continue
        try:
            status = post(body)
        except Exception as error:  # noqa: BLE001 - report and continue with the rest
            print(f"{mode} failed {handle}: {error}", file=sys.stderr)
            failures += 1
            continue
        print(f"{mode} {handle} ({channel_id}) -> {status}")
        if status >= 400:
            failures += 1
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

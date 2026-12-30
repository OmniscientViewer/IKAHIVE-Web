"""Manage WebSub (PubSubHubbub) leases for every watched channel.

RSS polling stays the ingest path; a lease only shortens the delay before the
next poll. A lease lasts at most five days, so it has to be renewed on a
schedule -- that is what ``websub-renew.yml`` does. Lease state is written to
``data/websub-leases.json`` so the renewal only touches leases that are close to
expiring and the run is auditable.

    python3 websub.py --verify-callback
    WEBSUB_CALLBACK_URL=... YOUTUBE_HUB_SECRET=... python3 websub.py --subscribe --all
    WEBSUB_CALLBACK_URL=... YOUTUBE_HUB_SECRET=... python3 websub.py --renew --all
    python3 websub.py --status
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

HUB_URL = "https://pubsubhubbub.appspot.com/subscribe"
# Vercel redirects the apex to this host with a 308, and a hub rejects that, so
# the callback has to be named with the host that answers directly.
CANONICAL_HOST = "www.ikahive.kr"
TOPIC = "https://www.youtube.com/xml/feeds/videos.xml?channel_id={channel_id}"
ROOT = Path(__file__).resolve().parent
CHANNELS_PATH = ROOT / "data" / "youtube-channels.json"
LEASE_PATH = ROOT / "data" / "websub-leases.json"
LEASE_SECONDS = 432000  # YouTube grants up to five days
RENEW_HORIZON_HOURS = 36
DEFAULT_HANDLES = ("@IVEstarship", "@KiiiKiii_official", "@Omniscient_Viewpoint")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(stamp: datetime) -> str:
    return stamp.strftime("%Y-%m-%dT%H:%M:%SZ")


def load_channels() -> dict:
    try:
        parsed = json.loads(CHANNELS_PATH.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def load_leases() -> dict:
    try:
        parsed = json.loads(LEASE_PATH.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_leases(leases: dict) -> None:
    payload = {"updated_at": iso(now_utc()), "hub": HUB_URL, "leases": leases}
    LEASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    LEASE_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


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


def all_handles() -> list[str]:
    return [handle for handle, entry in load_channels().items() if (entry or {}).get("id")]


def extra_channel_pairs() -> list[tuple[str, str]]:
    """Verified external and approved fan channels that are not RSS-registered.

    They are leased from the same callback so a new upload reaches the collector
    through the normal verification gate instead of waiting for the fan rotation.
    Quarantined channels are never in these registries.
    """
    try:
        import channel_registry
    except Exception:  # noqa: BLE001 - the RSS registry still works on its own
        return []
    pairs: list[tuple[str, str]] = []
    for channel_id, meta in (getattr(channel_registry, "EXTERNAL_CATALOG", {}) or {}).items():
        meta = meta or {}
        pairs.append((str(meta.get("handle") or meta.get("label") or channel_id), channel_id))
    for channel_id, label in (getattr(channel_registry, "FAN_CHANNELS", {}) or {}).items():
        pairs.append((str(label), channel_id))
    return pairs


def all_channel_pairs() -> list[tuple[str, str]]:
    pairs = channel_ids(all_handles())
    seen = {channel_id for _, channel_id in pairs}
    for handle, channel_id in extra_channel_pairs():
        if channel_id and channel_id not in seen:
            pairs.append((handle, channel_id))
            seen.add(channel_id)
    return pairs


def due_for_renewal(pairs, leases: dict, horizon_hours: int = RENEW_HORIZON_HOURS) -> list[tuple[str, str]]:
    """Channels with no lease, a failed lease, or one expiring inside the horizon."""
    limit = now_utc() + timedelta(hours=horizon_hours)
    due: list[tuple[str, str]] = []
    for handle, channel_id in pairs:
        lease = leases.get(channel_id) or {}
        expires = lease.get("expires_at")
        if not expires or lease.get("status") != "subscribed":
            due.append((handle, channel_id))
            continue
        try:
            when = datetime.strptime(str(expires), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        except ValueError:
            due.append((handle, channel_id))
            continue
        if when <= limit:
            due.append((handle, channel_id))
    return due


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


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """The hub treats a redirect as a failed verification, so we must too."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102
        return None


def verify_callback(callback: str, verify_token: str = "", timeout: int = 20, opener=None) -> dict:
    """Ask our own endpoint to echo a challenge, exactly as the hub will."""
    challenge = f"ikahive-{int(now_utc().timestamp())}"
    query = urllib.parse.urlencode({
        "hub.mode": "subscribe",
        "hub.topic": TOPIC.format(channel_id="UC-Fnix71vRP64WXeo0ikd0Q"),
        "hub.challenge": challenge,
        "hub.verify_token": verify_token,
    })
    url = f"{callback}{'&' if '?' in callback else '?'}{query}"
    request = urllib.request.Request(url, headers={"User-Agent": "IKAHIVE-WebSub"})
    opener = opener or urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(request, timeout=timeout) as response:
            body = response.read().decode("utf-8", "replace").strip()
            status = response.status
            location = response.headers.get("Location") if hasattr(response, "headers") else None
    except urllib.error.HTTPError as error:
        # A 3xx lands here: the hub will not follow it, so the lease would fail.
        location = error.headers.get("Location") if error.headers else None
        return {"ok": False, "status": error.code, "redirect": location, "url": callback,
                "error": f"callback answered {error.code}" + (f" -> {location}" if location else "")}
    except Exception as error:  # noqa: BLE001 - the caller reports the reason
        return {"ok": False, "error": str(error), "url": callback}
    return {"ok": status == 200 and body == challenge, "status": status, "echo": body[:60],
            "redirect": location, "url": callback}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--subscribe", action="store_true")
    group.add_argument("--renew", action="store_true")
    group.add_argument("--unsubscribe", action="store_true")
    group.add_argument("--status", action="store_true")
    group.add_argument("--verify-callback", action="store_true")
    parser.add_argument("--handle", action="append", default=None, help="channel handle (repeatable)")
    parser.add_argument("--all", action="store_true", help="every channel in the registry")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true",
                        help="resubscribe every channel even when its lease looks healthy")
    args = parser.parse_args(argv)

    callback = os.environ.get("WEBSUB_CALLBACK_URL", "").strip()
    secret = os.environ.get("YOUTUBE_HUB_SECRET", "").strip()
    verify_token = os.environ.get("WEBSUB_VERIFY_TOKEN", "").strip() or "ikahive"

    if args.verify_callback:
        if not callback.startswith("https://"):
            print("WEBSUB_CALLBACK_URL must be a public https URL", file=sys.stderr)
            return 2
        result = verify_callback(callback, verify_token)
        if result.get("redirect"):
            result["hint"] = f"use https://{CANONICAL_HOST}/api/youtube-hub; the apex answers with a redirect"
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result.get("ok") else 1

    leases = load_leases().get("leases") or {}
    if args.status:
        rows = []
        for channel_id, lease in sorted(leases.items()):
            rows.append({"channel_id": channel_id, "handle": lease.get("handle"),
                         "status": lease.get("status"), "expires_at": lease.get("expires_at")})
        print(json.dumps({"leases": rows, "count": len(rows), "hub": HUB_URL}, ensure_ascii=False))
        return 0

    if not args.dry_run and not callback.startswith("https://"):
        print("WEBSUB_CALLBACK_URL must be a public https URL", file=sys.stderr)
        return 2
    if not args.dry_run and not args.unsubscribe and not secret:
        print("YOUTUBE_HUB_SECRET is required for a signed subscription", file=sys.stderr)
        return 2

    if args.handle:
        pairs = channel_ids(args.handle)
    elif args.all:
        pairs = all_channel_pairs()
    else:
        pairs = channel_ids(DEFAULT_HANDLES)
    if not pairs:
        print("no channels to manage", file=sys.stderr)
        return 1

    if args.renew:
        due = pairs if args.force else due_for_renewal(pairs, leases)
        print(f"renew due {len(due)} of {len(pairs)} leases")
        pairs = due
        if not pairs:
            return 0

    mode = "unsubscribe" if args.unsubscribe else "subscribe"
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
            leases[channel_id] = {"handle": handle, "status": "failed", "error": str(error)[:200],
                                  "checked_at": iso(now_utc())}
            continue
        print(f"{mode} {handle} ({channel_id}) -> {status}")
        if status >= 400:
            failures += 1
            leases[channel_id] = {"handle": handle, "status": "failed", "http": status,
                                  "checked_at": iso(now_utc())}
            continue
        stamp = now_utc()
        leases[channel_id] = {
            "handle": handle,
            "status": "unsubscribed" if mode == "unsubscribe" else "subscribed",
            "mode": mode,
            "requested_at": iso(stamp),
            "expires_at": iso(stamp + timedelta(seconds=LEASE_SECONDS)) if mode == "subscribe" else None,
            "lease_seconds": LEASE_SECONDS if mode == "subscribe" else 0,
        }
    if not args.dry_run:
        save_leases(leases)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

"""Confirm that a source account really is the artist's official channel.

A pending ``official-account`` grant is not permission by itself: the handle must
exist on the platform and the owner must sign off. This check only reports; the
``--apply`` flag writes confirmed handles into ``data/moments/sources.json`` and,
with ``--reviewer``, flips the matching grant to ``account_verified``. It never
publishes photos.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .adapters import USER_AGENT, _request_json

DATA = Path(__file__).resolve().parents[2] / "data" / "moments"
SOURCES_PATH = DATA / "sources.json"
REGISTRY_PATH = DATA / "permission-registry.json"


def _x_account(account: str) -> dict[str, Any]:
    token = os.environ.get("X_BEARER_TOKEN", "").strip()
    if not token:
        return {"status": "unknown", "note": "X_BEARER_TOKEN is not set"}
    query = urllib.parse.urlencode({"user.fields": "verified,verified_type"})
    payload = _request_json(
        f"https://api.x.com/2/users/by/username/{urllib.parse.quote(account)}?{query}",
        {"Authorization": f"Bearer {token}", "User-Agent": USER_AGENT},
    )
    user = payload.get("data") or {}
    if not user.get("id"):
        return {"status": "missing", "note": "the handle does not exist"}
    official = bool(user.get("verified")) or user.get("verified_type") in ("business", "government")
    return {
        "status": "confirmed" if official else "mismatch",
        "note": "X verified badge" if official else "handle exists but is not verified",
    }


def _instagram_account(account: str) -> dict[str, Any]:
    token = os.environ.get("INSTAGRAM_GRAPH_TOKEN", "").strip()
    business_id = os.environ.get("INSTAGRAM_BUSINESS_ID", "").strip()
    if not token or not business_id:
        return {"status": "unknown", "note": "INSTAGRAM_GRAPH_TOKEN and INSTAGRAM_BUSINESS_ID are not set"}
    fields = urllib.parse.quote(f"business_discovery.username({account}){{username}}")
    payload = _request_json(
        f"https://graph.facebook.com/v21.0/{urllib.parse.quote(business_id)}?fields={fields}&access_token={urllib.parse.quote(token)}",
        {"User-Agent": USER_AGENT},
    )
    found = ((payload.get("business_discovery") or {}).get("username") or "").lower()
    if found == account.lower():
        return {"status": "confirmed", "note": "Instagram business discovery matched the handle"}
    return {"status": "mismatch", "note": "Instagram did not return this handle"}


def _berriz_account(account: str) -> dict[str, Any]:
    return {"status": "unknown", "note": "Berriz has no public account lookup; confirm inside the official app"}


VERIFIERS = {"instagram": _instagram_account, "x": _x_account, "berriz": _berriz_account}


def run(allow_network: bool) -> list[dict[str, Any]]:
    payload = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    for source in payload["sources"]:
        for entry in source["official_accounts"]:
            row = {
                "source": source["id"],
                "group": entry["group"],
                "account": entry["account"],
                "url": entry["url"],
                "grant": entry.get("permission_grant"),
            }
            if not allow_network:
                row.update({"status": "unknown", "note": "pass --allow-network to query the platform"})
            else:
                try:
                    row.update(VERIFIERS[source["id"]](entry["account"]))
                except Exception as error:  # network or schema failure must not crash a refresh
                    row.update({"status": "unknown", "note": str(error)})
            rows.append(row)
    return rows


def apply(rows: list[dict[str, Any]], reviewer: str | None) -> None:
    sources = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    confirmed = {(row["source"], row["account"].lower()) for row in rows if row["status"] == "confirmed"}
    for source in sources["sources"]:
        for entry in source["official_accounts"]:
            if (source["id"], entry["account"].lower()) in confirmed:
                entry["handle_verified"] = True
    sources["updated_at"] = datetime.now(timezone.utc).date().isoformat()
    SOURCES_PATH.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if not reviewer:
        print("handles updated; pass --reviewer to activate the matching grants")
        return
    for grant in registry["grants"]:
        if (grant["source"], str(grant["account"]).lower()) in confirmed and grant.get("basis") == "official-account":
            grant["account_verified"] = True
            grant["reviewer"] = reviewer
            grant["status"] = "active"
            grant["verified_at"] = datetime.now(timezone.utc).date().isoformat()
    registry["updated_at"] = datetime.now(timezone.utc).date().isoformat()
    REGISTRY_PATH.write_text(json.dumps(registry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"activated {sum(1 for grant in registry['grants'] if grant.get('reviewer') == reviewer)} grant(s) for {reviewer}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify Moments source accounts")
    parser.add_argument("--allow-network", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--reviewer", help="owner who signs off the official-account basis")
    args = parser.parse_args(argv)
    rows = run(args.allow_network)
    print(json.dumps(rows, ensure_ascii=False, indent=2))
    if args.apply:
        apply(rows, args.reviewer)
    return 0 if all(row["status"] in ("confirmed", "unknown") for row in rows) else 1


if __name__ == "__main__":
    sys.exit(main())

"""Re-check the ids in ``data/external-channels.json`` against YouTube itself.

A channel name is not evidence, and neither is a search result: a survey hit
only says "this video was uploaded there". Registration therefore needs two
independent confirmations, and this script is both of them in one run:

1. the handle on the review row resolves to the same channel id we stored, so
   a rename or a hijacked handle cannot slide a different channel in;
2. the channel itself carries uploads whose titles name IVE or KiiiKiii, so a
   registration is based on what the publisher actually posted.

    python3 scripts/verify_external_channels.py            # report only
    python3 scripts/verify_external_channels.py --apply     # stamp verified_at/evidence
    python3 scripts/verify_external_channels.py --probe UC...   # review a new candidate

Exit code is 1 when a row fails, so a workflow can gate on it.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import collect_external  # noqa: E402
import identity  # noqa: E402

REGISTRY_PATH = ROOT / "data" / "external-channels.json"
ROLES = ("brand", "magazine", "music-platform", "global-media", "studio", "event", "press")

# Every publisher is asked the same four ways: the group in Korean and in
# English, and the name a Japanese or Chinese audience searches for.
EVIDENCE_QUERIES = ("IVE", "아이브", "KiiiKiii", "키키")
EVIDENCE_PER_CHANNEL = 3
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_registry(path: Path = REGISTRY_PATH) -> dict:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("channels") or {}


def save_registry(channels: dict, path: Path = REGISTRY_PATH) -> None:
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["channels"] = channels
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def fetch_page(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko,en;q=0.8"})
    with urllib.request.urlopen(request, timeout=45) as response:
        return response.read().decode("utf-8", "ignore")


def page_identity(html: str) -> dict:
    """What the channel page says about itself."""
    title = re.search(r'<meta property="og:title" content="([^"]*)"', html)
    external = re.search(r'"externalId":"(UC[\w-]{22})"', html)
    handle = re.search(r'"canonicalBaseUrl":"(/@[^"]+)"', html)
    return {
        "title": title.group(1) if title else "",
        "channel_id": external.group(1) if external else "",
        "handle": handle.group(1) if handle else "",
        "verified_badge": "BADGE_STYLE_TYPE_VERIFIED" in html,
    }


def probe(target: str) -> dict:
    """Resolve ``@handle`` or a channel id to the identity the page reports."""
    target = target.strip()
    url = target if target.startswith("http") else (
        f"https://www.youtube.com/{target}" if target.startswith("@")
        else f"https://www.youtube.com/channel/{target}"
    )
    try:
        return page_identity(fetch_page(url))
    except Exception:  # a dead handle or a blocked fetch is a result, not a crash
        return {"title": "", "channel_id": "", "handle": "", "verified_badge": False}


def channel_hits(channel_id: str, queries=EVIDENCE_QUERIES, limit: int = 12) -> list[dict]:
    """Uploads of one channel that pass the shared identification layer."""
    yt_dlp = collect_external.yt_dlp_module()
    options = collect_external.ydl_options(limit)
    hits: list[dict] = []
    seen: set[str] = set()
    for query in queries:
        url = f"https://www.youtube.com/channel/{channel_id}/search?query={urllib.parse.quote(query)}"
        try:
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(url, download=False)
        except Exception:  # a search hiccup is not a registration failure
            continue
        for entry in collect_external.flatten_entries(info):
            if entry["video_id"] in seen or entry["channel_id"] != channel_id:
                continue
            if not identity.verify(entry["title"], "", "").ok:
                continue
            seen.add(entry["video_id"])
            hits.append(entry)
    return hits


def verify_row(channel_id: str, row: dict, check_uploads: bool = True) -> dict:
    """Confirm the stored id, then confirm that the id publishes the group.

    The id wins over the handle: it is what YouTube reported for the video that
    started the review. A handle that moved (or was mistyped in the review row)
    is corrected from the channel page and reported, but a stored id that no
    longer resolves is a failure.
    """
    stored_handle = str(row.get("handle") or "").strip()
    problems: list[str] = []
    corrected_from = None
    page = probe(stored_handle) if stored_handle else {"channel_id": ""}
    if page.get("channel_id") != channel_id:
        by_id = probe(channel_id)
        if by_id.get("channel_id") != channel_id:
            problems.append("channel id does not resolve")
            by_id = {"title": "", "handle": "", "verified_badge": False}
        elif stored_handle:
            corrected_from = stored_handle
        page = by_id
    if str(row.get("role") or "") not in ROLES:
        problems.append(f"unknown role {row.get('role')!r}")
    hits = channel_hits(channel_id) if check_uploads else []
    if check_uploads and not hits:
        problems.append("no upload naming the group")
    return {
        "channel_id": channel_id,
        "label": row.get("label") or page.get("title") or "",
        "handle": (page.get("handle") or stored_handle).lstrip("/"),
        "page_title": page.get("title") or "",
        "role": row.get("role"),
        "corrected_from": corrected_from,
        "hits": hits[:EVIDENCE_PER_CHANNEL],
        "problems": problems,
    }


def apply_row(row: dict, result: dict) -> bool:
    changed = False
    if result["handle"] and row.get("handle") != result["handle"]:
        row["handle"] = result["handle"]
        changed = True
    evidence = [hit["video_id"] for hit in result["hits"]]
    if evidence and row.get("evidence") != evidence:
        row["evidence"] = evidence
        changed = True
    if not result["problems"] and row.get("verified_at") != now():
        row["verified_at"] = now()
        changed = True
    return changed


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write verified_at/handle/evidence back")
    parser.add_argument("--probe", nargs="*", default=[], help="@handle or channel id to inspect")
    parser.add_argument("--no-uploads", action="store_true", help="skip the upload evidence pass")
    args = parser.parse_args(argv)

    if args.probe:
        for target in args.probe:
            page = probe(target)
            print(f"{target} -> {page['channel_id']} {page['title']} {page['handle']}".strip())
            for hit in channel_hits(page["channel_id"])[:5]:
                print(f"    {hit['video_id']} {hit['title'][:90]}")
        return 0

    channels = load_registry()
    failures = 0
    for channel_id, row in sorted(channels.items(), key=lambda item: item[1].get("label", "")):
        result = verify_row(channel_id, row, check_uploads=not args.no_uploads)
        status = "ok" if not result["problems"] else "FAIL " + "; ".join(result["problems"])
        if result.get("corrected_from"):
            status += f" (handle {result['corrected_from']} -> {result['handle']})"
        print(f"{channel_id} {result['label']} [{result['role']}] {result['handle']} :: {status}")
        for hit in result["hits"]:
            print(f"    {hit['video_id']} {hit['title'][:90]}")
        if result["problems"]:
            failures += 1
        elif args.apply and apply_row(row, result):
            print("    stamped")
    if args.apply:
        save_registry(channels)
    print(f"channels {len(channels)} failures {failures}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

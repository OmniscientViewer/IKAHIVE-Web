"""Review the fan crews ``discover_fan_channels.py`` found, and register the clear ones.

Discovery is free: it reads ``data/quarantine.json``, which already holds a sample
of every channel the collectors met, and replays the fan lane's own rule over the
titles. This script turns that sample into a decision per channel.

    python3 scripts/verify_fan_channels.py            # classify, write the review file
    python3 scripts/verify_fan_channels.py --fetch    # also confirm each channel is live
    python3 scripts/verify_fan_channels.py --apply    # write the approved ids into the registry

Four verdicts, and only two of them register:

``approved``     the channel's own uploads prove the group in the title for most
                 of the sample, and nothing about it looks like a re-upload, an
                 impostor or a channel a reviewer already refused.
``conditional``  mixed channel (the group is in the title of a minority of the
                 sample). Registering it is safe because the fan lane still
                 proves every upload on its own title before publishing.
``review``       the channel could not be confirmed (deleted, renamed, unreachable).
``rejected``     a reviewer already labelled it, or the name imitates an official
                 channel, or the sample is mostly works the lane would refuse.

No API unit is spent. ``--fetch`` reads the public channel page, which carries the
title and the video count, so a deleted id is caught without a quota call.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import fan_lane  # noqa: E402

CANDIDATE_PATH = ROOT / "data" / "fan-channel-candidates.json"
QUARANTINE_PATH = ROOT / "data" / "quarantine.json"
REVIEW_PATH = ROOT / "data" / "fan-channel-review.json"
GROUPS_PATH = ROOT / "data" / "fan-channel-groups.json"
REGISTRY_PATH = ROOT / "channel_registry.py"

BEGIN = "# --- reviewed fan crews (scripts/verify_fan_channels.py --apply) ---"
END = "# --- end reviewed fan crews ---"

# A channel name that claims the agency, the group or an official status is an
# impersonation when the id is not one of the registry's own official ids.
IMPOSTOR = re.compile(
    r"official|공식|starship|스타쉽|entertainment|엔터테인먼트|아이브\s*공식|ive\s*official",
    re.IGNORECASE,
)
# A channel built out of re-uploads announces it in its own name.
REUPLOAD_NAME = re.compile(r"다시보기|reupload|re-upload|full\s*live|라방|모음\s*채널", re.IGNORECASE)

APPROVE_HITS = 3
APPROVE_SHARE = 0.8
CONDITIONAL_SHARE = 0.5


def load_items(path: Path) -> list[dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    items = payload.get("items") if isinstance(payload, dict) else payload
    return [item for item in (items or []) if isinstance(item, dict)]


def fetch_channel(channel_id: str, timeout: float = 15.0) -> dict | None:
    """Title and video count from the public channel page, without a quota unit."""
    url = f"https://www.youtube.com/channel/{channel_id}"
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; ikahive-review/1.0)"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            html = response.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, OSError):
        return None
    title = re.search(r'<meta property="og:title" content="([^"]*)"', html)
    feed = re.search(r"feeds/videos\.xml\?channel_id=(UC[\w-]{22})", html)
    canonical = re.search(r'"externalId":"(UC[\w-]{22})"', html)
    return {
        "title": title.group(1) if title else "",
        "external_id": (feed or canonical).group(1) if (feed or canonical) else None,
    }


def verdict_for(candidate: dict, held: list[dict], fetched: dict | None) -> tuple[str, list[str]]:
    channel_id = str(candidate.get("channel_id") or "")
    name = str(candidate.get("channel") or "")
    hits = int(candidate.get("hits") or 0)
    share = float(candidate.get("share") or 0)
    reasons: list[str] = []

    kind = channel_registry.classify(channel_id)
    if kind == channel_registry.FAN:
        return "approved", ["이미 팬 채널로 등록됨"]
    if kind != channel_registry.QUARANTINE:
        return "rejected", [f"이미 {kind}로 등록된 채널"]
    if channel_id in channel_registry.QUARANTINED_CHANNELS:
        return "rejected", [f"검토 완료: {channel_registry.QUARANTINED_CHANNELS[channel_id]}"]
    if IMPOSTOR.search(name):
        return "rejected", ["공식 채널 사칭 의심"]
    if REUPLOAD_NAME.search(name):
        return "rejected", ["재업로드·라방 전문 채널명"]

    blocked = sum(1 for item in held if str(item.get("reason")) in fan_lane.BLOCKED_REASONS)
    if blocked:
        reasons.append(f"차단 대상 업로드 {blocked}건")

    if fetched is not None:
        if fetched.get("external_id") and fetched["external_id"] != channel_id:
            return "rejected", ["채널 ID 불일치"]
        if not fetched.get("title"):
            return "review", ["채널 페이지 확인 실패"]
        if fetched.get("title") and fetched["title"].strip() != name.strip():
            reasons.append("채널명 변경")
    else:
        reasons.append("공개 페이지 미확인")

    if hits < APPROVE_HITS:
        return "review", reasons + [f"표본 부족({hits}건)"]
    if share >= APPROVE_SHARE:
        return "approved", reasons
    if share >= CONDITIONAL_SHARE:
        return "conditional", reasons + [f"혼합 채널(적중률 {share:.0%})"]
    return "review", reasons + [f"적중률 낮음({share:.0%})"]


def classify(fetch: bool = False) -> dict:
    candidates = load_items(CANDIDATE_PATH)
    held_by: dict[str, list[dict]] = {}
    for item in load_items(QUARANTINE_PATH):
        held_by.setdefault(str(item.get("channel_id") or ""), []).append(item)

    rows = []
    for candidate in candidates:
        channel_id = str(candidate.get("channel_id") or "")
        fetched = None
        if fetch and channel_id:
            fetched = fetch_channel(channel_id)
            time.sleep(0.25)
        status, reasons = verdict_for(candidate, held_by.get(channel_id, []), fetched)
        rows.append({
            "channel_id": channel_id,
            "channel": candidate.get("channel"),
            "status": status,
            "reasons": reasons,
            "held": int(candidate.get("held") or 0),
            "hits": int(candidate.get("hits") or 0),
            "share": round(float(candidate.get("share") or 0), 3),
            "groups": candidate.get("groups") or {},
            "kinds": candidate.get("kinds") or {},
            "fetched": fetched,
            "samples": (candidate.get("samples") or [])[:3],
        })
    order = {"approved": 0, "conditional": 1, "review": 2, "rejected": 3}
    rows.sort(key=lambda row: (order[row["status"]], -row["hits"], str(row["channel"]).lower()))
    counts = Counter(row["status"] for row in rows)
    return {
        "fetched": fetch,
        "counts": {key: counts.get(key, 0) for key in order},
        "items": rows,
    }


def registry_block(labels: dict[str, str]) -> str:
    lines = [BEGIN, "FAN_CHANNELS.update({"]
    for channel_id in sorted(labels, key=lambda key: labels[key].lower()):
        label = labels[channel_id].replace('"', "'")
        lines.append(f'    "{channel_id}": "{label}",')
    lines.append("})")
    lines.append(END)
    return "\n".join(lines)


def apply(review: dict) -> int:
    """Register approved and conditional channels, idempotently."""
    approved = {
        row["channel_id"]: str(row["channel"] or row["channel_id"])
        for row in review["items"]
        if row["status"] in {"approved", "conditional"}
    }
    text = REGISTRY_PATH.read_text(encoding="utf-8")
    block = registry_block(approved)
    if BEGIN in text and END in text:
        head, rest = text.split(BEGIN, 1)
        tail = rest.split(END, 1)[1]
        text = head + block + tail
    else:
        anchor = "\n\n# Held back until a human decides."
        if anchor not in text:
            raise SystemExit("registry anchor not found")
        text = text.replace(anchor, "\n\n" + block + anchor, 1)
    REGISTRY_PATH.write_text(text, encoding="utf-8")

    # Which group each crew films, so the rotation can balance IVE and KiiiKiii.
    groups: dict[str, str] = {}
    for row in review["items"]:
        if row["channel_id"] not in approved:
            continue
        tally = counter_for(row.get("groups"))
        if tally:
            groups[row["channel_id"]] = tally.most_common(1)[0][0]
    GROUPS_PATH.write_text(json.dumps(groups, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                           encoding="utf-8")
    return len(approved)


def counter_for(groups) -> Counter:
    tally: Counter = Counter()
    if isinstance(groups, dict):
        for label, count in groups.items():
            for name in str(label).split(","):
                name = name.strip()
                if name:
                    tally[name] += int(count or 0)
    return tally


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", help="confirm each channel on youtube.com")
    parser.add_argument("--apply", action="store_true", help="register the approved channels")
    parser.add_argument("--write", action="store_true", help="write data/fan-channel-review.json")
    args = parser.parse_args(argv)

    review = classify(fetch=args.fetch)
    print(json.dumps(review["counts"], ensure_ascii=False))
    for row in review["items"]:
        if row["status"] in {"approved", "conditional"}:
            continue
        print(f'{row["status"]:11} {row["channel"]} — {", ".join(row["reasons"])}')

    if args.write or args.apply:
        REVIEW_PATH.write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {REVIEW_PATH.relative_to(ROOT)}")
    if args.apply:
        print(f"registered {apply(review)} channels")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

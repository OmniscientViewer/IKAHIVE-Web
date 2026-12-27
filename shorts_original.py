"""Link a Short to the full video it came from, and only when the link is provable.

Two signals are accepted, strongest first:

1. the Short's own description links a watch page that already exists in the
   archive and is not itself a Short;
2. the Short carries the same normalised title as a full video on the same
   channel, and that video is long enough to be the original.

Nothing is guessed. A Short without a provable original stays unlinked, and the
site then shows no original row at all.

    python3 shorts_original.py --apply     # rewrite data/shorts-originals.json
    python3 shorts_original.py --status    # how many Shorts have a link
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
LINKS_PATH = ROOT / "data" / "shorts-originals.json"

SHORTS_MARK = re.compile(r"#shorts?\b|\[shorts?\]|\(shorts?\)|#쇼츠", re.IGNORECASE)
VIDEO_LINK = re.compile(r"(?:watch\?v=|youtu\.be/|/shorts/|/embed/)([A-Za-z0-9_-]{11})")
# A title has to say something before it can prove a match.
MIN_TITLE_LENGTH = 8
# Below this the candidate is another clip, not the original.
MIN_ORIGINAL_SECONDS = 60


def normalize_title(title: str | None) -> str:
    # Leading bracket tags are qualifiers ("[4K]", "[MV]"), not the title.
    text = re.sub(r"^\s*(?:\[[^\]]*\]|【[^】]*】)\s*", "", title or "")
    text = SHORTS_MARK.sub(" ", text).lower()
    text = re.sub(r"[^0-9a-z가-힣]+", " ", text)
    return " ".join(text.split())


def channel_key(row: dict) -> str:
    return str(row.get("channel") or "").strip().lower()


def is_short(row: dict) -> bool:
    return bool(row.get("shorts"))


def description_target(row: dict, index: dict[str, dict]) -> dict | None:
    for candidate in VIDEO_LINK.findall(str(row.get("description") or "")):
        other = index.get(candidate)
        if not other or other["video_id"] == row["video_id"] or is_short(other):
            continue
        return other
    return None


def title_target(row: dict, by_title: dict[tuple[str, str], list[dict]]) -> dict | None:
    key = (channel_key(row), normalize_title(row.get("title")))
    if len(key[1]) < MIN_TITLE_LENGTH:
        return None
    for other in by_title.get(key, []):
        if other["video_id"] == row["video_id"]:
            continue
        if int(other.get("duration") or 0) < MIN_ORIGINAL_SECONDS:
            continue
        return other
    return None


def build_links(rows: list[dict], verified_at: str | None = None) -> dict[str, dict]:
    stamp = verified_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    index = {row["video_id"]: row for row in rows if row.get("video_id")}
    by_title: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for row in rows:
        if not row.get("video_id") or is_short(row):
            continue
        by_title[(channel_key(row), normalize_title(row.get("title")))].append(row)

    links: dict[str, dict] = {}
    for row in rows:
        if not row.get("video_id") or not is_short(row):
            continue
        target = description_target(row, index)
        source = "description"
        if target is None:
            target = title_target(row, by_title)
            source = "title"
        if target is None:
            continue
        links[row["video_id"]] = {
            "video_id": target["video_id"],
            "title": target.get("title") or "",
            "source": source,
            "verified_at": stamp,
        }
    return links


def build_payload(rows: list[dict], links: dict[str, dict]) -> dict:
    return {
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "shorts": sum(1 for row in rows if is_short(row)),
        "linked": len(links),
        "links": dict(sorted(links.items())),
    }


def comparable(links: dict[str, dict]) -> dict[str, tuple[str, str]]:
    """The part of a link that must survive a refresh; the stamps move."""
    return {key: (str(item.get("video_id")), str(item.get("source"))) for key, item in (links or {}).items()}


def drift(rows: list[dict], stored: dict, fresh: dict) -> list[str]:
    """Every way the committed map can be wrong, newest first."""
    problems: list[str] = []
    index = {row["video_id"]: row for row in rows if row.get("video_id")}
    if comparable(stored.get("links")) != comparable(fresh.get("links")):
        old, new = comparable(stored.get("links")), comparable(fresh.get("links"))
        for key in sorted(set(old) | set(new)):
            if old.get(key) != new.get(key):
                problems.append(f"link {key}: stored {old.get(key)} != rebuilt {new.get(key)}")
    for key, item in (stored.get("links") or {}).items():
        if key not in index:
            problems.append(f"link {key}: the short is no longer in the archive")
            continue
        target = index.get(str(item.get("video_id")))
        if target is None:
            problems.append(f"link {key}: target {item.get('video_id')} is not in the archive")
        elif is_short(target):
            problems.append(f"link {key}: target {item.get('video_id')} is itself a short")
    return problems


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="rewrite the link file")
    parser.add_argument("--status", action="store_true", help="print the current counts")
    parser.add_argument("--check", action="store_true", help="fail if the link file is stale or points at nothing")
    parser.add_argument("--contents", type=Path, default=CONTENTS_PATH)
    parser.add_argument("--out", type=Path, default=LINKS_PATH)
    args = parser.parse_args(argv)

    if args.check:
        rows = json.loads(args.contents.read_text(encoding="utf-8"))
        stored = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else {}
        problems = drift(rows, stored, build_payload(rows, build_links(rows)))
        for line in problems[:20]:
            print(line, file=sys.stderr)
        print(json.dumps({"shorts": sum(1 for row in rows if is_short(row)),
                          "linked": len(stored.get("links") or {}),
                          "problems": len(problems)}, ensure_ascii=False))
        return 1 if problems else 0

    rows = json.loads(args.contents.read_text(encoding="utf-8"))
    if args.status or not args.apply:
        current = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else {}
        print(json.dumps({
            "shorts": sum(1 for row in rows if is_short(row)),
            "linked": len(current.get("links") or {}),
            "sources": sorted({item.get("source") for item in (current.get("links") or {}).values()}),
        }, ensure_ascii=False))
        return 0

    links = build_links(rows)
    stored = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else {}
    prior_links = stored.get("links") or {}
    # Keep the verification stamp of links that did not change so an unchanged
    # refresh produces an identical file instead of a timestamp-only commit.
    for key, item in links.items():
        prior = prior_links.get(key)
        if (prior and prior.get("video_id") == item["video_id"] and prior.get("source") == item["source"]
                and prior.get("verified_at")):
            item["verified_at"] = prior["verified_at"]
    payload = build_payload(rows, links)
    if comparable(prior_links) == comparable(links):
        payload["updated_at"] = stored.get("updated_at") or payload["updated_at"]
    if payload == stored:
        print(json.dumps({"shorts": payload["shorts"], "linked": payload["linked"], "changed": False}, ensure_ascii=False))
        return 0
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"shorts": payload["shorts"], "linked": payload["linked"], "changed": True}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

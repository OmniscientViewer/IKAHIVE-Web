"""Berriz LIVE rows may only come from the operator's own channel.

Every record in ``videos.json`` is shown as a Berriz LIVE episode, but the table
is fed by several collectors: the operator uploads sweep, the RSS watcher, the
keyword radar and the Data API backfill. The label therefore says nothing about
where a video came from, and a keyword search or a mistyped feed can hand back
another channel's re-upload. The archive then advertises that re-upload as an
operator Berriz LIVE episode, on the PC site and in both Android apps.

The rule enforced here is the channel, not the wording: a Berriz LIVE title is
accepted only with the operator channel id. ``UCrc2h8rVQ8reval5l8bYzcw`` is
authoritative. A record without an id falls back to the operator channel name,
which is how the rows written before the id was stored stay valid.

Only the episode table is judged. ``contents.json`` is a different claim: it
archives what other channels publish about our groups, so KiiiKiiiD's own
subbed cuts of Berriz LIVE (``[SUB] 260706 KiiiKiii Berriz LIVE, ...``) are
legitimate rows there and must stay.

Run ``python3 berriz_source.py`` for the archive-wide sweep, add ``--prune`` to
remove the rows it reports.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OPERATOR_CHANNEL_ID = "UCrc2h8rVQ8reval5l8bYzcw"
OPERATOR_HANDLE = "@omniscient_viewpoint"
OPERATOR_NAMES = frozenset(
    {
        "전지적시청자의시점",
        "omniscient viewpoint",
        "omniscient view point",
        "omniscient_viewpoint",
        "omniscientviewpoint",
    }
)
# ``YYMMDD 제목 || 멤버 Berriz Live`` is the operator's own title grammar.
OPERATOR_TITLE = re.compile(r"^\d{6}\s*.+?\|\|.+$")
BERRIZ_WORD = re.compile(r"berriz|베리즈", re.IGNORECASE)
EPISODE_FILES = ("videos.json",)


def _text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def is_operator_channel(channel_id: object = None, channel: object = None) -> bool:
    """True only for the operator's channel.

    An id, when present, decides on its own: a foreign id is refused even when
    the name in the same record says otherwise, because the name is copied from
    whatever page the collector happened to read.
    """
    normalized_id = _text(channel_id)
    if normalized_id:
        return normalized_id == OPERATOR_CHANNEL_ID
    normalized_name = _text(channel).lower().lstrip("@")
    if not normalized_name:
        return False
    return normalized_name in OPERATOR_NAMES


def is_berriz_title(title: object) -> bool:
    """Does this title claim to be a Berriz LIVE episode?"""
    text = _text(title)
    if not text:
        return False
    return bool(BERRIZ_WORD.search(text) or OPERATOR_TITLE.match(text))


def foreign_berriz_record(record: dict) -> bool:
    """A Berriz LIVE row that does not belong to the operator channel.

    The category is deliberately not consulted: a re-upload that re-files
    itself under Variety is the case this rule exists for.
    """
    if not isinstance(record, dict):
        return False
    if not is_berriz_title(record.get("title")):
        return False
    channel_id = record.get("channel_id") or record.get("channelId")
    channel = record.get("channel") or record.get("channel_name")
    if not _text(channel_id) and not _text(channel):
        # Nothing to judge: a Berriz row only reaches this table through a feed
        # fetched by the operator's channel id, so an unattributed row is left
        # alone rather than silently deleting a real episode.
        return False
    return not is_operator_channel(channel_id, channel)


def drop_foreign_berriz(records: list[dict]) -> tuple[list[dict], int]:
    kept: list[dict] = []
    removed = 0
    for record in records:
        if foreign_berriz_record(record):
            removed += 1
            continue
        kept.append(record)
    return kept, removed


def scan(root: Path = ROOT) -> dict[str, list[dict]]:
    """Every foreign Berriz LIVE episode row, keyed by the file holding it."""
    found: dict[str, list[dict]] = {}
    for name in EPISODE_FILES:
        path = root / name
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        records = payload if isinstance(payload, list) else payload.get("items") or []
        bad = [record for record in records if foreign_berriz_record(record)]
        if bad:
            found[name] = bad
    return found


def prune(root: Path = ROOT) -> dict[str, int]:
    removed: dict[str, int] = {}
    for name in EPISODE_FILES:
        path = root / name
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        records = payload if isinstance(payload, list) else payload.get("items") or []
        kept, count = drop_foreign_berriz(records)
        if not count:
            continue
        path.write_text(json.dumps(kept, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        removed[name] = count
    return removed


def main(argv: list[str]) -> int:
    if "--prune" in argv:
        removed = prune()
        for name, count in removed.items():
            print(f"removed {count} from {name}")
        return 0
    found = scan()
    if not found:
        print("no foreign Berriz LIVE rows")
        return 0
    for name, records in found.items():
        print(f"{name}: {len(records)} foreign Berriz LIVE rows")
        for record in records[:20]:
            print(f"  {record.get('video_id') or record.get('id')} | {record.get('channel')} | "
                  f"{_text(record.get('title'))[:70]}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

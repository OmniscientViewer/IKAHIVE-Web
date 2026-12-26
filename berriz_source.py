"""Berriz and Bubble LIVE reuploads are archived only from the operator's channel.

The show is the operator's own program, so IKAHIVE keeps it only as the operator
published it. Any other channel's version - full episode, subbed cut, an edited
or split version, a clip or a short - is out of scope, in every table and under
every category. A re-upload that re-files itself as Variety, Contents or Shorts
is the case this module exists for, and the category is never consulted.

The tables cannot decide this on their own. ``videos.json`` is fed by four
collectors (uploads sweep, RSS watcher, keyword radar, Data API backfill), and
``contents.json`` mixes operator uploads with other channels' clips, so a title
is not evidence of ownership either. The channel decides: ``UCrc2h8rVQ8reval5l8bYzcw``
is authoritative, with the operator channel name as the fallback for the rows
written before the id was stored. A Berriz title whose source is not established
is refused as well - it must not be archived until the channel is confirmed.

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
# Confirmed external community LIVE reuploads; IDs stay excluded even after pruning.
BLOCKED_COMMUNITY_LIVE_IDS = frozenset({"oDgSSqnkiFY", "Y1Nbpj_eWV8"})
BUBBLE_LIVE_WORD = re.compile(r"(?<![A-Za-z])bubble[\s_-]*(?:live(?![A-Za-z])|라이브)|버블[\s_-]*(?:라이브|live(?![A-Za-z]))", re.IGNORECASE)
DATASET_FILES = ("contents.json", "videos.json", "youtube_lives.json")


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


def _source(record: dict) -> tuple[str, str]:
    channel_id = record.get("channel_id") or record.get("channelId")
    channel = record.get("channel") or record.get("channel_name")
    return _text(channel_id), _text(channel)


def foreign_berriz_record(record: dict) -> bool:
    """A Berriz LIVE row published by a channel other than the operator's.

    The category is deliberately not consulted: a re-upload that re-files
    itself under Variety, Contents or Shorts is the case this rule exists for.
    """
    if not isinstance(record, dict) or not is_berriz_title(record.get("title")):
        return False
    channel_id, channel = _source(record)
    if not channel_id and not channel:
        return False
    return not is_operator_channel(channel_id, channel)


def unverified_berriz_record(record: dict) -> bool:
    """A Berriz LIVE row whose source is not established.

    Neither an id nor a channel name is on the record, so nothing shows that the
    operator published it. It stays out of the archive until the channel is
    confirmed, rather than being trusted because of the table it landed in.
    """
    if not isinstance(record, dict) or not is_berriz_title(record.get("title")):
        return False
    channel_id, channel = _source(record)
    return not channel_id and not channel


def blocked_bubble_live_record(record: dict) -> bool:
    """Block proven external Bubble LIVE reuploads, independent of category."""
    if not isinstance(record, dict):
        return False
    if _text(record.get("video_id") or record.get("id")) in BLOCKED_COMMUNITY_LIVE_IDS:
        return True
    if not BUBBLE_LIVE_WORD.search(_text(record.get("title"))):
        return False
    return not is_operator_channel(*_source(record))


def blocked_berriz_record(record: dict) -> bool:
    """Shared legacy gate: refuse external Berriz and Bubble LIVE reuploads."""
    return foreign_berriz_record(record) or unverified_berriz_record(record) or blocked_bubble_live_record(record)


def drop_blocked_berriz(records: list[dict]) -> tuple[list[dict], int]:
    kept: list[dict] = []
    removed = 0
    for record in records:
        if blocked_berriz_record(record):
            removed += 1
            continue
        kept.append(record)
    return kept, removed


def scan(root: Path = ROOT) -> dict[str, list[dict]]:
    """Every blocked community LIVE row, keyed by the file holding it."""
    found: dict[str, list[dict]] = {}
    for name in DATASET_FILES:
        path = root / name
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        records = payload if isinstance(payload, list) else payload.get("items") or []
        bad = [record for record in records if blocked_berriz_record(record)]
        if bad:
            found[name] = bad
    return found


def prune(root: Path = ROOT) -> dict[str, int]:
    removed: dict[str, int] = {}
    for name in DATASET_FILES:
        path = root / name
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        records = payload if isinstance(payload, list) else payload.get("items") or []
        kept, count = drop_blocked_berriz(records)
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
        print("no foreign or unverified community LIVE rows")
        return 0
    for name, records in found.items():
        print(f"{name}: {len(records)} community LIVE rows that must not be archived")
        for record in records[:20]:
            print(f"  {record.get('video_id') or record.get('id')} | {record.get('channel')} | "
                  f"{_text(record.get('title'))[:70]}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

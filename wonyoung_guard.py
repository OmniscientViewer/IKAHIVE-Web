"""Keep Jang Wonyoung archive rows to IZ*ONE activity from June 2018 onward."""

from __future__ import annotations

import re

WONYOUNG_START = "2018-06-01"
WONYOUNG_NAME = re.compile(
    r"장원영|JANG\s*WON[\s-]*YOUNG|JANGWONYOUNG|(?<![A-Za-z])WONYOUNG(?![A-Za-z])",
    re.IGNORECASE,
)
BROADCAST = re.compile(r"(?<!\d)(1[89]|2[0-6])(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)")


def activity_date(record: dict) -> str:
    title = str(record.get("title") or "")
    match = BROADCAST.search(title)
    if match:
        year, month, day = match.groups()
        return f"20{year}-{month}-{day}"
    raw = str(record.get("date") or record.get("published_at") or "")
    return raw[:10] if len(raw) >= 10 else ""


def mentions_wonyoung(record: dict) -> bool:
    members = record.get("members")
    member_text = ""
    if isinstance(members, list):
        member_text = " ".join(str(item) for item in members)
    blob = "\n".join(
        str(record.get(key) or "")
        for key in ("title", "member", "description", "content", "channel", "category")
    )
    playlists = record.get("playlists") or []
    playlist_text = " ".join(str(item) for item in playlists) if isinstance(playlists, list) else str(playlists or "")
    return bool(WONYOUNG_NAME.search(f"{blob}\n{member_text}\n{playlist_text}"))


def blocked_wonyoung_record(record: dict) -> bool:
    if not mentions_wonyoung(record):
        return False
    date = activity_date(record)
    return bool(date and date < WONYOUNG_START)


def drop_blocked_wonyoung(records: list[dict]) -> tuple[list[dict], int]:
    kept: list[dict] = []
    removed = 0
    for record in records:
        if blocked_wonyoung_record(record):
            removed += 1
            continue
        kept.append(record)
    return kept, removed

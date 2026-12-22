"""Date parsing helpers shared by the YouTube ingestion pipeline."""

from __future__ import annotations

import re
from datetime import datetime, timezone


TITLE_DATE_PATTERNS = (
    re.compile(r"(?<!\d)(\d{4})[.-](\d{2})[.-](\d{2})(?!\d)"),
    re.compile(r"(?<!\d)(\d{2})[.-](\d{2})[.-](\d{2})(?!\d)"),
    re.compile(r"(?<!\d)(\d{6})(?!\d)"),
)


def _valid_iso_date(year: int, month: int, day: int) -> str | None:
    try:
        return datetime(year, month, day).date().isoformat()
    except ValueError:
        return None


def _title_date(title: str) -> str | None:
    for pattern in TITLE_DATE_PATTERNS:
        match = pattern.search(title)
        if not match:
            continue
        parts = match.groups()
        if len(parts) == 1:
            compact = parts[0]
            year, month, day = 2000 + int(compact[:2]), int(compact[2:4]), int(compact[4:6])
        else:
            raw_year = parts[0]
            year = 2000 + int(raw_year) if len(raw_year) == 2 else int(raw_year)
            month, day = int(parts[1]), int(parts[2])
        normalized = _valid_iso_date(year, month, day)
        if normalized:
            return normalized
    return None


def _published_date(value: object) -> str | None:
    if isinstance(value, (int, float)):
        try:
            return datetime.fromtimestamp(value, tz=timezone.utc).date().isoformat()
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(value, str):
        return None
    match = re.match(r"^(\d{4})-?(\d{2})-?(\d{2})", value)
    if not match:
        return None
    return _valid_iso_date(*(int(part) for part in match.groups()))


def normalize_video_date(title: str, published_at: object = None) -> str:
    return _title_date(title) or _published_date(published_at) or "날짜 미상"

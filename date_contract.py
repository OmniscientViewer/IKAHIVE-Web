"""One date rule for the whole pipeline: the archive speaks KST.

``published_at`` keeps the exact upload instant (ISO 8601 with its original
offset). ``date`` is that instant's calendar day in Asia/Seoul, which is the day
a Korean viewer sees and the day every list groups by. Collectors, repairs and
the Android snapshot all read the pair through this module so one video can
never carry two different days.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
import re

_DATE_ONLY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_COMPACT = re.compile(r"^\d{8}$")


def parse_instant(value: object) -> datetime | None:
    """Parse an ISO stamp, a compact ``YYYYMMDD``, or a bare date into an instant.

    A stamp without an offset is read as UTC, matching what the Data API and
    yt-dlp both return.
    """
    raw = str(value or "").strip()
    if not raw:
        return None
    if _COMPACT.match(raw):
        try:
            return datetime.strptime(raw, "%Y%m%d").replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    candidate = raw.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(candidate)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def kst_date(value: object) -> str | None:
    """The Asia/Seoul calendar day for ``value``."""
    instant = parse_instant(value)
    if instant is None:
        raw = str(value or "").strip()
        return raw[:10] if _DATE_ONLY.match(raw[:10]) else None
    return instant.astimezone(KST).date().isoformat()


def iso_instant(value: object) -> str | None:
    """The exact instant in UTC, or a bare date when no clock time is known."""
    raw = str(value or "").strip()
    if _DATE_ONLY.match(raw):
        return raw
    instant = parse_instant(raw)
    if instant is None:
        return None
    return instant.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def today_kst() -> date:
    return datetime.now(timezone.utc).astimezone(KST).date()

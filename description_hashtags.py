"""Hashtags that actually appear in a title or description, in original spelling.

This is the Python twin of ``originalHashtags`` in ``app/description.ts``: same
pattern, same cleaning, same order. The archive stores the result in
``description_hashtags`` so the web and the Android client read one field
instead of each re-parsing the text.
"""

from __future__ import annotations

import re

TAG = re.compile(r"(?<![\w/.:%-])#([^\s#]+)")
TRAILING = re.compile(r"[.,!?)\]}\"'”’]+$")
HAS_BODY = re.compile(r"[\w]", re.UNICODE)
DIGITS = re.compile(r"^\d+$")


def clean_tag(token: str) -> str | None:
    body = TRAILING.sub("", str(token or "").lstrip("#")).strip()
    if not body or DIGITS.match(body):
        return None
    return body if HAS_BODY.search(body) else None


def original_hashtags(title: str | None = None, description: str | None = None) -> list[str]:
    source = f"{title or ''}\n{description or ''}"
    tags: list[str] = []
    seen: set[str] = set()
    for match in TAG.finditer(source):
        body = clean_tag(match.group(1))
        if not body:
            continue
        key = body.lower()
        if key in seen:
            continue
        seen.add(key)
        tags.append(f"#{body}")
    return tags


def apply_description_hashtags(record: dict) -> dict:
    """Attach the field to a record; existing non-empty values are kept."""
    if record.get("description_hashtags"):
        return record
    record["description_hashtags"] = original_hashtags(
        record.get("title"), record.get("description")
    )
    return record

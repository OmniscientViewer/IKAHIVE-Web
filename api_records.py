"""Build archive rows from ``videos.list`` items.

The API item already carries the title, channel, publish time, duration, and
privacy state, so a record can be built without ever fetching a watch page.
Field layout matches the rows written by the RSS and legacy collectors so the
web and Android clients keep reading one shape.
"""

from __future__ import annotations

from datetime import datetime, timezone

from classify_contents import apply_bucket
from date_contract import iso_instant, kst_date
from description_hashtags import original_hashtags
from collect_external import detect_group, passes_filter
from crosscheck import apply_crosscheck
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from unified import hq_thumbnail
from wonyoung_guard import blocked_wonyoung_record
from youtube_api import parse_duration
from youtube_duration import SOURCE, VERIFIED


def published_date(value: str | None) -> str | None:
    """The Asia/Seoul day of a publish stamp (see ``date_contract``)."""
    return kst_date(value)


def build_api_record(item: dict) -> dict | None:
    snippet = item.get("snippet") or {}
    details = item.get("contentDetails") or {}
    status = item.get("status") or {}
    live = item.get("liveStreamingDetails") or {}
    video_id = item.get("id")
    title = str(snippet.get("title") or "").strip()
    description = str(snippet.get("description") or "")
    channel = str(snippet.get("channelTitle") or "").strip()
    if not video_id or not title:
        return None
    if status.get("privacyStatus") not in {None, "public"}:
        return None
    if live.get("scheduledStartTime") and not live.get("actualStartTime"):
        return None  # upcoming premiere: nothing to archive yet
    if not passes_filter(title, description, channel):
        return None
    group = detect_group(title, description, channel)
    if not group:
        return None
    stamp = snippet.get("publishedAt")
    published = published_date(stamp)
    if not published:
        return None
    first_group = group.split(",")[0].strip()
    members = merge_members(
        extract_members(title, first_group),
        extract_members(description, first_group),
    )
    groups: list[str] = []
    for part in group.split(","):
        name = part.strip()
        if name and name not in groups:
            groups.append(name)
    for member in members:
        member_group = MEMBER_GROUP[member]
        if member_group not in groups:
            groups.append(member_group)
    seconds = parse_duration(details.get("duration"))
    if not seconds:
        return None  # still streaming: no length yet, and the archive needs one
    record = {
        "date": published,
        "published_at": iso_instant(stamp) or published,
        "title": title,
        "member": format_members(members),
        "group": ", ".join(groups),
        "category": channel or "Official",
        "channel": channel,
        "video_id": video_id,
        "duration": seconds,
        "thumbnail_url": hq_thumbnail(video_id),
        "description": description,
        "description_hashtags": original_hashtags(title, description),
        "playable": True,
    }
    if seconds:
        record["duration_state"] = VERIFIED
        record["duration_source"] = SOURCE
        record["duration_verified_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    apply_bucket(record)
    apply_crosscheck(record, contents=True)
    if blocked_wonyoung_record(record):
        return None
    return record

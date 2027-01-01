"""Build archive rows from ``videos.list`` items.

The API item already carries the title, channel, publish time, duration, and
privacy state, so a record can be built without ever fetching a watch page.
Field layout matches the rows written by the RSS and legacy collectors so the
web and Android clients keep reading one shape.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone

import channel_registry
import fan_lane
import quarantine
from classify_contents import apply_bucket
from date_contract import iso_instant, kst_date
from description_hashtags import original_hashtags
import identity
from collect_external import detect_group, passes_filter
from crosscheck import apply_crosscheck
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from unified import hq_thumbnail
from berriz_source import blocked_berriz_record, is_berriz_title, is_operator_channel
from wonyoung_guard import blocked_wonyoung_record
from youtube_api import parse_duration
from youtube_duration import SOURCE, VERIFIED

BERRIZ_TITLE = re.compile(r"^(\d{6})\s*.+?\|\|.+$")


def published_date(value: str | None) -> str | None:
    """The Asia/Seoul day of a publish stamp (see ``date_contract``)."""
    return kst_date(value)


# Why an item could not become a record. The queue needs this split: a private
# video or an off-topic title will answer the same way forever, while a premiere
# or a running stream simply has no length yet.
PERMANENT_REJECTIONS = frozenset({"private", "off-topic", "no-date"})
RETRYABLE_REJECTIONS = frozenset({"upcoming", "no-duration", "needs-review"})


def rejection_reason(item: dict) -> str | None:
    """``None`` when a record can be built, else why it cannot."""
    snippet = item.get("snippet") or {}
    details = item.get("contentDetails") or {}
    status = item.get("status") or {}
    live = item.get("liveStreamingDetails") or {}
    video_id = item.get("id")
    title = str(snippet.get("title") or "").strip()
    description = str(snippet.get("description") or "")
    channel = str(snippet.get("channelTitle") or "").strip()
    channel_id = str(snippet.get("channelId") or "").strip()
    if not video_id or not title:
        return "off-topic"
    if fan_lane.is_blocked(video_id):
        return "off-topic"  # a fan live can never come back, whatever decides the rest
    if status.get("privacyStatus") not in {None, "public"}:
        return "private"
    if live.get("scheduledStartTime") and not live.get("actualStartTime"):
        return "upcoming"
    if not passes_filter(title, description, channel, channel_id) or not detect_group(title, description, channel, channel_id):
        # A short member name with no group evidence is not a rejection; it is a
        # question for review (see ``identity.PENDING``).
        return "needs-review" if identity.verify(title, description, channel, channel_id=channel_id).status == identity.PENDING else "off-topic"
    if not published_date(snippet.get("publishedAt")):
        return "no-date"
    if not parse_duration(details.get("duration")):
        return "no-duration"
    return None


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
    if fan_lane.is_blocked(video_id):
        return None  # a fan live is banned forever, never rebuilt
    if "description" not in snippet:
        # videos.list always returns snippet.description. If it is absent the
        # lookup is incomplete, not a genuinely blank description.
        return None
    if status.get("privacyStatus") not in {None, "public"}:
        return None
    if live.get("scheduledStartTime") and not live.get("actualStartTime"):
        return None  # upcoming premiere: nothing to archive yet
    channel_id = str(snippet.get("channelId") or "").strip()
    if is_operator_channel(channel_id) and is_berriz_title(title):
        return None  # operator Berriz belongs in videos.json, not contents.json
    if not channel_registry.is_publishable(channel_id):
        quarantine.hold_video(video_id, channel_registry.quarantine_reason(channel_id),
                              channel_id=channel_id, channel=channel, source="api", title=title)
        return None
    decision = None
    if channel_registry.is_fan(channel_id):
        decision = fan_lane.inspect(title, live, description)
        if not decision.ok:
            quarantine.hold_video(video_id, decision.reason, channel_id=channel_id, channel=channel,
                                  source="api", title=title)
            if decision.reason in fan_lane.BLOCKED_REASONS:
                fan_lane.block(video_id, decision.reason, channel_id=channel_id, channel=channel,
                               title=title)
            return None
    verdict = identity.verify(title, description, channel, channel_id=channel_id)
    if not passes_filter(title, description, channel, channel_id):
        if verdict.status == identity.PENDING:
            identity.note_pending(video_id, title, channel, description=description,
                                  source="api", verdict=verdict)
        return None
    group = verdict.group
    if not group:
        return None
    if channel_registry.title_evidence_required(channel_id) and not identity.subject_evidence(
        title, description, group.split(",")[0].strip()
    ):
        # A distributor's line-up description is not evidence about this clip.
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
        "category": channel_registry.label_of(channel_id, channel) or channel,
        "channel": channel,
        "video_id": video_id,
        "channel_id": channel_id,
        "source_kind": channel_registry.classify(channel_id),
        "duration": seconds,
        "thumbnail_url": hq_thumbnail(video_id),
        "description": description,
        "description_state": "verified",
        "description_source": "youtube-data-api",
        "description_hashtags": original_hashtags(title, description),
        "playable": True,
    }
    if seconds:
        record["duration_state"] = VERIFIED
        record["duration_source"] = SOURCE
        record["duration_verified_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if decision and decision.kind:
        record["fan_kind"] = decision.kind
    apply_bucket(record)
    apply_crosscheck(record, contents=True)
    if blocked_wonyoung_record(record) or blocked_berriz_record(record):
        return None
    return record


def _berriz_date(title: str, fallback: str) -> str:
    match = re.match(r"^(\d{6})\s", title)
    if match:
        try:
            return datetime.strptime(match.group(1), "%y%m%d").date().isoformat()
        except ValueError:
            pass
    return fallback


def build_berriz_record(item: dict) -> dict | None:
    """Build a videos.json row for the operator's Berriz LIVE channel.

    The operator is a verified source, but its uploads are episodes, not
    general contents. Keeping this branch separate is what makes the Data API
    fallback (when the RSS feed answers 503) land in the same table as the RSS
    collector instead of re-filing an episode as a variety clip.
    """
    snippet = item.get("snippet") or {}
    details = item.get("contentDetails") or {}
    status = item.get("status") or {}
    live = item.get("liveStreamingDetails") or {}
    video_id = item.get("id")
    title = str(snippet.get("title") or "").strip()
    description = str(snippet.get("description") or "")
    channel = str(snippet.get("channelTitle") or "").strip()
    channel_id = str(snippet.get("channelId") or "").strip()
    if not video_id or not title:
        return None
    if not is_operator_channel(channel_id) or not is_berriz_title(title):
        return None
    if "description" not in snippet:
        return None
    if status.get("privacyStatus") not in {None, "public"}:
        return None
    if live.get("scheduledStartTime") and not live.get("actualStartTime"):
        return None
    stamp = snippet.get("publishedAt")
    published = published_date(stamp)
    if not published:
        return None
    seconds = parse_duration(details.get("duration"))
    if not seconds:
        return None

    members = merge_members(extract_members(title), extract_members(description))
    groups: list[str] = []
    for member in members:
        group = MEMBER_GROUP[member]
        if group not in groups:
            groups.append(group)
    if not groups:
        verdict = identity.verify(title, description, channel, channel_id=channel_id)
        if verdict.group:
            groups.extend(part.strip() for part in verdict.group.split(",") if part.strip())
    if not groups:
        return None
    record = {
        "date": _berriz_date(title, published),
        "title": title,
        "member": format_members(members),
        "group": ", ".join(groups),
        "video_id": video_id,
        "duration": seconds,
        "thumbnail_url": hq_thumbnail(video_id),
        "group_live": False,
        "channel": channel,
        "channel_id": channel_id,
        "source_kind": channel_registry.classify(channel_id),
        "published_at": iso_instant(stamp) or published,
        "description": description,
        "description_state": "verified",
        "description_source": "youtube-data-api",
        "description_hashtags": original_hashtags(title, description),
        "duration_state": VERIFIED,
        "duration_source": SOURCE,
        "duration_verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    if blocked_wonyoung_record(record) or blocked_berriz_record(record):
        return None
    return record

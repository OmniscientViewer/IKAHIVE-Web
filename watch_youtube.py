"""Watch YouTube RSS feeds and prepend only newly published videos.

Channels:
- @IVEstarship
- @KiiiKiii_official, with @KiiiKiii_starship as the live official handle
- @Omniscient_Viewpoint

The RSS check itself stays under about a second. Detail, description,
members, and category are fetched only after a new video_id appears.
Existing archive records are left byte-for-byte in place.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import collector_queries
import channel_registry
import youtube_api
from api_records import build_api_record
from berriz_source import blocked_berriz_record, is_operator_channel
from classify_contents import apply_bucket, is_behind, is_cover, is_variety, program_label
from crosscheck import apply_crosscheck
from date_contract import iso_instant, kst_date
from description_hashtags import original_hashtags
from collect_external import (
    build_record as build_radar_record,
    detect_group,
    extract_entries,
    fetch_player as fetch_radar_player,
    known_fingerprints as radar_fingerprints,
    passes_filter,
    title_fingerprint as radar_title_fingerprint,
)
from fetch_notices import sync_notices
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from shorts_tabs import apply_shorts_flag as apply_radar_shorts_flag
from unified import hq_thumbnail, rebuild_catalog
from wonyoung_guard import blocked_wonyoung_record
from youtube_kr import KR_ACCEPT_LANGUAGE, fetch_korean_channel, fetch_korean_title, korean_player_request

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
SHORTS_IDS_PATH = ROOT / "shorts_ids.json"
RSS_FAILURES_PATH = ROOT / "data" / "rss-failures.json"
# Consecutive feed failures that mean "this runner is throttled", not "one feed broke".
BREAKER_AFTER = 6
SHORTS_TITLE = re.compile(r"#shorts?\b", re.IGNORECASE)

ATOM = "http://www.w3.org/2005/Atom"
YT = "http://www.youtube.com/xml/schemas/2015"
MEDIA = "http://search.yahoo.com/mrss/"
NS = {"atom": ATOM, "yt": YT, "media": MEDIA}

# Music shows, broadcasters and variety channels. Their uploads carry the
# stages and fancams the official channels never post; RSS covers the newest 15
# of each for free, and the daily uploads sweep covers the rest.
BROADCAST_CHANNELS = (
    {"handle": "@SBSenter.official", "channel_id": "UCmjNKt6kITwaZTqvWuaSPLg", "group": None, "kind": "broadcast"},
    {"handle": "@SBSKPOP", "channel_id": "UCS_hnpJLQTvBkqALgapi_4g", "group": None, "kind": "broadcast"},
    {"handle": "@SBSKPOP_ZOOM", "channel_id": "UCM3jwNRfl5-W8VzgT6DsaEQ", "group": None, "kind": "broadcast"},
    {"handle": "@MBCkpop", "channel_id": "UCe52oeb7Xv_KaJsEzcKXJJg", "group": None, "kind": "broadcast"},
    {"handle": "@KBSKpop", "channel_id": "UCeLPm9yH_a_QH8n6445G-Ow", "group": None, "kind": "broadcast"},
    {"handle": "@Mnet", "channel_id": "UCbD8EppRX3ZwJSou-TVo90A", "group": None, "kind": "broadcast"},
    {"handle": "@MnetMAMA", "channel_id": "UCBU7BwN_dkhCxMtMr47bqVw", "group": None, "kind": "broadcast"},
    {"handle": "@STUDIOCHOOM", "channel_id": "UCEIi7zFR_wE23jFncVtd6-A", "group": None, "kind": "broadcast"},
    {"handle": "@dingomusic", "channel_id": "UCtCiO5t2voB14CmZKTkIzPQ", "group": None, "kind": "broadcast"},
    {"handle": "@itsLiveOfficial", "channel_id": "UCB9e3pof1o83aa0kkaoeJGA", "group": None, "kind": "broadcast"},
    {"handle": "@The_FirstTake", "channel_id": "UC9zY_E8mcAo_Oq772LEZq8Q", "group": None, "kind": "broadcast"},
    {"handle": "@SBScatch", "channel_id": "UC3re3ueOE_6VZK85zlEUWFA", "group": None, "kind": "broadcast"},
    {"handle": "@kbsworldtv", "channel_id": "UC5BMQOsAB8hKUyHu9KI6yig", "group": None, "kind": "broadcast"},
    {"handle": "@Lollapalooza", "channel_id": "UC-QVOEJcRTmqXTEwUFbPRLA", "group": None, "kind": "broadcast"},
    {"handle": "@SUMMERSONIC", "channel_id": "UCCNtZnq27w0vu9S81SZylFg", "group": None, "kind": "broadcast"},
    {"handle": "@TEO_universe", "channel_id": "UC-uIpGINZDL-VIHQQzJW8jw", "group": None, "kind": "broadcast"},
    {"handle": "@ZIP_DS", "channel_id": "UC64aGo-8uz1dndBAB3VtL2w", "group": None, "kind": "broadcast"},
    {"handle": "@youngji_boxmedia", "channel_id": "UChdqwmHLPoL3UJmm9Fw-LsA", "group": None, "kind": "broadcast"},
)

# Resolved channel IDs. Personal channels use the same RSS watcher.
CHANNELS = (
    {
        "handle": "@IVEstarship",
        "channel_id": "UC-Fnix71vRP64WXeo0ikd0Q",
        "group": "IVE",
        "kind": "official",
    },
    {
        "handle": "@KiiiKiii_official",
        "fallback_handle": "@KiiiKiii_starship",
        "channel_id": "UCaHwGJXFb28TekZMf7iFg5Q",
        "group": "KiiiKiii",
        "kind": "official",
    },
    {
        "handle": "@gaeul_mood",
        "channel_id": "UCEfXdXf6rDt-X59JjrpeenA",
        "group": "IVE",
        "kind": "official",
        "personal_member": "가을",
        "personal_series": "가을의 온도",
    },
    {
        "handle": "@Follow_Rei",
        "channel_id": "UC4ZF3-w9ENwXTczPPZG6fng",
        "group": "IVE",
        "kind": "official",
        "personal_member": "레이",
        "personal_series": "따라해볼레이",
    },
    {
        "handle": "@Omniscient_Viewpoint",
        "channel_id": "UCrc2h8rVQ8reval5l8bYzcw",
        "group": None,
        "kind": "berriz",
    },
) + BROADCAST_CHANNELS



UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}
TITLE_PATTERN = re.compile(r"^(\d{6})\s*(.*?)\s*\|\|\s*(.+)$")
GROUP_ALIASES = (
    ("kiiikiii", "KiiiKiii"),
    ("키키", "KiiiKiii"),
    ("아이브", "IVE"),
    ("ive", "IVE"),
)
PLATFORM_TOKENS = re.compile(r"berriz|베리즈|live|라이브|youtube|유튜브", re.IGNORECASE)
STAGE_TITLE = re.compile(
    r"직캠|fancam|face\s?cam|페이스캠|full\s?cam|풀캠|dance practice|choreography|안무|"
    r"음악중심|인기가요|뮤직뱅크|music bank|music core|mcountdown|엠카|뮤뱅|음중|인가|"
    r"eye contact|아이컨택|얼빡직캠|백스테이지|backstage|stagemix|"
    r"교차편집|encore|앵콜|performance|무대|\bstage\b|live performance",
    re.IGNORECASE,
)
MV_TITLE = re.compile(r"\bmv\b|music video", re.IGNORECASE)
TEASER_TITLE = re.compile(r"teaser|trailer|티저", re.IGNORECASE)
QUOTED_TITLE = re.compile(r"['‘’「『].+['‘’」』]")

IVE_CATEGORIES = (
    ("IVE SPECIAL CLIP", ("IVE SPECIAL CLIP",)),
    ("DIVE INTO IVE", ("DIVE INTO IVE",)),
    ("DANCE ARCHIVE", ("DANCE ARCHIVE",)),
    ("Looks Can Kill", ("Looks Can Kill",)),
    ("1,2,3 IVE", ("1,2,3 IVE",)),
    ("IVE'S WEEK", ("IVE'S WEEK",)),
    ("IVE-minute", ("IVE-minute",)),
    ("Inside IVE", ("Inside IVE",)),
    ("IVE REVIVE+ - The 2nd Album", ("IVE REVIVE+ - The 2nd Album", "IVE REVIVE+")),
    ("IVE SECRET - The 4th EP", ("IVE SECRET - The 4th EP", "IVE SECRET")),
    ("IVE EMPATHY - The 3rd EP", ("IVE EMPATHY - The 3rd EP", "IVE EMPATHY")),
    ("IVE SWITCH - The 2nd EP", ("IVE SWITCH - The 2nd EP", "IVE SWITCH")),
    ("I'VE MINE - The 1st EP", ("I'VE MINE - The 1st EP", "I'VE MINE")),
    ("I've IVE - The 1st Album", ("I've IVE - The 1st Album", "I've IVE")),
    ("After LIKE - The 3rd Single Album", ("After LIKE - The 3rd Single Album",)),
    ("After LIKE", ("After LIKE",)),
    ("LOVE DIVE - The 2nd Single Album", ("LOVE DIVE - The 2nd Single Album",)),
    ("LOVE DIVE", ("LOVE DIVE",)),
    ("ELEVEN - The 1st Single Album", ("ELEVEN - The 1st Single Album",)),
    ("ELEVEN", ("ELEVEN",)),
    ("IVE STAGE", ("IVE STAGE",)),
    ("IVE OFF", ("IVE OFF",)),
    ("IVE LOG", ("IVE LOG",)),
    ("IVE ON", ("IVE ON",)),
    ("앜아이브", ("앜아이브",)),
    ("MV", ("MV",)),
)
KIIIKIII_CATEGORIES = (
    "Behind The Scenes",
    "KiiiKiii FesTiiival",
    "DANCING ALONE",
    "MUSIC VIDEO",
    "CHOREOGRAPHY",
    "Delulu Pack",
    "KK PRESENT",
    "WhyKiiiKiii",
    "KiiiPoiiint",
    "Kiiick it",
    "키키팡팡",
    "티키타카",
    "Kiiiword",
    "KiiiPlay",
    "KK'stage",
    "KiiiDEO",
    "UNCUT GEM",
    "Kliiip",
)


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def known_ids(*lists: list[dict]) -> set[str]:
    found: set[str] = set()
    for records in lists:
        for record in records:
            video_id = record.get("video_id")
            if isinstance(video_id, str) and video_id:
                found.add(video_id)
    return found


def normalize_title(title: str | None) -> str:
    return re.sub(r"\s+", " ", (title or "").strip().lower())


def title_fingerprint(record: dict, channel: str | None = None) -> tuple[str, str, str] | None:
    title = normalize_title(record.get("title"))
    date = iso_date(str(record.get("date") or record.get("published_at") or record.get("published") or ""))
    channel_name = (
        channel
        or record.get("channel")
        or record.get("channel_name")
        or record.get("uploader")
        or record.get("group")
        or ""
    )
    channel_name = str(channel_name).strip().lower()
    if not title or not date or not channel_name:
        return None
    return (channel_name, date, title)


def known_fingerprints(*lists: list[dict]) -> set[tuple[str, str, str]]:
    found: set[tuple[str, str, str]] = set()
    for records in lists:
        for record in records:
            fingerprint = title_fingerprint(record)
            if fingerprint:
                found.add(fingerprint)
    return found


def decode_rss(url: str) -> ET.Element:
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0", "Accept-Language": KR_ACCEPT_LANGUAGE},
    )
    with urllib.request.urlopen(request, timeout=12) as response:
        return ET.fromstring(response.read())


def fetch_feed(channel: dict) -> tuple[dict, list[dict]]:
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel['channel_id']}&hl=ko&gl=KR"
    root = decode_rss(url)
    entries: list[dict] = []
    for entry in root.findall("atom:entry", NS):
        video_id = (entry.findtext("yt:videoId", default="", namespaces=NS) or "").strip()
        title = (entry.findtext("atom:title", default="", namespaces=NS) or "").strip()
        published = (entry.findtext("atom:published", default="", namespaces=NS) or "").strip()
        group = entry.find("media:group", NS)
        description = ""
        thumbnail = None
        if group is not None:
            description = (group.findtext("media:description", default="", namespaces=NS) or "").strip()
            thumbnail_node = group.find("media:thumbnail", NS)
            if thumbnail_node is not None:
                thumbnail = thumbnail_node.attrib.get("url")
        owner_id = (entry.findtext("yt:channelId", default="", namespaces=NS) or "").strip()
        if not video_id or owner_id != channel["channel_id"] or title.lower() in UNAVAILABLE_TITLES:
            continue
        entries.append(
            {
                "video_id": video_id,
                "owner_id": owner_id,
                "title": title,
                "published": published,
                "description": description,
                "thumbnail_url": clean_thumbnail(thumbnail, video_id),
                "channel": channel,
            }
        )
    return channel, entries


def clean_thumbnail(url: str | None, video_id: str) -> str:
    return hq_thumbnail(video_id)


def iso_date(value: str | None) -> str | None:
    """The Asia/Seoul day of a stamp (see ``date_contract``)."""
    return kst_date(value)


def fetch_player(video_id: str) -> dict | None:
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(korean_player_request(video_id), timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            details = data.get("videoDetails") or {}
            if not details.get("title"):
                korean_title = fetch_korean_title(video_id)
                if korean_title:
                    details = {**details, "videoId": details.get("videoId") or video_id, "title": korean_title}
            if not details.get("videoId") and not details.get("title"):
                status = (data.get("playabilityStatus") or {}).get("status")
                print(f"skip unavailable: {video_id} ({status})", file=sys.stderr)
                return None
            micro = ((data.get("microformat") or {}).get("playerMicroformatRenderer") or {})
            return {"details": details, "micro": micro}
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            time.sleep(1.5 * (attempt + 1))
    print(f"skip details: {video_id} ({last_error})", file=sys.stderr)
    return None


def duration_seconds(details: dict) -> int | None:
    raw = details.get("lengthSeconds")
    if isinstance(raw, str) and raw.isdigit():
        return int(raw)
    if isinstance(raw, (int, float)):
        return int(raw)
    return None


def is_official_live(player: dict | None, title: str) -> bool:
    live_title = bool(re.search(r"(?<![A-Za-z])live(?!\s+performance)|라이브|listening party", title, re.IGNORECASE))
    if not player:
        return live_title
    details = player["details"]
    micro = player["micro"]
    if details.get("isLiveContent") or details.get("isLive") or micro.get("liveBroadcastDetails"):
        return True
    if live_title:
        return bool((duration_seconds(details) or 0) >= 600)
    return False


def load_shorts_ids() -> set[str]:
    if not SHORTS_IDS_PATH.exists():
        return set()
    parsed = json.loads(SHORTS_IDS_PATH.read_text(encoding="utf-8"))
    found: set[str] = set()
    if isinstance(parsed, dict):
        for value in parsed.values():
            if isinstance(value, list):
                found.update(item for item in value if isinstance(item, str) and item)
    elif isinstance(parsed, list):
        found.update(item for item in parsed if isinstance(item, str) and item)
    return found


def apply_shorts_flag(record: dict, shorts_ids: set[str]) -> None:
    from shorts_tabs import apply_shorts_flag as apply_format_shorts_flag

    apply_format_shorts_flag(record, shorts_ids)


def detect_group_only(right: str) -> str | None:
    cleaned = PLATFORM_TOKENS.sub(" ", right)
    cleaned = re.sub(r"[\s|/·,_\-]+", "", cleaned).strip().lower()
    if not cleaned:
        return None
    for alias, group in GROUP_ALIASES:
        if cleaned == alias or alias in cleaned:
            return group
    return None


def parse_berriz_title(title: str) -> dict | None:
    match = TITLE_PATTERN.match(title.strip())
    if not match:
        return None
    raw_date, raw_title, right = match.groups()
    try:
        date = datetime.strptime(raw_date, "%y%m%d").date().isoformat()
    except ValueError:
        return None
    group_hint = detect_group_only(right)
    members = merge_members(extract_members(right, group_hint), extract_members(title, group_hint))
    groups: list[str] = []
    for name in members:
        group = MEMBER_GROUP[name]
        if group not in groups:
            groups.append(group)
    if not members and group_hint:
        groups.append(group_hint)
    elif group_hint and group_hint not in groups:
        groups.append(group_hint)
    host_members = extract_members(right, group_hint)
    return {
        "date": date,
        "title": raw_title.strip(),
        "members": members,
        "group": ", ".join(groups) if groups else None,
        "group_live": bool(group_hint) and not host_members,
    }


def is_stage_title(title: str) -> bool:
    return bool(STAGE_TITLE.search(title))


def is_mv_title(title: str) -> bool:
    if is_behind(title) or is_cover(title):
        return False
    if MV_TITLE.search(title):
        return True
    if not TEASER_TITLE.search(title):
        return False
    if re.search(r"dance practice|choreography|안무|직캠|fancam|face\s?cam|greetings|dvd|blu-?ray|concert|tour|kcon", title, re.IGNORECASE):
        return False
    return bool(QUOTED_TITLE.search(title))


def infer_category(group: str, title: str) -> str:
    lowered = title.lower()
    if group == "IVE":
        for official, aliases in IVE_CATEGORIES:
            if any(alias.lower() in lowered for alias in aliases):
                return official
    else:
        for name in KIIIKIII_CATEGORIES:
            if name.lower() in lowered:
                return name
    if is_cover(title):
        return "IVE SPECIAL CLIP" if group == "IVE" else "KK PRESENT"
    if is_behind(title):
        return "IVE SPECIAL CLIP" if group == "IVE" else "KK PRESENT"
    if is_variety(title, ""):
        return "IVE SPECIAL CLIP" if group == "IVE" else "KK PRESENT"
    if is_stage_title(title) and not MV_TITLE.search(title):
        return "IVE STAGE" if group == "IVE" else "KK'stage"
    if is_mv_title(title):
        return "MV" if group == "IVE" else "MUSIC VIDEO"
    if re.search(r"#shorts?\b", title, re.IGNORECASE):
        return "IVE'S WEEK" if group == "IVE" else "Kiiiword"
    return "IVE SPECIAL CLIP" if group == "IVE" else "KK PRESENT"


def member_fields(title: str, description: str, group: str | None) -> tuple[str | None, str | None, bool]:
    members = merge_members(extract_members(title, group), extract_members(description, group))
    groups: list[str] = []
    if group:
        groups.append(group)
    for name in members:
        member_group = MEMBER_GROUP[name]
        if member_group not in groups:
            groups.append(member_group)
    return format_members(members), (", ".join(groups) if groups else None), not members


def build_record(entry: dict, player: dict | None) -> tuple[str, dict] | None:
    channel = entry["channel"]
    details = (player or {}).get("details") or {}
    micro = (player or {}).get("micro") or {}
    owner_id = details.get("channelId") or micro.get("externalChannelId") or entry.get("owner_id")
    if owner_id != channel.get("channel_id") or not channel_registry.is_publishable(owner_id):
        return None
    source_kind = channel_registry.classify(owner_id)
    title = details.get("title") or entry["title"] or ""
    if not isinstance(title, str) or not title or title.lower() in UNAVAILABLE_TITLES:
        return None
    channel_name = details.get("author") or micro.get("ownerChannelName") or fetch_korean_channel(entry["video_id"])
    if isinstance(channel_name, str):
        channel_name = channel_name.strip() or None
    else:
        channel_name = None
    description = details.get("shortDescription")
    if not isinstance(description, str) or not description.strip():
        description = entry["description"]
    stamp = micro.get("publishDate") or micro.get("uploadDate") or entry["published"]
    published = iso_date(stamp)
    # The calendar day is what the site groups by, but the exact instant is what
    # tells us how long a video took to arrive, so both are kept.
    instant = iso_instant(stamp) or published
    duration = duration_seconds(details)
    thumbnail = clean_thumbnail(
        ((details.get("thumbnail") or {}).get("thumbnails") or [{}])[-1].get("url") or entry["thumbnail_url"],
        entry["video_id"],
    )

    if channel["kind"] == "berriz":
        # The feed is fetched by channel id, but the row is labelled Berriz LIVE
        # only if the video itself belongs to that same channel.
        if owner_id and not is_operator_channel(owner_id):
            print(f"skip foreign berriz: {entry['video_id']} ({owner_id})", file=sys.stderr)
            return None
        parsed = parse_berriz_title(title)
        if parsed:
            members = merge_members(parsed["members"], extract_members(description, parsed["group"]))
            record = {
                "date": parsed["date"] or published,
                "title": title,
                "member": format_members(members),
                "group": parsed["group"],
                "video_id": entry["video_id"],
                "duration": duration,
                "thumbnail_url": thumbnail,
                "group_live": parsed["group_live"],
                "channel": channel_name,
                "channel_id": owner_id,
                "description": description if isinstance(description, str) else "",
                "description_hashtags": original_hashtags(title, description if isinstance(description, str) else ""),
            }
        else:
            member, group, group_live = member_fields(title, description, None)
            record = {
                "date": published,
                "title": title,
                "member": member,
                "group": group,
                "video_id": entry["video_id"],
                "duration": duration,
                "thumbnail_url": thumbnail,
                "group_live": group_live,
                "channel": channel_name,
                "channel_id": owner_id,
                "description": description if isinstance(description, str) else "",
                "description_hashtags": original_hashtags(title, description if isinstance(description, str) else ""),
            }
        record["published_at"] = instant
        record["source_kind"] = source_kind
        return "videos", record

    group = channel["group"]
    if channel.get("kind") == "broadcast":
        # A music-show channel uploads for many artists, so the group has to come
        # from the video itself and anything unrelated is dropped here.
        if not passes_filter(title, description if isinstance(description, str) else "", channel_name or ""):
            return None
        group = detect_group(title, description if isinstance(description, str) else "", channel_name or "")
        if not group:
            return None
    member, resolved_group, group_live = member_fields(title, description, group)
    personal_member = channel.get("personal_member")
    personal_series = channel.get("personal_series")
    if personal_member and personal_series:
        # A verified owner channel is a stronger signal than incidental guest names.
        member = format_members(merge_members([personal_member], extract_members(title, group), extract_members(description, group)))
        resolved_group = resolved_group or "IVE"
        group_live = False
        channel_name = personal_series
    if is_official_live(player, title):
        broadcast = micro.get("liveBroadcastDetails") or {}
        return "youtube_lives", {
            "date": iso_date(broadcast.get("startTimestamp")) or published,
            "published_at": iso_instant(broadcast.get("startTimestamp")) or instant,
            "title": title,
            "member": member,
            "group": resolved_group,
            "video_id": entry["video_id"],
            "duration": duration,
            "thumbnail_url": thumbnail,
            "group_live": group_live,
            "channel": channel_name,
            "channel_id": owner_id,
            "source_kind": source_kind,
        }

    record = {
        "date": published,
        "title": title,
        "member": member,
        "group": resolved_group,
        "category": personal_series
        or (
            program_label(title, description if isinstance(description, str) else "", channel_name or "")
            if channel.get("kind") == "broadcast"
            else infer_category(group, title)
        ),
        "video_id": entry["video_id"],
        "duration": duration,
        "thumbnail_url": thumbnail,
        "description": description if isinstance(description, str) else "",
        "description_hashtags": original_hashtags(title, description if isinstance(description, str) else ""),
        "channel": channel_name,
        "channel_id": owner_id,
        "source_kind": source_kind,
    }
    apply_bucket(record)
    apply_crosscheck(record, contents=True)
    if personal_series:
        record["bucket"] = "Original Contents"
        record["category"] = personal_series
        record["channel"] = personal_series
        record["member"] = member
        record["group"] = resolved_group
    if blocked_wonyoung_record(record):
        return None
    record["published_at"] = instant
    return "contents", record


def prepend_records(path: Path, records: list[dict]) -> None:
    if not records:
        return
    chunk = json.dumps(records, ensure_ascii=False, indent=2).strip()
    inner = chunk[1:-1].rstrip()
    original = path.read_text(encoding="utf-8") if path.exists() else "[]\n"
    start = original.find("[")
    if start < 0:
        raise SystemExit(f"unexpected archive file: {path.name}")
    rest = original[start + 1 :]
    if rest.lstrip().startswith("]"):
        output = chunk + "\n"
    else:
        output = original[: start + 1] + inner + "," + rest
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(output, encoding="utf-8")
    os.replace(temp, path)


def rss_status(ok: int, failed: int, deferred: int) -> str:
    """How much of the feed list this tick actually measured.

    ``deferred`` channels were never requested (the breaker tripped), so they
    count as unmeasured rather than as failures.
    """
    total = ok + failed + deferred
    if not total or not (failed + deferred):
        return "ok"
    # Down means the feeds told us nothing at all; anything else still collected
    # something, and the missing channels go to the API fallback.
    return "down" if ok == 0 else "partial"


def feed_outcome(channel: dict, fetch=None) -> tuple[dict, tuple[dict, list[dict]] | None, str | None]:
    try:
        return channel, reliable_feed(channel, fetch), None
    except (OSError, ValueError, ET.ParseError) as error:
        return channel, None, str(error)


def collect_feeds(
    channels=None,
    fetch=None,
    workers: int = 3,
    breaker: int = BREAKER_AFTER,
) -> tuple[list[tuple[dict, list[dict]]], list[dict], list[dict]]:
    """Fetch every feed, but stop spending requests once the outage is clear.

    A throttled runner gets 503 from every channel, so walking the whole list
    only burns time and requests. After ``breaker`` consecutive failures the
    remaining channels are reported as deferred: nobody measured them.
    """
    channels = CHANNELS if channels is None else channels
    fetch = fetch or fetch_feed
    feeds: list[tuple[dict, list[dict]]] = []
    failed: list[dict] = []
    deferred: list[dict] = []
    streak = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for start in range(0, len(channels), workers):
            wave = channels[start : start + workers]
            for channel, feed, error in pool.map(lambda item: feed_outcome(item, fetch), wave):
                if feed is not None:
                    feeds.append(feed)
                    streak = 0
                    continue
                failed.append({"handle": channel["handle"], "channel_id": channel["channel_id"], "error": error})
                streak += 1
            if streak >= breaker:
                deferred = [
                    {"handle": channel["handle"], "channel_id": channel["channel_id"]}
                    for channel in channels[start + workers :]
                ]
                break
    return feeds, failed, deferred


def write_rss_failures(path: Path, feeds, failed, deferred) -> dict:
    payload = {
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": len(feeds) + len(failed) + len(deferred),
        "ok": len(feeds),
        "failed": len(failed),
        "deferred": len(deferred),
        "status": rss_status(len(feeds), len(failed), len(deferred)),
        "channels": [
            {"handle": item["handle"], "channel_id": item["channel_id"]} for item in failed + deferred
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return payload


def reliable_feed(channel: dict, fetch=None) -> tuple[dict, list[dict]]:
    fetch = fetch or fetch_feed
    for attempt in range(3):
        try:
            feed = fetch(channel)
            if not feed[1]:
                raise ValueError("empty RSS feed")
            return feed
        except (OSError, ET.ParseError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def main() -> None:
    started = time.perf_counter()
    feeds, failed, deferred = collect_feeds()
    elapsed = time.perf_counter() - started
    print(f"rss {elapsed:.3f}s")
    health = write_rss_failures(RSS_FAILURES_PATH, feeds, failed, deferred)
    for item in failed:
        print(f"rss failed: {item['handle']} {item['error']}", file=sys.stderr)
    if health["status"] != "ok":
        # Partial means some channels were measured; down means the feed list is
        # unusable. Either way the missing channels are handed to the API
        # fallback, and the run is only clean if that fallback covers them.
        level = "error" if health["status"] == "down" else "warning"
        print(
            f"::{level}::RSS unavailable for {health['failed']} of {health['total']} channels"
            f" ({health['deferred']} deferred)"
        )
    print(
        json.dumps(
            {
                "rss_ok": health["ok"],
                "rss_failed": health["failed"],
                "rss_deferred": health["deferred"],
                "rss_status": health["status"],
            },
            ensure_ascii=False,
        )
    )

    contents = load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    youtube_lives = load_records(YOUTUBE_LIVES_PATH)
    seen = known_ids(contents, videos, youtube_lives)
    seen_prints = known_fingerprints(contents, videos, youtube_lives)

    fresh: list[dict] = []
    for _channel, entries in feeds:
        for entry in entries:
            if entry["video_id"] in seen:
                continue
            fingerprint = title_fingerprint(
                {
                    "title": entry["title"],
                    "date": iso_date(entry["published"]),
                    "channel": entry["channel"]["handle"],
                    "group": entry["channel"].get("group"),
                },
                entry["channel"]["handle"],
            )
            group_print = title_fingerprint(
                {
                    "title": entry["title"],
                    "date": iso_date(entry["published"]),
                    "group": entry["channel"].get("group"),
                }
            )
            if (fingerprint and fingerprint in seen_prints) or (group_print and group_print in seen_prints):
                print(f"skip duplicate title: {entry['video_id']} {entry['title']}")
                continue
            seen.add(entry["video_id"])
            if fingerprint:
                seen_prints.add(fingerprint)
            if group_print:
                seen_prints.add(group_print)
            fresh.append(entry)
    fresh.sort(key=lambda item: item["published"], reverse=True)
    print(f"new {len(fresh)}")
    grouped: dict[str, list[dict]] = {"contents": [], "videos": [], "youtube_lives": []}
    held: list[dict] = []
    shorts_ids = load_shorts_ids()
    fetches = 0
    blocked_streak = 0
    for entry in fresh:
        channel = entry.get("channel") or {}
        if channel.get("kind") == "broadcast" and not detect_group(
            entry["title"], entry.get("description") or "", ""
        ):
            # A music show uploads for many artists; if neither the title nor the
            # description names our groups there is nothing here, and no reason to
            # spend a watch-page fetch on it.
            print(f"skip off-topic: {entry['video_id']} {entry['title']}")
            continue
        if fetches >= MAX_PLAYER_FETCHES or blocked_streak >= BLOCKED_STREAK_LIMIT:
            held.append(entry)
            continue
        fetches += 1
        player = fetch_player(entry["video_id"])
        if player is None:
            print(f"skip unplayable: {entry['video_id']} {entry['title']}", file=sys.stderr)
            blocked_streak += 1
            held.append(entry)
            continue
        blocked_streak = 0
        built = build_record(entry, player)
        if not built:
            continue
        destination, record = built
        record["thumbnail_url"] = hq_thumbnail(record["video_id"])
        if not iso_date(str(record.get("date") or "")):
            print(f"skip missing date: {record['video_id']}", file=sys.stderr)
            held.append(entry)
            continue
        if destination == "contents":
            apply_shorts_flag(record, shorts_ids)
            apply_bucket(record)
        apply_crosscheck(record, contents=destination == "contents")
        if blocked_wonyoung_record(record):
            print(f"skip blocked wonyoung: {record['video_id']} {record['title']}", file=sys.stderr)
            continue
        if blocked_berriz_record(record):
            print(f"skip foreign berriz: {record['video_id']} {record['title']}", file=sys.stderr)
            continue
        grouped[destination].append(record)
        print(f"add {destination}: {record['video_id']} {record['title']}")

    prepend_records(CONTENTS_PATH, grouped["contents"])
    prepend_records(VIDEOS_PATH, grouped["videos"])
    prepend_records(YOUTUBE_LIVES_PATH, grouped["youtube_lives"])
    added = sum(len(items) for items in grouped.values())
    print(f"added {added}")
    if held:
        import pending_verification

        print(f"held {pending_verification.enqueue(held, 'rss', 'player-blocked')} for API verification")
    try:
        sync_notices()
    except Exception as error:
        print(f"notices failed: {error}", file=sys.stderr)
    rebuild_catalog()
    scan_appearance_radar(dry_run="--radar-test" in sys.argv)


# The 5-minute job has a 150-second budget for the whole check. A blocked watch
# page fails fast, but a run of them means YouTube is refusing this runner, so
# the rest of the batch goes to the API instead of burning the budget.
MAX_PLAYER_FETCHES = int(os.environ.get("MAX_PLAYER_FETCHES", "30"))
BLOCKED_STREAK_LIMIT = 3

RADAR_QUERIES = ("IVE", "아이브", "KiiiKiii", "키키")
RADAR_CURSOR_PATH = ROOT / "data" / "collector-cursor.json"
RADAR_MIN_INTERVAL = int(os.environ.get("RADAR_MIN_INTERVAL_MINUTES", "60"))
RADAR_BUDGET = int(os.environ.get("RADAR_BUDGET", "250"))
RADAR_QUERIES_PER_RUN = int(os.environ.get("RADAR_QUERIES_PER_RUN", "2"))


def _radar_cursor() -> dict:
    try:
        parsed = json.loads(RADAR_CURSOR_PATH.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _radar_cursor_save(cursor: dict) -> None:
    RADAR_CURSOR_PATH.parent.mkdir(parents=True, exist_ok=True)
    RADAR_CURSOR_PATH.write_text(json.dumps(cursor, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _radar_interval_elapsed(stamp: object, minutes: int) -> bool:
    if not minutes:
        return True
    try:
        previous = datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return True
    elapsed = datetime.now(timezone.utc).replace(tzinfo=None) - previous
    return elapsed.total_seconds() >= minutes * 60


def api_keyword_uploads(limit: int) -> list[dict] | None:
    """Data API discovery; ``None`` means "no key, use the scraper"."""
    key = youtube_api.api_key()
    if not key:
        return None
    cursor = _radar_cursor()
    if not _radar_interval_elapsed(cursor.get("radar_at"), RADAR_MIN_INTERVAL):
        print(f"radar api idle: last search was under {RADAR_MIN_INTERVAL} minutes ago")
        return []
    client = youtube_api.Client(key, budget=RADAR_BUDGET)
    now_ts = time.time()
    last_run = cursor.get("query_last_run") if isinstance(cursor.get("query_last_run"), dict) else {}
    queries = collector_queries.next_queries(RADAR_QUERIES_PER_RUN, last_run, now_ts)
    found: dict[str, dict] = {}
    ran: list[str] = []
    for query in queries:
        try:
            payload = client.search(query, max_results=limit)
        except (youtube_api.BudgetError, youtube_api.ApiError) as error:
            print(f"radar api stop: {error}")
            break
        items = payload.get("items") or []
        for item in items:
            candidate = youtube_api.candidate_from_search(item)
            if candidate and candidate["video_id"] not in found:
                found[candidate["video_id"]] = candidate
        ran.append(f"{query}:{len(items)}")
    if ran:
        cursor.update({"query_last_run": collector_queries.mark_run(last_run, queries[: len(ran)], now_ts),
                       "radar_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
        _radar_cursor_save(cursor)
    print(f"radar api queries {len(ran)} units {client.used}: {', '.join(ran) or 'none'}")
    return list(found.values())


def latest_keyword_uploads(limit: int) -> list[dict]:
    from_api = api_keyword_uploads(limit)
    if from_api is not None:
        return from_api
    found: dict[str, dict] = {}
    for query in RADAR_QUERIES:
        encoded = urllib.parse.quote(query)
        url = f"https://www.youtube.com/results?search_query={encoded}&sp=CAI%253D&hl=ko&gl=KR"
        for attempt in range(2):
            try:
                entries = extract_entries(url, limit)
            except (OSError, ValueError):
                entries = []
            if entries:
                break
            if attempt == 0:
                time.sleep(2)
        if not entries:
            print(f"::warning::No search results returned for {query}")
        kept = 0
        for entry in entries:
            video_id = str(entry.get("id") or "").strip()
            title = str(entry.get("title") or "").strip()
            channel = str(entry.get("channel") or entry.get("uploader") or "")
            description = str(entry.get("description") or "")
            if not re.fullmatch(r"[\w-]{11}", video_id) or not title:
                continue
            if entry.get("_type") in {"playlist", "channel"} or entry.get("ie_key") == "YoutubeTab":
                continue
            if not passes_filter(title, description, channel):
                continue
            if video_id not in found:
                found[video_id] = {
                    "video_id": video_id,
                    "title": title,
                    "channel": channel,
                    "description": description,
                    "duration": entry.get("duration"),
                    "upload_date": entry.get("upload_date"),
                }
                kept += 1
        print(f"radar search {query}: kept {kept} unique {len(found)}")
    return list(found.values())


def fill_upload_date(record: dict, value: str | None) -> None:
    raw = str(value or "")
    if record.get("published_at") or not re.fullmatch(r"[0-9]{8}", raw):
        return
    try:
        published = datetime.strptime(raw, "%Y%m%d").date().isoformat()
    except ValueError:
        return
    record["published_at"] = published
    if not record.get("date"):
        record["date"] = published


def api_video_details(video_ids: list[str]) -> dict[str, dict]:
    """``videos.list`` for radar candidates, so no watch page is ever fetched."""
    key = youtube_api.api_key()
    if not key or not video_ids:
        return {}
    client = youtube_api.Client(key, budget=int(os.environ.get("RADAR_DETAIL_BUDGET", "20")))
    try:
        return client.video_details(video_ids)
    except (youtube_api.BudgetError, youtube_api.ApiError) as error:
        print(f"radar details skipped: {error}")
        return {}


def scan_appearance_radar(dry_run: bool = False) -> int:
    contents = load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    youtube_lives = load_records(YOUTUBE_LIVES_PATH)
    seen = known_ids(contents, videos, youtube_lives)
    seen_prints = known_fingerprints(contents, videos, youtube_lives)
    seen_prints.update(radar_fingerprints(contents, videos, youtube_lives))

    candidates = latest_keyword_uploads(40)
    pending = [item for item in candidates if item["video_id"] not in seen]
    print(f"radar candidates {len(candidates)} pending {len(pending)}")
    details = api_video_details([item["video_id"] for item in pending])
    added: list[dict] = []
    rejected = 0
    skipped = 0
    shorts_ids = load_shorts_ids()
    for candidate in pending:
        item = details.get(candidate["video_id"])
        if item is not None:
            record = build_api_record(item)
        else:
            player = fetch_radar_player(candidate["video_id"])
            record = build_radar_record(candidate, player)
            if record:
                fill_upload_date(record, candidate.get("upload_date"))
        if not record or not passes_filter(record["title"], record.get("description") or "",
                                           record.get("channel") or ""):
            rejected += 1
            print(f"radar reject: {candidate['video_id']} {candidate['title']}")
            continue
        fingerprint = radar_title_fingerprint(record)
        group_print = title_fingerprint(
            {
                "title": record["title"],
                "date": record.get("date"),
                "group": record.get("group"),
            }
        )
        if record["video_id"] in seen or (fingerprint and fingerprint in seen_prints) or (group_print and group_print in seen_prints):
            skipped += 1
            print(f"radar skip duplicate: {record['video_id']} {record['title']}")
            continue
        record["thumbnail_url"] = hq_thumbnail(record["video_id"])
        apply_radar_shorts_flag(record, shorts_ids)
        apply_bucket(record)
        apply_crosscheck(record, contents=True)
        if blocked_wonyoung_record(record):
            rejected += 1
            print(f"radar reject: {record['video_id']} {record['title']}")
            continue
        added.append(record)
        seen.add(record["video_id"])
        if fingerprint:
            seen_prints.add(fingerprint)
        if group_print:
            seen_prints.add(group_print)
        print(f"radar add: {record['video_id']} {record.get('channel')} {record['title']}")

    print(f"radar accepted {len(added)} rejected {rejected} skipped {skipped}")
    if dry_run or not added:
        return len(added)
    prepend_records(CONTENTS_PATH, added)
    rebuild_catalog()
    return len(added)


if __name__ == "__main__":
    if "--radar-test" in sys.argv and "--radar-only" in sys.argv:
        scan_appearance_radar(dry_run=True)
    elif "--radar-only" in sys.argv:
        scan_appearance_radar(dry_run=False)
    else:
        main()

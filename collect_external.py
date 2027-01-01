"""Collect official IVE / KiiiKiii concert, festival, awards, and variety videos.

Existing archive rows stay unless they are exact ID duplicates. New videos are
merged only when the YouTube ID is new and the same channel/date/normalized
title is not already present.
"""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

import channel_registry
from classify_contents import apply_bucket
import identity
import fan_lane
import quarantine
from date_contract import iso_instant, kst_date
from description_hashtags import original_hashtags
from crosscheck import apply_crosscheck
from member_detect import MEMBER_GROUP, extract_members, format_members, merge_members
from shorts_tabs import apply_shorts_flag, load_shorts_ids
from youtube_duration import PLAYER_SOURCE, VERIFIED
from unified import hq_thumbnail, rebuild_catalog
from berriz_source import blocked_berriz_record
from wonyoung_guard import blocked_wonyoung_record
from youtube_kr import KR_ACCEPT_LANGUAGE, fetch_korean_title, korean_player_request

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
NOTICES_PATH = ROOT / "notices.json"
REPORT_PATH = ROOT / "collect_report.json"

UNAVAILABLE_TITLES = {"[private video]", "[deleted video]", "[unavailable video]"}
# Titles that are never the upload this archive keeps: an impersonation, a
# reaction, or a re-hosted audio track with lyrics. They apply to every source.
UNOFFICIAL_TITLE = re.compile(
    r"비공식| unofficia?l|reaction|리액션|가사|lyrics|color coded|colour coded",
    re.IGNORECASE,
)
# A fan crew's own creative work is archived under the fan lane and its kind,
# so this half only excludes those titles from official and broadcaster rows.
FAN_CREATIVE_TITLE = re.compile(
    r"fan\s*made|팬메이드|직캠\s*\(일반인\)|fancam\s*\(fan\)", re.IGNORECASE
)
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
IVE_WORD = re.compile(r"\bIVE\b")
IVE_NAME = re.compile(r"아이브|アイヴ")
KIKI_NAME = re.compile(r"kiiikiii|키키", re.IGNORECASE)
IVE_DISTINCT_MEMBERS = ("안유진", "장원영", "이서")
IVE_AMBIGUOUS_MEMBERS = ("가을", "레이", "리즈")
KIKI_MEMBERS = ("이솔", "지유", "수이", "하음", "키야")
FALSE_IVE = re.compile(r"\b(?:LIVE|GIVE|DRIVE|FIVE)\b", re.IGNORECASE)

CHANNEL_SEARCHES = (
    ("@IVEstarship", ("SHOW WHAT I HAVE", "Prom Queens", "concert", "콘서트", "behind")),
    ("@KiiiKiii_official", ("showcase", "fancon", "festival", "쇼케이스", "팬콘")),
    ("@KiiiKiii_starship", ("showcase", "fancon", "festival", "쇼케이스", "팬콘")),
    ("@STARSHIP_official", ("IVE", "아이브", "KiiiKiii", "키키")),
    ("@KBSKpop", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@itsLiveOfficial", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@STUDIOCHOOM", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@dingomusic", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@The_FirstTake", ("IVE", "アイヴ", "KiiiKiii")),
    ("@KCONofficial", ("IVE", "아이브", "KiiiKiii", "키키")),
    ("@Mnet", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@MnetMAMA", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@SBScatch", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@MBCkpop", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@kbsworldtv", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@Lollapalooza", ("IVE", "KiiiKiii")),
    ("@SUMMERSONIC", ("IVE", "KiiiKiii")),
    ("@TEO_universe", ("아이브", "IVE", "키키", "KiiiKiii", "안유진", "장원영")),
    ("@ZIP_DS", ("아이브", "IVE", "키키", "KiiiKiii")),
    ("@youngji_boxmedia", ("아이브", "IVE", "키키", "KiiiKiii", "안유진", "장원영")),
)

# The reviewed non-agency publishers (brands, magazines, foreign media, event
# organisers). The survey found them, ``data/external-channels.json`` records
# that a person reviewed them, and this tuple keeps them in the local discovery
# net instead of leaving them to one backfill run.
EXTERNAL_CHANNEL_SEARCHES = tuple(
    (
        str(entry.get("handle") or "").strip(),
        ("IVE", "아이브", "KiiiKiii", "키키"),
    )
    for entry in channel_registry.EXTERNAL_CATALOG.values()
    if str(entry.get("handle") or "").strip()
)
CHANNEL_SEARCHES = CHANNEL_SEARCHES + EXTERNAL_CHANNEL_SEARCHES

GLOBAL_SEARCHES = (
    "IVE SHOW WHAT I HAVE",
    "아이브 SHOW WHAT I HAVE",
    "IVE The Prom Queens",
    "아이브 팬콘 The Prom Queens",
    "KiiiKiii showcase",
    "키키 쇼케이스",
    "KiiiKiii fan concert",
    "키키 팬콘",
    "KiiiKiii festival",
    "IVE Lollapalooza",
    "아이브 롤라팔루자",
    "IVE SUMMER SONIC",
    "아이브 서머소닉",
    "IVE KCON",
    "아이브 케이콘",
    "KiiiKiii KCON",
    "IVE MMA",
    "아이브 멜론뮤직어워드",
    "IVE MAMA",
    "아이브 마마",
    "KiiiKiii MAMA",
    "IVE AAA",
    "아이브 아시아아티스트어워즈",
    "IVE Golden Disc",
    "아이브 골든디스크",
    "IVE SBS 가요대전",
    "아이브 가요대전",
    "IVE KBS 가요대축제",
    "아이브 가요대축제",
    "IVE MBC 가요대제전",
    "아이브 가요대제전",
    "KiiiKiii 가요대전",
    "아이브 불후의 명곡",
    "IVE 불후의 명곡",
    "아이브 리무진서비스",
    "IVE Leemujin",
    "아이브 it's Live",
    "IVE STUDIO CHOOM",
    "아이브 킬링보이스",
    "IVE THE FIRST TAKE",
    "아이브 차쥐뿔",
    "아이브 살롱드립",
    "아이브 집대성",
    "아이브 할명수",
    "아이브 지구오락실",
    "아이브 아는 형님",
    "아이브 놀라운 토요일",
    "아이브 런닝맨",
    "아이브 아이돌 인간극장",
    "키키 차쥐뿔",
    "키키 살롱드립",
    "키키 집대성",
    "키키 할명수",
    "키키 지구오락실",
    "키키 아는 형님",
    "키키 놀라운 토요일",
    "키키 런닝맨",
    "아이브 컬투쇼",
    "아이브 가요광장",
    "아이브 아이돌라디오",
    "KiiiKiii it's Live",
    "KiiiKiii STUDIO CHOOM",
    "키키 킬링보이스",
    "아이브 차린건 쥐뿔도 없지만",
    "안유진 차쥐뿔",
    "장원영 차쥐뿔",
    "키키 차린건 쥐뿔도 없지만",
    "아이브 집대성",
    "키키 집대성",
    "IVE SUMMER SONIC official",
    "아이브 살롱드립 테오",
)


class QuietLogger:
    def debug(self, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        print(message, file=sys.stderr)


def ydl_options(playlist_end: int) -> dict:
    return {
        "extract_flat": True,
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "playlistend": playlist_end,
        "logger": QuietLogger(),
        "http_headers": {"Accept-Language": KR_ACCEPT_LANGUAGE},
    }


def load_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def normalize_title(title: str | None) -> str:
    text = (title or "").strip().lower()
    text = re.sub(r"\s+", " ", text)
    return text


def iso_date(value: str | None) -> str | None:
    """The Asia/Seoul day of a stamp, a compact date, or a bare date."""
    return kst_date(value)


def channel_key(record: dict) -> str:
    for key in ("channel", "channel_name", "uploader", "group"):
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip().lower()
    return ""


def title_fingerprint(record: dict) -> tuple[str, str, str] | None:
    title = normalize_title(record.get("title"))
    date = iso_date(str(record.get("date") or record.get("published_at") or ""))
    channel = channel_key(record)
    if not title or not date or not channel:
        return None
    return (channel, date, title)


def repair_record_date(record: dict) -> bool:
    published = iso_date(str(record.get("published_at") or ""))
    current = iso_date(str(record.get("date") or ""))
    if published and current != published:
        record["date"] = published
        return True
    if current and record.get("date") != current:
        record["date"] = current
        return True
    return False


def dedup_by_id(records: list[dict]) -> tuple[list[dict], int]:
    seen: set[str] = set()
    unique: list[dict] = []
    removed = 0
    for record in records:
        video_id = record.get("video_id") or record.get("id")
        if not isinstance(video_id, str) or not video_id:
            unique.append(record)
            continue
        if video_id in seen:
            removed += 1
            continue
        seen.add(video_id)
        unique.append(record)
    return unique, removed


def known_ids(*lists: list[dict]) -> set[str]:
    found: set[str] = set()
    for records in lists:
        for record in records:
            video_id = record.get("video_id") or record.get("id")
            if isinstance(video_id, str) and video_id:
                found.add(video_id)
    return found


def known_fingerprints(*lists: list[dict]) -> set[tuple[str, str, str]]:
    found: set[tuple[str, str, str]] = set()
    for records in lists:
        for record in records:
            fingerprint = title_fingerprint(record)
            if fingerprint:
                found.add(fingerprint)
    return found


def mentions_ive(text: str) -> bool:
    """Kept for callers that only ask about a group spelling (boundary-safe)."""
    return identity.IVE in identity.group_evidence(text)


def mentions_kiki(text: str) -> bool:
    return identity.KIIIKIII in identity.group_evidence(text)


def detection(title: str, description: str, channel: str, channel_id: str = "") -> identity.Verdict:
    """The shared identification layer: group, members, and the reason."""
    return identity.verify(title, description, channel, channel_id=channel_id)


OFFICIAL_CHANNEL_EXACT = {
    "ive",
    "kiiikiii",
    "starship",
    "ive - topic",
    "kiiikiii - topic",
    "starship and ive",
    "차린건 쥐뿔도 없지만",
    "차린건 없지만",
    "집대성",
    "teo 테오",
    "빠더너스 bdns",
}
OFFICIAL_CHANNEL_TOKENS = (
    "kbs",
    "sbs",
    "mbc",
    "mnet",
    "m2",
    "jtbc",
    "tvn",
    "tvn joy",
    "kcon",
    "it's live",
    "its live",
    "studio choom",
    "스튜디오 춤",
    "dingo",
    "딩고",
    "the first take",
    "lollapalooza",
    "summer sonic",
    "1thek",
    "원더케이",
    "golden disc",
    "골든디스크",
    "melon",
    "멜론",
    "asia artist awards",
    "스타뉴스",
    "kgma",
    "the fact music awards",
    "tma",
    "starship",
    "스타쉽",
    "아는형님",
    "knowingbros",
    "놀라운 토요일",
    "amazing saturday",
    "런닝맨",
    "running man",
    "샾잉",
    "살롱드립",
    "할명수",
    "집대성",
    "채널십오야",
    "아이돌 라디오",
    "idol radio",
    "아이돌 인간극장",
    "디글",
    "diggle",
    "스브스",
    "dispatch",
    "디스패치",
    "oricon",
    "spotify korea",
    "kbs world",
    "mbc world",
    "엠뚜루마뚜루",
    "mhz",
    "kbs coolfm",
    "이지댄스 아카데미",
)


def official_channel(channel: str) -> bool:
    lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
    if not lowered:
        return False
    if lowered in OFFICIAL_CHANNEL_EXACT:
        return True
    if re.search(r"(^|[^a-z0-9])npop([^a-z0-9]|$)", lowered):
        return True
    if re.search(r"(^|[^a-z0-9])m2([^a-z0-9]|$)", lowered):
        return True
    if re.search(r"(^|[^a-z0-9])ena([^a-z0-9]|$)", lowered):
        return True
    return any(token in lowered for token in OFFICIAL_CHANNEL_TOKENS if token != "m2")


def detect_group(title: str, description: str, channel: str, channel_id: str = "") -> str | None:
    """Group for a candidate, only when the identification is verified."""
    verdict = detection(title, description, channel, channel_id)
    return verdict.group if verdict.ok else None


def passes_filter(title: str, description: str, channel: str, channel_id: str = "") -> bool:
    """Is this upload about IVE or KiiiKiii?

    Two separate questions, in order:

    1. *Is the source plausible?* A fan edit is refused, and the channel has to
       be one the archive recognises. This never proves the group.
    2. *Is the person identified?* ``identity.verify`` asks for a group spelling,
       an official channel, or a full unambiguous name. A short member name on
       its own is PENDING, not a pass — that is the rule that rejected the SBS
       ``무엇이든 해줄지니`` clips, whose only "IVE" signal was 이서진.
    """
    if UNOFFICIAL_TITLE.search(title):
        return False
    if FAN_CREATIVE_TITLE.search(title) and not channel_registry.is_fan(channel_id):
        return False
    verdict = detection(title, description, channel, channel_id)
    if not verdict.ok:
        return False
    if channel_id:
        # API rows carry the registry id; a publishable id is stronger evidence
        # than a channel title, which is localized and sometimes generic.
        return channel_registry.is_publishable(channel_id)
    channel_group, _member = identity.channel_identity(channel)
    return bool(channel_group) or official_channel(channel)


def yt_dlp_module():
    # Only the yt-dlp fallback needs this package. API-first and event jobs
    # import this module without paying for the dependency.
    import yt_dlp
    return yt_dlp


def flatten_entries(info: dict | None) -> list[dict]:
    """Search or playlist results reduced to the fields a survey/review needs."""
    rows = []
    for entry in (info or {}).get("entries") or []:
        if not entry:
            continue
        video_id = str(entry.get("id") or "").strip()
        channel_id = str(entry.get("channel_id") or "").strip()
        if len(video_id) != 11 or not channel_id:
            continue
        rows.append(
            {
                "video_id": video_id,
                "channel_id": channel_id,
                "channel": str(entry.get("channel") or entry.get("uploader") or "").strip(),
                "title": str(entry.get("title") or ""),
            }
        )
    return rows


def extract_entries(url: str, playlist_end: int) -> list[dict]:
    yt_dlp = yt_dlp_module()
    try:
        with yt_dlp.YoutubeDL(ydl_options(playlist_end)) as ydl:
            info = ydl.extract_info(url, download=False)
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as error:
        print(f"skip source: {url} ({error})", file=sys.stderr)
        return []
    if not info:
        return []
    entries = info.get("entries")
    if entries is None:
        return [info]
    return [entry for entry in entries if entry]


def collect_candidates(playlist_end: int) -> list[dict]:
    found: dict[str, dict] = {}
    sources: list[tuple[str, int]] = []
    for handle, queries in CHANNEL_SEARCHES:
        for query in queries:
            encoded = urllib.parse.quote(query)
            sources.append((f"https://www.youtube.com/{handle}/search?query={encoded}&hl=ko&gl=KR", playlist_end))
    for query in GLOBAL_SEARCHES:
        sources.append((f"ytsearch{playlist_end}:{query}", playlist_end))

    for index, (url, limit) in enumerate(sources, start=1):
        entries = extract_entries(url, limit)
        kept = 0
        for entry in entries:
            video_id = str(entry.get("id") or "").strip()
            title = str(entry.get("title") or "").strip()
            if not video_id or not title or title.lower() in UNAVAILABLE_TITLES:
                continue
            channel = str(entry.get("channel") or entry.get("uploader") or entry.get("playlist_uploader") or "")
            description = str(entry.get("description") or "")
            if not passes_filter(title, description, channel):
                continue
            if video_id not in found:
                found[video_id] = {
                    "video_id": video_id,
                    "title": title,
                    "channel": channel,
                    "description": description,
                    "duration": entry.get("duration"),
                }
                kept += 1
        print(f"source {index}/{len(sources)} {url} kept {kept} unique {len(found)}")
    return list(found.values())


def fetch_player(video_id: str) -> dict | None:
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(korean_player_request(video_id), timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            details = data.get("videoDetails") or {}
            status = ((data.get("playabilityStatus") or {}).get("status") or "").upper()
            micro = ((data.get("microformat") or {}).get("playerMicroformatRenderer") or {})
            playable = status in {"OK", "LIVE_STREAM_OFFLINE", "LOGIN_REQUIRED"} or bool(details.get("videoId"))
            if not details.get("title"):
                korean_title = fetch_korean_title(video_id)
                if korean_title:
                    details = {**details, "videoId": details.get("videoId") or video_id, "title": korean_title}
            if not details.get("videoId") and not details.get("title"):
                return {"playable": playable, "status": status or "UNAVAILABLE"}
            return {"details": details, "micro": micro, "playable": playable, "status": status or "OK"}
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            time.sleep(1.2 * (attempt + 1))
    print(f"skip details: {video_id} ({last_error})", file=sys.stderr)
    return None


def duration_seconds(details: dict, fallback: object) -> int | None:
    raw = details.get("lengthSeconds")
    if isinstance(raw, str) and raw.isdigit():
        return int(raw)
    if isinstance(raw, (int, float)):
        return int(raw)
    if isinstance(fallback, (int, float)):
        return int(fallback)
    return None


def fetch_ytdlp_meta(video_id: str) -> dict:
    yt_dlp = yt_dlp_module()
    try:
        with yt_dlp.YoutubeDL(
            {
                "skip_download": True,
                "quiet": True,
                "no_warnings": True,
                "ignoreerrors": True,
                "logger": QuietLogger(),
                "http_headers": {"Accept-Language": KR_ACCEPT_LANGUAGE},
            }
        ) as ydl:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError):
        return {}
    return info or {}


def build_record(candidate: dict, player: dict | None) -> dict | None:
    details = (player or {}).get("details") or {}
    micro = (player or {}).get("micro") or {}
    title = details.get("title") or candidate.get("title") or ""
    if not isinstance(title, str) or not title or title.lower() in UNAVAILABLE_TITLES:
        return None
    description = details.get("shortDescription")
    if not isinstance(description, str) or not description.strip():
        description = str(candidate.get("description") or "")
    channel = str(
        details.get("author")
        or micro.get("ownerChannelName")
        or candidate.get("channel")
        or ""
    )
    channel_id = str(
        details.get("channelId")
        or micro.get("ownerChannelId")
        or candidate.get("channel_id")
        or ""
    ).strip()
    verdict = detection(title, description, channel, channel_id)
    if not passes_filter(title, description, channel, channel_id):
        if verdict.status == identity.PENDING:
            identity.note_pending(candidate["video_id"], title, channel,
                                  description=description, source="collect_external", verdict=verdict)
        return None
    group = verdict.group
    if not group:
        return None
    if channel_id and channel_registry.title_evidence_required(channel_id) and not identity.subject_evidence(
        title, description, group.split(",")[0].strip()
    ):
        return None
    if not channel_id:
        # The player hid the owner, so the Data API has to settle it before this
        # row may be published; the pending queue keeps it until then.
        identity.note_pending(candidate["video_id"], title, channel, description=description,
                              source="collect_external", verdict=verdict)
        return None
    if not channel_registry.is_publishable(channel_id):
        quarantine.hold_video(candidate["video_id"], channel_registry.quarantine_reason(channel_id),
                              channel_id=channel_id, channel=channel, source="collect_external", title=title)
        return None
    decision = None
    if channel_registry.is_fan(channel_id):
        decision = fan_lane.inspect(title, candidate.get("live") or {}, description)
        if not decision.ok:
            quarantine.hold_video(candidate["video_id"], decision.reason, channel_id=channel_id,
                                  channel=channel, source="collect_external", title=title)
            if decision.reason in fan_lane.BLOCKED_REASONS:
                fan_lane.block(candidate["video_id"], decision.reason, channel_id=channel_id,
                               channel=channel, title=title)
            return None
    published = iso_date(micro.get("publishDate") or micro.get("uploadDate") or "")
    if not published or not description or not channel:
        meta = fetch_ytdlp_meta(candidate["video_id"])
        if not published:
            published = iso_date(str(meta.get("upload_date") or ""))
        if not description:
            description = str(meta.get("description") or "")
        if not channel:
            channel = str(meta.get("channel") or meta.get("uploader") or "")
        if not title:
            title = meta.get("title") or title
            if not isinstance(title, str):
                title = str(title)
    members = merge_members(
        extract_members(title, group.split(",")[0].strip()),
        extract_members(description, group.split(",")[0].strip()),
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
    video_id = candidate["video_id"]
    record = {
        "date": published,
        "published_at": iso_instant(micro.get("publishDate") or micro.get("uploadDate")) or published,
        "title": title,
        "member": format_members(members),
        "group": ", ".join(groups),
        "category": channel_registry.label_of(channel_id, channel) or channel,
        "channel": channel,
        "video_id": video_id,
        "channel_id": channel_id,
        "source_kind": channel_registry.classify(channel_id),
        "duration": duration_seconds(details, candidate.get("duration")),
        "thumbnail_url": hq_thumbnail(video_id),
        "description": description,
        "description_hashtags": original_hashtags(title, description),
        "playable": bool((player or {}).get("playable")),
    }
    if isinstance(record.get("duration"), int) and record["duration"] > 0:
        record["duration_state"] = VERIFIED
        record["duration_source"] = PLAYER_SOURCE
        record["duration_verified_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if decision and decision.kind:
        record["fan_kind"] = decision.kind
    apply_bucket(record)
    apply_crosscheck(record, contents=True)
    if blocked_wonyoung_record(record) or blocked_berriz_record(record):
        return None
    return record


def fill_thumbnail(record: dict) -> bool:
    video_id = record.get("video_id") or record.get("id")
    if not isinstance(video_id, str) or not video_id or record.get("type") == "notice":
        return False
    current = str(record.get("thumbnail_url") or record.get("thumbnail") or "").strip()
    if current and current.startswith("http") and "ytimg.com" in current:
        return False
    url = hq_thumbnail(video_id)
    record["thumbnail_url"] = url
    if "thumbnail" in record:
        record["thumbnail"] = url
    return True


def scan_duplicates(records: list[dict]) -> dict:
    id_counts: dict[str, int] = {}
    title_counts: dict[tuple[str, str, str], int] = {}
    for record in records:
        video_id = record.get("video_id") or record.get("id")
        if isinstance(video_id, str) and video_id:
            id_counts[video_id] = id_counts.get(video_id, 0) + 1
        fingerprint = title_fingerprint(record)
        if fingerprint:
            title_counts[fingerprint] = title_counts.get(fingerprint, 0) + 1
    return {
        "id_duplicates": sum(count - 1 for count in id_counts.values() if count > 1),
        "title_duplicates": sum(count - 1 for count in title_counts.values() if count > 1),
        "unique_ids": len(id_counts),
    }


def verify_integrity(records: list[dict], require_members_field: bool = True) -> dict:
    missing_thumb = 0
    bad_date = 0
    missing_members_field = 0
    unplayable = 0
    for record in records:
        video_id = record.get("video_id") or record.get("id")
        if record.get("type") == "notice" or not video_id:
            continue
        thumb = str(record.get("thumbnail_url") or record.get("thumbnail") or "")
        if not thumb or "ytimg.com" not in thumb:
            missing_thumb += 1
        date = iso_date(str(record.get("date") or record.get("published_at") or ""))
        if not date:
            bad_date += 1
        if require_members_field and "member" in record and record.get("member") is not None:
            if not isinstance(record.get("member"), str):
                missing_members_field += 1
        if record.get("playable") is False:
            unplayable += 1
    return {
        "missing_thumb": missing_thumb,
        "bad_date": bad_date,
        "bad_members": missing_members_field,
        "unplayable": unplayable,
    }


def refresh_members(record: dict) -> None:
    group = str(record.get("group") or "")
    hint = group.split(",")[0].strip() or None
    members = merge_members(
        extract_members(str(record.get("title") or ""), hint),
        extract_members(str(record.get("description") or ""), hint),
    )
    if members:
        record["member"] = format_members(members)


def main() -> None:
    playlist_end = 40 if "--daily" in sys.argv else 60
    contents = load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    before_rows = len(contents)

    date_repairs = 0
    for record in contents:
        if repair_record_date(record):
            date_repairs += 1
        apply_crosscheck(record, contents=True)
        fill_thumbnail(record)

    contents, id_removed = dedup_by_id(contents)
    print(f"contents rows {before_rows} -> {len(contents)} id_removed {id_removed} date_repairs {date_repairs}")

    existing_ids = known_ids(contents, videos, lives)
    existing_prints = known_fingerprints(contents, videos, lives)
    candidates = collect_candidates(playlist_end)
    skipped_id = 0
    pending: list[dict] = []
    for candidate in candidates:
        if candidate["video_id"] in existing_ids:
            skipped_id += 1
            continue
        pending.append(candidate)
    print(f"candidates {len(candidates)} skip_id {skipped_id} pending {len(pending)}")

    players: dict[str, dict | None] = {}
    if pending:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {pool.submit(fetch_player, item["video_id"]): item["video_id"] for item in pending}
            done = 0
            for future in as_completed(futures):
                video_id = futures[future]
                players[video_id] = future.result()
                done += 1
                if done % 25 == 0:
                    print(f"player {done}/{len(pending)}")

    added: list[dict] = []
    skipped_title = 0
    skipped_filter = 0
    skipped_unplayable = 0
    held: list[dict] = []
    shorts_ids = load_shorts_ids()
    for candidate in pending:
        player = players.get(candidate["video_id"])
        if player and player.get("playable") is False and player.get("status") in {"ERROR", "UNAVAILABLE"}:
            skipped_unplayable += 1
            continue
        record = build_record(candidate, player)
        if not record or not record.get("date"):
            skipped_filter += 1
            if player is None or (record and not record.get("date")):
                # The watch page was blocked or came back without a date, so the
                # video may well be ours. Keep it for the API to settle.
                held.append(candidate)
            continue
        fingerprint = title_fingerprint(record)
        if candidate["video_id"] in existing_ids or (fingerprint and fingerprint in existing_prints):
            skipped_title += 1
            continue
        apply_shorts_flag(record, shorts_ids)
        added.append(record)
        existing_ids.add(record["video_id"])
        if fingerprint:
            existing_prints.add(fingerprint)

    if held:
        import pending_verification

        print(f"held {pending_verification.enqueue(held, 'yt-dlp', 'player-blocked')} for API verification")
    if added:
        contents = added + contents
    save_records(CONTENTS_PATH, contents)

    for path in (YOUTUBE_LIVES_PATH,):
        records = load_records(path)
        changed = False
        for record in records:
            if fill_thumbnail(record):
                changed = True
        if changed:
            save_records(path, records)

    rebuild_catalog()
    catalog = load_records(CATALOG_PATH)
    for item in catalog:
        fill_thumbnail(item)
    save_records(CATALOG_PATH, catalog)

    contents_scan = scan_duplicates(contents)
    catalog_scan = scan_duplicates(catalog)
    contents_integrity = verify_integrity(contents)
    catalog_integrity = verify_integrity(catalog, require_members_field=False)
    unique_catalog = len({item.get("id") for item in catalog if item.get("id")})

    report = {
        "contents_id_removed": id_removed,
        "date_repairs": date_repairs,
        "candidates": len(candidates),
        "skipped_existing_id": skipped_id,
        "skipped_title_channel_date": skipped_title,
        "skipped_filter_or_date": skipped_filter,
        "skipped_unplayable": skipped_unplayable,
        "added": len(added),
        "contents_rows": len(contents),
        "catalog_unique": unique_catalog,
        "contents_id_duplicates": contents_scan["id_duplicates"],
        "contents_title_duplicates": contents_scan["title_duplicates"],
        "catalog_id_duplicates": catalog_scan["id_duplicates"],
        "catalog_title_duplicates": catalog_scan["title_duplicates"],
        "contents_missing_thumb": contents_integrity["missing_thumb"],
        "catalog_missing_thumb": catalog_integrity["missing_thumb"],
        "contents_bad_date": contents_integrity["bad_date"],
        "catalog_bad_date": catalog_integrity["bad_date"],
        "added_unplayable": sum(1 for record in added if record.get("playable") is False),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("=== collect report ===")
    for key, value in report.items():
        print(f"{key}: {value}")
    if (
        report["contents_id_duplicates"]
        or report["catalog_id_duplicates"]
        or report["contents_missing_thumb"]
        or report["catalog_missing_thumb"]
    ):
        raise SystemExit(1)


if __name__ == "__main__":
    main()

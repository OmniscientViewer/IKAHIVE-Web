"""Collect official pre-debut, IZ*ONE, and post-IZ*ONE videos.

Existing contents rows stay byte-for-byte in their classification fields.
Only new video IDs are appended, then the catalog is rebuilt.
"""

from __future__ import annotations

import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from classify_contents import apply_bucket, classify_record
from crosscheck import apply_crosscheck
from collect_external import (
    UNAVAILABLE_TITLES,
    fetch_player,
    fetch_ytdlp_meta,
    iso_date,
    known_ids,
    load_records,
    save_records,
    title_fingerprint,
    known_fingerprints,
)
from member_detect import format_members, merge_members
from shorts_tabs import apply_shorts_flag, classify_shorts_bucket
from unified import hq_thumbnail, rebuild_catalog
from wonyoung_guard import blocked_wonyoung_record

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "predebut_collect_report.json"

IZONE_CHANNEL_ID = "UCe_oTYByLWQYCUmgmOMU_xw"
IZONE_SOURCES = (
    "https://www.youtube.com/@officialIZONE/videos",
    "https://www.youtube.com/@officialIZONE/shorts",
    "https://www.youtube.com/@officialIZONE/streams",
)

# Official uploads whose metadata does not name the child actor.
# Appearance is limited to documented official credits.
VERIFIED_APPEARANCES = {
    "hsh54g9JmC0": ("리즈",),  # TAEYEON This Christmas MV, SMTOWN
    "6rj3h-cEqgg": ("안유진",),  # SOYOU X BAEKHYUN Rain MV, STARSHIP
    "1Q8J5nghxiM": ("안유진",),  # SOYOU X BAEKHYUN Rain MV, 1theK
}

SEARCHES = (
    "PRODUCE 48 안유진",
    "PRODUCE 48 장원영",
    "프로듀스48 안유진",
    "프로듀스48 장원영",
    "안유진 1분 PR PRODUCE",
    "장원영 1분 PR PRODUCE",
    "IZ*ONE 안유진",
    "IZ*ONE 장원영",
    "아이즈원 안유진",
    "아이즈원 장원영",
    "아이즈원 뮤직비디오",
    "IZ*ONE MV",
    "아이즈원 츄",
    "IZ*ONE CHU",
    "ENOZI Cam",
    "에너지캠 아이즈원",
    "아이즈원 ARCADE",
    "안유진 마리텔",
    "장원영 마리텔",
    "아이즈원 아는형님",
    "아이즈원 놀라운 토요일",
    "안유진 아는형님",
    "장원영 아는형님",
    "아이즈원 인기가요",
    "아이즈원 뮤직뱅크",
    "아이즈원 엠카운트다운",
    "아이즈원 음악중심",
    "IZ*ONE fancam 안유진",
    "IZ*ONE fancam 장원영",
    "안유진 직캠 아이즈원",
    "장원영 직캠 아이즈원",
    "아이즈원 콘서트",
    "IZ*ONE concert",
    "소유 백현 비가 와 MV",
    "태연 This Christmas MV",
    "안유진 최예나",
    "장원영 미야와키 사쿠라",
    "안유진 권은비",
    "장원영 조유리",
    "리즈 This Christmas",
    "가을 스타쉽 연습생",
    "레이 IVE 프리데뷔",
    "이서 프리데뷔 공식",
)

CHANNEL_SEARCHES = (
    ("@Mnet", ("PRODUCE 48 안유진", "PRODUCE 48 장원영", "프로듀스48 안유진", "프로듀스48 장원영")),
    ("@M2", ("아이즈원 안유진", "아이즈원 장원영", "IZ*ONE 안유진", "IZ*ONE 장원영")),
    ("@KBSKpop", ("아이즈원", "IZ*ONE", "안유진", "장원영")),
    ("@MBCkpop", ("아이즈원", "IZ*ONE")),
    ("@SBSKPOP", ("아이즈원", "IZ*ONE")),
    ("@STARSHIP_official", ("안유진", "장원영", "비가 와")),
    ("@smtown", ("This Christmas",)),
    ("@1theK", ("비가 와", "Rain SOYOU")),
    ("@officialIZONE", ("안유진", "장원영", "ENOZI", "CHU", "ARCADE")),
)

OTHER_IZONE = (
    "권은비",
    "미야와키 사쿠라",
    "사쿠라",
    "강혜원",
    "최예나",
    "김채원",
    "김민주",
    "야부키 나코",
    "나코",
    "혼다 히토미",
    "히토미",
    "조유리",
    "이채연",
    "KWON EUNBI",
    "SAKURA",
    "KANG HYEWON",
    "CHOI YENA",
    "KIM CHAEWON",
    "KIM MINJU",
    "NAKO",
    "HITOMI",
    "JO YURI",
    "LEE CHAEYEON",
)

STRONG_PATTERNS = (
    ("안유진", re.compile(r"안유진|AN\s*YU\s*JIN|ANYUJIN", re.IGNORECASE)),
    ("장원영", re.compile(r"장원영|JANG\s*WON\s*YOUNG|JANGWONYOUNG|WONYOUNG", re.IGNORECASE)),
    ("이서", re.compile(r"(?<![가-힣])이서(?![가-힣])|LEESEO|LEE\s*SEO", re.IGNORECASE)),
    ("가을", re.compile(r"(?<![가-힣])가을(?![가-힣])|GAEUL", re.IGNORECASE)),
    ("레이", re.compile(r"(?<![가-힣])레이(?![가-힣])|(?<![A-Za-z])REI(?![A-Za-z])", re.IGNORECASE)),
    ("리즈", re.compile(r"(?<![가-힣])리즈(?![가-힣])|(?<![A-Za-z])LIZ(?![A-Za-z])", re.IGNORECASE)),
)

AMBIGUOUS = {"가을", "레이", "리즈", "이서"}
CONTEXT = re.compile(
    r"아이브|\bIVE\b|스타쉽|STARSHIP|아이즈원|IZ\*?\s*ONE|IZONE|프로듀스\s*48|PRODUCE\s*48|연습생",
    re.IGNORECASE,
)
IZONE_MARK = re.compile(r"아이즈원|IZ\*?\s*ONE|IZONE|ENOZI|에너지\s*캠|아이즈원\s*츄|IZ\*ONE\s*CHU", re.IGNORECASE)
PRODUCE_MARK = re.compile(r"프로듀스\s*48|PRODUCE\s*48|프듀\s*48", re.IGNORECASE)
UNOFFICIAL = re.compile(
    r"비공식|unofficial|fan\s*made|팬메이드|교차편집|stage mix|교차\s*편집|"
    r"color coded|가사 영상|lyrics video|reaction|리액션 영상",
    re.IGNORECASE,
)
OFFICIAL_TOKENS = (
    "iz*one",
    "izone",
    "아이즈원",
    "mnet",
    "m2",
    "kbs",
    "sbs",
    "mbc",
    "starship",
    "스타쉽",
    "smtown",
    "1thek",
    "원더케이",
    "stone music",
    "스톤뮤직",
    "stone music entertainment",
    "cj enm",
    "genie",
    "지니",
    "melon",
    "멜론",
    "딩고",
    "dingo",
    "studio choom",
    "it's live",
    "its live",
    "kcon",
    "아는형님",
    "knowing bros",
    "놀라운 토요일",
    "amazing saturday",
    "마리텔",
    "tvn",
    "jtbc",
    "펩시",
    "pepsi",
    "vogue",
    "보그",
    "elle",
    "엘르",
    "wkorea",
    "w korea",
    "cosmopolitan",
    "코스모폴리탄",
    "문명특급",
    "모비딕",
    "컬투",
    "볼륨을 높여요",
    "호구",
    "감빵",
    "복면가왕",
    "딩고",
    "dingo",
    "studio choom",
    "kcon",
)
HIDDEN_CHANNEL = re.compile(r"전지적시청자의시점|omniscient", re.IGNORECASE)

MV_HINT = re.compile(r"\bM\s*/\s*V\b|\bMV\b|music video|뮤직비디오|뮤비", re.IGNORECASE)
TEASER_HINT = re.compile(r"teaser|trailer|티저|preview|프리뷰|예고|making|메이킹|behind|비하인드", re.IGNORECASE)
CF_HINT = re.compile(r"\bCF\b|광고|commercial|펩시|pepsi", re.IGNORECASE)
MC_INTERVIEW = re.compile(
    r"(인기가요|inkigayo|뮤직뱅크|music\s*bank).{0,24}(인터뷰|interview|MC)|"
    r"(인터뷰|interview|MC).{0,24}(인기가요|inkigayo|뮤직뱅크|music\s*bank)",
    re.IGNORECASE,
)
STAGE_HINT = re.compile(
    r"프로듀스\s*48|PRODUCE\s*48|경연|직캠|페이스캠|fancam|face\s*cam|"
    r"인기가요|뮤직뱅크|엠카운트다운|음악중심|쇼챔피언|더쇼|music bank|inkigayo",
    re.IGNORECASE,
)
CONCERT_HINT = re.compile(r"콘서트|concert|쇼케이스|showcase|팬미팅|fan\s*meet|팬미팅", re.IGNORECASE)
ORIGINAL_HINT = re.compile(r"ENOZI|에너지\s*캠|ARCADE|1\s*,\s*2\s*,\s*3\s*IVE", re.IGNORECASE)
VARIETY_HINT = re.compile(
    r"아이즈원\s*츄|IZ\*ONE\s*CHU|IZONE\s*CHU|마리텔|아는\s*형님|놀라운 토요일|놀토|"
    r"knowing\s*bros|amazing\s*saturday",
    re.IGNORECASE,
)
PREVIEW_FILM = re.compile(r"SHOW WHAT I HAVE", re.IGNORECASE)
PR_SHORT = re.compile(r"1분\s*PR|자기소개|아이컨택|eye\s*contact", re.IGNORECASE)
CHALLENGE = re.compile(r"challenge|챌린지", re.IGNORECASE)


def official_channel(channel: str) -> bool:
    lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
    if not lowered or HIDDEN_CHANNEL.search(lowered):
        return False
    if lowered in {"ive", "kiiikiii", "starship", "starship tv", "starshiptv"}:
        return True
    return any(token in lowered for token in OFFICIAL_TOKENS)


def named_members(text: str) -> list[str]:
    found: list[str] = []
    for name, pattern in STRONG_PATTERNS:
        if pattern.search(text or "") and name not in found:
            found.append(name)
    return found


def izone_official(channel: str) -> bool:
    lowered = (channel or "").lower()
    return "iz*one" in lowered or "izone" in lowered or "아이즈원" in (channel or "")


def other_member_solo(title: str, description: str) -> bool:
    blob_title = title or ""
    if named_members(blob_title) or named_members(description or ""):
        return False
    if IZONE_MARK.search(blob_title) and not any(name.lower() in blob_title.lower() for name in OTHER_IZONE):
        return False
    return any(name.lower() in blob_title.lower() for name in OTHER_IZONE)


def featured_members(title: str, description: str, channel: str, video_id: str) -> list[str]:
    if video_id in VERIFIED_APPEARANCES:
        return list(VERIFIED_APPEARANCES[video_id])
    blob = f"{title}\n{description}\n{channel}"
    members = named_members(f"{title}\n{description}")
    kept: list[str] = []
    for name in members:
        if name in AMBIGUOUS and not CONTEXT.search(blob) and not izone_official(channel):
            continue
        kept.append(name)
    if kept:
        return kept
    if izone_official(channel) and not other_member_solo(title, description):
        if IZONE_MARK.search(blob) or izone_official(channel):
            return ["안유진", "장원영"]
    return []


def classify_new(record: dict) -> str:
    title = str(record.get("title") or "")
    description = str(record.get("description") or "")
    channel = str(record.get("channel") or "")
    blob = f"{title}\n{description}\n{channel}"
    if TEASER_HINT.search(title) or CF_HINT.search(title) or PREVIEW_FILM.search(title) or MC_INTERVIEW.search(title):
        if not MV_HINT.search(title) or TEASER_HINT.search(title):
            return "Official"
    if MV_HINT.search(title) and not TEASER_HINT.search(title):
        return "MV"
    if ORIGINAL_HINT.search(blob) and not TEASER_HINT.search(title):
        return "Original contents"
    if VARIETY_HINT.search(blob):
        return "Variety"
    if CONCERT_HINT.search(title) and not STAGE_HINT.search(title):
        return "Concert"
    if STAGE_HINT.search(title) and not TEASER_HINT.search(title) and not VARIETY_HINT.search(title):
        return "Stage"
    return classify_record(record)


def shorts_bucket_for(record: dict) -> str:
    title = str(record.get("title") or "")
    if PR_SHORT.search(title) or CHALLENGE.search(title):
        if re.search(r"아이컨택|eye\s*contact|직캠|fancam", title, re.IGNORECASE):
            return "Stage"
        return "Official / Challenge"
    if PRODUCE_MARK.search(title) and re.search(r"무대|직캠|경연|fancam", title, re.IGNORECASE):
        return "Stage"
    return classify_shorts_bucket(record)


def extract_entries(url: str, playlist_end: int | None) -> list[dict]:
    import yt_dlp

    class QuietLogger:
        def debug(self, message: str) -> None:
            return

        def info(self, message: str) -> None:
            return

        def warning(self, message: str) -> None:
            return

        def error(self, message: str) -> None:
            print(message, file=sys.stderr)

    options = {
        "extract_flat": True,
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "logger": QuietLogger(),
        "http_headers": {"Accept-Language": "ko-KR,ko;q=0.9"},
    }
    if playlist_end:
        options["playlistend"] = playlist_end
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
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


def remember(found: dict[str, dict], entry: dict, source_channel: str = "") -> None:
    video_id = str(entry.get("id") or "").strip()
    title = str(entry.get("title") or "").strip()
    if not video_id or not title or title.lower() in UNAVAILABLE_TITLES:
        return
    channel = str(entry.get("channel") or entry.get("uploader") or entry.get("playlist_uploader") or source_channel or "")
    if video_id not in found:
        found[video_id] = {
            "video_id": video_id,
            "title": title,
            "channel": channel,
            "description": str(entry.get("description") or ""),
            "duration": entry.get("duration"),
        }


def collect_candidates() -> list[dict]:
    found: dict[str, dict] = {}
    for video_id, members in VERIFIED_APPEARANCES.items():
        found[video_id] = {
            "video_id": video_id,
            "title": "",
            "channel": "",
            "description": "",
            "duration": None,
            "verified_members": list(members),
        }
    sources: list[tuple[str, int | None, str]] = []
    for url in IZONE_SOURCES:
        sources.append((url, None, "official IZ*ONE"))
    for handle, queries in CHANNEL_SEARCHES:
        for query in queries:
            sources.append((f"https://www.youtube.com/{handle}/search?query={query}&hl=ko&gl=KR", 30, ""))
    for query in SEARCHES:
        sources.append((f"ytsearch25:{query}", 25, ""))

    for index, (url, limit, source_channel) in enumerate(sources, start=1):
        entries = extract_entries(url, limit)
        before = len(found)
        for entry in entries:
            remember(found, entry, source_channel)
        print(f"source {index}/{len(sources)} {url} +{len(found) - before} unique {len(found)}")
    return list(found.values())


def build_new_record(candidate: dict, player: dict | None) -> dict | None:
    details = (player or {}).get("details") or {}
    micro = (player or {}).get("micro") or {}
    video_id = candidate["video_id"]
    title = details.get("title") or candidate.get("title") or ""
    if not isinstance(title, str) or not title or title.lower() in UNAVAILABLE_TITLES:
        return None
    description = details.get("shortDescription")
    if not isinstance(description, str):
        description = str(candidate.get("description") or "")
    channel = str(details.get("author") or micro.get("ownerChannelName") or candidate.get("channel") or "")
    published = iso_date(micro.get("publishDate") or micro.get("uploadDate") or "")
    if not published or not channel or not description:
        meta = fetch_ytdlp_meta(video_id)
        published = published or iso_date(str(meta.get("upload_date") or ""))
        channel = channel or str(meta.get("channel") or meta.get("uploader") or "")
        if not description:
            description = str(meta.get("description") or "")
        if not title:
            title = str(meta.get("title") or "")
    if not published or not channel or not title:
        return None
    if UNOFFICIAL.search(title) or not official_channel(channel):
        return None
    members = featured_members(title, description, channel, video_id)
    if not members:
        return None
    if PRODUCE_MARK.search(f"{title}\n{description}") and not named_members(f"{title}\n{description}") and video_id not in VERIFIED_APPEARANCES:
        return None
    record = {
        "date": published,
        "published_at": micro.get("publishDate") or micro.get("uploadDate") or published,
        "title": title,
        "member": format_members(merge_members(members)),
        "group": "IVE",
        "category": channel,
        "channel": channel,
        "video_id": video_id,
        "duration": None,
        "thumbnail_url": hq_thumbnail(video_id),
        "description": description,
        "playable": bool((player or {}).get("playable", True)),
        "url": f"https://www.youtube.com/watch?v={video_id}",
    }
    raw_duration = details.get("lengthSeconds")
    if isinstance(raw_duration, str) and raw_duration.isdigit():
        record["duration"] = int(raw_duration)
    elif isinstance(candidate.get("duration"), (int, float)):
        record["duration"] = int(candidate["duration"])
    record["bucket"] = classify_new(record)
    apply_crosscheck(record, contents=True)
    apply_shorts_flag(record)
    if record.get("shorts") is True:
        record["shorts_bucket"] = shorts_bucket_for(record)
        record["url"] = f"https://www.youtube.com/shorts/{video_id}"
    else:
        record["shorts"] = False
        record.pop("shorts_bucket", None)
    if blocked_wonyoung_record(record):
        return None
    return record


def snapshot_existing(records: list[dict]) -> dict[str, tuple]:
    snap: dict[str, tuple] = {}
    for record in records:
        video_id = record.get("video_id")
        if isinstance(video_id, str) and video_id:
            snap[video_id] = (
                record.get("bucket"),
                record.get("shorts"),
                record.get("shorts_bucket"),
                record.get("category"),
                record.get("title"),
                record.get("date"),
            )
    return snap


def main() -> None:
    contents = load_records(CONTENTS_PATH)
    videos = load_records(VIDEOS_PATH)
    lives = load_records(YOUTUBE_LIVES_PATH)
    before = snapshot_existing(contents)
    existing_ids = known_ids(contents, videos, lives)
    existing_prints = known_fingerprints(contents, videos, lives)

    candidates = collect_candidates()
    pending = [item for item in candidates if item["video_id"] not in existing_ids]
    print(f"candidates {len(candidates)} pending {len(pending)} existing {len(existing_ids)}")

    players: dict[str, dict | None] = {}
    if pending:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {pool.submit(fetch_player, item["video_id"]): item["video_id"] for item in pending}
            done = 0
            for future in as_completed(futures):
                video_id = futures[future]
                players[video_id] = future.result()
                done += 1
                if done % 25 == 0 or done == len(pending):
                    print(f"player {done}/{len(pending)}")

    added: list[dict] = []
    skipped = {"filter": 0, "duplicate": 0, "unplayable": 0}
    for candidate in pending:
        player = players.get(candidate["video_id"])
        if player and player.get("playable") is False and player.get("status") in {"ERROR", "UNAVAILABLE"}:
            skipped["unplayable"] += 1
            continue
        record = build_new_record(candidate, player)
        if not record:
            skipped["filter"] += 1
            continue
        fingerprint = title_fingerprint(record)
        if record["video_id"] in existing_ids or (fingerprint and fingerprint in existing_prints):
            skipped["duplicate"] += 1
            continue
        added.append(record)
        existing_ids.add(record["video_id"])
        if fingerprint:
            existing_prints.add(fingerprint)

    if added:
        contents = added + contents
        save_records(CONTENTS_PATH, contents)

    after_records = load_records(CONTENTS_PATH)
    changed_existing = 0
    for record in after_records:
        video_id = record.get("video_id")
        if video_id in before:
            current = (
                record.get("bucket"),
                record.get("shorts"),
                record.get("shorts_bucket"),
                record.get("category"),
                record.get("title"),
                record.get("date"),
            )
            if current != before[video_id]:
                changed_existing += 1

    rebuild_catalog()
    catalog = load_records(CATALOG_PATH)
    report = {
        "candidates": len(candidates),
        "pending": len(pending),
        "added": len(added),
        "skipped_filter": skipped["filter"],
        "skipped_duplicate": skipped["duplicate"],
        "skipped_unplayable": skipped["unplayable"],
        "changed_existing": changed_existing,
        "contents_rows": len(after_records),
        "catalog_unique": len({item.get("id") for item in catalog if item.get("id")}),
        "added_buckets": {},
        "added_shorts": sum(1 for record in added if record.get("shorts") is True),
        "added_titles": [
            {
                "video_id": record["video_id"],
                "date": record["date"],
                "bucket": record.get("bucket"),
                "shorts": record.get("shorts"),
                "shorts_bucket": record.get("shorts_bucket"),
                "member": record.get("member"),
                "channel": record.get("channel"),
                "title": record.get("title"),
            }
            for record in added
        ],
    }
    buckets: dict[str, int] = {}
    for record in added:
        key = "Shorts" if record.get("shorts") is True else str(record.get("bucket") or "")
        buckets[key] = buckets.get(key, 0) + 1
    report["added_buckets"] = buckets
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("=== predebut collect report ===")
    for key in (
        "candidates",
        "pending",
        "added",
        "skipped_filter",
        "skipped_duplicate",
        "skipped_unplayable",
        "changed_existing",
        "contents_rows",
        "catalog_unique",
        "added_shorts",
    ):
        print(f"{key}: {report[key]}")
    print("added_buckets", buckets)
    if changed_existing:
        raise SystemExit("existing classification changed")


if __name__ == "__main__":
    main()

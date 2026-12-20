"""Collect still-missing official pre-debut, IZ*ONE external, and friendship videos.

Existing contents rows keep their classification fields. Only new video IDs are
appended, then era tags and the catalog are rebuilt.
"""

from __future__ import annotations

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from collect_external import (
    UNAVAILABLE_TITLES,
    fetch_player,
    known_fingerprints,
    known_ids,
    load_records,
    save_records,
    title_fingerprint,
)
from collect_predebut import (
    HIDDEN_CHANNEL,
    IZONE_MARK,
    PRODUCE_MARK,
    UNOFFICIAL,
    VARIETY_HINT,
    build_new_record,
    extract_entries,
    featured_members,
    named_members,
    official_channel,
    other_member_solo,
    remember,
    snapshot_existing,
)
from crosscheck import apply_crosscheck
from era_tags import apply_era_tags, former_member_named, yujin_or_wonyoung_in_title
from unified import rebuild_catalog
from wonyoung_guard import blocked_wonyoung_record

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "missing_era_collect_report.json"

EXTRA_OFFICIAL = (
    "vogue",
    "보그",
    "elle",
    "엘르",
    "wkorea",
    "w korea",
    "더블유",
    "cosmopolitan",
    "코스모폴리탄",
    "문명특급",
    "mmtg",
    "모비딕",
    "mobidic",
    "컬투",
    "cultwo",
    "두시탈출",
    "볼륨을 높여요",
    "volume up",
    "호구",
    "감빵",
    "복면가왕",
    "masked singer",
    "sbs radio",
    "kbs cool",
    "mbc radio",
    "studio choom",
    "딩고",
    "dingo",
    "1thek",
    "원더케이",
    "kcon",
    "it's live",
    "its live",
    "smtown",
    "starship",
    "스타쉽",
)
VARIETY_EXTRA = re.compile(
    r"마리텔|호구들의|감빵생활|복면가왕|아는\s*형님|놀라운 토요일|놀토|"
    r"볼륨을\s*높여요|컬투쇼|두시탈출|문명특급|모비딕|딩고|studio\s*choom|"
    r"보그|엘르|코스모폴리탄|vogue|elle|cosmopolitan",
    re.IGNORECASE,
)
YUJIN_WONYOUNG = ("안유진", "장원영")

SEARCHES = (
    "아이즈원 딩고",
    "IZ*ONE Dingo",
    "아이즈원 스튜디오 춤",
    "IZ*ONE Studio Choom",
    "아이즈원 1theK",
    "아이즈원 문명특급",
    "아이즈원 모비딕",
    "아이즈원 KCON",
    "IZ*ONE KCON",
    "아이즈원 마리텔",
    "안유진 마리텔 V2",
    "장원영 마리텔",
    "아이즈원 호구들의 감빵생활",
    "안유진 호구들의 감빵생활",
    "아이즈원 복면가왕",
    "안유진 복면가왕",
    "아이즈원 아는형님",
    "아이즈원 놀라운 토요일",
    "아이즈원 볼륨을 높여요",
    "아이즈원 컬투쇼",
    "안유진 컬투쇼",
    "장원영 컬투쇼",
    "아이즈원 보그",
    "아이즈원 엘르",
    "아이즈원 더블유",
    "아이즈원 코스모폴리탄",
    "안유진 보그 아이즈원",
    "장원영 엘르 아이즈원",
    "리즈 This Christmas",
    "이서 SM 키즈",
    "이서 SM루키즈",
    "LEESEO SM kids",
    "SHOW WHAT I HAVE preview",
    "아이브 SHOW WHAT I HAVE 프리뷰",
    "안유진 프리데뷔 CF",
    "장원영 프리데뷔 CF",
    "안유진 비가 와",
    "가을 프리데뷔 공식",
    "레이 프리데뷔 공식",
    "안유진 최예나 챌린지",
    "장원영 조유리 챌린지",
    "안유진 권은비",
    "장원영 사쿠라",
    "아이즈원 재결합",
    "안유진 김민주",
    "장원영 김채원",
)

CHANNEL_SEARCHES = (
    ("@dingomusic", ("아이즈원", "IZ*ONE", "안유진", "장원영")),
    ("@STUDIOCHOOM", ("아이즈원", "IZ*ONE", "안유진", "장원영")),
    ("@1theK", ("아이즈원", "IZ*ONE", "비가 와", "안유진", "장원영")),
    ("@MBCentertainment", ("아이즈원", "마리텔", "안유진", "장원영")),
    ("@withMBC", ("아이즈원", "마리텔")),
    ("@KBSEntertainment", ("아이즈원", "볼륨을 높여요")),
    ("@SBSenter", ("아이즈원", "놀라운 토요일", "복면가왕")),
    ("@JTBCEntertainment", ("아이즈원", "아는형님", "호구들의 감빵생활")),
    ("@tvN", ("아이즈원", "놀라운 토요일")),
    ("@VOGUEKOREA", ("아이즈원", "안유진", "장원영")),
    ("@ELLEKOREA", ("아이즈원", "안유진", "장원영")),
    ("@wkorea", ("아이즈원", "안유진", "장원영")),
    ("@COSMOPOLITANKOREA", ("아이즈원", "안유진", "장원영")),
    ("@KCONofficial", ("아이즈원", "IZ*ONE")),
    ("@smtown", ("This Christmas", "이서", "LEESEO")),
    ("@IVEstarship", ("SHOW WHAT I HAVE", "preview", "프리뷰")),
    ("@STARSHIP_official", ("안유진", "장원영", "리즈", "가을", "레이", "이서")),
    ("@Mnet", ("아이즈원", "PRODUCE 48 안유진", "PRODUCE 48 장원영")),
    ("@M2", ("아이즈원", "IZ*ONE")),
)


FAN_CHANNEL = re.compile(
    r"forever|craze|topic|입덕|영원|형선고|블루지니|wizone|pd48|1분아이즈원|라이브클립|모든것|아이즈원쇼|아이즈원&",
    re.IGNORECASE,
)
STRICT_OFFICIAL = (
    "iz*one",
    "official iz*one",
    "mnet",
    "m2",
    "kbs",
    "sbs",
    "mbc",
    "jtbc",
    "tvn",
    "studio choom",
    "스튜디오 춤",
    "1thek",
    "원더케이",
    "dingo",
    "딩고",
    "kcon",
    "vogue",
    "보그",
    "elle",
    "엘르",
    "w korea",
    "wkorea",
    "cosmopolitan",
    "코스모폴리탄",
    "starship",
    "스타쉽",
    "smtown",
    "ive",
    "stone music",
    "스톤뮤직",
    "it's live",
    "문명특급",
    "모비딕",
)


def extra_official(channel: str) -> bool:
    lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
    if not lowered or HIDDEN_CHANNEL.search(lowered) or FAN_CHANNEL.search(lowered):
        return False
    if lowered in {"ive", "iz*one", "izone", "아이즈원"}:
        return True
    return any(token in lowered for token in STRICT_OFFICIAL)


def in_scope(record: dict) -> bool:
    date = str(record.get("date") or "")[:10]
    members = named_members(f"{record.get('title') or ''}\n{record.get('description') or ''}\n{record.get('member') or ''}")
    if not members:
        members = [part.strip() for part in str(record.get("member") or "").split(",") if part.strip()]
    if date and date < "2021-12-01" and members:
        return True
    if (
        date >= "2021-05-01"
        and any(name in members for name in YUJIN_WONYOUNG)
        and former_member_named(record)
        and yujin_or_wonyoung_in_title(record)
    ):
        return True
    return False


def collect_candidates() -> list[dict]:
    found: dict[str, dict] = {}
    sources: list[tuple[str, int | None, str]] = []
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


def accept_record(record: dict) -> bool:
    title = str(record.get("title") or "")
    description = str(record.get("description") or "")
    channel = str(record.get("channel") or "")
    if UNOFFICIAL.search(title) or not extra_official(channel):
        return False
    if other_member_solo(title, description) and not named_members(f"{title}\n{description}"):
        return False
    members = featured_members(title, description, channel, str(record.get("video_id") or ""))
    if not members:
        return False
    if PRODUCE_MARK.search(f"{title}\n{description}") and not named_members(f"{title}\n{description}"):
        return False
    if re.search(r"PRODUCE\s*X\s*101|프로듀스\s*X", title, re.IGNORECASE):
        return False
    if IZONE_MARK.search(title) and other_member_solo(title, description):
        return False
    title_members = named_members(title)
    group_official = extra_official(channel) and (
        IZONE_MARK.search(title) or "iz*one" in channel.lower() or channel.lower() in {"ive", "iz*one"}
    )
    if not title_members and not group_official:
        return False
    if "가을" in members and not re.search(r"아이브|\bIVE\b|가을\s*이|GAEUL", f"{title}\n{description}", re.IGNORECASE):
        members = [name for name in members if name != "가을"]
        if not members:
            return False
    record["member"] = ", ".join(members)
    if VARIETY_EXTRA.search(f"{title}\n{description}\n{channel}") and record.get("shorts") is not True:
        if record.get("bucket") not in {"MV", "Stage", "Concert"}:
            record["bucket"] = "Variety"
    apply_crosscheck(record, contents=True)
    if blocked_wonyoung_record(record):
        return False
    return in_scope(record)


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
    skipped = {"filter": 0, "duplicate": 0, "unplayable": 0, "scope": 0}
    for candidate in pending:
        player = players.get(candidate["video_id"])
        if player and player.get("playable") is False and player.get("status") in {"ERROR", "UNAVAILABLE"}:
            skipped["unplayable"] += 1
            continue
        record = build_new_record(candidate, player)
        if not record:
            # Retry with expanded official-channel allowance.
            if not player:
                skipped["filter"] += 1
                continue
            details = (player or {}).get("details") or {}
            micro = (player or {}).get("micro") or {}
            channel = str(details.get("author") or micro.get("ownerChannelName") or candidate.get("channel") or "")
            if extra_official(channel) and not official_channel(channel):
                patched = dict(candidate)
                patched["channel"] = channel
                record = build_new_record(patched, player)
            if not record:
                skipped["filter"] += 1
                continue
        if not accept_record(record):
            skipped["scope"] += 1
            continue
        fingerprint = title_fingerprint(record)
        if record["video_id"] in existing_ids or (fingerprint and fingerprint in existing_prints):
            skipped["duplicate"] += 1
            continue
        apply_era_tags(record)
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
        apply_era_tags(record)
    save_records(CONTENTS_PATH, after_records)

    rebuild_catalog()
    catalog = load_records(CATALOG_PATH)
    report = {
        "candidates": len(candidates),
        "pending": len(pending),
        "added": len(added),
        "skipped_filter": skipped["filter"],
        "skipped_duplicate": skipped["duplicate"],
        "skipped_unplayable": skipped["unplayable"],
        "skipped_scope": skipped["scope"],
        "changed_existing": changed_existing,
        "contents_rows": len(after_records),
        "catalog_unique": len({item.get("id") for item in catalog if item.get("id")}),
        "added_shorts": sum(1 for record in added if record.get("shorts") is True),
        "added_titles": [
            {
                "video_id": record["video_id"],
                "date": record["date"],
                "bucket": record.get("bucket"),
                "shorts": record.get("shorts"),
                "member": record.get("member"),
                "channel": record.get("channel"),
                "era_tags": record.get("era_tags"),
                "title": record.get("title"),
            }
            for record in added
        ],
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("=== missing era collect report ===")
    for key in (
        "candidates",
        "pending",
        "added",
        "skipped_filter",
        "skipped_duplicate",
        "skipped_unplayable",
        "skipped_scope",
        "changed_existing",
        "contents_rows",
        "catalog_unique",
        "added_shorts",
    ):
        print(f"{key}: {report[key]}")
    if changed_existing:
        raise SystemExit("existing classification changed")


if __name__ == "__main__":
    main()

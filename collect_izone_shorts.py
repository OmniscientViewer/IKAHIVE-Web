"""Collect missing official An Yujin / Jang Wonyoung pre-debut and IZ*ONE Shorts.

Existing contents rows stay unchanged. Only new Shorts IDs are appended.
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
    iso_date,
    known_fingerprints,
    known_ids,
    load_records,
    save_records,
    title_fingerprint,
)
from collect_predebut import (
    OTHER_IZONE,
    extract_entries,
    other_member_solo,
    shorts_bucket_for,
    snapshot_existing,
)
import channel_registry
import quarantine
import relevance
from crosscheck import apply_crosscheck
from era_tags import apply_era_tags
from member_detect import format_members, merge_members
from shorts_tabs import probe_shorts_format
from unified import hq_thumbnail, rebuild_catalog
from wonyoung_guard import blocked_wonyoung_record

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
REPORT_PATH = ROOT / "izone_shorts_collect_report.json"

UNOFFICIAL = re.compile(
    r"비공식|unofficial|fan\s*made|팬메이드|교차편집|stage mix|교차\s*편집|"
    r"color coded|가사 영상|lyrics video|reaction|리액션",
    re.IGNORECASE,
)
PRODUCE_X = re.compile(r"PRODUCE\s*X\s*101|프로듀스\s*X", re.IGNORECASE)
YUJIN = re.compile(r"안유진|AN\s*YU\s*JIN|ANYUJIN", re.IGNORECASE)
WONYOUNG = re.compile(r"장원영|JANG\s*WON\s*YOUNG|JANGWONYOUNG|WONYOUNG", re.IGNORECASE)

SHORTS_TABS = (
    "https://www.youtube.com/@officialIZONE/shorts",
    "https://www.youtube.com/@STARSHIP_official/shorts",
)
TITLE_KEEP = re.compile(
    r"안유진|장원영|ANYUJIN|WONYOUNG|YU\s*JIN|WON\s*YOUNG|"
    r"아이즈원|IZ\*?\s*ONE|IZONE|프로듀스\s*48|PRODUCE\s*48|프듀\s*48|"
    r"아이컨택|1분\s*PR",
    re.IGNORECASE,
)

SEARCHES = (
    "PRODUCE 48 안유진 쇼츠",
    "PRODUCE 48 장원영 쇼츠",
    "프로듀스48 안유진 1분 PR",
    "프로듀스48 장원영 1분 PR",
    "프로듀스48 안유진 아이컨택",
    "프로듀스48 장원영 아이컨택",
    "아이즈원 안유진 쇼츠",
    "아이즈원 장원영 쇼츠",
    "IZ*ONE 안유진 shorts",
    "IZ*ONE 장원영 shorts",
    "IZ*ONE CHU 안유진",
    "IZ*ONE CHU 장원영",
    "M2 안유진 아이즈원",
    "M2 장원영 아이즈원",
    "안유진 프리데뷔 쇼츠",
    "장원영 프리데뷔 쇼츠",
)

CHANNEL_SEARCHES = (
    ("@officialIZONE", ("안유진", "장원영", "CHU", "shorts")),
    ("@Mnet", ("PRODUCE 48 안유진", "PRODUCE 48 장원영", "아이즈원 안유진", "아이즈원 장원영")),
    ("@M2", ("안유진", "장원영", "아이즈원", "PRODUCE 48")),
    ("@KBSKpop", ("아이즈원 안유진", "아이즈원 장원영")),
    ("@MBCkpop", ("아이즈원 안유진", "아이즈원 장원영")),
    ("@SBSKPOP", ("아이즈원 안유진", "아이즈원 장원영")),
)



def yujin_or_wonyoung(text: str) -> list[str]:
    found: list[str] = []
    if YUJIN.search(text or ""):
        found.append("안유진")
    if WONYOUNG.search(text or ""):
        found.append("장원영")
    return found


def featured_members(title: str, description: str, channel_id: str) -> list[str]:
    named = yujin_or_wonyoung(f"{title}\n{description}")
    if named:
        return named
    if other_member_solo(title, description):
        return []
    # Only the group's own channel may stand in for a cast list; a broadcaster's
    # show is not evidence that these two members were the ones on camera.
    if channel_registry.publisher_kind(channel_id) == "other-artist":
        if not any(name.lower() in (title or "").lower() for name in OTHER_IZONE):
            return ["안유진", "장원영"]
    return []


def remember(found: dict[str, dict], entry: dict, source_channel: str = "") -> None:
    video_id = str(entry.get("id") or "").strip()
    title = str(entry.get("title") or "").strip()
    if not video_id or not title or title.lower() in UNAVAILABLE_TITLES:
        return
    channel = str(entry.get("channel") or entry.get("uploader") or entry.get("playlist_uploader") or source_channel or "")
    if not TITLE_KEEP.search(title):
        return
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
    sources: list[tuple[str, int | None, str]] = []
    for url in SHORTS_TABS:
        sources.append((url, None, ""))
    for handle, queries in CHANNEL_SEARCHES:
        for query in queries:
            sources.append((f"https://www.youtube.com/{handle}/search?query={query}&hl=ko&gl=KR", 40, ""))
    for query in SEARCHES:
        sources.append((f"ytsearch40:{query}", 40, ""))

    for index, (url, limit, source_channel) in enumerate(sources, start=1):
        entries = extract_entries(url, limit)
        before = len(found)
        for entry in entries:
            remember(found, entry, source_channel)
        print(f"source {index}/{len(sources)} {url} +{len(found) - before} unique {len(found)}")
    return list(found.values())


def build_short_record(candidate: dict, player: dict | None, probe: dict) -> dict | None:
    if not probe.get("shorts"):
        return None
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
    channel_id = str(details.get("channelId") or micro.get("channelId") or "").strip()
    published = iso_date(micro.get("publishDate") or micro.get("uploadDate") or "")
    if not published or not channel or not title:
        return None
    if published >= "2021-12-01":
        return None
    if UNOFFICIAL.search(title) or PRODUCE_X.search(title):
        return None
    if not channel_id:
        quarantine.hold_video(video_id, "업로더 채널 id를 확인할 수 없음", channel=channel,
                              source="izone-shorts", title=title)
        return None
    if not channel_registry.is_publishable(channel_id):
        quarantine.hold_video(video_id, channel_registry.quarantine_reason(channel_id),
                              channel_id=channel_id, channel=channel, source="izone-shorts", title=title)
        return None
    members = featured_members(title, description, channel_id)
    if not members:
        return None
    if other_member_solo(title, description) and not yujin_or_wonyoung(f"{title}\n{description}"):
        return None
    record = {
        "date": published,
        "published_at": micro.get("publishDate") or micro.get("uploadDate") or published,
        "title": title,
        "member": format_members(merge_members(members)),
        "group": "IVE",
        "category": channel_registry.label_of(channel_id, channel) or channel,
        "channel": channel,
        "video_id": video_id,
        "channel_id": channel_id,
        "source_kind": channel_registry.classify(channel_id),
        "duration": None,
        "thumbnail_url": hq_thumbnail(video_id),
        "description": description,
        "playable": bool((player or {}).get("playable", True)),
        "url": f"https://www.youtube.com/shorts/{video_id}",
        "shorts": True,
        "bucket": "Official",
    }
    verdict = relevance.check(record)
    if not verdict.relevant:
        quarantine.hold_video(video_id, verdict.reason, channel_id=channel_id, channel=channel,
                              source="izone-shorts", title=title, row=record)
        return None
    apply_crosscheck(record, contents=True)
    raw_duration = details.get("lengthSeconds")
    if isinstance(raw_duration, str) and raw_duration.isdigit():
        record["duration"] = int(raw_duration)
    elif isinstance(candidate.get("duration"), (int, float)):
        record["duration"] = int(candidate["duration"])
    record["shorts_bucket"] = shorts_bucket_for(record)
    apply_era_tags(record)
    if blocked_wonyoung_record(record):
        return None
    return record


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

    probes: dict[str, dict] = {}
    if pending:
        with ThreadPoolExecutor(max_workers=12) as pool:
            futures = {pool.submit(probe_shorts_format, item["video_id"]): item["video_id"] for item in pending}
            done = 0
            for future in as_completed(futures):
                video_id = futures[future]
                probes[video_id] = future.result()
                done += 1
                if done % 50 == 0 or done == len(pending):
                    print(f"shorts probe {done}/{len(pending)}")

    short_pending = [item for item in pending if probes.get(item["video_id"], {}).get("shorts")]
    print(f"confirmed shorts {len(short_pending)}")

    players: dict[str, dict | None] = {}
    if short_pending:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {pool.submit(fetch_player, item["video_id"]): item["video_id"] for item in short_pending}
            done = 0
            for future in as_completed(futures):
                video_id = futures[future]
                players[video_id] = future.result()
                done += 1
                if done % 25 == 0 or done == len(short_pending):
                    print(f"player {done}/{len(short_pending)}")

    added: list[dict] = []
    skipped = {"not_shorts": 0, "filter": 0, "duplicate": 0, "unplayable": 0}
    skipped["not_shorts"] = len(pending) - len(short_pending)
    for candidate in short_pending:
        player = players.get(candidate["video_id"])
        if player and player.get("playable") is False and player.get("status") in {"ERROR", "UNAVAILABLE"}:
            skipped["unplayable"] += 1
            continue
        record = build_short_record(candidate, player, probes.get(candidate["video_id"]) or {})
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
        "confirmed_shorts": len(short_pending),
        "added": len(added),
        "skipped_not_shorts": skipped["not_shorts"],
        "skipped_filter": skipped["filter"],
        "skipped_duplicate": skipped["duplicate"],
        "skipped_unplayable": skipped["unplayable"],
        "changed_existing": changed_existing,
        "contents_rows": len(after_records),
        "catalog_unique": len({item.get("id") for item in catalog if item.get("id")}),
        "added_titles": [
            {
                "video_id": record["video_id"],
                "date": record["date"],
                "shorts_bucket": record.get("shorts_bucket"),
                "member": record.get("member"),
                "channel": record.get("channel"),
                "era_tags": record.get("era_tags"),
                "title": record.get("title"),
            }
            for record in added
        ],
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("=== izone shorts collect report ===")
    for key in (
        "candidates",
        "pending",
        "confirmed_shorts",
        "added",
        "skipped_not_shorts",
        "skipped_filter",
        "skipped_duplicate",
        "skipped_unplayable",
        "changed_existing",
        "contents_rows",
        "catalog_unique",
    ):
        print(f"{key}: {report[key]}")
    if changed_existing:
        raise SystemExit("existing classification changed")


if __name__ == "__main__":
    main()

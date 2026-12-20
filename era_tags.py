"""Assign past-era keywords and member playlists without changing archive rows otherwise."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"

IVE_SIX = ("가을", "안유진", "장원영", "레이", "리즈", "이서")
YUJIN_WONYOUNG = ("안유진", "장원영")
PREDEBUT_FOUR = ("가을", "레이", "리즈", "이서")
FORMER_IZONE = (
    "권은비",
    "미야와키 사쿠라",
    "사쿠라",
    "강혜원",
    "최예나",
    "김채원",
    "김민주",
    "야부키 나코",
    "혼다 히토미",
    "조유리",
    "이채연",
)

PLAYLISTS = (
    "안유진(IZ*ONE)",
    "장원영(IZ*ONE)",
    "가을(데뷔 전)",
    "레이(데뷔 전)",
    "리즈(데뷔 전)",
    "이서(데뷔 전)",
)

PRODUCE = re.compile(r"프로듀스\s*48|PRODUCE\s*48|프듀\s*48", re.IGNORECASE)
IZONE = re.compile(
    r"아이즈원|IZ\*?\s*ONE|IZONE|ENOZI|에너지\s*캠|아이즈원\s*츄|IZ\*ONE\s*CHU|"
    r"IZ\*?\s*ONE\s*ARCADE|아이즈원\s*아케이드",
    re.IGNORECASE,
)
PAST_CONTEXT = re.compile(
    r"과거|프리데뷔|데뷔\s*전|프로듀스\s*48|PRODUCE\s*48|프듀\s*48|"
    r"아이즈원|IZ\*?\s*ONE|IZONE",
    re.IGNORECASE,
)
PREDEBUT_MARK = re.compile(r"과거|프리데뷔|데뷔\s*전", re.IGNORECASE)
IVE_DEBUT = re.compile(r"아이브|\bIVE\b|ELEVEN|SHOW WHAT I HAVE", re.IGNORECASE)
OLD_BROADCAST = re.compile(r"(?<!\d)(?:18|19|20|21)(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)")
NAME_PATTERNS = {
    "안유진": re.compile(r"안유진|AN\s*YU\s*JIN|ANYUJIN", re.IGNORECASE),
    "장원영": re.compile(r"장원영|JANG\s*WON\s*YOUNG|JANGWONYOUNG|WONYOUNG", re.IGNORECASE),
    "가을": re.compile(r"(?<![가-힣])가을(?![가-힣])|GAEUL", re.IGNORECASE),
    "레이": re.compile(r"(?<![가-힣])레이(?![가-힣])|(?<![A-Za-z])REI(?![A-Za-z])", re.IGNORECASE),
    "리즈": re.compile(r"(?<![가-힣])리즈(?![가-힣])|(?<![A-Za-z])LIZ(?![A-Za-z])", re.IGNORECASE),
    "이서": re.compile(r"(?<![가-힣])이서(?![가-힣])|LEESEO|LEE\s*SEO", re.IGNORECASE),
}


def _date(record: dict) -> str:
    raw = str(record.get("date") or record.get("published_at") or "")
    return raw[:10] if len(raw) >= 10 else ""


def _blob(record: dict) -> str:
    tags = record.get("tags") or []
    tag_text = " ".join(str(item) for item in tags) if isinstance(tags, list) else str(tags or "")
    return "\n".join(
        str(record.get(key) or "")
        for key in ("title", "channel", "category", "member")
    ) + "\n" + tag_text


def broadcast_date(record: dict) -> str:
    match = OLD_BROADCAST.search(str(record.get("title") or ""))
    if not match:
        return ""
    stamp = match.group(0)
    return f"20{stamp[:2]}-{stamp[2:4]}-{stamp[4:6]}"


def activity_date(record: dict) -> str:
    return broadcast_date(record) or _date(record)


def izone_channel(record: dict) -> bool:
    channel = f"{record.get('channel') or ''} {record.get('category') or ''}"
    lowered = channel.lower()
    return "iz*one" in lowered or "izone" in lowered or "아이즈원" in channel


def member_names(record: dict) -> set[str]:
    found: set[str] = set()
    raw = str(record.get("member") or "")
    for part in re.split(r"[,/&·、|]+", raw):
        name = part.strip()
        if name in IVE_SIX:
            found.add(name)
    title = str(record.get("title") or "")
    for name, pattern in NAME_PATTERNS.items():
        if pattern.search(title):
            found.add(name)
    return found


def former_member_named(record: dict) -> bool:
    title = str(record.get("title") or "")
    return any(name in title for name in FORMER_IZONE)


def yujin_or_wonyoung_in_title(record: dict) -> bool:
    title = str(record.get("title") or "")
    if NAME_PATTERNS["안유진"].search(title) or NAME_PATTERNS["장원영"].search(title):
        return True
    return bool(re.search(r"유진\s*[&xX×]\s*원영|원영\s*[&xX×]\s*유진", title))


def past_context(record: dict) -> bool:
    date = activity_date(record)
    if date and date < "2021-12-01":
        return True
    blob = _blob(record)
    return bool(PAST_CONTEXT.search(blob) or izone_channel(record))


def ive_debut_content(record: dict) -> bool:
    blob = f"{record.get('title') or ''} {record.get('channel') or ''} {record.get('category') or ''}"
    channel = str(record.get("channel") or "").strip()
    return bool(IVE_DEBUT.search(blob) or channel == "IVE")


def playlists_for(record: dict) -> list[str]:
    members = member_names(record)
    if not members:
        return []
    date = activity_date(record)
    blob = _blob(record)
    playlists: list[str] = []
    dated_past = bool(date and date < "2021-12-01")
    izone_past = bool(PRODUCE.search(blob) or IZONE.search(blob) or izone_channel(record))
    friendship = bool(
        date
        and date >= "2021-05-01"
        and former_member_named(record)
        and yujin_or_wonyoung_in_title(record)
    )
    yujin_wonyoung_past = bool(
        members.intersection(YUJIN_WONYOUNG)
        and (
            izone_past
            or friendship
            or (dated_past and not ive_debut_content(record))
        )
    )
    if yujin_wonyoung_past:
        if "안유진" in members:
            playlists.append("안유진(IZ*ONE)")
        if "장원영" in members and (not date or date >= "2018-06-01"):
            playlists.append("장원영(IZ*ONE)")
    four_past = dated_past or bool(PREDEBUT_MARK.search(blob))
    if four_past:
        for name in PREDEBUT_FOUR:
            if name in members:
                playlists.append(f"{name}(데뷔 전)")
    return playlists


def era_tags_for(record: dict) -> list[str]:
    tags: list[str] = []
    playlists = playlists_for(record)
    if any(item.endswith("(IZ*ONE)") for item in playlists):
        tags.append("IZ*ONE")
    for name in PREDEBUT_FOUR:
        label = f"{name}(데뷔 전)"
        if label in playlists:
            tags.append(label)
    date = activity_date(record)
    members = member_names(record)
    blob = _blob(record)
    if date and date < "2021-12-01" and members:
        tags.append("프리데뷔")
    if PRODUCE.search(blob) and members.intersection(YUJIN_WONYOUNG):
        tags.append("프로듀스 48")
    return tags


def apply_era_tags(record: dict) -> bool:
    tags = era_tags_for(record)
    playlists = playlists_for(record)
    changed = record.get("era_tags") != tags or record.get("playlists") != playlists
    if tags or playlists:
        record["era_tags"] = tags
        record["playlists"] = playlists
    else:
        record.pop("era_tags", None)
        record.pop("playlists", None)
    return changed


def apply_contents_tags(path: Path = CONTENTS_PATH) -> dict[str, int]:
    records = json.loads(path.read_text(encoding="utf-8"))
    changed = 0
    tagged = 0
    counts = {name: 0 for name in PLAYLISTS}
    for record in records:
        if apply_era_tags(record):
            changed += 1
        playlists = record.get("playlists") or []
        if playlists:
            tagged += 1
        for name in playlists:
            if name in counts:
                counts[name] += 1
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"rows": len(records), "tagged": tagged, "changed": changed, **counts}


if __name__ == "__main__":
    report = apply_contents_tags()
    print(report)

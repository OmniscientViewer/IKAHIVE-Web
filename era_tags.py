"""Assign era keywords and quick playlists without changing archive rows otherwise."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"

IVE_SIX = ("가을", "안유진", "장원영", "레이", "리즈", "이서")
YUJIN_WONYOUNG = ("안유진", "장원영")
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
    "프리데뷔",
    "프로듀스 48",
    "IZONE",
    "IZONE 친목·챌린지",
)

PRODUCE = re.compile(r"프로듀스\s*48|PRODUCE\s*48|프듀\s*48", re.IGNORECASE)
IZONE = re.compile(
    r"아이즈원|IZ\*?\s*ONE|IZONE|ENOZI|에너지\s*캠|아이즈원\s*츄|IZ\*ONE\s*CHU|ARCADE|아케이드",
    re.IGNORECASE,
)
OLD_BROADCAST = re.compile(r"(?<!\d)(?:19|20|21)(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)")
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
    return "\n".join(
        str(record.get(key) or "")
        for key in ("title", "description", "content", "channel", "category", "member")
    )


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
    group = str(record.get("group") or "")
    if not found and "IVE" in group and "KiiiKiii" not in group:
        # Group uploads before debut still belong to the six members.
        if activity_date(record) and activity_date(record) < "2021-12-01":
            found.update(IVE_SIX)
    return found


def former_member_named(record: dict) -> bool:
    title = str(record.get("title") or "")
    return any(name in title for name in FORMER_IZONE)


def yujin_or_wonyoung_in_title(record: dict) -> bool:
    title = str(record.get("title") or "")
    if NAME_PATTERNS["안유진"].search(title) or NAME_PATTERNS["장원영"].search(title):
        return True
    return bool(re.search(r"유진\s*[&xX×]\s*원영|원영\s*[&xX×]\s*유진", title))


def era_tags_for(record: dict) -> list[str]:
    date = activity_date(record)
    if not date:
        return []
    members = member_names(record)
    if not members:
        return []
    blob = _blob(record)
    tags: list[str] = []
    if date < "2021-12-01":
        tags.append("프리데뷔")
    if PRODUCE.search(blob) and members.intersection(YUJIN_WONYOUNG):
        tags.append("프로듀스 48")
    if (
        "2018-09-01" <= date <= "2021-04-30"
        and members.intersection(YUJIN_WONYOUNG)
        and (IZONE.search(blob) or izone_channel(record))
    ):
        tags.append("IZONE")
    if (
        date >= "2021-05-01"
        and members.intersection(YUJIN_WONYOUNG)
        and former_member_named(record)
        and yujin_or_wonyoung_in_title(record)
    ):
        tags.append("IZONE 친목·챌린지")
    return tags


def apply_era_tags(record: dict) -> bool:
    tags = era_tags_for(record)
    playlists = [tag for tag in PLAYLISTS if tag in tags]
    changed = record.get("era_tags") != tags or record.get("playlists") != playlists
    if tags:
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
        tags = record.get("era_tags") or []
        if tags:
            tagged += 1
        for tag in tags:
            if tag in counts:
                counts[tag] += 1
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"rows": len(records), "tagged": tagged, "changed": changed, **counts}


if __name__ == "__main__":
    report = apply_contents_tags()
    print(report)

"""Cross-check members, buckets, and era keywords against title, description, and date."""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

from classify_contents import COVER_SHOW, FANCAM_TITLE, ORIGINAL_SERIES_TITLE, TEASER_TITLE
from era_tags import apply_era_tags
from wonyoung_guard import drop_blocked_wonyoung
from member_detect import MEMBER_GROUP, UNIT_ALIASES, format_members, sort_members

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
LIVES_PATH = ROOT / "youtube_lives.json"

IVE_MEMBERS = ("가을", "안유진", "장원영", "레이", "리즈", "이서")
KIKI_MEMBERS = ("이솔", "지유", "수이", "하음", "키야")
IZONE_IVE = ("안유진", "장원영")
PARTICLE = r"(?:이|가|은|는|을|를|의|와|과|도|만|랑|이랑|님|씨|아|야)?"

NAME_PATTERNS = {
    "안유진": re.compile(
        rf"(?:안유진|AN\s*YU[\s-]*JIN|ANYUJIN|(?<![A-Za-z])YUJIN(?![A-Za-z])|(?<![가-힣])유진(?!한)){PARTICLE}",
        re.IGNORECASE,
    ),
    "장원영": re.compile(
        rf"(?:장원영|JANG\s*WON[\s-]*YOUNG|JANGWONYOUNG|WONYOUNG|(?<![가-힣])원영){PARTICLE}",
        re.IGNORECASE,
    ),
    "가을": re.compile(rf"(?:(?<![가-힣])가을(?!감성)|GAEUL){PARTICLE}", re.IGNORECASE),
    "레이": re.compile(rf"(?:(?<![가-힣])레이(?!스)|(?<![A-Za-z])REI(?![A-Za-z])){PARTICLE}", re.IGNORECASE),
    "리즈": re.compile(rf"(?:(?<![가-힣])리즈(?!시절)|(?<![A-Za-z])LIZ(?![A-Za-z])){PARTICLE}", re.IGNORECASE),
    "이서": re.compile(rf"(?:(?<![가-힣])이서(?!진)|LEESEO|LEE\s*SEO){PARTICLE}", re.IGNORECASE),
    "이솔": re.compile(rf"(?:(?<![가-힣])이솔|LEESOL|LEE\s*SOL){PARTICLE}", re.IGNORECASE),
    "지유": re.compile(rf"(?:(?<![가-힣])지유|JIYU|JI\s*YU){PARTICLE}", re.IGNORECASE),
    "수이": re.compile(rf"(?:(?<![가-힣])수이|(?<![A-Za-z])SUI(?![A-Za-z])){PARTICLE}", re.IGNORECASE),
    "하음": re.compile(rf"(?:(?<![가-힣])하음|HAUM){PARTICLE}", re.IGNORECASE),
    "키야": re.compile(rf"(?:(?<![가-힣])키야|(?<![A-Za-z])KYA(?![A-Za-z])){PARTICLE}", re.IGNORECASE),
}

SEASON_GAEUL = re.compile(
    r"가을\s*(날씨|이면|바람|하늘|냄새|감성|코디|패션|신상|휴가)|만추",
    re.IGNORECASE,
)
GROUP_MARK = re.compile(r"아이브|\bIVE\b|아이즈원|IZ\*?\s*ONE|IZONE|키키|KiiiKiii", re.IGNORECASE)
IZONE_MARK = re.compile(r"아이즈원|IZ\*?\s*ONE|IZONE|ENOZI|프로듀스\s*48|PRODUCE\s*48", re.IGNORECASE)
OWN_SERIES = re.compile(
    r"IVE\s*ON|IVE\s*OFF|IVE\s*LOG|1\s*,\s*2\s*,\s*3\s*IVE|알아이브|앜아이브|"
    r"돌박이일|키키팡팡|KiiiPoiiint|Kiiiword|티키타카|ENOZI|에너지\s*캠|IZ\*ONE\s*CHU|아이즈원\s*츄",
    re.IGNORECASE,
)
FULL_GROUP_TITLE = re.compile(r"완전체|(?<!\d)6\s*명", re.IGNORECASE)
GROUP_MV = re.compile(
    r"(?:아이브|\bIVE\b|아이즈원|IZ\*?\s*ONE|키키|KiiiKiii).{0,40}(?:M\s*/\s*V|\bMV\b|뮤직비디오)|"
    r"(?:M\s*/\s*V|\bMV\b|뮤직비디오).{0,40}(?:아이브|\bIVE\b|아이즈원|IZ\*?\s*ONE|키키|KiiiKiii)",
    re.IGNORECASE,
)
VARIETY_FIX = re.compile(
    r"런닝맨|running\s*man|지구오락실|지락실|earth\s*arcade|아는\s*형님|knowing\s*bros|"
    r"놀라운\s*토요일|amazing\s*saturday|놀토|냉장고를\s*부탁해|우주떡집|워크맨|워크돌|workdol|"
    r"출장십오야|마리텔|마이리틀텔레비전|한끼줍쇼|아이돌룸|idolroom|유퀴즈|youquiz|"
    r"전참시|전지적\s*참견|놀면\s*뭐하니|놀뭐|주간아이돌|weekly\s*idol|주간아|"
    r"문명특급|살롱드립|라디오|최강야구|집\s*나가면\s*개호강",
    re.IGNORECASE,
)
LEEMUJIN = re.compile(r"리무진\s*서비스|leemujin\s*service", re.IGNORECASE)
CREDIT_LINE = re.compile(r"instagram|twitter|facebook|weibo|tiktok|fancafe|official sns", re.IGNORECASE)
UNIT_PATTERN = re.compile("|".join(re.escape(name) for name, _ in sorted(UNIT_ALIASES, key=lambda item: len(item[0]), reverse=True)))
UNIT_MEMBERS = {name: members for name, members in UNIT_ALIASES}


def _group(record: dict) -> str:
    raw = str(record.get("group") or "")
    if "KiiiKiii" in raw and "IVE" not in raw:
        return "KiiiKiii"
    if "IVE" in raw:
        return "IVE"
    return raw.split(",")[0].strip()


def _izone(record: dict) -> bool:
    blob = f"{record.get('title') or ''} {record.get('channel') or ''} {record.get('category') or ''}"
    return bool(IZONE_MARK.search(blob))


def _roster(record: dict) -> tuple[str, ...]:
    if _group(record) == "KiiiKiii":
        return KIKI_MEMBERS
    if _izone(record):
        return IZONE_IVE
    return IVE_MEMBERS


def _clean(text: str) -> str:
    return text.replace("한유진", " ").replace("이서진", " ")


def detect_members(text: str, record: dict) -> list[str]:
    if not text:
        return []
    cleaned = _clean(text)
    found: list[str] = []
    for match in UNIT_PATTERN.finditer(cleaned):
        for name in UNIT_MEMBERS[match.group(0)]:
            if name not in found:
                found.append(name)
    for name, pattern in NAME_PATTERNS.items():
        if not pattern.search(cleaned):
            continue
        if name == "가을":
            if SEASON_GAEUL.search(cleaned) and not re.search(r"아이브\s*가을|GAEUL", cleaned, re.IGNORECASE):
                continue
            other_ive = any(NAME_PATTERNS[other].search(cleaned) for other in IVE_MEMBERS if other != "가을")
            if not (
                GROUP_MARK.search(cleaned)
                or GROUP_MARK.search(str(record.get("title") or ""))
                or "GAEUL" in cleaned.upper()
                or other_ive
            ):
                continue
        if name not in found:
            found.append(name)
    return sort_members(found)


def _description_subset(record: dict) -> list[str]:
    description = str(record.get("description") or record.get("content") or "")
    usable = "\n".join(line for line in description.splitlines() if not CREDIT_LINE.search(line))
    members = detect_members(usable[:500], record)
    roster = _roster(record)
    if not members or len(members) >= max(3, len(roster) - 1):
        return []
    return members


def _stored_members(record: dict) -> list[str]:
    raw = str(record.get("member") or "")
    names = []
    for part in re.split(r"[,/&·、|]+", raw):
        name = part.strip()
        if name in MEMBER_GROUP and name not in names:
            names.append(name)
    return sort_members(names)


def _solo_focus(record: dict) -> bool:
    title = str(record.get("title") or "")
    return bool(FANCAM_TITLE.search(title) or re.search(r"직캠|fancam|페이스캠|세로캠|개인기|솔로", title, re.IGNORECASE))


def _group_complete(record: dict) -> bool:
    title = str(record.get("title") or "")
    if _solo_focus(record) or detect_members(title, record):
        return False
    bucket = str(record.get("bucket") or "")
    blob = f"{title} {record.get('channel') or ''} {record.get('category') or ''}"
    if bucket in {"MV", "Stage", "Concert", "Original contents"} and GROUP_MARK.search(blob):
        return True
    if OWN_SERIES.search(title) or ORIGINAL_SERIES_TITLE.search(title) or GROUP_MV.search(title):
        return True
    if _izone(record):
        return True
    return False


def verified_members(record: dict) -> list[str]:
    title = str(record.get("title") or "")
    title_members = detect_members(title, record)
    stored = _stored_members(record)
    roster = list(_roster(record))
    bucket = str(record.get("bucket") or "")
    if title_members:
        return title_members
    if FULL_GROUP_TITLE.search(title) and GROUP_MARK.search(title):
        return sort_members(roster)
    if stored:
        if bucket in {"MV", "Stage", "Concert"} and _group_complete(record) and set(stored).issubset(set(roster)):
            return sort_members(roster)
        return stored
    desc = _description_subset(record)
    if desc:
        return desc
    if _group_complete(record):
        return sort_members(roster)
    return stored


def corrected_bucket(record: dict) -> str | None:
    if record.get("shorts") is True:
        return record.get("bucket") if isinstance(record.get("bucket"), str) else None
    title = str(record.get("title") or "")
    stored = record.get("bucket") if isinstance(record.get("bucket"), str) else None
    if LEEMUJIN.search(title) or COVER_SHOW.search(title):
        return "Cover"
    channel = str(record.get("channel") or "")
    if stored == "Original contents" and (
        OWN_SERIES.search(title)
        or channel.strip() in {"IVE", "KiiiKiii", "아이브", "키키"}
        or re.search(r"IVE\s*아이브|아이브\s*'|IVE\s*'", title)
    ):
        return stored
    if VARIETY_FIX.search(title) and stored in {None, "Official", "Original contents", "MV", "Concert"}:
        if FANCAM_TITLE.search(title) or re.search(r"직캠|fancam|퍼포먼스|performance", title, re.IGNORECASE):
            return stored or "Stage"
        return "Variety"
    return stored


def apply_crosscheck(record: dict, contents: bool = True) -> dict[str, bool]:
    changed = {"member": False, "bucket": False, "era": False}
    next_member = format_members(verified_members(record))
    if (record.get("member") or None) != next_member:
        record["member"] = next_member
        changed["member"] = True
    if contents and record.get("shorts") is not True:
        next_bucket = corrected_bucket(record)
        if next_bucket and record.get("bucket") != next_bucket:
            record["bucket"] = next_bucket
            changed["bucket"] = True
    if contents:
        before_tags = list(record.get("era_tags") or [])
        before_playlists = list(record.get("playlists") or [])
        apply_era_tags(record)
        if list(record.get("era_tags") or []) != before_tags or list(record.get("playlists") or []) != before_playlists:
            changed["era"] = True
    return changed


def _load(path: Path) -> list[dict]:
    if not path.exists():
        return []
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def _save(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def apply_archive_crosscheck(write: bool = True) -> dict[str, int]:
    stats = Counter()
    for path, contents in ((CONTENTS_PATH, True), (VIDEOS_PATH, False), (LIVES_PATH, False)):
        records = _load(path)
        stats[f"{path.stem}_rows"] = len(records)
        for record in records:
            changed = apply_crosscheck(record, contents=contents)
            if changed["member"]:
                stats["members_corrected"] += 1
            if changed["bucket"]:
                stats["buckets_corrected"] += 1
            if changed["era"]:
                stats["era_corrected"] += 1
            if any(changed.values()):
                stats["records_corrected"] += 1
        records, removed = drop_blocked_wonyoung(records)
        if removed:
            stats[f"{path.stem}_wonyoung_blocked"] = removed
            stats[f"{path.stem}_rows"] = len(records)
        if write:
            _save(path, records)
    return dict(stats)


if __name__ == "__main__":
    print(apply_archive_crosscheck(write=False))

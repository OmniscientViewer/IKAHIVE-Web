"""Detect IVE / KiiiKiii members from titles, nicknames, and descriptions."""

from __future__ import annotations

import re

MEMBER_ORDER = [
    "가을",
    "안유진",
    "장원영",
    "레이",
    "리즈",
    "이서",
    "이솔",
    "지유",
    "수이",
    "하음",
    "키야",
]

MEMBER_GROUP = {
    "안유진": "IVE",
    "가을": "IVE",
    "레이": "IVE",
    "장원영": "IVE",
    "리즈": "IVE",
    "이서": "IVE",
    "지유": "KiiiKiii",
    "이솔": "KiiiKiii",
    "수이": "KiiiKiii",
    "하음": "KiiiKiii",
    "키야": "KiiiKiii",
}

# Longer aliases first.
ENGLISH_ALIASES: list[tuple[str, str]] = [
    ("JANG WONYOUNG", "장원영"),
    ("JANGWONYOUNG", "장원영"),
    ("AN YUJIN", "안유진"),
    ("ANYUJIN", "안유진"),
    ("WONYOUNG", "장원영"),
    ("LEESEO", "이서"),
    ("LEE SEO", "이서"),
    ("LEESOL", "이솔"),
    ("LEE SOL", "이솔"),
    ("GAEUL", "가을"),
    ("YUJIN", "안유진"),
    ("HAUM", "하음"),
    ("JIYU", "지유"),
    ("JI YU", "지유"),
    ("REI", "레이"),
    ("LIZ", "리즈"),
    ("SUI", "수이"),
    ("KYA", "키야"),
]

UNIT_ALIASES: list[tuple[str, tuple[str, ...]]] = [
    ("함냐즈", ("하음", "키야")),
    ("뽀틴즈", ("지유", "하음")),
    ("포틴즈", ("지유", "하음")),
    ("뽀뽀틴", ("지유", "하음", "이솔")),
    ("뽀틴", ("지유", "하음")),
    ("허수키즈", ("수이", "키야")),
    ("허수키", ("수이", "키야")),
    ("콩비즈", ("지유", "이솔")),
    ("따롱즈", ("지유", "수이")),
    ("지키미즈", ("지유", "키야")),
    ("수이솔", ("수이", "이솔")),
    ("소름즈", ("이솔", "하음")),
    ("함수즈", ("수이", "하음")),
    ("우유곽즈", ("지유", "하음", "키야")),
    ("안녕즈", ("안유진", "장원영")),
    ("폴더즈", ("가을", "안유진")),
    ("감성즈", ("가을", "레이")),
    ("단장즈", ("가을", "장원영")),
    ("가리비즈", ("가을", "리즈")),
    ("람랑즈", ("가을", "이서")),
    ("두콩즈", ("안유진", "레이")),
    ("공주즈", ("레이", "장원영")),
    ("영리즈", ("장원영", "리즈")),
    ("인형즈", ("장원영", "이서")),
    ("아깽즈", ("리즈", "이서")),
    ("헤헤즈", ("안유진", "이서")),
    ("우당탕즈", ("레이", "이서")),
    ("커플즈", ("레이", "리즈")),
]

_KOREAN_PATTERN = re.compile("|".join(sorted(MEMBER_GROUP, key=len, reverse=True)))
_ENGLISH_PATTERN = re.compile(
    r"(?<![A-Za-z])("
    + "|".join(re.escape(alias) for alias, _ in sorted(ENGLISH_ALIASES, key=lambda item: len(item[0]), reverse=True))
    + r")(?![A-Za-z])",
    re.IGNORECASE,
)
_ALIAS_TO_MEMBER = {alias.upper(): member for alias, member in ENGLISH_ALIASES}
_HANGUL = re.compile(r"[가-힣]")
_UNIT_PATTERN = re.compile("|".join(re.escape(name) for name, _ in sorted(UNIT_ALIASES, key=lambda item: len(item[0]), reverse=True)))
_UNIT_MEMBERS = {name: members for name, members in UNIT_ALIASES}


def _add(members: list[str], name: str) -> None:
    if name in MEMBER_GROUP and name not in members:
        members.append(name)


def sort_members(members: list[str]) -> list[str]:
    rank = {name: index for index, name in enumerate(MEMBER_ORDER)}
    return sorted(dict.fromkeys(members), key=lambda name: rank.get(name, 99))


def format_members(members: list[str]) -> str | None:
    ordered = sort_members(members)
    return ", ".join(ordered) if ordered else None


def extract_members(text: str, group: str | None = None) -> list[str]:
    if not text:
        return []
    members: list[str] = []

    for match in _UNIT_PATTERN.finditer(text):
        for name in _UNIT_MEMBERS[match.group(0)]:
            _add(members, name)

    if "맏막즈" in text:
        kiki = group == "KiiiKiii" or "키키" in text or "kiiikiii" in text.lower()
        ive = group == "IVE" or "아이브" in text or re.search(r"\bive\b", text, re.IGNORECASE)
        if kiki and not ive:
            _add(members, "이솔")
            _add(members, "키야")
        elif ive and not kiki:
            _add(members, "가을")
            _add(members, "이서")
        elif group == "KiiiKiii":
            _add(members, "이솔")
            _add(members, "키야")
        elif group == "IVE":
            _add(members, "가을")
            _add(members, "이서")

    for match in _KOREAN_PATTERN.finditer(text):
        start = match.start()
        if start > 0 and _HANGUL.match(text[start - 1]):
            continue
        _add(members, match.group(0))

    for match in _ENGLISH_PATTERN.finditer(text):
        member = _ALIAS_TO_MEMBER.get(re.sub(r"\s+", " ", match.group(1)).upper())
        if member:
            _add(members, member)

    return sort_members(members)


def merge_members(*groups: list[str]) -> list[str]:
    merged: list[str] = []
    for group in groups:
        for name in group:
            _add(merged, name)
    return sort_members(merged)

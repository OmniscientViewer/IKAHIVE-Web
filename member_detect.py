"""Detect IVE / KiiiKiii members from titles, nicknames, and descriptions."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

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
    ("JANG WON YOUNG", "장원영"),
    ("JANG WONYOUNG", "장원영"),
    ("JANGWONYOUNG", "장원영"),
    ("AN YU JIN", "안유진"),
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
# A hyphen followed by a letter means a compound given name (Lee Seo-jin), not
# the member's alias, so the trailing boundary also refuses that shape.
_ENGLISH_PATTERN = re.compile(
    r"(?<![A-Za-z])("
    + "|".join(re.escape(alias) for alias, _ in sorted(ENGLISH_ALIASES, key=lambda item: len(item[0]), reverse=True))
    + r")(?![A-Za-z]|-[A-Za-z])",
    re.IGNORECASE,
)
_ALIAS_TO_MEMBER = {alias.upper(): member for alias, member in ENGLISH_ALIASES}
_HANGUL = re.compile(r"[가-힣]")
_UNIT_PATTERN = re.compile("|".join(re.escape(name) for name, _ in sorted(UNIT_ALIASES, key=lambda item: len(item[0]), reverse=True)))
_UNIT_MEMBERS = {name: members for name, members in UNIT_ALIASES}
_HANGUL_RUN = re.compile(r"[가-힣]+")

# Given names that stand in for the full name in broadcaster titles
# (원영이, 유진이). They are weaker evidence than the full name, so the archive
# treats them as a lead until a second spelling or the group confirms them.
GIVEN_NAMES = {"원영": "장원영", "유진": "안유진"}

# Korean particles that may follow a name: 이서가, 이서는, 이서의, 가을이, 레이야.
# A syllable that is not one of these means the name is only the front of a
# longer word — 이서진, 가을비, 레이저 — and the match must be dropped. Checking
# only the character *before* a name (the old rule) let every one of those pass.
PARTICLES = frozenset(
    {
        "가", "이", "은", "는", "을", "를", "의", "에", "와", "과", "도", "만", "로", "으로",
        "랑", "이랑", "야", "아", "여", "이여", "님", "씨", "께", "께서", "한테", "에게",
        "에서", "에게서", "한테서", "부터", "까지", "보다", "처럼", "만큼", "조차", "마저",
        "밖에", "뿐", "이나", "나", "이든", "든", "이며", "며", "이고", "고", "이야", "이에요",
        "예요", "이었다", "였다", "이다", "입니다", "이지", "지", "이라", "라", "이라고",
        "라고", "이라는", "라는", "이란", "란", "이라도", "라도", "이라면", "라면", "이지만",
        "지만", "이면서", "이므로", "이기에", "이네요", "네요", "이네", "네", "이군요", "군요",
        "이죠", "죠", "이라고요", "라고요", "에서는", "에게는", "한테는", "으로는", "로는",
        "로부터", "으로부터", "에서도", "에게도", "까진", "부턴", "부터는", "까지는", "들",
        "들이", "들도", "들만", "씩", "이나마", "이야말로", "야말로",
    }
)


# Endings that only make sense on a person (장원영이면, 장원영이라서) but that turn
# a season word into a clause (가을이면, 가을이라서). A name that is also an
# everyday word therefore keeps the stricter list.
CLAUSE_ENDINGS = frozenset(
    {
        "이면", "면", "이니까", "니까", "이라서", "라서", "인데", "인데요", "이므로", "므로",
        "이랍니다", "랍니다", "이라니", "라니", "이었다면", "였다면", "이건", "건", "인", "임",
        "이야기", "이랑은",
    }
)
FULL_PARTICLES = PARTICLES | CLAUSE_ENDINGS
CONSERVATIVE_PARTICLES = PARTICLES - {"면", "이면", "니까", "이니까", "라서", "이라서"}
AMBIGUOUS_WORD_MEMBERS = frozenset({"가을", "레이", "리즈", "이서", "키야"})

# A bare token of these names is also a common word or another artist's name
# (가을 날씨, 프로미스나인 유진), so it only counts when the same text says
# which group it means.
BARE_RISKY = frozenset({"유진", "원영"})

# Suffixes that keep a name a name: 레이적(pun), 키야대군(nickname), 이서양.
# They are morphology, not the start of another person's name, so a hit with one
# of these still counts.
ALLOWED_SUFFIXES = frozenset(
    {"적", "대군", "대감", "님", "씨", "양", "군", "누나", "언니", "오빠", "동생", "선배", "후배",
     "표정", "케미", "모먼트", "짱", "천재", "퀸", "공주", "왕자", "멤버", "픽", "본인", "자체"}
)


@dataclass(frozen=True)
class Mention:
    """One member named in one piece of text."""

    member: str
    start: int
    end: int
    surface: str
    form: str  # "korean" | "english" | "unit"


def _particle_chain(rest: str, allowed: frozenset[str]) -> bool:
    """True when ``rest`` is one or more particles stacked (유진이는, 키야에서도)."""
    if not rest:
        return True
    for particle in sorted(allowed, key=len, reverse=True):
        if rest.startswith(particle) and _particle_chain(rest[len(particle) :], allowed):
            return True
    return False


def surface_allowed(name: str, rest: str) -> bool:
    """Is ``rest`` (what follows a name inside one word) still that name?"""
    if not rest:
        return name not in BARE_RISKY
    allowed = CONSERVATIVE_PARTICLES if name in AMBIGUOUS_WORD_MEMBERS else FULL_PARTICLES
    if _particle_chain(rest, allowed):
        return True
    for suffix in ALLOWED_SUFFIXES:
        if rest.startswith(suffix) and _particle_chain(rest[len(suffix) :], allowed):
            return True
    return False


def _korean_surface(run: str, name: str, offset: int) -> tuple[int, str] | None:
    """Position of ``name`` inside one Hangul run, when it stands alone there."""
    if not run.startswith(name):
        return None
    rest = run[len(name) :]
    if not surface_allowed(name, rest):
        return None
    return offset, run


def member_mentions(text: str, group: str | None = None) -> list[Mention]:
    """Every member named in ``text``, with the surface that named them."""
    if not text:
        return []
    # Titles arrive in both composed and decomposed Hangul; compare only composed.
    text = unicodedata.normalize("NFC", text)
    found: list[Mention] = []
    seen: set[tuple[str, int]] = set()

    for match in _UNIT_PATTERN.finditer(text):
        for name in _UNIT_MEMBERS[match.group(0)]:
            key = (name, match.start())
            if key in seen:
                continue
            seen.add(key)
            found.append(Mention(name, match.start(), match.end(), match.group(0), "unit"))

    if "맏막즈" in text:
        kiki = group == "KiiiKiii" or "키키" in text or "kiiikiii" in text.lower()
        ive = group == "IVE" or "아이브" in text or re.search(r"\bive\b", text, re.IGNORECASE)
        if kiki and not ive:
            names = ("이솔", "키야")
        elif ive and not kiki:
            names = ("가을", "이서")
        elif group == "KiiiKiii":
            names = ("이솔", "키야")
        elif group == "IVE":
            names = ("가을", "이서")
        else:
            names = ()
        start = text.index("맏막즈")
        for name in names:
            if (name, start) not in seen:
                seen.add((name, start))
                found.append(Mention(name, start, start + len("맏막즈"), "맏막즈", "unit"))

    for run_match in _HANGUL_RUN.finditer(text):
        run = run_match.group(0)
        offset = run_match.start()
        for member in MEMBER_GROUP:
            hit = _korean_surface(run, member, offset)
            if not hit:
                continue
            position, surface = hit
            key = (member, position)
            if key in seen:
                continue
            seen.add(key)
            found.append(Mention(member, position, position + len(member), surface, "korean"))
        for given, member in GIVEN_NAMES.items():
            hit = _korean_surface(run, given, offset)
            if not hit:
                continue
            position, surface = hit
            key = (member, position)
            if key in seen:
                continue
            seen.add(key)
            found.append(Mention(member, position, position + len(given), surface, "given"))

    for match in _ENGLISH_PATTERN.finditer(text):
        member = _ALIAS_TO_MEMBER.get(re.sub(r"\s+", " ", match.group(1)).upper())
        if not member:
            continue
        key = (member, match.start())
        if key in seen:
            continue
        seen.add(key)
        found.append(Mention(member, match.start(), match.end(), match.group(0), "english"))

    found.sort(key=lambda mention: (mention.start, mention.member))
    return found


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
    """Members named in ``text``, with Korean word boundaries enforced."""
    members: list[str] = []
    for mention in member_mentions(text, group):
        _add(members, mention.member)
    return sort_members(members)


def merge_members(*groups: list[str]) -> list[str]:
    merged: list[str] = []
    for group in groups:
        for name in group:
            _add(merged, name)
    return sort_members(merged)

"""Decide whether an upload really belongs to IVE or KiiiKiii.

A search hit is a *candidate*, never an identification. The gate a match has to
clear is evidence:

* a group spelling in the title, description or hashtags (``IVE``/``아이브``/
  ``KiiiKiii``/``키키``), with word boundaries so ``LIVE`` is not ``IVE``;
* the group's own channel, or a verified member channel;
* a full, unambiguous member name (안유진, 장원영);
* a caller-supplied group context that comes from the source itself, such as an
  official playlist or a Berriz row.

Everything else is undecided. A member name alone is not enough: 이서 is inside
이서진, 레이 inside 레이저, 가을 inside 가을 날씨, and 리즈 inside 리즈 시절.
Those readings were what put SBS ``무엇이든 해줄지니`` clips (이서진, 리사) into
the IVE archive.

Three outcomes, and only the first is published:

``VERIFIED``  evidence is complete; the row goes to the archive.
``PENDING``   a member name is all we have; hold it for review, do not publish.
``REJECTED``  nothing ties the upload to either group.

Broadcasters (SBS, KBS, MBC, Mnet, …) are *not* evidence. They upload for many
artists, and "an official channel uploaded it" is the second half of the same
mistake. ``Channel identity`` below lists the only channels that identify a
group by themselves.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import channel_registry
import member_detect
from member_detect import (
    ENGLISH_ALIASES,
    MEMBER_GROUP,
    MEMBER_ORDER,
    UNIT_ALIASES,
    Mention,
    format_members,
    member_mentions,
    sort_members,
)

VERIFIED = "VERIFIED"
PENDING = "PENDING"
REJECTED = "REJECTED"

IVE = "IVE"
KIIIKIII = "KiiiKiii"
GROUPS = (IVE, KIIIKIII)

GROUP_ROSTER = {
    IVE: tuple(sorted((name for name, group in MEMBER_GROUP.items() if group == IVE), key=MEMBER_ORDER.index)),
    KIIIKIII: tuple(
        sorted((name for name, group in MEMBER_GROUP.items() if group == KIIIKIII), key=MEMBER_ORDER.index)
    ),
}
MEMBER_GROUPS = tuple(GROUP_ROSTER[IVE]) + tuple(GROUP_ROSTER[KIIIKIII])

# English spellings that name one person on their own. A short stage name does
# not: ``YUJIN``, ``LIZ`` and ``REI`` are shared far outside these groups.
WEAK_ENGLISH = frozenset({"YUJIN", "WONYOUNG", "REI", "LIZ", "SUI", "KYA", "HAUM", "JIYU", "GAEUL"})

# A full name that no other reading in this archive shares. Anything else needs
# a second signal before it may create a row.
DISTINCT_MEMBERS = frozenset({"안유진", "장원영"})

# ``IVE`` only when the letters stand alone: LIVE, GIVE, DRIVE and FIVE are
# ordinary words, and ``\bIVE\b`` matches inside them.
IVE_WORD = re.compile(r"(?<![A-Za-z])IVE(?![A-Za-z])")
IVE_KOREAN = re.compile(r"아이브|アイヴ")
KIIIKIII_WORD = re.compile(r"kiii\s*kiii|kiiikiii", re.IGNORECASE)
KIIIKIII_KOREAN = re.compile(r"키키")
IZONE_WORD = re.compile(r"아이즈원|iz\s*\*?\s*one|izone|enozi|produce\s*48|프로듀스\s*48", re.IGNORECASE)

# Word boundaries are not enough for a member whose name is also an everyday
# word. These nouns turn the word back into what it also means.
AMBIGUOUS_FOLLOWERS = {
    "가을": ("날씨", "하늘", "바람", "냄새", "감성", "코디", "패션", "여행", "축제", "시즌", "운동회",
             "소풍", "낙엽", "추억", "노래", "책", "비", "햇살", "옷", "가방", "신발", "선선", "쌀쌀",
             "만추", "겨울", "봄", "여름"),
    "레이": ("저", "싱", "디", "첼", "븐", "크", "어", "아웃", "업", "블", "저건", "샤"),
    "리즈": ("시절", "유나이티드", "리그", "스타", "앳", "타운", "호텔", "빌딩"),
    "이서": ("진", "현", "윤", "준", "연", "영", "우", "정", "희", "나", "라"),
    "키야": ("호", "옹", "악"),
}

# Channels that name a group (or one member) by themselves.
#
# The agency is not one of them: it uploads for every act it manages (MONSTA X,
# CRAVITY, 우주소녀, 기현 …), so its name identifies nobody - the MONSTA X special
# clips were archived that way. ``키키`` is an everyday word as well, and a channel
# called 키키 is not the KiiiKiii channel, which is how an ENHYPEN live was filed
# under the group. For both spellings the row's own text has to carry the proof.
CHANNEL_GROUP_EXACT = {
    IVE: ("ive", "아이브"),
    KIIIKIII: ("kiiikiii", "kiii kiii"),
}
CHANNEL_GROUP_TOKENS = {
    IVE: ("ivestarship", "ive official", "ive - topic", "starship and ive"),
    KIIIKIII: ("kiiikiii - topic",),
}

# IZ*ONE uploads carry two of the IVE members; the archive keeps them as
# pre-debut IVE material, so the official channel identifies the pair.
IZONE_CHANNEL_TOKENS = ("official iz*one", "iz*one", "izone", "아이즈원", "officializone", "official izone")

# Personal channels run by a member: the upload is theirs by definition.
CHANNEL_MEMBER_TOKENS = {
    "가을의 온도": "가을",
    "따라해볼레이": "레이",
    "gaeul_mood": "가을",
    "follow_rei": "레이",
}

# Broadcasters and production houses: they carry many artists, so the channel is
# never the evidence. Kept for reporting only.
BROADCASTER_TOKENS = (
    "sbs", "kbs", "mbc", "mnet", "jtbc", "tvn", "ena", "m2", "1thek", "원더케이", "스튜디오 춤",
    "studio choom", "it's live", "its live", "dingo", "딩고", "디글", "diggle", "스브스",
    "kcon", "mama", "melon", "멜론", "골든디스크", "golden disc", "aaa", "kgma", "tma",
    "채널십오야", "살롱드립", "할명수", "집대성", "아는형님", "런닝맨", "놀라운 토요일",
    "아이돌 라디오", "idol radio", "kbs world", "mbc world", "lollapalooza", "summer sonic",
    "the first take", "스타뉴스", "dispatch", "디스패치", "oricon", "spotify korea",
)

ROOT = Path(__file__).resolve().parent
REVIEW_PATH = ROOT / "data" / "identity-review.json"

# Artists other than the two groups. A title or description that names one of
# them, and nothing about IVE or KiiiKiii, is about someone else; the audit uses
# that as the positive side of a rejection.
OTHER_ARTISTS = (
    "세븐틴", "seventeen", "에스파", "aespa", "프로미스나인", "fromis_9", "태연", "taeyeon",
    "soyou", "백현", "baekhyun", "몬스타엑스", "monsta x", "투모로우바이투게더", "tomorrow x together",
    "블랙핑크", "blackpink", "트와이스", "twice", "itzy", "르세라핌", "le sserafim",
    "뉴진스", "newjeans", "엔하이픈", "enhypen", "스트레이 키즈", "stray kids", "엑소", "exo",
    "방탄소년단", "bts", "nct", "riize", "베이비몬스터", "babymonster", "아일릿", "illit",
    "kep1er", "케플러", "우주소녀", "위키미키", "cravity", "크래비티", "젝스키스", "샤이니",
)

HASHTAG = re.compile(r"#[^\s#]+")
HANGUL_WORD = re.compile(r"[가-힣]+")
LATIN_TOKEN = re.compile(r"[A-Za-z][A-Za-z'’]+")


@dataclass(frozen=True)
class Verdict:
    status: str
    group: str | None
    members: tuple[str, ...] = ()
    reasons: tuple[str, ...] = ()
    signals: dict = field(default_factory=dict, compare=False)

    @property
    def ok(self) -> bool:
        """Only a verified row may reach the archive and the clients."""
        return self.status == VERIFIED

    @property
    def member(self) -> str | None:
        return format_members(list(self.members))

    def as_dict(self) -> dict:
        return {
            "status": self.status,
            "group": self.group,
            "member": self.member,
            "reasons": list(self.reasons),
            "signals": self.signals,
        }


def _hashtags(text: str) -> str:
    return " ".join(HASHTAG.findall(text or ""))


def title_names_subject(title: str, group: str | None = None) -> bool:
    """Whether the *title* itself names the group or one of its members.

    A distributor or an event organiser uploads one clip per artist and lists
    the whole line-up in every description, so description evidence proves
    nothing there: only the title says whose video this is. Brands and magazines
    are the opposite, and keep their description evidence.
    """
    if not title:
        return False
    if group_evidence(title):
        return True
    return bool(member_detect.extract_members(title, group))


CHAPTER_LINE = re.compile(r"^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*(?:[-–—]\s*)?(.+)$")


def chapter_names_subject(description: str, group: str | None = None) -> bool:
    """Whether a timestamped chapter in the description names the group.

    A full-show replay has no title evidence but its chapter list is per-segment
    evidence ("1:12:11 IVE (아이브)"), which is a different thing from the
    line-up sentence at the top of the same description: that one lists every
    artist of the night and says nothing about who the video is about.
    """
    if not description:
        return False
    for line in description.splitlines():
        match = CHAPTER_LINE.match(line)
        if not match:
            continue
        label = match.group(1)
        if group_evidence(label) or member_detect.extract_members(label, group):
            return True
    return False


def subject_evidence(title: str, description: str, group: str | None = None) -> bool:
    """Clip-level evidence for a one-clip-per-artist publisher."""
    return title_names_subject(title, group) or chapter_names_subject(description, group)


def group_evidence(text: str) -> tuple[str, ...]:
    """Real group spellings, never the shared agency name or its account links."""
    if not text:
        return ()
    found: list[str] = []
    if IVE_WORD.search(text) or IVE_KOREAN.search(text):
        found.append(IVE)
    if KIIIKIII_WORD.search(text) or KIIIKIII_KOREAN.search(text):
        found.append(KIIIKIII)
    return tuple(found)


def izone_evidence(text: str) -> bool:
    return bool(text and IZONE_WORD.search(text))


def broadcaster(channel: str) -> bool:
    lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
    if not lowered:
        return False
    return any(token in lowered for token in BROADCASTER_TOKENS)


def channel_identity(channel: str, channel_id: str = "") -> tuple[str | None, str | None]:
    """(group, member) when the channel itself identifies them, else (None, None).

    A registry id outranks the display name. A fan channel can be named ``IVE
    PHILIPPINES`` without being the group's channel, while the id is the one
    thing YouTube does not localise or reuse.
    """
    channel_id = (channel_id or "").strip()
    if channel_id:
        kind = channel_registry.classify(channel_id)
        if kind != channel_registry.OFFICIAL:
            return None, None
        entry = channel_registry.OFFICIAL_CHANNELS.get(channel_id) or {}
        group = entry.get("group")
        member = None
        # Personal member channels are official ids too; their display name is
        # still useful for the member, never for a *different* group.
        lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
        for token, name in CHANNEL_MEMBER_TOKENS.items():
            if token in lowered:
                member = name
                break
        return (str(group) if group else None), member

    lowered = re.sub(r"\s+", " ", (channel or "").strip().lower())
    if not lowered:
        return None, None
    if any((" " + token + " ") in (" " + lowered + " ") or lowered == token for token in IZONE_CHANNEL_TOKENS):
        return IVE, None
    for token, member in CHANNEL_MEMBER_TOKENS.items():
        if token in lowered:
            return MEMBER_GROUP[member], member
    matched: list[str] = []
    for group, tokens in CHANNEL_GROUP_TOKENS.items():
        if any((" " + token + " ") in (" " + lowered + " ") or lowered == token for token in tokens):
            matched.append(group)
        elif any(token in lowered for token in tokens if len(token) > 6):
            matched.append(group)
    for group, tokens in CHANNEL_GROUP_EXACT.items():
        if lowered in tokens and group not in matched:
            matched.append(group)
    if len(matched) == 2:
        return ", ".join(GROUPS), None
    if matched:
        return matched[0], None
    return None, None


def _ambiguous_follower(text: str, mention: Mention) -> str | None:
    """The everyday word a member name ran into, when it ran into one."""
    followers = AMBIGUOUS_FOLLOWERS.get(mention.member)
    if not followers:
        return None
    tail = text[mention.end : mention.end + 12]
    word = HANGUL_WORD.match(tail.lstrip())
    if word:
        candidate = word.group(0)
        for follower in followers:
            if candidate == follower or candidate.startswith(follower):
                return candidate
    return None


def _roster_for(groups: tuple[str, ...]) -> tuple[str, ...]:
    names: list[str] = []
    for group in groups:
        for name in GROUP_ROSTER.get(group, ()):
            if name not in names:
                names.append(name)
    return tuple(names)


def verify(
    title: str,
    description: str = "",
    channel: str = "",
    *,
    group_hint: str | None = None,
    hashtags: str = "",
    trusted_group: str | None = None,
    channel_id: str = "",
) -> Verdict:
    """The one gate every ingest path uses.

    ``group_hint`` is context the caller already knows from the source (a
    playlist belonging to IVE, a Berriz row). ``trusted_group`` is the same thing
    after the caller has verified it; it is treated as group evidence. When the
    registry id is present it decides the channel's status before the display
    name is considered.
    """
    title = title or ""
    description = description or ""
    channel = channel or ""
    tags = hashtags or _hashtags(description) or _hashtags(title)

    group_hint = (group_hint or "").strip() or None
    trusted = (trusted_group or "").strip() or None

    channel_kind = channel_registry.classify(channel_id) if (channel_id or "").strip() else None
    channel_group, channel_member = channel_identity(channel, channel_id)
    channel_official = channel_kind == channel_registry.OFFICIAL

    title_groups = group_evidence(title)
    tag_groups = group_evidence(tags)
    desc_groups = group_evidence(description)
    claimed_groups: list[str] = []
    for group in (*title_groups, *tag_groups, *desc_groups):
        if group in GROUPS and group not in claimed_groups:
            claimed_groups.append(group)
    if trusted and trusted in GROUPS and trusted not in claimed_groups:
        claimed_groups.append(trusted)
    # A hint only counts when the source guarantees it, which the caller states
    # with ``trusted_group``. A hint alone is context for the roster, not proof.
    hint_groups = tuple(g for g in (trusted, group_hint) if g in GROUPS)

    if channel_group:
        for group in channel_group.split(","):
            group = group.strip()
            if group in GROUPS and group not in claimed_groups:
                claimed_groups.append(group)

    # One blob for both the mentions and the follower check, so the offsets of a
    # mention point at the same text the word after it is read from.
    blob = f"{title}\n{tags}\n{description}"
    mentions = member_mentions(blob, hint_groups[0] if hint_groups else None)
    signals: dict = {
        "title_groups": list(title_groups),
        "tag_groups": list(tag_groups),
        "description_groups": list(desc_groups),
        "channel_group": channel_group,
        "channel_member": channel_member,
        "channel_kind": channel_kind,
        "channel_official": channel_official,
        "broadcaster": broadcaster(channel),
        "hashtags": tags.split()[:12],
    }

    kept: list[str] = []
    suppressed: list[tuple[str, str]] = []
    for mention in mentions:
        follower = _ambiguous_follower(blob, mention)
        if follower and not claimed_groups:
            suppressed.append((mention.member, follower))
            continue
        if mention.member not in kept:
            kept.append(mention.member)
    signals["member_mentions"] = [mention.member for mention in mentions]
    forms: dict[str, set[str]] = {}
    strong: list[str] = []
    for mention in mentions:
        forms.setdefault(mention.member, set()).add(mention.form)
        if mention.form == "korean" and mention.member in DISTINCT_MEMBERS:
            if mention.member not in strong:
                strong.append(mention.member)
        elif mention.form == "english":
            alias = re.sub(r"\s+", " ", mention.surface).upper()
            if alias not in WEAK_ENGLISH and mention.member not in strong:
                strong.append(mention.member)
    # Two spellings of one stage name in the same upload (LIZ (리즈), LEESEO x 이서)
    # are one identification, not two coincidences.
    dual_script = [name for name, seen_forms in forms.items() if {"korean", "english"} <= seen_forms]
    signals["dual_script"] = dual_script
    signals["strong_members"] = strong
    if suppressed:
        signals["suppressed"] = [f"{name}({word})" for name, word in suppressed]

    roster = _roster_for(tuple(claimed_groups)) if claimed_groups else ()

    def in_scope(names: list[str]) -> tuple[str, ...]:
        if not roster:
            return tuple(sort_members(names))
        scoped = [name for name in names if name in roster]
        return tuple(sort_members(scoped))

    if channel_member:
        members = in_scope([*kept, channel_member])
        return Verdict(
            VERIFIED,
            MEMBER_GROUP[channel_member],
            members,
            ("멤버 공식 채널",),
            signals,
        )

    if claimed_groups:
        members = in_scope(kept)
        reasons = []
        if title_groups or tag_groups or desc_groups:
            reasons.append("그룹 표기 확인")
        if trusted:
            reasons.append("출처가 그룹 채널")
        if channel_official:
            reasons.append("공식 채널")
        if izone_evidence(f"{title}\n{description}") and set(members) & {"안유진", "장원영"}:
            reasons.append("IZ*ONE 활동")
        return Verdict(VERIFIED, ", ".join(claimed_groups), members, tuple(reasons), signals)

    distinct = [name for name in kept if name in strong]
    if distinct:
        return Verdict(VERIFIED, MEMBER_GROUP[distinct[0]], tuple(sort_members(distinct)), ("정식 활동명 확인",), signals)

    corroborated = [name for name in kept if name in dual_script]
    if corroborated:
        return Verdict(
            VERIFIED,
            MEMBER_GROUP[corroborated[0]],
            tuple(sort_members(corroborated)),
            ("한글·공식 영문명 병기",),
            signals,
        )

    pair = [name for name in kept if name in MEMBER_GROUP]
    for group in GROUPS:
        same_group = [name for name in pair if MEMBER_GROUP[name] == group]
        if len(same_group) >= 2:
            return Verdict(
                VERIFIED,
                group,
                tuple(sort_members(same_group)),
                ("같은 그룹 멤버 2인 이상 동시 언급",),
                signals,
            )

    if kept:
        # A short name on its own is a lead, not an identification.
        units = [name for alias, members in UNIT_ALIASES for name in members if alias in (title + description)]
        if units:
            members = in_scope(list(dict.fromkeys(units)))
            if members:
                return Verdict(VERIFIED, MEMBER_GROUP[members[0]], members, ("유닛 조합명 확인",), signals)
        return Verdict(
            PENDING,
            None,
            tuple(sort_members(kept)),
            ("이름 단독 언급, 그룹 근거 없음",),
            signals,
        )

    blocked = blocked_readings(f"{title}\n{description}")
    signals["blocked_readings"] = blocked
    reason = "그룹·멤버 근거 없음"
    if blocked:
        reason = f"다른 인물·단어로 판독({', '.join(blocked[:3])})"
    elif signals["broadcaster"]:
        reason = "방송사 업로드이나 그룹 근거 없음"
    return Verdict(REJECTED, None, (), (reason,), signals)


def verify_record(record: dict, *, trusted_group: str | None = None) -> Verdict:
    """Verify an archive row with the same rule as a fresh candidate."""
    members = record.get("members")
    if isinstance(members, list):
        member_text = " ".join(str(item) for item in members)
    else:
        member_text = str(record.get("member") or "")
    title = str(record.get("title") or "")
    description = str(record.get("description") or record.get("content") or "")
    channel = str(record.get("channel") or record.get("channel_name") or record.get("uploader") or "")
    tags = record.get("description_hashtags")
    tag_text = " ".join(str(item) for item in tags) if isinstance(tags, list) else ""
    confirmed = str(record.get("identity_verified_by") or "").strip()
    if confirmed:
        # A person checked this upload by hand. The note is stored on the row, so
        # the exception is visible in the data instead of hidden in a rule.
        return Verdict(
            VERIFIED,
            str(record.get("group") or "") or None,
            tuple(sort_members([str(record.get("member") or "").split(",")[0].strip()])) if record.get("member") else (),
            (f"수동 확인({confirmed})",),
            {"manual": confirmed},
        )
    return verify(
        title,
        description,
        channel,
        group_hint=str(record.get("group") or "") or None,
        hashtags=tag_text,
        trusted_group=trusted_group,
        channel_id=str(record.get("channel_id") or ""),
    )


def _iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_review() -> list[dict]:
    try:
        payload = json.loads(REVIEW_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    items = payload.get("items") if isinstance(payload, dict) else payload
    return [item for item in (items or []) if isinstance(item, dict) and item.get("video_id")]


def note_pending(
    video_id: str,
    title: str,
    channel: str = "",
    *,
    description: str = "",
    source: str = "",
    verdict: Verdict | None = None,
    limit: int = 400,
) -> bool:
    """Keep a candidate whose identity is only partly proven, for review.

    A PENDING row is never published. It is kept here with the reason so the
    next audit can promote it after an appearance is confirmed, instead of the
    find being thrown away.
    """
    video_id = (video_id or "").strip()
    if not video_id:
        return False
    items = load_review()
    by_id = {item["video_id"]: item for item in items}
    reason = ", ".join((verdict or Verdict(PENDING, None)).reasons) or "검토 필요"
    existing = by_id.get(video_id)
    if existing:
        existing["last_seen"] = _iso_now()
        existing["reason"] = reason
    else:
        if len(items) >= limit:
            return False
        by_id[video_id] = {
            "video_id": video_id,
            "title": title,
            "channel": channel,
            "description": (description or "")[:400],
            "members": list((verdict.members if verdict else ())),
            "reason": reason,
            "source": source,
            "first_seen": _iso_now(),
            "last_seen": _iso_now(),
        }
    REVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    REVIEW_PATH.write_text(
        json.dumps({"updated_at": _iso_now(), "count": len(by_id), "items": list(by_id.values())},
                   ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return True


def blocked_readings(text: str) -> list[str]:
    """Names that only appear inside a longer word or another person's name.

    ``이서진``, ``가을비``, ``레이저``, ``리즈 시절`` — the surface is reported so an
    audit can say why a row was refused instead of "no evidence".
    """
    if not text:
        return []
    found: list[str] = []
    runs = re.findall(r"[가-힣]+", unicodedata.normalize("NFC", text))
    for index, run in enumerate(runs):
        for member in MEMBER_GROUP:
            if run == member:
                followers = AMBIGUOUS_FOLLOWERS.get(member, ())
                following = runs[index + 1] if index + 1 < len(runs) else ""
                if following and following.startswith(followers) and f"{member} {following}" not in found:
                    found.append(f"{member} {following}")
                continue
            if not run.startswith(member):
                continue
            rest = run[len(member) :]
            if not member_detect.surface_allowed(member, rest) and run not in found:
                found.append(run)
    return found


def other_artist(text: str) -> str | None:
    """The other artist a title names, if any."""
    lowered = unicodedata.normalize("NFC", text or "")
    for artist in OTHER_ARTISTS:
        if re.search(rf"(?<![A-Za-z]){re.escape(artist)}(?![A-Za-z])", lowered, re.IGNORECASE):
            return artist
    return None


def name_in_text(text: str, member: str) -> bool:
    """True when the member is named in ``text`` with valid Korean boundaries."""
    return any(mention.member == member for mention in member_mentions(text))


def english_alias_hit(text: str) -> list[str]:
    """Members named by their official English spelling, for reporting."""
    found: list[str] = []
    for alias, member in ENGLISH_ALIASES:
        if re.search(rf"(?<![A-Za-z]){re.escape(alias)}(?![A-Za-z])", text or "", re.IGNORECASE):
            if member not in found:
                found.append(member)
    return found


def latin_tokens(text: str) -> list[str]:
    return [token.lower() for token in LATIN_TOKEN.findall(text or "")]

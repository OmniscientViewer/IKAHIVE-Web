"""Does this video belong in the archive at all?

``channel_registry`` answers *who published it*; that is only half of the question.
Broadcasters upload about every artist on their schedule, an agency uploads for
every act it manages, and a distributor uploads for every artist it represents, so
a trusted channel alone must not put a video in front of a user. Every row also has
to show that it is about IVE, KiiiKiii, or the IZ*ONE catalogue this site keeps.

The evidence rules, in the order they apply:

* an artist, label, member or archive channel is the subject of its own catalogue,
  so its rows pass;
* any other channel has to name the group in the title or the hashtags the
  uploader wrote;
* naming a member in the title counts, because that is a claim about the cast;
* the description counts only together with a member name, since multi-artist
  shows list every guest there;
* the word ``스타챕``/``STARSHIP`` alone never counts - it names the agency, not a
  group, and reading it as "both groups" is what over-labelled agency uploads.

A row that proves nothing is held in ``data/quarantine.json`` with the reason.
Nothing is deleted: metadata fixes or a registry entry bring it back.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import channel_registry
import identity

STRONG = "strong"
WEAK = "weak"
NONE = "none"

GROUPS = (identity.IVE, identity.KIIIKIII)

# Official channels that host more than one act. Their catalogue is not evidence.
MULTI_ACT_KINDS = frozenset({"agency", "distributor"})

# The IZ*ONE catalogue is a deliberate feature of the archive, so rows about the
# group itself stay even though the identity pipeline only knows IVE and KiiiKiii.
IZONE_RE = re.compile(r"iz\s*\*?\s*one|izone|아이즈원|アイズワン", re.IGNORECASE)

# Paid subscription platforms (Bubble, FROMM, Weverse DM) publish to the fan who
# pays, not to YouTube. A clip whose title stamps the paid live's date (260724) and
# names the member is a re-upload of something the archive must not redistribute.
PAID_PLATFORM_RE = re.compile(r"\bbubble\b|버블\s*(?:live|라이브)|fromm|프롬\s*(?:라이브|메시지)|weverse\s*dm", re.IGNORECASE)
DATE_STAMP_RE = re.compile(r"(?<!\d)\d{6}(?!\d)")
MEMBER_WORD_RE = re.compile(r"지유|이솔|수이|하음|키야")

# Only names that cannot also be an ordinary word are treated as cast proof in a
# title; 가을 (autumn) and 레이 (a loanword) need the group name beside them.
DISTINCT_MEMBERS = ("안유진", "장원영")


def direct_groups(text: str) -> set[str]:
    """Group spellings in the text, ignoring the agency name that implies both."""
    body = text or ""
    found: set[str] = set()
    if identity.IVE_WORD.search(body) or identity.IVE_KOREAN.search(body):
        found.add(identity.IVE)
    if identity.KIIIKIII_WORD.search(body) or identity.KIIIKIII_KOREAN.search(body):
        found.add(identity.KIIIKIII)
    return found


def member_names(text: str) -> set[str]:
    """Members named in the text, boundary-safe and ambiguity-aware."""
    from member_detect import extract_members
    return set(extract_members(text or ""))


# Hashtags that say nothing about which show a video belongs to.
GENERIC_TAGS = frozenset({"#shorts", "#short", "#ive", "#아이브", "#kiiikiii", "#키키", "#fyp", "#reels",
                          "#tiktok", "#kpop", "#쇼츠", "#youtube", "#뮤직비디오", "#mv"})


def series_key(row: dict) -> str:
    """The show a row belongs to, taken from the uploader's own hashtags."""
    tags = [str(tag).strip().lower() for tag in row.get("description_hashtags") or [] if isinstance(tag, str)]
    return next((tag for tag in tags if tag.startswith("#") and len(tag) > 4 and tag not in GENERIC_TAGS), "")


def named_groups(row: dict) -> set[str]:
    """Groups the row names in its title or its own hashtags.

    This is a claim about the subject, so it can both add and drop a group;
    a cast list or a description can only add.
    """
    return direct_groups(str(row.get("title") or "")) | direct_groups(row_tags(row))


def paid_content_rip(row: dict) -> bool:
    """A paid live (Bubble/FROMM/Weverse DM) reposted by an outside channel."""
    title = str(row.get("title") or "")
    if not (PAID_PLATFORM_RE.search(title) and DATE_STAMP_RE.search(title)):
        return False
    named = direct_groups(title) or MEMBER_WORD_RE.search(title) or member_names(title)
    return bool(named)


def row_tags(row: dict) -> str:
    return " ".join(str(tag) for tag in row.get("description_hashtags") or [] if isinstance(tag, str))


@dataclass(frozen=True)
class Verdict:
    relevant: bool
    strength: str
    groups: tuple[str, ...]
    reason: str


def evidence(row: dict) -> Verdict:
    """Group evidence carried by the row itself, strongest source first."""
    title = str(row.get("title") or "")
    description = str(row.get("description") or "")[:600]
    tags = row_tags(row)

    head = direct_groups(title) | direct_groups(tags)
    if head:
        return Verdict(True, STRONG, tuple(sorted(head)), "title or hashtag names the group")

    titled = member_names(title)
    if titled:
        groups = {identity.MEMBER_GROUP[name] for name in titled if name in identity.MEMBER_GROUP}
        return Verdict(True, STRONG, tuple(sorted(groups)), "title names a member")

    # On a channel that hosts several acts, a member tag from an earlier pass is
    # not enough on its own: the agency uploads for every artist it manages.
    multi_act = channel_registry.publisher_kind(str(row.get("channel_id") or "")) in MULTI_ACT_KINDS
    tagged = set() if multi_act else member_names(str(row.get("member") or ""))
    if tagged:
        groups = {identity.MEMBER_GROUP[name] for name in tagged if name in identity.MEMBER_GROUP}
        return Verdict(True, WEAK, tuple(sorted(groups)), "an earlier pass verified the cast")

    distinct = [name for name in DISTINCT_MEMBERS if name in description]
    if distinct:
        groups = {identity.MEMBER_GROUP[name] for name in distinct}
        return Verdict(True, WEAK, tuple(sorted(groups)), "description names a member")

    body = direct_groups(description)
    if body and member_names(description):
        return Verdict(True, WEAK, tuple(sorted(body)), "description names the group and a member")
    return Verdict(False, NONE, (), "no group or member evidence outside the channel name")


def series_evidence(rows: list[dict]) -> dict[str, set[str]]:
    """Groups proven for a show, from the rows of that show that prove it themselves."""
    proven: dict[str, set[str]] = {}
    for row in rows:
        key = series_key(row)
        if not key:
            continue
        verdict = evidence(row)
        if verdict.relevant and verdict.groups:
            proven.setdefault(key, set()).update(verdict.groups)
        elif str(row.get("member") or "").strip():
            proven.setdefault(key, set())
    return proven


def check(row: dict, series: dict[str, set[str]] | None = None) -> Verdict:
    """Decide whether a row carries enough evidence to be published.

    ``series`` carries proof found on sibling rows of the same show, which is how
    an episode of a programme already verified to star a member stays published
    when its own title only says "EP.7".
    """
    channel_id = str(row.get("channel_id") or "").strip()
    kind = channel_registry.classify(channel_id)
    if kind == channel_registry.OFFICIAL and channel_registry.publisher_kind(channel_id) not in MULTI_ACT_KINDS:
        return Verdict(True, STRONG, (), "official channel publishes its own work")
    if kind not in (channel_registry.OFFICIAL, channel_registry.EXTERNAL):
        return Verdict(False, NONE, (), "channel is not approved for publication")
    if kind == channel_registry.EXTERNAL and paid_content_rip(row):
        return Verdict(False, NONE, (), "유료 구독 콘텐츠(Bubble/FROMM/Weverse DM)를 재업로드한 영상")
    verdict = evidence(row)
    if verdict.relevant:
        return verdict
    key = series_key(row)
    if series and key and series.get(key):
        return Verdict(True, WEAK, tuple(sorted(series[key])), f"series {key} is verified")
    if IZONE_RE.search(str(row.get("title") or "") + " " + str(row.get("description") or "")[:600]):
        return Verdict(True, WEAK, (), "IZ*ONE archive row")
    return verdict


def blocks(row: dict) -> bool:
    return not check(row).relevant

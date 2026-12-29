"""Which fan uploads enter the archive, in which kind, and what is banned forever.

The owner's final policy for the Fan Contents tab:

* the tab is **not** fancam-only. Every external fan work about IVE or KiiiKiii
  is collected - 직캠, 팬 편집, 팬 창작물, 정보·분석, 무대 모음, 그리고 나머지 - so a
  fan crew's uploads live in one shelf instead of being held in quarantine;
* each upload is filed into a **kind** by the same keyword rules the archive
  already uses for its shelves, so the web, the Android apps and a rebuild all
  read one answer (``classify_contents.STAGE_COMPILATION`` is reused verbatim);
* a fan's own live broadcast, a re-upload of one, and anything cut from one are
  **blocked forever**, not held: the id goes to ``data/fan-live-block.json`` and
  no collector may publish it again;
* relevance is proven by the upload's own **title** - a group spelling, or an
  admissible member name - never by a hashtag. Multi-group crews tag every
  artist in every description, so a description is discovery, not evidence.

The reasons a fan upload is held instead of published:

``fan-live``           the upload carries live metadata (scheduled or ended)
``fan-live-clip``      the title or description says it comes from a 라방
``fan-title-unproven`` the group is only in the description or the hashtags
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import identity
import member_detect
from classify_contents import STAGE_COMPILATION

ROOT = Path(__file__).resolve().parent
BLOCK_PATH = ROOT / "data" / "fan-live-block.json"

# Ordered from the most specific fan work to the least. ``other`` is still fan
# content; it simply has no keyword of its own.
KINDS = ("fancam", "stage", "creative", "info", "edit", "other")

KIND_LABELS = {
    "fancam": "직캠",
    "stage": "무대 모음",
    "creative": "팬 창작",
    "info": "정보·분석",
    "edit": "팬 편집",
    "other": "기타",
}

# 팬캠 / 직캠 / 페이스캠. ``FANCAM_TITLE`` in classify_contents also covers
# backstage and open concerts, which are stage footage rather than fancams.
FANCAM = re.compile(r"직캠|입덕직캠|페이스캠|face\s*cam|fancam|fan\s*cam|아이컨택|eye\s*contact",
                    re.IGNORECASE)
STAGE = STAGE_COMPILATION
CREATIVE = re.compile(
    r"fan\s*-?\s*made|팬메이드|패러디|parody|리메이크|remake|리믹스|remix|"
    r"팬아트|fan\s*art|오마주|homage|재해석|ai\s*cover|커버\s*영상|fan\s*animation|팬\s*창작",
    re.IGNORECASE,
)
INFO = re.compile(
    r"분석|analysis|analyze|요약|정보|타임라인|timeline|해설|explained|랭킹|ranking|"
    r"비교|comparison|뉴스|news|기록|정주행|발자취|연대기|chronicle|팩트|총정리|결산",
    re.IGNORECASE,
)
EDIT = re.compile(
    r"\bedit\b|에딧|편집|하이라이트|highlight|모먼트|moment|tribute|트리뷰트|"
    r"모음|compilation|컴필레이션|몰아보기|\bmashup\b|매시업",
    re.IGNORECASE,
)

# 라방 is the fan word for a fan's own live broadcast, so it is a hard stop on
# its own, and so is any wording that says the clip is a live replay.
LIVE_CLIP = re.compile(
    r"라방|다시보기\s*클립|방송\s*다시보기|라이브\s*다시보기|live\s*(?:replay|re-?upload)",
    re.IGNORECASE,
)
# "풀 라이브" and "라이브 전체" describe a full recording, which is a concert or a
# stage as often as it is a live broadcast, so they only block together with a
# platform that actually carries live streams. A concert fancam titled
# ``IVE LIVE 4K`` is stage footage, not a fan's 라방.
FULL_LIVE = re.compile(r"풀\s*라이브|full\s*live|라이브\s*전체", re.IGNORECASE)
LIVE_PLATFORM = re.compile(
    r"유튜브|youtube|치지직|soop|아프리카|afreeca|twitch|트위치|인스타|instagram|틱톡|tiktok|"
    r"라이브\s*방송|live\s*stream",
    re.IGNORECASE,
)

# Reasons that end the conversation, not the upload's turn in the queue.
BLOCKED_REASONS = frozenset({"fan-live", "fan-live-clip"})


@dataclass(frozen=True)
class Decision:
    ok: bool
    reason: str | None = None
    kind: str | None = None
    group: str | None = None


def kind_of(title: str, description: str = "") -> str:
    """The fan work this upload is, decided by the archive's keyword rules."""
    text = title or ""
    if FANCAM.search(text):
        return "fancam"
    if STAGE.search(text):
        return "stage"
    if CREATIVE.search(text):
        return "creative"
    if INFO.search(text):
        return "info"
    if EDIT.search(text) or EDIT.search(description or ""):
        return "edit"
    return "other"


def relevance(title: str) -> str | None:
    """The group the title itself names, or ``None``.

    A group spelling is read with ``identity.group_evidence`` - the same word
    boundary the archive uses, so ``LIVE`` is not ``IVE``. A member name is
    accepted only where ``member_detect`` allows the surface (이서진 and
    이서현 are not 이서), and only because the channel has already been
    reviewed as a fan crew of these groups.
    """
    groups = list(identity.group_evidence(title or ""))
    if not groups:
        for mention in member_detect.member_mentions(title or ""):
            group = member_detect.MEMBER_GROUP.get(mention.member)
            if group and group not in groups:
                groups.append(group)
    return ", ".join(groups) or None


def inspect(title: str, live: dict | None = None, description: str = "") -> Decision:
    """Publish, or hold with a reason, plus the kind and group of the upload."""
    if live and (live.get("actualStartTime") or live.get("scheduledStartTime")):
        return Decision(False, "fan-live")
    text = f"{title or ''}\n{description or ''}"
    if LIVE_CLIP.search(text) or (FULL_LIVE.search(text) and LIVE_PLATFORM.search(text)):
        return Decision(False, "fan-live-clip")
    group = relevance(title)
    if not group:
        return Decision(False, "fan-title-unproven")
    return Decision(True, None, kind_of(title, description), group)


def refusal(title: str, live: dict | None = None, description: str = "") -> str | None:
    """The reason this fan upload may not be published, or ``None``."""
    return inspect(title, live, description).reason


def load_blocked(path: Path = BLOCK_PATH) -> dict[str, dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    items = payload.get("items") if isinstance(payload, dict) else payload
    return {str(item["video_id"]): item for item in (items or [])
            if isinstance(item, dict) and item.get("video_id")}


def blocked_ids(path: Path = BLOCK_PATH) -> set[str]:
    return set(load_blocked(path))


def is_blocked(video_id: str | None, path: Path = BLOCK_PATH) -> bool:
    return bool(video_id) and str(video_id) in load_blocked(path)


def block(video_id: str, reason: str, path: Path = BLOCK_PATH, **detail) -> int:
    """Remember an id that may never be published, whatever a sweep finds.

    A live broadcast is not a rejected candidate: it is permanently out of
    scope, so the queue must not retry it and no later collector may re-add it.
    """
    if not video_id:
        return 0
    items = load_blocked(path)
    if video_id in items:
        return 0
    items[video_id] = {
        "video_id": video_id,
        "reason": reason,
        "blocked_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        **{key: value for key, value in detail.items() if value},
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"count": len(items), "items": sorted(items.values(), key=lambda item: item["video_id"])}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 1

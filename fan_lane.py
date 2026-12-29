"""What a fan crew is allowed to publish into the archive.

A fan channel is not a licence. The owner's rule is that an external fan upload
enters only when the upload itself is a fancam of IVE or KiiiKiii, and that a
fan's live broadcast - or anything cut from one - never enters at all:

``fan-live``      the upload carries live metadata (scheduled, running or ended)
``fan-live-clip`` the title or description says it comes from a fan's live (라방)
``fan-not-fancam`` the title carries no fancam marker, so it is not the upload
                  this lane exists for
``fan-title-unproven`` the group is only named in the description. Multi-group
                  crews list every artist's hashtag in each description, so a
                  description is discovery, never evidence.

The group spelling is read with ``identity.group_evidence``, the same word
boundary the rest of the archive uses, and only in the title.
"""

from __future__ import annotations

import re

import identity

# 직캠 / 팬캠 / fancam. A music-show upload from a fan crew is a fancam; a
# reaction, a vlog or a news clip is not.
FANCAM = re.compile(r"직캠|팬캠|fancam", re.IGNORECASE)
# 라방 is the fan word for a fan's own live broadcast. It never means a
# broadcaster's stage, so it is safe as a hard stop.
LIVE_CLIP = re.compile(r"라방|라이브\s*다시보기|다시보기\s*클립", re.IGNORECASE)


def refusal(title: str, live: dict | None, description: str = "") -> str | None:
    """The reason this fan upload may not be published, or ``None``."""
    if live and (live.get("actualStartTime") or live.get("scheduledStartTime")):
        return "fan-live"
    text = f"{title or ''}\n{description or ''}"
    if LIVE_CLIP.search(text):
        return "fan-live-clip"
    if not FANCAM.search(title or ""):
        return "fan-not-fancam"
    if not identity.group_evidence(title or ""):
        return "fan-title-unproven"
    return None

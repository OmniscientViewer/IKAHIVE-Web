"""Hold a video that may not be published, without losing it.

A collector that meets a fan re-upload, an impostor channel or a channel nobody
has reviewed yet must not publish it and must not drop it either: the row goes
here with the reason and everything the collector knew. Adding the channel to
``channel_registry`` and running ``scripts/classify_uploaders.py`` restores it.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
QUEUE_PATH = ROOT / "data" / "quarantine.json"

NOTE = (
    "업로더를 확인할 수 없거나 등록되지 않은 채널의 영상입니다. "
    "검토 후 channel_registry.py에 채널을 추가하면 복구할 수 있습니다."
)


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load(path: Path = QUEUE_PATH) -> dict:
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"items": []}
    return parsed if isinstance(parsed, dict) else {"items": []}


def hold(entries, path: Path = QUEUE_PATH) -> int:
    """Append held videos, replacing any earlier copy of the same video."""
    fresh = [entry for entry in entries or [] if isinstance(entry, dict) and entry.get("video_id")]
    if not fresh:
        return 0
    payload = load(path)
    existing = {str(item["video_id"]): item for item in payload.get("items") or []
                if isinstance(item, dict) and item.get("video_id")}
    for entry in fresh:
        video_id = str(entry["video_id"])
        previous = existing.pop(video_id, {})
        # Rediscovery can hold only a candidate, before a public row has ever
        # been built. It must never destroy an earlier archived row snapshot.
        if previous.get("row") and not entry.get("row"):
            entry = {**entry, "row": previous["row"], "source": previous.get("source", entry.get("source"))}
        existing[video_id] = entry
    items = list(existing.values())
    payload = {"updated_at": iso_now(), "count": len(items), "note": NOTE, "items": items}
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)
    return len(fresh)


def hold_video(video_id: str, reason: str, channel_id: str = "", channel: str = "",
               source: str = "", title: str = "", row: dict | None = None) -> int:
    entry = {
        "video_id": str(video_id),
        "reason": reason,
        "channel_id": str(channel_id or ""),
        "channel": str(channel or ""),
        "source": source,
        "title": str(title or ""),
        "held_at": iso_now(),
    }
    if row:
        entry["row"] = row
    return hold([entry])


def release(video_ids, path: Path = QUEUE_PATH) -> int:
    """Forget holds that were settled, so a reviewed channel is not re-read daily."""
    drop = {str(video_id) for video_id in video_ids or [] if video_id}
    if not drop:
        return 0
    payload = load(path)
    items = [item for item in payload.get("items") or [] if str(item.get("video_id")) not in drop]
    removed = len(payload.get("items") or []) - len(items)
    if not removed:
        return 0
    payload.update({"updated_at": iso_now(), "count": len(items), "note": NOTE, "items": items})
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)
    return removed


def held_ids(path: Path = QUEUE_PATH) -> set[str]:
    return {str(item.get("video_id")) for item in load(path).get("items") or [] if isinstance(item, dict)}

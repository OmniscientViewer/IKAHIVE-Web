"""Collect official MV view counts and keep the last good JSON on failure."""

from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "mv-views.json"
KST = timezone(timedelta(hours=9))

TRACKS = [
    {"id": "ive-looks", "group": "IVE", "title": "Looks Can Kill", "album": "Looks Can Kill", "released": "2026-10-19", "video_id": "rsNhWkC4neE"},
    {"id": "kiii-popoff", "group": "KiiiKiii", "title": "Pop Off Pop Off", "album": "WhyKiiiKiii", "released": "2026-08-10", "video_id": "UsbRoaH6y-Q"},
    {"id": "ive-blackhole", "group": "IVE", "title": "BLACKHOLE", "album": "REVIVE+", "released": "2026-02-23", "video_id": "1Lmy7qwmSMc"},
    {"id": "ive-bangbang", "group": "IVE", "title": "BANG BANG", "album": "REVIVE+", "released": "2026-02-09", "video_id": "9qkpcLK422o"},
    {"id": "kiii-404", "group": "KiiiKiii", "title": "404 (New Era)", "album": "Delulu Pack", "released": "2026-01-26", "video_id": "zhHB4dZTChw"},
    {"id": "ive-xoxz", "group": "IVE", "title": "XOXZ", "album": "IVE SECRET", "released": "2025-08-25", "video_id": "B1ShLiq3EVc"},
    {"id": "kiii-dancing", "group": "KiiiKiii", "title": "DANCING ALONE", "album": "DANCING ALONE", "released": "2025-08-06", "video_id": "u5wMLWs6LSs"},
    {"id": "kiii-btg", "group": "KiiiKiii", "title": "BTG", "album": "UNCUT GEM", "released": "2025-03-24", "video_id": "hnCd1RyTaOA"},
    {"id": "kiii-idome", "group": "KiiiKiii", "title": "I DO ME", "album": "UNCUT GEM", "released": "2025-02-16", "video_id": "hAEfi_SKTEU"},
    {"id": "ive-attitude", "group": "IVE", "title": "ATTITUDE", "album": "IVE EMPATHY", "released": "2025-02-03", "video_id": "38xYeot-ciM"},
    {"id": "ive-rebelheart", "group": "IVE", "title": "REBEL HEART", "album": "IVE EMPATHY", "released": "2025-01-13", "video_id": "g36q0ZLvygQ"},
    {"id": "ive-accendio", "group": "IVE", "title": "Accendio", "album": "IVE SWITCH", "released": "2024-05-15", "video_id": "PGLx4V680J8"},
    {"id": "ive-heya", "group": "IVE", "title": "HEYA", "album": "IVE SWITCH", "released": "2024-04-29", "video_id": "07EzMbVH3QE"},
    {"id": "ive-baddie", "group": "IVE", "title": "Baddie", "album": "I'VE MINE", "released": "2023-10-13", "video_id": "Da4P2uT4mVc"},
    {"id": "ive-iam", "group": "IVE", "title": "I AM", "album": "I've IVE", "released": "2023-04-10", "video_id": "6ZUIwj3FgUY"},
    {"id": "ive-kitsch", "group": "IVE", "title": "Kitsch", "album": "I've IVE", "released": "2023-03-27", "video_id": "pG6iaOMV46I"},
    {"id": "ive-afterlike", "group": "IVE", "title": "After LIKE", "album": "After LIKE", "released": "2022-08-22", "video_id": "F0B7HDiY-10"},
    {"id": "ive-lovedive", "group": "IVE", "title": "LOVE DIVE", "album": "LOVE DIVE", "released": "2022-04-05", "video_id": "Y8JFxS1HlDo"},
    {"id": "ive-eleven", "group": "IVE", "title": "ELEVEN", "album": "ELEVEN", "released": "2021-12-01", "video_id": "--FmExEAsM8"},
]


def now_iso() -> str:
    return datetime.now(KST).replace(microsecond=0).isoformat()


def load_previous() -> dict:
    if DATA_PATH.exists():
        return json.loads(DATA_PATH.read_text(encoding="utf-8"))
    return {"updated_at": "", "source": "", "fallback": True, "tracks": []}


def previous_map(previous: dict) -> dict[str, dict]:
    return {item["video_id"]: item for item in previous.get("tracks", []) if item.get("video_id")}


def fetch_data_api(video_ids: list[str]) -> dict[str, int]:
    key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not key:
        return {}
    counts: dict[str, int] = {}
    for index in range(0, len(video_ids), 50):
        chunk = video_ids[index : index + 50]
        query = urllib.parse.urlencode({"part": "statistics", "id": ",".join(chunk), "key": key})
        req = urllib.request.Request(
            f"https://www.googleapis.com/youtube/v3/videos?{query}",
            headers={"User-Agent": "IKAHIVE-archive/1.0"},
        )
        with urllib.request.urlopen(req, timeout=30) as res:
            payload = json.loads(res.read().decode("utf-8"))
        for item in payload.get("items", []):
            views = item.get("statistics", {}).get("viewCount")
            if views is not None:
                counts[item["id"]] = int(views)
    return counts


def fetch_ytdlp(video_ids: list[str]) -> dict[str, int]:
    import yt_dlp

    counts: dict[str, int] = {}
    opts = {"quiet": True, "skip_download": True, "no_warnings": True}
    with yt_dlp.YoutubeDL(opts) as ydl:
        for video_id in video_ids:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=False)
            views = info.get("view_count")
            if isinstance(views, int):
                counts[video_id] = views
    return counts


def main() -> None:
    previous = load_previous()
    prev = previous_map(previous)
    video_ids = [item["video_id"] for item in TRACKS]
    source = "youtube-data-api"
    try:
        counts = fetch_data_api(video_ids)
        if len(counts) < len(video_ids):
            source = "yt-dlp"
            counts = {**counts, **fetch_ytdlp([vid for vid in video_ids if vid not in counts])}
        if len(counts) < len(video_ids):
            raise RuntimeError("incomplete view counts")
    except Exception:
        if previous.get("tracks"):
            previous["fallback"] = True
            DATA_PATH.write_text(json.dumps(previous, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            return
        raise

    tracks = []
    for item in TRACKS:
        current = counts[item["video_id"]]
        old = prev.get(item["video_id"], {})
        previous_count = int(old.get("view_count") or current)
        history = [int(value) for value in old.get("history", []) if isinstance(value, int)]
        if not history:
            history = [previous_count]
        if history[-1] != current:
            history.append(current)
        tracks.append(
            {
                **item,
                "view_count": current,
                "previous_view_count": previous_count,
                "delta": current - previous_count,
                "query": item["title"],
                "history": history[-12:],
            }
        )
    tracks.sort(key=lambda row: (row["released"], row["title"]), reverse=True)
    payload = {"updated_at": now_iso(), "source": source, "fallback": False, "tracks": tracks}
    DATA_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

"""Refresh IVE / KiiiKiii chart rankings and keep the last good JSON on failure."""

from __future__ import annotations

import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "chart-rankings.json"
KST = timezone(timedelta(hours=9))
SOURCES = {
    "melon": "https://www.kpopranker.com/charts/melon/",
    "flo": "https://www.kpopranker.com/charts/flo/",
    "spotify": "https://www.kpopranker.com/charts/spotify/",
    "youtube": "https://chartin.inplayteam.com/chart/ytmusic/songs",
    "bugs": "https://music.bugs.co.kr/chart",
}
OFFICIAL = {
    "melon": "https://www.melon.com/chart/index.htm",
    "youtube": "https://charts.youtube.com/charts/TopSongs/kr",
    "flo": "https://www.music-flo.com/browse",
    "bugs": "https://music.bugs.co.kr/chart",
    "spotify": "https://charts.spotify.com/charts/view/regional-kr-daily/latest",
}
NAMES = {
    "melon": "Melon",
    "youtube": "YouTube Music",
    "flo": "FLO",
    "bugs": "Bugs",
    "spotify": "Spotify",
}
ARTISTS = (
    ("IVE", ("IVE", "아이브")),
    ("KiiiKiii", ("KiiiKiii", "키키")),
)
JUNK_TITLES = {"▲", "▼", "NEW", "–", "-", "—"}
HISTORY_LIMIT = 24


def now_iso() -> str:
    return datetime.now(KST).replace(microsecond=0).isoformat()


def load_previous() -> dict:
    if DATA_PATH.exists():
        return json.loads(DATA_PATH.read_text(encoding="utf-8"))
    return {"updated_at": now_iso(), "fallback": True, "charts": []}


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "IKAHIVE-chart-sync/1.0"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8", "replace")


def group_for(artist: str) -> str | None:
    return next((name for name, aliases in ARTISTS if any(alias in artist for alias in aliases)), None)


def valid_title(title: str) -> bool:
    cleaned = title.strip()
    if not cleaned or cleaned in JUNK_TITLES or cleaned.isdigit():
        return False
    if "KPOP Ranker" in cleaned or "All rights reserved" in cleaned:
        return False
    return True


def parse_next_data(html: str) -> list[dict]:
    match = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html)
    if not match:
        return []
    payload = json.loads(match.group(1))
    rows = payload.get("props", {}).get("pageProps", {}).get("entries") or []
    entries: list[dict] = []
    for row in rows:
        title = str(row.get("title") or "").strip()
        artist = str(row.get("artistDisplay") or row.get("artist") or row.get("canonicalArtist") or "")
        group = group_for(artist) or group_for(str(row.get("canonicalArtist") or ""))
        rank = row.get("rank")
        if not group or not valid_title(title) or not isinstance(rank, int) or rank < 1 or rank > 200:
            continue
        change_value = int(row.get("rankChange") or 0)
        if row.get("isNew"):
            change, delta = "new", 0
        elif change_value > 0:
            change, delta = "up", change_value
        elif change_value < 0:
            change, delta = "down", abs(change_value)
        else:
            change, delta = "same", 0
        entries.append(
            {
                "rank": rank,
                "change": change,
                "delta": delta,
                "title": title,
                "artist": group,
                "group": group,
            }
        )
    unique: dict[tuple[str, str], dict] = {}
    for entry in entries:
        unique[(entry["group"], entry["title"])] = entry
    return sorted(unique.values(), key=lambda item: item["rank"])


def parse_bugs(html: str) -> list[dict]:
    entries: list[dict] = []
    pattern = re.compile(
        r'title="([^"]+)".{0,400}?<div class="ranking">\s*<strong>(\d+)</strong>\s*<p class="change(?: (up|down|none))?">(?:.*?<em>(\d+)</em>)?',
        re.S,
    )
    for match in pattern.finditer(html):
        title = match.group(1).strip()
        window = html[match.end() : match.end() + 1600]
        artist_match = re.search(r'artist_disp_nm="([^"]+)"', window) or re.search(r">([^<]*(?:IVE|아이브|KiiiKiii|키키)[^<]*)<", window)
        artist = artist_match.group(1) if artist_match else window
        group = group_for(artist)
        if not group or not valid_title(title):
            continue
        rank = int(match.group(2))
        direction = match.group(3) or ""
        delta = int(match.group(4) or 0)
        change = "up" if direction == "up" else "down" if direction == "down" else "same"
        entries.append({"rank": rank, "change": change, "delta": delta, "title": title, "artist": group, "group": group})
    unique: dict[tuple[str, str], dict] = {}
    for entry in entries:
        unique[(entry["group"], entry["title"])] = entry
    return sorted(unique.values(), key=lambda item: item["rank"])


def parse_youtube_music(html: str) -> list[dict]:
    text = re.sub(r"<[^>]+>", "\n", html)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    entries: list[dict] = []
    for index, line in enumerate(lines):
        if not line.isdigit():
            continue
        rank = int(line)
        if rank < 1 or rank > 100:
            continue
        window = lines[index + 1 : index + 5]
        title = next((item for item in window if valid_title(item) and item not in {"변동 없음", "상승", "하락", "NEW"} and "아이브" not in item and "키키" not in item), "")
        group = next((name for name, aliases in ARTISTS if any(alias in " ".join(window) for alias in aliases)), None)
        if not group or not title:
            continue
        mark = window[0] if window else ""
        change = "same"
        delta = 0
        if "상승" in mark or mark.startswith("▲"):
            change = "up"
            digits = re.search(r"(\d+)", mark)
            delta = int(digits.group(1)) if digits else 0
        elif "하락" in mark or mark.startswith("▼"):
            change = "down"
            digits = re.search(r"(\d+)", mark)
            delta = int(digits.group(1)) if digits else 0
        elif "NEW" in mark.upper() or "신규" in mark:
            change = "new"
        entries.append({"rank": rank, "change": change, "delta": delta, "title": title, "artist": group, "group": group})
    unique: dict[tuple[str, str], dict] = {}
    for entry in entries:
        unique[(entry["group"], entry["title"])] = entry
    return sorted(unique.values(), key=lambda item: item["rank"])


def parse_ranker(html: str) -> list[dict]:
    structured = parse_next_data(html)
    if structured:
        return structured
    text = re.sub(r"<[^>]+>", "\n", html)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    entries: list[dict] = []
    for index, line in enumerate(lines):
        match = re.match(r"^(\d+)\s*([▲▼]|NEW|–|-)?\s*(\d+)?$", line)
        if not match:
            continue
        rank = int(match.group(1))
        if rank < 1 or rank > 200:
            continue
        window = lines[index + 1 : index + 6]
        title = next((item for item in window if valid_title(item) and item not in {"▲", "▼", "NEW"} and not item.isdigit()), "")
        group = next((name for name, aliases in ARTISTS if any(alias in " ".join(window) for alias in aliases)), None)
        if not group or not title:
            continue
        mark = match.group(2) or "–"
        delta = int(match.group(3) or 0)
        change = "new" if mark == "NEW" else "up" if mark == "▲" else "down" if mark == "▼" else "same"
        entries.append(
            {
                "rank": rank,
                "change": change,
                "delta": delta,
                "title": title,
                "artist": group,
                "group": group,
            }
        )
    unique: dict[tuple[str, str], dict] = {}
    for entry in entries:
        unique[(entry["group"], entry["title"])] = entry
    return sorted(unique.values(), key=lambda item: item["rank"])


def previous_entry_map(chart: dict) -> dict[tuple[str, str], dict]:
    mapped: dict[tuple[str, str], dict] = {}
    for entry in chart.get("entries", []):
        title = str(entry.get("title") or "")
        group = str(entry.get("group") or "")
        if valid_title(title) and group:
            mapped[(group, title)] = entry
    return mapped


def with_history(entries: list[dict], previous_chart: dict) -> list[dict]:
    previous = previous_entry_map(previous_chart)
    enriched = []
    for entry in entries:
        prior = previous.get((entry["group"], entry["title"]))
        if entry["change"] == "up":
            previous_rank = entry["rank"] + entry["delta"]
        elif entry["change"] == "down":
            previous_rank = max(1, entry["rank"] - entry["delta"])
        else:
            previous_rank = entry["rank"]
        history = [value for value in (prior or {}).get("history", []) if isinstance(value, int)]
        if history and history[-1] not in {previous_rank, entry["rank"]}:
            history = []
        if not history:
            history = [previous_rank]
        if history[-1] != entry["rank"]:
            history.append(entry["rank"])
        if len(history) < 2:
            history = [previous_rank, entry["rank"]]
        enriched.append({**entry, "previous_rank": previous_rank, "history": history[-HISTORY_LIMIT:]})
    return enriched


def main() -> None:
    previous = load_previous()
    previous_map = {chart["id"]: chart for chart in previous.get("charts", [])}
    charts = []
    ok = 0
    for chart_id, url in SOURCES.items():
        fallback = previous_map.get(chart_id, {"id": chart_id, "name": NAMES[chart_id], "source": OFFICIAL[chart_id], "entries": []})
        try:
            html = fetch(url)
            entries = parse_bugs(html) if chart_id == "bugs" else parse_youtube_music(html) if chart_id == "youtube" else parse_ranker(html)
            if not entries and fallback.get("entries"):
                cleaned = [entry for entry in fallback.get("entries", []) if valid_title(str(entry.get("title") or ""))]
                charts.append({**fallback, "source": OFFICIAL[chart_id], "entries": with_history(cleaned, fallback)})
                continue
            charts.append(
                {
                    "id": chart_id,
                    "name": NAMES[chart_id],
                    "source": OFFICIAL[chart_id],
                    "updated_at": now_iso(),
                    "entries": with_history(entries, fallback),
                }
            )
            ok += 1
        except Exception:
            cleaned = [entry for entry in fallback.get("entries", []) if valid_title(str(entry.get("title") or ""))]
            charts.append({**fallback, "source": OFFICIAL[chart_id], "entries": with_history(cleaned, fallback) if cleaned else []})
    payload = {
        "updated_at": now_iso() if ok else previous.get("updated_at", now_iso()),
        "fallback": ok == 0,
        "charts": charts or previous.get("charts", []),
    }
    DATA_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

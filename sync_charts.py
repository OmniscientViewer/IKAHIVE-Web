"""Refresh IVE / KiiiKiii chart rankings and keep the last good JSON on failure."""

from __future__ import annotations

import json
import html as html_lib
import unicodedata
from functools import lru_cache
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


def normalize(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", html_lib.unescape(value)).casefold().split())


def group_for(artist: str) -> str | None:
    # A group must be an entire credited artist, never a substring of LIVE or lyrics.
    matches = set()
    for token in re.split(r"\s*(?:,|&|/|;|\s+feat\.?\s+|\s+with\s+)\s*", normalize(artist)):
        token = re.sub(r"[()\s]", "", token)
        for name, aliases in ARTISTS:
            known = {normalize(a) for a in aliases}
            known.update(normalize(a+b) for a in aliases for b in aliases if a != b)
            if token in known:
                matches.add(name)
    return next(iter(matches)) if len(matches) == 1 else None


@lru_cache(maxsize=1)
def known_tracks() -> set[tuple[str, str]]:
    tracks = set()
    for filename in ("music-archive.json", "pc-music-additions.json", "mv-views.json"):
        path = ROOT / "data" / filename
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        albums = data if isinstance(data, list) else data.get("albums", [])
        for album in albums:
            group = album.get("group")
            for track in album.get("tracks", []):
                tracks.add((group, normalize(str(track.get("title") or ""))))
        if isinstance(data, dict):
            for track in data.get("tracks", []):
                tracks.add((track.get("group"), normalize(str(track.get("title") or ""))))
    return tracks


def verified_chart_entry(entry: dict) -> bool:
    title, group = str(entry.get("title") or ""), entry.get("group")
    return group in {"IVE", "KiiiKiii"} and valid_title(title) and (
        entry.get("artist_verified") is True or (group, normalize(title)) in known_tracks()
    )


def strip_tags(value: str) -> str:
    return html_lib.unescape(re.sub(r"<[^>]*>", "", value)).strip()


def chart_row(rank: int, title: str, artist: str, change: str, delta: int) -> dict | None:
    group = group_for(artist)
    if not group or not valid_title(title) or not 1 <= rank <= 200:
        return None
    return {"rank": rank, "change": change, "delta": delta, "title": title, "artist": group,
            "group": group, "artist_verified": True}


def unique_entries(entries: list[dict]) -> list[dict]:
    return sorted({(e["group"], e["title"]): e for e in entries}.values(), key=lambda e:e["rank"])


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
        group = group_for(artist)
        rank = row.get("rank")
        if row.get("isAlbum") or not group or not valid_title(title) or not isinstance(rank, int) or rank < 1 or rank > 200:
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
                "artist_verified": True,
            }
        )
    unique: dict[tuple[str, str], dict] = {}
    for entry in entries:
        unique[(entry["group"], entry["title"])] = entry
    return sorted(unique.values(), key=lambda item: item["rank"])


def parse_bugs(html: str) -> list[dict]:
    entries = []
    for row in re.findall(r"<tr\b[^>]*>.*?</tr>", html, re.S | re.I):
        rank = re.search(r'<div class="ranking">\s*<strong>(\d+)</strong>', row)
        title = re.search(r'<p\b[^>]*class="title"[^>]*>.*?<a\b[^>]*>(.*?)</a>', row, re.S)
        artist_block = re.search(r'<p\b[^>]*class="artist"[^>]*>(.*?)</p>', row, re.S)
        if not (rank and title and artist_block):
            continue
        artist = ", ".join(html_lib.unescape(a) for a in re.findall(r'artist_disp_nm="([^"]+)"', artist_block[1]))
        if not artist:
            artist = ", ".join(strip_tags(a) for a in re.findall(r'<a\b[^>]*>(.*?)</a>', artist_block[1], re.S))
        mark = re.search(r'<p class="change(?: (up|down|none))?">(.+?)</p>', row, re.S)
        direction = mark[1] if mark else None
        delta_match = re.search(r'<em>(\d+)</em>', mark[2]) if mark else None
        entry = chart_row(int(rank[1]), strip_tags(title[1]), artist,
                          direction if direction in {"up", "down"} else "same",
                          int(delta_match[1]) if delta_match else 0)
        if entry:
            entries.append(entry)
    return unique_entries(entries)


def parse_youtube_music(html: str) -> list[dict]:
    entries = []
    # ChartIn places rank, title and credited artist in the same li.rk-row.
    for row in re.findall(r'<li\b[^>]*class="rk-row"[^>]*>.*?</li>', html, re.S):
        rank = re.search(r'<span class="rk-n">(\d+)</span>', row)
        song = re.search(r'<span class="rk-tx">\s*<b>(.*?)</b>\s*<span>(.*?)</span>', row, re.S)
        mark = re.search(r'<span class="rk-d ([^"]+)">(.*?)</span>\s*</span>', row, re.S)
        if not (rank and song):
            continue
        direction = mark[1] if mark else ""
        delta_match = re.search(r"\d+", strip_tags(mark[2])) if mark else None
        change = direction if direction in {"up", "down", "new"} else "same"
        entry = chart_row(int(rank[1]), strip_tags(song[1]), strip_tags(song[2]), change,
                          int(delta_match[0]) if delta_match and change in {"up", "down"} else 0)
        if entry:
            entries.append(entry)
    return unique_entries(entries)


def parse_ranker(html: str) -> list[dict]:
    # Use structured entries; if unavailable, only parse within one actual chart li.
    structured = parse_next_data(html)
    if structured:
        return structured
    entries = []
    for row in re.findall(r'<li\b[^>]*class="charts_row__[^"]*"[^>]*>.*?</li>', html, re.S):
        rank = re.search(r'<span class="charts_rk__[^"]+">(\d+)</span>', row)
        title = re.search(r'<p class="charts_t__[^"]+">.*?<a\b[^>]*>(.*?)</a>', row, re.S)
        artist = re.search(r'<p class="charts_ar__[^"]+">(.*?)</p>', row, re.S)
        if not (rank and title and artist):
            continue
        mark = re.search(r'<span class="charts_mv__[^"]+">(.*?)</span>', row, re.S)
        motion = strip_tags(mark[1]) if mark else ""
        delta = re.search(r"\d+", motion)
        change = "up" if "▲" in motion else "down" if "▼" in motion else "new" if "NEW" in motion else "same"
        entry = chart_row(int(rank[1]), strip_tags(title[1]), strip_tags(artist[1]), change,
                          int(delta[0]) if delta and change in {"up", "down"} else 0)
        if entry:
            entries.append(entry)
    return unique_entries(entries)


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
                cleaned = [entry for entry in fallback.get("entries", []) if verified_chart_entry(entry)]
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
            cleaned = [entry for entry in fallback.get("entries", []) if verified_chart_entry(entry)]
            charts.append({**fallback, "source": OFFICIAL[chart_id], "entries": with_history(cleaned, fallback) if cleaned else []})
    payload = {
        "updated_at": now_iso() if ok else previous.get("updated_at", now_iso()),
        "fallback": ok == 0,
        "charts": charts or previous.get("charts", []),
    }
    DATA_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

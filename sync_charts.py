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
    "youtube": "https://www.kpopranker.com/charts/youtube/",
    "bugs": "https://music.bugs.co.kr/chart",
}
OFFICIAL = {
    "melon": "https://www.melon.com/chart/index.htm",
    "youtube": "https://charts.youtube.com/charts/TopSongs/kr",
    "flo": "https://www.music-flo.com/browse",
    "bugs": "https://music.bugs.co.kr/chart",
    "spotify": "https://charts.spotify.com/charts/view/regional-kr-daily/latest",
}
ARTISTS = (
    ("IVE", ("IVE", "아이브")),
    ("KiiiKiii", ("KiiiKiii", "키키")),
)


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


def parse_ranker(html: str) -> list[dict]:
    text = re.sub(r"<[^>]+>", "\n", html)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    entries: list[dict] = []
    for index, line in enumerate(lines):
        match = re.match(r"^(\d+)\s*([▲▼]|NEW|–|-)?\s*(\d+)?$", line)
        if not match:
            continue
        window = " ".join(lines[index : index + 6])
        group = next((name for name, aliases in ARTISTS if any(alias in window for alias in aliases)), None)
        if not group:
            continue
        title = lines[index + 1] if index + 1 < len(lines) else ""
        if not title or title.isdigit():
            continue
        mark = match.group(2) or "–"
        delta = int(match.group(3) or 0)
        change = "new" if mark == "NEW" else "up" if mark == "▲" else "down" if mark == "▼" else "same"
        entries.append(
            {
                "rank": int(match.group(1)),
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
    for match in re.finditer(r"(\d+)\s*</[^>]+>.*?title=\"([^\"]+)\".{0,200}?(IVE|아이브|KiiiKiii|키키)", html, re.S):
        artist = match.group(3)
        group = "IVE" if artist in {"IVE", "아이브"} else "KiiiKiii"
        entries.append(
            {
                "rank": int(match.group(1)),
                "change": "same",
                "delta": 0,
                "title": match.group(2),
                "artist": group,
                "group": group,
            }
        )
    return entries


def main() -> None:
    previous = load_previous()
    previous_map = {chart["id"]: chart for chart in previous.get("charts", [])}
    charts = []
    ok = 0
    for chart_id, url in SOURCES.items():
        fallback = previous_map.get(chart_id, {"id": chart_id, "name": chart_id, "source": OFFICIAL[chart_id], "entries": []})
        try:
            html = fetch(url)
            entries = parse_bugs(html) if chart_id == "bugs" else parse_ranker(html)
            if not entries and fallback.get("entries"):
                charts.append({**fallback, "source": OFFICIAL[chart_id]})
                continue
            charts.append(
                {
                    "id": chart_id,
                    "name": {"melon": "Melon", "youtube": "YouTube Music", "flo": "FLO", "bugs": "Bugs", "spotify": "Spotify"}[chart_id],
                    "source": OFFICIAL[chart_id],
                    "updated_at": now_iso(),
                    "entries": entries,
                }
            )
            ok += 1
        except Exception:
            charts.append({**fallback, "source": OFFICIAL[chart_id]})
    payload = {
        "updated_at": now_iso() if ok else previous.get("updated_at", now_iso()),
        "fallback": ok == 0,
        "charts": charts or previous.get("charts", []),
    }
    DATA_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

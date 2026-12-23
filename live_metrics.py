"""Collect independent observations, retaining gaps when a provider fails."""
import json
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from youtube_kr import korean_player_request
import sync_charts as charts
import sync_mv_views as mv


def chart(key):
    html = charts.fetch(charts.SOURCES[key])
    parse = {"bugs": charts.parse_bugs, "youtube": charts.parse_youtube_music}.get(key, charts.parse_ranker)
    return [(key, row["group"], row["title"], row["rank"], row.get("artist_verified") is True) for row in parse(html)
            if 0 < row["rank"] <= 200 and len(row["title"]) <= 150]


def count(video):
    try:
        with urllib.request.urlopen(korean_player_request(video), timeout=5) as response:
            detail = json.load(response).get("videoDetails", {})
        if detail.get("videoId") == video and str(detail.get("viewCount")).isdigit():
            return int(detail["viewCount"])
    except (ValueError, OSError):
        pass
    return page_count(video)


def page_count(video):
    request = urllib.request.Request("https://www.youtube.com/watch?v=" + video,
                                     headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=5) as response:
        html = response.read(4000000).decode("utf-8", "ignore")
    match = re.search(r'"videoDetails"\s*:\s*(\{)', html)
    if match:
        details, _ = json.JSONDecoder().raw_decode(html[match.start(1):])
        if details.get("videoId") == video and str(details.get("viewCount")).isdigit():
            return int(details["viewCount"])


def merge(previous, rows, now):
    series = {item["id"]: item for item in previous}
    for source, group, title, value, *proof in rows:
        key = source + ":" + group + ":" + title
        item = series.setdefault(key, dict(id=key, source=source, group=group, title=title, points=[]))
        if proof and proof[0] is True:
            item["artist_verified"] = True
        points = item["points"]
        if points and points[-1][0] // 60000 == now // 60000:
            points.pop()
        points.append([now, value])
    for item in series.values():
        item["points"] = [p for p in item["points"] if now - 86400000 <= p[0] <= now][-1440:]
    return [item for item in series.values() if item["points"]]


def read(job, fallback):
    try:
        return job.result()
    except Exception as exc:
        print("Provider unavailable", type(exc).__name__)
        return fallback


def main():
    path = Path("pulse.json")
    old = json.loads(path.read_text()) if path.exists() else []
    old = [row for row in old if row.get("source") == "mv" or charts.verified_chart_entry(row)]
    ids = [track["video_id"] for track in mv.TRACKS]
    with ThreadPoolExecutor(max_workers=6) as pool:
        boards = [pool.submit(chart, key) for key in charts.SOURCES]
        counts = read(pool.submit(mv.fetch_data_api, ids), {})
        missing = {key: pool.submit(count, key) for key in ids if key not in counts}
        rows = [row for job in boards for row in read(job, [])]
        counts.update({key: read(job, None) for key, job in missing.items()})
    if any(v is None for v in counts.values()):
        print("::warning::Some MVs unavailable. Retaining last observations.")
    for key in charts.SOURCES:
        if not any(row[0]==key for row in rows):
            print(f"::warning::No verified entries for {key}")
    rows.extend(("mv", t["group"], t["title"], counts[t["video_id"]])
                for t in mv.TRACKS if counts.get(t["video_id"]) is not None)
    print("Observed", len(rows), "series", sorted({row[0] for row in rows}))
    if not rows:
        raise SystemExit("No observations")
    data = merge(old, rows, int(time.time() * 1000))
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()

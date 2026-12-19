"""Replace stored video titles with the exact Korean YouTube display title."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from unified import rebuild_catalog
from youtube_kr import fetch_korean_title

ROOT = Path(__file__).resolve().parent
SOURCE_FILES = ("contents.json", "videos.json", "youtube_lives.json")


def load_records(path: Path) -> list[dict]:
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    files = {name: load_records(ROOT / name) for name in SOURCE_FILES}
    video_ids = sorted(
        {
            str(record.get("video_id") or "")
            for records in files.values()
            for record in records
            if record.get("video_id")
        }
    )
    titles: dict[str, str] = {}
    failed: list[str] = []
    print(f"fetching korean titles for {len(video_ids)} videos")
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(fetch_korean_title, video_id): video_id for video_id in video_ids}
        done = 0
        for future in as_completed(futures):
            video_id = futures[future]
            title = future.result()
            done += 1
            if title:
                titles[video_id] = title
            else:
                failed.append(video_id)
            if done % 200 == 0 or done == len(video_ids):
                print(f"fetched {done}/{len(video_ids)} ok {len(titles)} failed {len(failed)}")

    changed = 0
    unchanged = 0
    missing = 0
    samples: list[str] = []
    for name, records in files.items():
        for record in records:
            video_id = str(record.get("video_id") or "")
            title = titles.get(video_id)
            if not title:
                missing += 1
                continue
            current = record.get("title")
            if current == title:
                unchanged += 1
                continue
            if len(samples) < 12:
                samples.append(f"{name} {video_id}\n  old: {current}\n  new: {title}")
            record["title"] = title
            changed += 1
        save_records(ROOT / name, records)

    rebuild_catalog()
    print(f"updated {changed}, unchanged {unchanged}, missing {missing}, failed fetch {len(failed)}")
    for sample in samples:
        print(sample)


if __name__ == "__main__":
    main()

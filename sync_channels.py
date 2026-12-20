"""Fill missing YouTube channel names from Korean YouTube."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from unified import rebuild_catalog
from youtube_kr import fetch_korean_channel

ROOT = Path(__file__).resolve().parent
SOURCE_FILES = ("contents.json", "videos.json", "youtube_lives.json")


def load_records(path: Path) -> list[dict]:
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else []


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def stored_channel(record: dict) -> str | None:
    for key in ("channel", "channelTitle", "channel_title"):
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def main() -> None:
    files = {name: load_records(ROOT / name) for name in SOURCE_FILES}
    missing_ids = sorted(
        {
            str(record.get("video_id") or "")
            for records in files.values()
            for record in records
            if record.get("video_id") and not stored_channel(record)
        }
    )
    print(f"missing channel ids {len(missing_ids)}")
    channels: dict[str, str] = {}
    failed: list[str] = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(fetch_korean_channel, video_id): video_id for video_id in missing_ids}
        done = 0
        for future in as_completed(futures):
            video_id = futures[future]
            channel = future.result()
            done += 1
            if channel:
                channels[video_id] = channel
            else:
                failed.append(video_id)
            if done % 200 == 0 or done == len(missing_ids):
                print(f"fetched {done}/{len(missing_ids)} ok {len(channels)} failed {len(failed)}")

    filled = 0
    still_missing = 0
    for name, records in files.items():
        for record in records:
            if stored_channel(record):
                if not record.get("channel"):
                    record["channel"] = stored_channel(record)
                continue
            channel = channels.get(str(record.get("video_id") or ""))
            if channel:
                record["channel"] = channel
                filled += 1
            else:
                still_missing += 1
        save_records(ROOT / name, records)

    rebuild_catalog()
    print(f"filled {filled}, still missing {still_missing}, failed fetch {len(failed)}")
    if failed:
        print("unresolved", " ".join(failed[:40]))


if __name__ == "__main__":
    main()

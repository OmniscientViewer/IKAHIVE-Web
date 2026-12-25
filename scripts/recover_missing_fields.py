"""Fill a missing date or description without touching anything else.

The archive has rows whose duration is verified but whose date or description
never landed: the watch page was blocked on the runner, or the details call came
back without ``publishedAt``. This script fills only the empty fields of the ids
it is given.

The Data API is preferred (``videos.list``, 1 unit per 50 ids). When no key is
available the same fields come from yt-dlp, which costs no units and is the
local fallback the project already uses for repairs.

    python3 scripts/recover_missing_fields.py --scan
    python3 scripts/recover_missing_fields.py --apply --limit 50
    YOUTUBE_API_KEY=... python3 scripts/recover_missing_fields.py --apply --api
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from date_contract import iso_instant, kst_date  # noqa: E402
from description_hashtags import original_hashtags  # noqa: E402

CONTENTS_PATH = ROOT / "contents.json"
PRINT = "%(id)s\t%(timestamp)s\t%(upload_date)s\t%(description)j\t%(channel)s"


def load() -> list[dict]:
    return json.loads(CONTENTS_PATH.read_text(encoding="utf-8"))


def needs(record: dict) -> bool:
    return not record.get("date") or not (record.get("description") or "").strip()


def scan(records: list[dict]) -> dict:
    no_date = [r for r in records if not r.get("date")]
    no_desc = [r for r in records if not (r.get("description") or "").strip()]
    return {
        "rows": len(records),
        "missing_date": len(no_date),
        "missing_description": len(no_desc),
        "both": len([r for r in records if needs(r)]),
        "ids": [r["video_id"] for r in records if needs(r)],
    }


def ytdlp_fields(video_id: str) -> dict | None:
    command = ["yt-dlp", "--skip-download", "--no-warnings", "--print", PRINT,
               f"https://www.youtube.com/watch?v={video_id}"]
    try:
        out = subprocess.run(command, capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if out.returncode != 0 or not out.stdout.strip():
        return None
    parts = out.stdout.strip().split("\t")
    if len(parts) < 4:
        return None
    timestamp, upload_date, description, channel = parts[1], parts[2], parts[3], "\t".join(parts[4:])
    instant = None
    if timestamp and timestamp not in {"NA", "None"}:
        instant = iso_instant(float(timestamp)) if timestamp.replace(".", "").isdigit() else None
    if not instant and upload_date and upload_date != "NA":
        instant = iso_instant(upload_date)
    try:
        text = json.loads(description) if description.startswith('"') else description
    except json.JSONDecodeError:
        text = description
    return {"published_at": instant, "description": text if isinstance(text, str) else "",
            "channel": channel if channel not in {"NA", "None"} else ""}


def api_fields(video_ids: list[str]) -> dict[str, dict]:
    import youtube_api

    key = youtube_api.api_key()
    if not key:
        return {}
    client = youtube_api.Client(key, budget=max(1, len(video_ids) // 50 + 1))
    return client.video_details(video_ids)


def apply_fields(records: list[dict], fields: dict[str, dict], limit: int) -> dict:
    filled_date = filled_desc = 0
    touched: list[str] = []
    for record in records:
        if limit and len(touched) >= limit:
            break
        if not needs(record):
            continue
        patch = fields.get(record["video_id"])
        if not patch:
            continue
        changed = False
        if not record.get("published_at") and patch.get("published_at"):
            record["published_at"] = iso_instant(patch["published_at"]) or patch["published_at"]
        if not record.get("date") and patch.get("published_at"):
            record["date"] = kst_date(patch["published_at"])
            record["published_at"] = iso_instant(patch["published_at"]) or patch["published_at"]
            filled_date += 1
            changed = True
        if not (record.get("description") or "").strip() and patch.get("description"):
            record["description"] = patch["description"]
            record["description_hashtags"] = original_hashtags(record.get("title"), patch["description"])
            filled_desc += 1
            changed = True
        if changed:
            touched.append(record["video_id"])
    return {"filled_date": filled_date, "filled_description": filled_desc, "ids": touched}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scan", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--api", action="store_true", help="use videos.list instead of yt-dlp")
    parser.add_argument("--limit", type=int, default=0, help="stop after N repaired rows")
    args = parser.parse_args(argv)

    records = load()
    report = scan(records)
    if args.scan or not args.apply:
        print(json.dumps({key: value for key, value in report.items() if key != "ids"}, ensure_ascii=False))
        return 0

    ids = report["ids"]
    if args.limit:
        ids = ids[: args.limit]
    fields: dict[str, dict] = {}
    if args.api:
        details = api_fields(ids)
        for video_id, item in details.items():
            snippet = item.get("snippet") or {}
            fields[video_id] = {
                "published_at": snippet.get("publishedAt"),
                "description": snippet.get("description") or "",
                "channel": snippet.get("channelTitle") or "",
            }
    else:
        for index, video_id in enumerate(ids, 1):
            found = ytdlp_fields(video_id)
            if found:
                fields[video_id] = found
            if index % 25 == 0:
                print(f"fetched {index}/{len(ids)}", file=sys.stderr)
    result = apply_fields(records, fields, args.limit)
    CONTENTS_PATH.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # "not_returned" is the private/deleted set: the API answered for every other
    # id, so a still-empty description there means the video really has none.
    print(json.dumps({
        "requested": len(ids),
        "fetched": len(fields),
        "not_returned": len(ids) - len(fields),
        "empty_description": len([1 for patch in fields.values() if not (patch.get("description") or "").strip()]),
        **result,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

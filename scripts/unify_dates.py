"""Give every row one date rule: ``date`` is the Asia/Seoul day of ``published_at``.

Before this the archive held both conventions: the collectors took the UTC day
while ``repair_dates.py`` took the KST day, so an upload between 00:00 and 08:59
KST sat on the previous day. This script rewrites ``date`` from the stored
instant and leaves the instant itself untouched, which is what keeps the real
upload time.

    python3 scripts/unify_dates.py --report
    python3 scripts/unify_dates.py --apply
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from date_contract import iso_instant, kst_date  # noqa: E402

PATHS = [ROOT / "contents.json", ROOT / "videos.json", ROOT / "youtube_lives.json"]


def plan(records: list[dict]) -> dict:
    changed: list[tuple[str, str, str]] = []
    stamped = 0
    for record in records:
        instant = record.get("published_at") or record.get("date")
        if not instant:
            continue
        wanted = kst_date(instant)
        if not wanted:
            continue
        if not record.get("published_at"):
            record["published_at"] = iso_instant(instant) or instant
            stamped += 1
        if record.get("date") != wanted:
            changed.append((record.get("video_id") or "", record.get("date") or "", wanted))
            record["date"] = wanted
    return {"changed": changed, "stamped": stamped}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args(argv)

    total_changed = 0
    total_stamped = 0
    samples: list[list[str]] = []
    for path in PATHS:
        if not path.exists():
            continue
        records = json.loads(path.read_text(encoding="utf-8"))
        result = plan(records)
        total_changed += len(result["changed"])
        total_stamped += result["stamped"]
        samples.extend([list(row) for row in result["changed"][:5]])
        if args.apply and (result["changed"] or result["stamped"]):
            path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"changed": total_changed, "stamped": total_stamped,
                      "samples": samples[:10], "applied": bool(args.apply)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

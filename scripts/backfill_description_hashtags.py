"""Write ``description_hashtags`` once, in the archive, for every client.

The web used to derive hashtags while rendering and the Android client expected
a stored field, so the two disagreed. The archive is now the single source: the
field is computed with the same rules as ``app/description.ts``.

    python3 scripts/backfill_description_hashtags.py --report
    python3 scripts/backfill_description_hashtags.py --apply
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from description_hashtags import original_hashtags  # noqa: E402

PATHS = [
    ROOT / "contents.json",
    ROOT / "videos.json",
    ROOT / "youtube_lives.json",
    ROOT / "notices.json",
]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args(argv)

    report: dict[str, dict] = {}
    for path in PATHS:
        if not path.exists():
            continue
        records = json.loads(path.read_text(encoding="utf-8"))
        written = 0
        with_tags = 0
        for record in records:
            body = record.get("description") or record.get("text") or record.get("content") or ""
            tags = original_hashtags(record.get("title"), body)
            if record.get("description_hashtags") != tags:
                record["description_hashtags"] = tags
                written += 1
            if tags:
                with_tags += 1
        report[path.name] = {"rows": len(records), "written": written, "rows_with_tags": with_tags}
        if args.apply and written:
            path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({**report, "applied": bool(args.apply)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

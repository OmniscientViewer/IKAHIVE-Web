"""Re-apply reviewed group/member classifications after catalog regeneration.

Collector patches can contain classifications captured before a review.  The
publisher applies those patches, then runs this script so the reviewed fields
win for the protected video ids.  Only ``group``/``member``/``members`` are
touched; dates, titles, descriptions and source_kind stay as collected.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(os.environ.get("ARCHIVE_ROOT") or Path(__file__).resolve().parents[1]).resolve()
OVERRIDES = ROOT / "data" / "classification-overrides.json"


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write(path: Path, payload) -> None:
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, path)


def apply_file(path: Path, key: str, with_members: bool, overrides: dict) -> int:
    rows = load(path, [])
    if not isinstance(rows, list):
        return 0
    changed = 0
    for row in rows:
        override = overrides.get(row.get(key))
        if not override:
            continue
        if row.get("group") != override["group"]:
            row["group"] = override["group"]
            changed += 1
        if row.get("member") != override["member"]:
            row["member"] = override["member"]
            changed += 1
        if with_members and row.get("members") != override["members"]:
            row["members"] = override["members"]
            changed += 1
    write(path, rows)
    return changed


def main() -> int:
    payload = load(OVERRIDES, {})
    overrides = payload.get("rows") if isinstance(payload, dict) else {}
    if not isinstance(overrides, dict):
        raise SystemExit("data/classification-overrides.json has no rows object")

    contents_changed = apply_file(ROOT / "contents.json", "video_id", False, overrides)
    catalog_changed = apply_file(ROOT / "catalog.json", "id", True, overrides)
    present = {row.get("video_id") for row in load(ROOT / "contents.json", []) if isinstance(row, dict)}
    missing = sorted(set(overrides) - present)
    print(json.dumps({"contents_changes": contents_changed,
                      "catalog_changes": catalog_changed,
                      "protected": len(overrides),
                      "missing": missing}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Print one rotating slice of the uploads roster for the 30-day audit.

The hourly recheck already reads page one of every channel. This helper splits
the same roster into ``--of`` disjoint slices and prints one of them, so a daily
job can read each channel several pages deep (the last 30 days for a normal
publisher) without spending the whole daily quota in one run. Every slice is
disjoint and the slices together are the complete roster, so the rotation
covers every channel within ``--of`` days.

    python scripts/audit_rotation_slice.py --of 6            # today's slice
    python scripts/audit_rotation_slice.py --of 6 --index 0  # a fixed slice
    python scripts/audit_rotation_slice.py --of 6 --json
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import api_collect  # noqa: E402


def roster() -> list[str]:
    return list(dict.fromkeys(h for h in api_collect.UPLOAD_HANDLES if h))


def slice_for(index: int, parts: int) -> list[str]:
    if parts < 1:
        raise ValueError("parts must be at least 1")
    handles = roster()
    index %= parts
    return handles[index::parts]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--of", type=int, default=6, help="number of daily slices")
    parser.add_argument("--index", type=int, help="slice index (default: day of year)")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    index = args.index if args.index is not None else date.today().timetuple().tm_yday
    chosen = slice_for(index, args.of)
    if args.json:
        print(json.dumps({"index": index % args.of, "of": args.of,
                          "count": len(chosen), "handles": chosen}, ensure_ascii=False))
    else:
        print(",".join(chosen))
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Fail the build if a published row cannot prove it belongs to IVE, KiiiKiii or IZ*ONE."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import quarantine  # noqa: E402
import relevance  # noqa: E402

FILES = ("contents.json", "videos.json", "youtube_lives.json")


def rows() -> list[tuple[str, dict]]:
    out: list[tuple[str, dict]] = []
    for name in FILES:
        path = ROOT / name
        if not path.exists():
            continue
        for row in json.loads(path.read_text(encoding="utf-8")):
            out.append((name, row))
    return out


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="hold failing rows and rewrite the files")
    args = parser.parse_args(argv)

    every = [row for _, row in rows()]
    series = relevance.series_evidence(every)
    review_path = ROOT / "data" / "relevance-review.json"
    reviewed = json.loads(review_path.read_text(encoding="utf-8")).get("items", {}) if review_path.exists() else {}

    failures: list[tuple[str, dict, relevance.Verdict]] = []
    for name, row in rows():
        verdict = relevance.check(row, series)
        decision = (reviewed.get(row.get("video_id")) or {}).get("decision")
        if decision == "keep":
            continue
        if decision == "hold" or not verdict.relevant:
            failures.append((name, row, verdict))

    print(json.dumps({"checked": len(rows()), "failures": len(failures)}, ensure_ascii=False))
    for name, row, verdict in failures[:40]:
        print(f"  {name} {row.get('video_id')} {row.get('channel')} :: {verdict.reason}", file=sys.stderr)
    if not failures or not args.apply:
        return 1 if failures else 0

    held = {row["video_id"] for _, row, _ in failures}
    quarantine.hold([
        {"video_id": row["video_id"], "reason": verdict.reason, "channel_id": row.get("channel_id", ""),
         "channel": row.get("channel", ""), "source": name, "title": row.get("title", ""), "row": row}
        for name, row, verdict in failures
    ])
    for name in FILES:
        path = ROOT / name
        if not path.exists():
            continue
        kept = [row for row in json.loads(path.read_text(encoding="utf-8")) if row.get("video_id") not in held]
        path.write_text(json.dumps(kept, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"held": len(held)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Find the channels nobody has registered yet.

The archive is built from a registry of publisher ids, so a source that nobody
reviewed cannot enter it no matter how good its upload is. This survey is the
net above that gate: it searches YouTube for the situations the official
channels never cover (ads, magazines, music platforms, foreign media, studios,
events, collaborations) and reports every *channel* the results point at,
grouped by whether the registry already knows it.

A hit proves nothing about the group. The search only proposes video ids and
channel ids; ``identity.verify`` decides relevance, and a channel still has to
be reviewed into ``data/external-channels.json`` before anything it publishes
can be collected. That is why the report separates ``unregistered`` from
``registered`` instead of collecting as it goes.

    python3 scripts/survey_external_channels.py                # write data/external-survey.json
    python3 scripts/survey_external_channels.py --only ad magazine
    python3 scripts/survey_external_channels.py --limit 10 --quiet
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import channel_registry  # noqa: E402
import collect_external  # noqa: E402
import identity  # noqa: E402

QUERIES_PATH = ROOT / "data" / "external-survey-queries.json"
REPORT_PATH = ROOT / "data" / "external-survey.json"
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
LIVES_PATH = ROOT / "youtube_lives.json"

# One row per new candidate keeps the report readable; the full count stays.
SAMPLE_VIDEOS = 5


def load_queries(path: Path = QUERIES_PATH) -> dict[str, list[str]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    families = payload.get("families") or {}
    return {name: [str(query) for query in queries if str(query).strip()] for name, queries in families.items()}


def search(query: str, limit: int) -> list[dict]:
    yt_dlp = collect_external.yt_dlp_module()
    options = collect_external.ydl_options(limit)
    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(f"ytsearch{limit}:{query}", download=False)
    return collect_external.flatten_entries(info)


def relevant(entry: dict) -> bool:
    """Is the upload about IVE or KiiiKiii? Group spelling only, never a channel name."""
    return identity.verify(entry["title"], "", "").ok


def summarize(entries: list[dict], known_ids: set[str], known_channels: dict[str, str]) -> dict:
    """Group relevant hits by publisher and say what the registry thinks of it."""
    channels: dict[str, dict] = {}
    for entry in entries:
        if not relevant(entry):
            continue
        channel_id = entry["channel_id"]
        row = channels.setdefault(
            channel_id,
            {
                "channel_id": channel_id,
                "channel": entry["channel"],
                "kind": channel_registry.classify(channel_id),
                "registered_label": channel_registry.label_of(channel_id, "") or None,
                "in_archive": channel_id in known_channels,
                "seen": 0,
                "new_videos": [],
            },
        )
        row["seen"] += 1
        if entry["video_id"] not in known_ids and len(row["new_videos"]) < SAMPLE_VIDEOS:
            row["new_videos"].append({"video_id": entry["video_id"], "title": entry["title"][:160]})
    ordered = sorted(channels.values(), key=lambda row: (-row["seen"], row["channel"]))
    unregistered = [row for row in ordered if row["kind"] == channel_registry.QUARANTINE]
    return {
        "channels": ordered,
        "counts": {
            "channels": len(ordered),
            "unregistered": len(unregistered),
            "registered": len(ordered) - len(unregistered),
            "with_new_videos": sum(1 for row in ordered if row["new_videos"]),
        },
        "unregistered": unregistered,
    }


def archive_channels() -> tuple[set[str], dict[str, str]]:
    ids: set[str] = set()
    channels: dict[str, str] = {}
    for path in (CONTENTS_PATH, VIDEOS_PATH, LIVES_PATH):
        if not path.exists():
            continue
        for record in json.loads(path.read_text(encoding="utf-8")):
            ids.add(str(record.get("video_id") or ""))
            channel_id = str(record.get("channel_id") or "").strip()
            if channel_id:
                channels[channel_id] = str(record.get("channel") or "")
    ids.discard("")
    return ids, channels


def survey(families: dict[str, list[str]], limit: int, quiet: bool = False) -> dict:
    known_ids, known_channels = archive_channels()
    entries: list[dict] = []
    per_family: dict[str, int] = {}
    for family, queries in families.items():
        found = 0
        for query in queries:
            try:
                hits = search(query, limit)
            except Exception as error:  # a throttled search must not stop the rest
                print(f"::warning::search failed {query}: {error}", file=sys.stderr)
                continue
            entries.extend(hits)
            found += len(hits)
            if not quiet:
                print(f"{family}: {query} -> {len(hits)}")
        per_family[family] = found
    summary = summarize(entries, known_ids, known_channels)
    return {
        "schema": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "queries": {family: len(queries) for family, queries in families.items()},
        "results": per_family,
        "entries": len(entries),
        **summary,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="*", default=[], help="limit to these query families")
    parser.add_argument("--limit", type=int, default=20, help="search results per query")
    parser.add_argument("--out", default=str(REPORT_PATH))
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--no-write", action="store_true")
    args = parser.parse_args(argv)

    families = load_queries()
    if args.only:
        unknown = [name for name in args.only if name not in families]
        if unknown:
            print(f"unknown family: {', '.join(unknown)}", file=sys.stderr)
            return 2
        families = {name: families[name] for name in args.only}

    report = survey(families, args.limit, args.quiet)
    if not args.no_write:
        Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    counts = report["counts"]
    print(
        f"entries {report['entries']} channels {counts['channels']} "
        f"unregistered {counts['unregistered']} with_new_videos {counts['with_new_videos']}"
    )
    for row in report["unregistered"][:25]:
        sample = row["new_videos"][0]["title"] if row["new_videos"] else ""
        print(f"  ? {row['channel_id']} {row['channel']} seen={row['seen']} :: {sample}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""The keyword dictionary the discovery net searches.

Two pools, one file:

* the **core** pool lives in ``collector_queries`` (group, member, broadcast,
  event) and keeps its short intervals because those are the uploads that go
  missing;
* the **extended** pool is built here — multilingual spellings, album and song
  titles, brand campaigns, unit pairs, pre-debut material — and rotates slowly.
  A song title does not need a 36-hour revisit; it needs to be asked once in a
  while so a niche upload eventually surfaces.

The extended pool is regenerated from the archive itself, so a new album, a new
song or a new award show enters the net without anyone editing a list::

    python3 keyword_dictionary.py --apply     # rewrite data/keyword-dictionary.json
    python3 keyword_dictionary.py --check     # exit 1 when the file is stale
    python3 keyword_dictionary.py --status    # counts per family
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DICTIONARY_PATH = ROOT / "data" / "keyword-dictionary.json"
MUSIC_PATH = ROOT / "data" / "music-archive.json"
CONTENTS_PATH = ROOT / "contents.json"

# Long enough to be useful, short enough to stay inside search.list's handling
# of a query, and never a string that would match the whole of YouTube.
MIN_QUERY = 3
MAX_QUERY = 80

# A slow net is still a net: the pool is capped so one cycle stays inside a
# season, and the families are capped individually so songs cannot crowd out
# award shows.
EXTENDED_CAP = 160
FAMILY_CAP = {
    "event": 30,
    "album": 24,
    "song": 40,
    "ad": 12,
    "combo": 10,
    "predebut": 6,
    "multilingual": 34,
    "press": 26,
}

GROUPS = ("IVE", "KiiiKiii")

# Spellings the group and its members actually appear under outside Korea. The
# Japanese forms are the ones the members are credited with in Japanese media;
# the rest are the group name plus the language a fan would type.
MULTILINGUAL_SEEDS = (
    ("IVE アイヴ", "multilingual"),
    ("IVE 日本", "multilingual"),
    ("IVE 日本語", "multilingual"),
    ("IVE 中国", "multilingual"),
    ("IVE 中文", "multilingual"),
    ("IVE 台湾", "multilingual"),
    ("IVE 香港", "multilingual"),
    ("IVE ไทย", "multilingual"),
    ("IVE Indonesia", "multilingual"),
    ("IVE Philippines", "multilingual"),
    ("IVE español", "multilingual"),
    ("IVE português", "multilingual"),
    ("KiiiKiii キキ", "multilingual"),
    ("KiiiKiii 日本", "multilingual"),
    ("KiiiKiii 中国", "multilingual"),
    ("KiiiKiii 台湾", "multilingual"),
    ("KiiiKiii ไทย", "multilingual"),
    ("KiiiKiii Indonesia", "multilingual"),
    ("KiiiKiii Philippines", "multilingual"),
    ("KiiiKiii español", "multilingual"),
    ("ユジン IVE", "multilingual"),
    ("ウォニョン IVE", "multilingual"),
    ("ガウル IVE", "multilingual"),
    ("イソ KiiiKiii", "multilingual"),
    ("スイ KiiiKiii", "multilingual"),
    # Member spellings the Japanese and Southeast Asian press actually print.
    # The Chinese and Thai forms stay at group level: a member's hanja or
    # transliteration is not reliable enough to search on.
    ("レイ IVE", "multilingual"),
    ("リズ IVE", "multilingual"),
    ("イソ IVE", "multilingual"),
    ("ジユ KiiiKiii", "multilingual"),
    ("イソル KiiiKiii", "multilingual"),
    ("ハウム KiiiKiii", "multilingual"),
    ("キヤ KiiiKiii", "multilingual"),
    ("IVE 采访", "multilingual"),
    ("IVE 專訪", "multilingual"),
    ("KiiiKiii 采访", "multilingual"),
    ("IVE สัมภาษณ์", "multilingual"),
    ("KiiiKiii สัมภาษณ์", "multilingual"),
    ("IVE wawancara", "multilingual"),
    ("IVE konser", "multilingual"),
    ("IVE entrevista", "multilingual"),
    ("KiiiKiii entrevista", "multilingual"),
)

# Where an interview, a pictorial or a platform session is published: the
# publisher's own channel, never the agency's. These are searched as a family of
# their own so a magazine query cannot crowd the award shows out of the pool.
PRESS_SEEDS = (
    ("IVE VOGUE", "press"),
    ("IVE ELLE", "press"),
    ("IVE Harper's BAZAAR", "press"),
    ("IVE W Korea", "press"),
    ("IVE Marie Claire", "press"),
    ("IVE Cosmopolitan", "press"),
    ("IVE DAZED", "press"),
    ("IVE GQ", "press"),
    ("IVE Allure", "press"),
    ("IVE Esquire", "press"),
    ("IVE Singles", "press"),
    ("KiiiKiii VOGUE", "press"),
    ("KiiiKiii ELLE", "press"),
    ("KiiiKiii Harper's BAZAAR", "press"),
    ("KiiiKiii 화보", "press"),
    ("IVE Billboard", "press"),
    ("IVE NME", "press"),
    ("IVE Rolling Stone", "press"),
    ("KiiiKiii Billboard", "press"),
    ("IVE Spotify", "press"),
    ("IVE Apple Music", "press"),
    ("IVE Melon", "press"),
    ("IVE Genie", "press"),
    ("IVE FLO", "press"),
    ("IVE LINE MUSIC", "press"),
    ("KiiiKiii Spotify", "press"),
)

# Unit and pair stages are published under both names and rarely carry the
# group in the title, so each pair is asked for on its own.
COMBINATION_SEEDS = (
    ("안유진 장원영", "combo"),
    ("유진 원영", "combo"),
    ("YUJIN WONYOUNG", "combo"),
    ("가을 레이", "combo"),
    ("GAEUL REI", "combo"),
    ("리즈 이서", "combo"),
    ("LIZ LEESEO", "combo"),
    ("지유 이솔", "combo"),
    ("JIYU LEESOL", "combo"),
    ("수이 하음 키야", "combo"),
)

AD_SEEDS = (
    ("IVE 광고", "ad"),
    ("IVE 화보", "ad"),
    ("IVE CF", "ad"),
    ("IVE 모델", "ad"),
    ("KiiiKiii 광고", "ad"),
    ("KiiiKiii 화보", "ad"),
    ("KiiiKiii CF", "ad"),
    ("KiiiKiii 모델", "ad"),
)

PREDEBUT_SEEDS = (
    ("아이브 데뷔 전", "predebut"),
    ("IVE predebut", "predebut"),
    ("KiiiKiii 데뷔 전", "predebut"),
    ("KiiiKiii predebut", "predebut"),
    ("PRODUCE 48 장원영", "predebut"),
    ("안유진 초등학교", "predebut"),
)

# Award shows and festivals recur under a fixed name, so a new one found in a
# title is a search worth keeping.
EVENT_PATTERN = re.compile(
    r"(가요대전|가요대축제|가요대제전|골든디스크|서울가요대상|멜론뮤직어워드|MAMA|MMA|AAA|TMA|KGMA|"
    r"인기가요|음악중심|엠카운트다운|뮤직뱅크|더쇼|쇼챔피언|워터밤|페스티벌|콘서트|팬미팅|팬콘)",
    re.IGNORECASE,
)

BRAND_PATTERN = re.compile(r"(광고|화보|캠페인|콜라보|컬래버|CF|화장품|향수|주얼리|가방|패션)", re.IGNORECASE)

NOISE = re.compile(r"(#\S+|https?://\S+|\[[^\]]{0,20}\]|\([^)]{0,20}\)|official|video|mv|teaser|shorts|직캠|풀캠|4k|8k)", re.IGNORECASE)


def clean(value) -> str:
    """A search string, or "" when the value is not one."""
    text = str(value or "").strip()
    text = NOISE.sub(" ", text)
    text = re.sub(r"\s+", " ", text).strip(" -·|/,.")
    if len(text) < MIN_QUERY or len(text) > MAX_QUERY:
        return ""
    if not re.search(r"[0-9A-Za-z가-힣ぁ-んァ-ヶ一-龥]", text):
        return ""
    return text


def entry(query: str, kind: str, source: str, added: str) -> dict:
    return {"query": query, "kind": kind, "source": source, "added": added}


def seed_entries(added: str) -> list[dict]:
    rows = []
    for query, kind in (*MULTILINGUAL_SEEDS, *COMBINATION_SEEDS, *AD_SEEDS, *PREDEBUT_SEEDS, *PRESS_SEEDS):
        text = clean(query)
        if text:
            rows.append(entry(text, kind, "seed", added))
    return rows


def music_entries(music: dict, added: str) -> list[dict]:
    """Album and song titles, asked once per group that released them."""
    rows = []
    for album in music.get("albums") or []:
        if not isinstance(album, dict):
            continue
        group = str(album.get("group") or "").strip()
        if group not in GROUPS:
            continue
        title = clean(album.get("title"))
        if title:
            rows.append(entry(f"{title} {group}", "album", "music-archive", added))
        for track in album.get("tracks") or []:
            if not isinstance(track, dict):
                continue
            song = clean(track.get("title"))
            if song:
                rows.append(entry(f"{song} {group}", "song", "music-archive", added))
    return rows


def contents_entries(contents: list, added: str) -> list[dict]:
    """Event and campaign names that appear in the titles we already hold."""
    events: dict[str, int] = {}
    brands: dict[str, int] = {}
    for row in contents:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "")
        for match in EVENT_PATTERN.finditer(title):
            name = match.group(1)
            if name.upper() in {"MAMA", "MMA", "AAA", "TMA", "KGMA"}:
                name = name.upper()
            events[name] = events.get(name, 0) + 1
        for match in BRAND_PATTERN.finditer(title):
            brands[match.group(1)] = brands.get(match.group(1), 0) + 1
    rows = []
    for name, seen in sorted(events.items(), key=lambda item: (-item[1], item[0])):
        if seen < 3:
            continue
        for group in GROUPS:
            text = clean(f"{name} {group}")
            if text:
                rows.append(entry(text, "event", "title-scan", added))
    for name, seen in sorted(brands.items(), key=lambda item: (-item[1], item[0])):
        if seen < 5:
            continue
        for group in GROUPS:
            text = clean(f"{group} {name}")
            if text:
                rows.append(entry(text, "ad", "title-scan", added))
    return rows


def build(music_path: Path = MUSIC_PATH, contents_path: Path = CONTENTS_PATH, now: str | None = None) -> dict:
    added = now or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    music = json.loads(music_path.read_text(encoding="utf-8")) if music_path.is_file() else {"albums": []}
    contents = json.loads(contents_path.read_text(encoding="utf-8")) if contents_path.is_file() else []

    seen: set[str] = set()
    buckets: dict[str, list[dict]] = {}
    for row in seed_entries(added) + contents_entries(contents, added) + music_entries(music, added):
        kind = row["kind"]
        key = row["query"].lower()
        bucket = buckets.setdefault(kind, [])
        if key in seen or len(bucket) >= FAMILY_CAP.get(kind, EXTENDED_CAP):
            continue
        seen.add(key)
        bucket.append(row)

    # Round-robin instead of first-come: a hundred song titles would otherwise
    # use the whole cap and leave the award shows out of the net.
    order = ("event", "album", "song", "multilingual", "press", "combo", "ad", "predebut")
    picked: list[dict] = []
    depth = 0
    while len(picked) < EXTENDED_CAP:
        added_this_round = False
        for kind in order:
            bucket = buckets.get(kind) or []
            if depth < len(bucket) and len(picked) < EXTENDED_CAP:
                picked.append(bucket[depth])
                added_this_round = True
        if not added_this_round:
            break
        depth += 1
    counts = {}
    for row in picked:
        counts[row["kind"]] = counts.get(row["kind"], 0) + 1

    return {
        "version": 1,
        "generated_at": added,
        "cap": EXTENDED_CAP,
        "family_caps": FAMILY_CAP,
        "counts": dict(sorted(counts.items())),
        "queries": picked,
    }


def load(path: Path = DICTIONARY_PATH) -> list[dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    rows = payload.get("queries")
    return [row for row in (rows or []) if isinstance(row, dict) and row.get("query")]


def queries(path: Path = DICTIONARY_PATH) -> list[str]:
    return [row["query"] for row in load(path)]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--music", type=Path, default=MUSIC_PATH)
    parser.add_argument("--contents", type=Path, default=CONTENTS_PATH)
    args = parser.parse_args(argv)

    if args.apply:
        payload = build(args.music, args.contents)
        DICTIONARY_PATH.parent.mkdir(parents=True, exist_ok=True)
        DICTIONARY_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(json.dumps({"queries": len(payload["queries"]), "counts": payload["counts"]}, ensure_ascii=False))
        return 0

    if args.check:
        fresh = build(args.music, args.contents)
        stored = json.loads(DICTIONARY_PATH.read_text(encoding="utf-8")) if DICTIONARY_PATH.is_file() else {}
        # The generation date is not part of the contract; the query set is.
        same = [row["query"] for row in fresh["queries"]] == [row["query"] for row in stored.get("queries", [])]
        if not same:
            print("keyword dictionary is stale: run python3 keyword_dictionary.py --apply", file=sys.stderr)
            return 1
        print(json.dumps({"queries": len(fresh["queries"]), "counts": fresh["counts"], "fresh": True}, ensure_ascii=False))
        return 0

    payload = json.loads(DICTIONARY_PATH.read_text(encoding="utf-8")) if DICTIONARY_PATH.is_file() else build()
    print(json.dumps({"queries": len(payload.get("queries") or []), "counts": payload.get("counts") or {}}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

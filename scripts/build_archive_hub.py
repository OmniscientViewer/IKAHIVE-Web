"""Build Music / Chart / Awards JSON for the IKAHIVE hub."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def track(no: int, title: str, title_track: bool = False) -> dict:
    return {"no": no, "title": title, "title_track": title_track}


def album(album_id: str, group: str, title: str, released: str, kind: str, tracks: list[dict], members: list[str] | None = None) -> dict:
    return {
        "id": album_id,
        "group": group,
        "title": title,
        "released": released,
        "kind": kind,
        "members": members or [],
        "tracks": tracks,
    }


IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"]
KIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"]

MUSIC = {
    "albums": [
        album("ive-eleven", "IVE", "ELEVEN", "2021-12-01", "Single", [track(1, "ELEVEN", True), track(2, "Take It")], IVE_MEMBERS),
        album("ive-lovedive", "IVE", "LOVE DIVE", "2022-04-05", "Single", [track(1, "LOVE DIVE", True), track(2, "ROYAL")], IVE_MEMBERS),
        album("ive-afterlike", "IVE", "After LIKE", "2022-08-22", "Single", [track(1, "After LIKE", True), track(2, "My Satisfaction")], IVE_MEMBERS),
        album(
            "ive-ive",
            "IVE",
            "I've IVE",
            "2023-04-10",
            "Studio",
            [
                track(1, "Blue Blood"),
                track(2, "I AM", True),
                track(3, "Kitsch", True),
                track(4, "Lips"),
                track(5, "Heroine"),
                track(6, "Mine"),
                track(7, "Hypnosis"),
                track(8, "NOT YOUR GIRL"),
                track(9, "Next Page"),
                track(10, "Cherish"),
                track(11, "Shine With Me"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-mine",
            "IVE",
            "I'VE MINE",
            "2023-10-13",
            "EP",
            [
                track(1, "Off the Record"),
                track(2, "Baddie", True),
                track(3, "Either Way"),
                track(4, "Holy Moly"),
                track(5, "OTT"),
                track(6, "Payback"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-switch",
            "IVE",
            "IVE SWITCH",
            "2024-04-29",
            "EP",
            [
                track(1, "HEYA", True),
                track(2, "Accendio", True),
                track(3, "Blue Heart"),
                track(4, "Ice Queen"),
                track(5, "WOW"),
                track(6, "RESET"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-empathy",
            "IVE",
            "IVE EMPATHY",
            "2025-02-03",
            "EP",
            [
                track(1, "REBEL HEART"),
                track(2, "FLU"),
                track(3, "You Wanna Cry"),
                track(4, "Thank U"),
                track(5, "ATTITUDE", True),
                track(6, "TKO"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-secret",
            "IVE",
            "IVE SECRET",
            "2025-08-25",
            "EP",
            [
                track(1, "XOXZ", True),
                track(2, "Wild Bird"),
                track(3, "Dear, My Feelings"),
                track(4, "GOTCHA (Baddest Eros)"),
                track(5, "Beats"),
                track(6, "Midnight Kiss"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-revive",
            "IVE",
            "REVIVE+",
            "2026-02-23",
            "Studio",
            [
                track(1, "BLACKHOLE", True),
                track(2, "BANG BANG"),
                track(3, "Hush"),
                track(4, "Stuck In Your Head"),
                track(5, "Fireworks"),
                track(6, "HOT COFFEE"),
                track(7, "8"),
                track(8, "Odd"),
                track(9, "Super ICY"),
                track(10, "Unreal"),
                track(11, "In Your Heart"),
                track(12, "Force"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "ive-looks",
            "IVE",
            "Looks Can Kill",
            "2026-10-26",
            "EP",
            [
                track(1, "Looks Can Kill", True),
                track(2, "Mirror Mirror"),
                track(3, "SNAKESKIN"),
                track(4, "CRUMBS"),
                track(5, "Girls Girls Girls"),
                track(6, "Glow Motion"),
            ],
            IVE_MEMBERS,
        ),
        album(
            "kiii-uncut",
            "KiiiKiii",
            "UNCUT GEM",
            "2025-03-24",
            "EP",
            [
                track(1, "Debut Song"),
                track(2, "Groundwork"),
                track(3, "I Do Me", True),
                track(4, "There They Go"),
                track(5, "BTG"),
                track(6, "One Off"),
            ],
            KIII_MEMBERS,
        ),
        album(
            "kiii-dancing",
            "KiiiKiii",
            "DANCING ALONE",
            "2025-08-06",
            "Single",
            [track(1, "DANCING ALONE", True), track(2, "Strawberry Cheesegame")],
            KIII_MEMBERS,
        ),
        album(
            "kiii-delulu",
            "KiiiKiii",
            "Delulu Pack",
            "2026-01-26",
            "EP",
            [
                track(1, "Delulu"),
                track(2, "404 (New Era)", True),
                track(3, "Underdogs"),
                track(4, "Mungnyang"),
                track(5, "Dizzy"),
                track(6, "To Me From Me"),
            ],
            KIII_MEMBERS,
        ),
        album(
            "kiii-why",
            "KiiiKiii",
            "WhyKiiiKiii",
            "2026-08-10",
            "EP",
            [
                track(1, "Ever2Late!"),
                track(2, "Hey Hi"),
                track(3, "Pop Off Pop Off", True),
                track(4, "SWEET SOUR"),
                track(5, "Candy Pink Magic Hole Flip Phone"),
                track(6, "Blue Hour"),
            ],
            KIII_MEMBERS,
        ),
    ],
    "photos": [],
}

for item in MUSIC["albums"]:
    source = "Swing Ent. Official" if item["group"] == "KiiiKiii" else "STARSHIP Official"
    MUSIC["photos"].append(
        {
            "id": f"{item['id']}-jacket",
            "group": item["group"],
            "album": item["title"],
            "version": "Official jacket",
            "released": item["released"],
            "source": source,
            "keywords": [item["group"], item["title"], *[t["title"] for t in item["tracks"] if t["title_track"]], *item["members"]],
            "query": next((t["title"] for t in item["tracks"] if t["title_track"]), item["title"]),
        }
    )
    MUSIC["photos"].append(
        {
            "id": f"{item['id']}-concept",
            "group": item["group"],
            "album": item["title"],
            "version": "Concept photo",
            "released": item["released"],
            "source": f"{source} X · Instagram · YouTube",
            "keywords": [item["group"], item["title"], "concept", *item["members"]],
            "query": item["title"],
        }
    )

CHARTS = {
    "updated_at": "2026-12-20T23:00:00+09:00",
    "fallback": True,
    "charts": [
        {
            "id": "melon",
            "name": "Melon",
            "source": "https://www.melon.com/chart/index.htm",
            "updated_at": "2026-12-20T23:00:00+09:00",
            "entries": [
                {"rank": 22, "change": "down", "delta": 1, "title": "Looks Can Kill", "artist": "IVE", "group": "IVE"},
                {"rank": 72, "change": "down", "delta": 3, "title": "404 (New Era)", "artist": "KiiiKiii", "group": "KiiiKiii"},
                {"rank": 79, "change": "down", "delta": 1, "title": "BANG BANG", "artist": "IVE", "group": "IVE"},
                {"rank": 98, "change": "up", "delta": 2, "title": "Pop Off Pop Off", "artist": "KiiiKiii", "group": "KiiiKiii"},
            ],
        },
        {
            "id": "youtube",
            "name": "YouTube Music",
            "source": "https://charts.youtube.com/charts/TopSongs/kr",
            "updated_at": "2026-12-20T22:10:00+09:00",
            "entries": [],
        },
        {
            "id": "flo",
            "name": "FLO",
            "source": "https://www.music-flo.com/browse",
            "updated_at": "2026-12-20T23:00:00+09:00",
            "entries": [
                {"rank": 41, "change": "down", "delta": 10, "title": "Looks Can Kill", "artist": "IVE", "group": "IVE"},
                {"rank": 80, "change": "same", "delta": 0, "title": "404 (New Era)", "artist": "KiiiKiii", "group": "KiiiKiii"},
                {"rank": 83, "change": "down", "delta": 2, "title": "BANG BANG", "artist": "IVE", "group": "IVE"},
                {"rank": 94, "change": "down", "delta": 1, "title": "Pop Off Pop Off", "artist": "KiiiKiii", "group": "KiiiKiii"},
            ],
        },
        {
            "id": "bugs",
            "name": "Bugs",
            "source": "https://music.bugs.co.kr/chart",
            "updated_at": "2026-12-20T23:00:00+09:00",
            "entries": [],
        },
        {
            "id": "spotify",
            "name": "Spotify",
            "source": "https://charts.spotify.com/charts/view/regional-kr-daily/latest",
            "updated_at": "2026-12-18T12:00:00+09:00",
            "entries": [
                {"rank": 21, "change": "down", "delta": 1, "title": "Looks Can Kill", "artist": "IVE", "group": "IVE"},
                {"rank": 39, "change": "same", "delta": 0, "title": "404 (New Era)", "artist": "KiiiKiii", "group": "KiiiKiii"},
                {"rank": 53, "change": "down", "delta": 1, "title": "Pop Off Pop Off", "artist": "KiiiKiii", "group": "KiiiKiii"},
            ],
        },
    ],
}

AWARDS = {
    "timeline": [
        {"date": "2021-12-01", "group": "IVE", "text": "IVE debut with ELEVEN"},
        {"date": "2022-08", "group": "IVE", "text": "LOVE DIVE wins Melon Music Awards Song of the Year"},
        {"date": "2025-03-24", "group": "KiiiKiii", "text": "KiiiKiii debut with UNCUT GEM and I Do Me"},
        {"date": "2025-12", "group": "IVE", "text": "REBEL HEART wins AAA Song of the Year"},
        {"date": "2026-02-23", "group": "IVE", "text": "REVIVE+ released with BLACKHOLE and BANG BANG"},
        {"date": "2026-11-15", "group": "IVE", "text": "BANG BANG wins Melon Music Awards Song of the Year"},
        {"date": "2026-12", "group": "KiiiKiii", "text": "KiiiKiii wins KGMA Grand Honor's Choice and AAA Best Artist"},
    ],
    "shows": [
        {"group": "IVE", "song": "ELEVEN", "wins": 13},
        {"group": "IVE", "song": "LOVE DIVE", "wins": 10},
        {"group": "IVE", "song": "After LIKE", "wins": 14},
        {"group": "IVE", "song": "Kitsch", "wins": 2},
        {"group": "IVE", "song": "I AM", "wins": 9},
        {"group": "IVE", "song": "Baddie", "wins": 5},
        {"group": "IVE", "song": "Either Way", "wins": 1},
        {"group": "IVE", "song": "REBEL HEART", "wins": 11},
        {"group": "IVE", "song": "ATTITUDE", "wins": 4},
        {"group": "IVE", "song": "XOXZ", "wins": 5},
        {"group": "KiiiKiii", "song": "I Do Me", "wins": 1},
    ],
    "awards": [
        {"year": 2022, "ceremony": "MAMA", "group": "IVE", "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE MAMA"},
        {"year": 2022, "ceremony": "MAMA", "group": "IVE", "award": "Best New Female Artist", "work": "IVE", "grade": "Rookie", "query": "IVE MAMA"},
        {"year": 2022, "ceremony": "Melon Music Awards", "group": "IVE", "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE MMA"},
        {"year": 2023, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE Golden Disc"},
        {"year": 2023, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Rookie Artist of the Year", "work": "IVE", "grade": "Rookie", "query": "IVE Golden Disc"},
        {"year": 2023, "ceremony": "Seoul Music Awards", "group": "IVE", "award": "Bonsang", "work": "IVE", "grade": "Bonsang", "query": "IVE Seoul Music Awards"},
        {"year": 2024, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Best Album", "work": "I'VE MINE", "grade": "Bonsang", "query": "I AM Golden Disc"},
        {"year": 2024, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Best Digital Song", "work": "I AM", "grade": "Bonsang", "query": "I AM"},
        {"year": 2025, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Best Album", "work": "IVE SWITCH", "grade": "Bonsang", "query": "HEYA"},
        {"year": 2025, "ceremony": "Asia Artist Awards", "group": "IVE", "award": "Song of the Year", "work": "REBEL HEART", "grade": "Daesang", "query": "REBEL HEART AAA"},
        {"year": 2025, "ceremony": "MAMA", "group": "IVE", "award": "Favorite Female Group", "work": "IVE", "grade": "Bonsang", "query": "IVE MAMA 2025"},
        {"year": 2025, "ceremony": "The Fact Music Awards", "group": "IVE", "award": "Artist of the Year", "work": "IVE", "grade": "Daesang", "query": "IVE TMA"},
        {"year": 2025, "ceremony": "K-WORLD DREAM AWARDS", "group": "IVE", "award": "K-World Best Artist", "work": "IVE", "grade": "Daesang", "query": "IVE K-WORLD"},
        {"year": 2025, "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "award": "Rookie of the Year", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii AAA"},
        {"year": 2025, "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "award": "Best Performance", "work": "I Do Me", "grade": "Bonsang", "query": "I Do Me"},
        {"year": 2025, "ceremony": "Seoul Music Awards", "group": "KiiiKiii", "award": "Rookie of the Year", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii Seoul Music Awards"},
        {"year": 2025, "ceremony": "Melon Music Awards", "group": "KiiiKiii", "award": "Best Music Video", "work": "I Do Me", "grade": "Bonsang", "query": "I Do Me"},
        {"year": 2025, "ceremony": "K-WORLD DREAM AWARDS", "group": "KiiiKiii", "award": "Super Rookie Award", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii"},
        {"year": 2026, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Best Album", "work": "IVE EMPATHY", "grade": "Bonsang", "query": "REBEL HEART"},
        {"year": 2026, "ceremony": "Golden Disc Awards", "group": "IVE", "award": "Best Digital Song", "work": "REBEL HEART", "grade": "Bonsang", "query": "REBEL HEART"},
        {"year": 2026, "ceremony": "Melon Music Awards", "group": "IVE", "award": "Song of the Year", "work": "BANG BANG", "grade": "Daesang", "query": "BANG BANG MMA"},
        {"year": 2026, "ceremony": "Melon Music Awards", "group": "IVE", "award": "Best Female Group", "work": "IVE", "grade": "Bonsang", "query": "IVE MMA 2026"},
        {"year": 2026, "ceremony": "Korea Grand Music Awards", "group": "KiiiKiii", "award": "Grand Honor's Choice", "work": "KiiiKiii", "grade": "Daesang", "query": "KiiiKiii KGMA"},
        {"year": 2026, "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "award": "Best Artist", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii AAA 2026"},
        {"year": 2026, "ceremony": "The Fact Music Awards", "group": "KiiiKiii", "award": "Artist of the Year", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii TMA"},
        {"year": 2026, "ceremony": "Seoul Music Awards", "group": "KiiiKiii", "award": "Bonsang", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii"},
    ],
}


def main() -> None:
    DATA.mkdir(exist_ok=True)
    (DATA / "music-archive.json").write_text(json.dumps(MUSIC, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (DATA / "chart-rankings.json").write_text(json.dumps(CHARTS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (DATA / "awards-archive.json").write_text(json.dumps(AWARDS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

"""Build Music / Chart / Awards JSON for the IKAHIVE hub."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CONTENTS = ROOT / "contents.json"


def track(no: int, title: str, title_track: bool = False, lyrics: str = "", composer: str = "", arranger: str = "") -> dict:
    return {
        "no": no,
        "title": title,
        "title_track": title_track,
        "lyrics": lyrics,
        "composer": composer,
        "arranger": arranger,
    }


KIND_LABEL = {"Studio": "정규", "EP": "미니", "Single": "싱글", "OST": "OST", "Collab": "참여"}
IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"]
KIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"]
MEMBER_ORDER = {
    "IVE": ["안유진", "가을", "레이", "장원영", "리즈", "이서"],
    "KiiiKiii": ["지유", "이솔", "수이", "하음", "키야"],
}
OFFICIAL_CHANNELS = {"STARSHIP", "IVE", "KiiiKiii", "STARSHIP Entertainment", "Swing Entertainment"}


def album(
    album_id: str,
    group: str,
    title: str,
    released: str,
    kind: str,
    tracks: list[dict],
    members: list[str] | None = None,
    lane: str = "group",
) -> dict:
    return {
        "id": album_id,
        "group": group,
        "title": title,
        "released": released,
        "kind": kind,
        "kind_label": KIND_LABEL.get(kind, kind),
        "lane": lane,
        "description": "",
        "genre": "댄스",
        "agency": "스타쉽엔터테인먼트",
        "distributor": "카카오엔터테인먼트",
        "sales": "",
        "certification": "",
        "cover": f"/covers/{album_id}.jpg",
        "members": members or [],
        "tracks": tracks,
    }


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
        album(
            "ive-allnight",
            "IVE",
            "All Night",
            "2024-01-19",
            "Collab",
            [track(1, "All Night (Feat. Saweetie)", True)],
            IVE_MEMBERS,
            "collab",
        ),
        album("yujin-sunny", "IVE", "Sunny Day", "2025-04-13", "OST", [track(1, "Sunny Day", True)], ["안유진"], "collab"),
        album("yujin-salt", "IVE", "슬픈 짠맛", "2026-06-02", "OST", [track(1, "슬픈 짠맛", True, "Zayvo", "HAE, Zayvo, Stally", "HAE")], ["안유진"], "collab"),
        album("liz-heavy", "IVE", "Heavy Love", "2025-05-18", "OST", [track(1, "Heavy Love", True)], ["리즈"], "collab"),
        album(
            "liz-snow",
            "IVE",
            "첫 눈 그날처럼",
            "2026-04-22",
            "OST",
            [track(1, "첫 눈 그날처럼", True, "지훈, 안영민", "김시원(Chansline), 김성민 (Chansline)", "김시원(Chansline), 김성민 (Chansline)")],
            ["리즈"],
            "collab",
        ),
        album(
            "liz-tunnel",
            "IVE",
            "터널",
            "2026-07-19",
            "OST",
            [track(1, "터널", True, "이아람, 올다우 (AllThou)", "올다우 (AllThou), Suhyun Kim, 이아람", "올다우 (AllThou), Suhyun Kim")],
            ["리즈"],
            "collab",
        ),
        album("kiii-goon", "KiiiKiii", "Go On", "2026-04-11", "OST", [track(1, "Go On", True)], KIII_MEMBERS, "collab"),
    ],
    "photos": [],
}

ALBUM_META = {
    "ive-eleven": {"description": "IVE의 데뷔 싱글. 타이틀곡 ELEVEN으로 팀의 출발을 알린 첫 공식 앨범이다.", "sales": "565,456장", "certification": "써클차트 2× 플래티넘", "versions": ["Ver.1", "Ver.2"]},
    "ive-lovedive": {"description": "두 번째 싱글. LOVE DIVE를 중심으로 IVE의 다이브 세계관을 확장한 앨범이다.", "sales": "1,046,467장", "certification": "써클차트 밀리언", "versions": ["Ver.1", "Ver.2", "Ver.3", "Jewel"]},
    "ive-afterlike": {"description": "세 번째 싱글. After LIKE의 에너지와 세 가지 포토북 버전으로 구성된 앨범이다.", "sales": "1,760,706장", "certification": "써클차트 밀리언", "versions": ["Ver.1", "Ver.2", "Ver.3", "Jewel"]},
    "ive-ive": {"description": "첫 정규 앨범. I AM과 Kitsch를 더블 타이틀로 담은 I've IVE다.", "sales": "1,694,574장", "certification": "써클차트 밀리언", "versions": ["I Ver.", "V Ver.", "E Ver.", "Special", "Jewel"]},
    "ive-mine": {"description": "첫 미니 앨범. Baddie를 타이틀로 한 I'VE MINE이다.", "sales": "2,107,847장", "certification": "써클차트 2× 밀리언", "versions": ["Either Way", "Off the Record", "Baddie", "Loved IVE", "Digipack", "PLVE"]},
    "ive-switch": {"description": "두 번째 미니 앨범. HEYA와 Accendio를 담은 IVE SWITCH다.", "sales": "1,750,416장", "certification": "써클차트 밀리언", "versions": ["ON", "OFF", "SPIN-OFF", "Loved IVE", "Digipack", "PLVE"]},
    "ive-empathy": {"description": "세 번째 미니 앨범. REBEL HEART와 ATTITUDE를 더블 타이틀로 한 IVE EMPATHY다.", "sales": "1,483,824장", "certification": "써클차트 밀리언", "versions": ["Standard", "Digipack", "PLVE", "Loved IVE", "MD"]},
    "ive-secret": {"description": "네 번째 미니 앨범. XOXZ를 타이틀로 한 IVE SECRET이다.", "sales": "1,213,603장", "certification": "써클차트 밀리언", "versions": ["Shh!", "Gasp!", "Psst!", "Evil Cupid", "Loved IVE", "Digipack", "MD"]},
    "ive-revive": {"description": "두 번째 정규 앨범. BLACKHOLE과 BANG BANG을 중심으로 한 REVIVE+다.", "sales": "1,066,730장", "certification": "써클차트 3× 플래티넘", "versions": ["Standard", "Spoilers", "Bangers / Challengers", "Loved IVE", "Digipack", "MD", "Mini Mini", "Petit-IVE"]},
    "ive-looks": {"description": "다섯 번째 미니 앨범. Looks Can Kill을 타이틀로 한 2026년 최신 EP다.", "sales": "788,958장", "certification": "써클차트 2× 플래티넘", "versions": ["Girl Hero", "Hero Comics", "Hero On Set", "Loved IVE", "Digipack", "Planet", "Petit-IVE"]},
    "kiii-uncut": {"description": "KiiiKiii의 데뷔 미니 앨범. I Do Me를 타이틀로 한 UNCUT GEM이다.", "sales": "", "certification": "", "versions": ["Groundwork", "Digging", "Uncut", "Gem"]},
    "kiii-dancing": {"description": "디지털 싱글 DANCING ALONE. 제목곡과 Strawberry Cheesegame을 담았다.", "sales": "", "certification": "", "versions": ["Official", "Teaser"]},
    "kiii-delulu": {"description": "두 번째 미니 앨범. 404 (New Era)를 타이틀로 한 Delulu Pack이다.", "sales": "", "certification": "", "versions": ["Calendar", "Crystal Ball", "Headphone", "Bubble"]},
    "kiii-why": {"description": "세 번째 미니 앨범. Pop Off Pop Off를 타이틀로 한 WhyKiiiKiii SUMMER ISSUE다.", "sales": "", "certification": "", "versions": ["Summer Issue · Jiyu", "Summer Issue · Sui", "Summer Issue · Leesol", "Summer Issue · Haum", "Summer Issue · Kya"]},
    "ive-allnight": {"description": "IVE의 첫 영어 싱글. Saweetie가 피처링으로 참여한 All Night다.", "sales": "", "certification": "", "versions": ["Official"]},
    "yujin-sunny": {"description": "안유진의 드라마 OST. 언젠가는 슬기로울 전공의생활 OST Part 2다.", "sales": "", "certification": "", "versions": ["Official"], "genre": "발라드", "agency": "스타쉽엔터테인먼트", "distributor": "STONE MUSIC"},
    "yujin-salt": {"description": "안유진의 드라마 OST. 취사병 전설이 되다 OST Part 3다.", "sales": "", "certification": "", "versions": ["Official"], "genre": "록/메탈", "distributor": "STONE MUSIC"},
    "liz-heavy": {"description": "리즈의 드라마 OST. 천국보다 아름다운 OST Part.5다.", "sales": "", "certification": "", "versions": ["Official"], "genre": "발라드"},
    "liz-snow": {"description": "리즈의 드라마 OST. 오늘도 매진했습니다 OST Part 1다.", "sales": "", "certification": "", "versions": ["Official"]},
    "liz-tunnel": {"description": "리즈의 드라마 OST. 오싹한 연애 OST Part 1다.", "sales": "", "certification": "", "versions": ["Official"], "genre": "발라드", "distributor": "지니뮤직"},
    "kiii-goon": {"description": "KiiiKiii의 드라마 OST. 21세기 대군부인 OST Part.2다.", "sales": "", "certification": "", "versions": ["Official"]},
}

CREDITS = {
    "ELEVEN": ("서지음", "Peter Rycroft, Lauren Aquilina, Ryan S. Jhun", "Lostboy, Ryan S. Jhun, Alawn"),
    "Take It": ("이스란", "Daniel Kim, Jeremy G, Willie", "Willie"),
    "LOVE DIVE": ("서지음", "Sophia Brennan, Elle Campbell, Nick Hahn", "Nick Hahn"),
    "ROYAL": ("이스란, Rick Bridges, 레이, 가을", "Jamie Parker, Willie Weeks, Paulina Cerrilla, Kyler Niko", "Jamie Parker, Willie Weeks"),
    "After LIKE": ("서지음, Mommy Son, 레이", "Ryan S. Jhun, Anders Nilsen, André Jensen, Iselin Solheim", "Ryan S. Jhun, Anders Nilsen, Avin, SLAY"),
    "My Satisfaction": ("이스란", "Ryan S. Jhun, Josh Cumbee, Afshin Salmani, Nat Dunn, Ilan Kidron, Anna Timgren, Justin Reinstein", "Ryan S. Jhun, Josh Cumbee, Afshin Salmani, Avin, SLAY"),
    "Blue Blood": ("서지음", "Nick Hahn, Sophia Brennan, Elle Campbell", "Nick Hahn"),
    "I AM": ("김이나", "Ryan S. Jhun, Kristin Marie, Audun Agnar Guldbrandsen, Eline Noelia Myreng", "Ryan S. Jhun, Audun Agnar Guldbrandsen, Kristin Marie"),
    "Kitsch": ("이스란, 황현, 가을, 레이", "Ryan S. Jhun, Lise Reppe, Audun Agnar Guldbrandsen, Kyle Faulkner, Tea Carpenter, Emily Harbakk, Stally, PATEKO", "Ryan S. Jhun, Audun Agnar Guldbrandsen, Stally, PATEKO"),
    "Lips": ("Exy, Sohlhee", "Ryan S. Jhun, Alexander Pavelich, Lauren Keen, Sean Davidson, Andre Davidson, Lars Rosness, Benjamin Pinkus", "Ryan S. Jhun, Lars Rosness, Benjamin Pinkus"),
    "Heroine": ("안유진", "Ryan S. Jhun, Hilda Stenmalm, Rasmus Budny, Shy Martin", "Ryan S. Jhun, Rasmus Budny"),
    "Mine": ("장원영", "Ryan S. Jhun, Lauritz Emil Christiansen, Jeppe London Bilsby, Celine Svanbäck", "Ryan S. Jhun, Lauritz Emil Christiansen, Jeppe London Bilsby"),
    "Hypnosis": ("서정아, 가을, 레이", "Lauren Aquilina, Sophia Brennan, Fin Dow-Smith, Christopher Smith, Corey Sanders, Adriaan Caldas De Barros, Elof Loelv", "Starsmith, Risc, Elof Loelv"),
    "NOT YOUR GIRL": ("황현, 가을, 레이", "Ryan S. Jhun, Scott Russell Stoddart, Torine Michelle Bjaland, Anna Anita Jaskiv", "Ryan S. Jhun, Scott Russell Stoddart"),
    "Next Page": ("황현, 가을, 레이", "Ryan S. Jhun, Polar, Megan Ashworth", "Ryan S. Jhun, Polar"),
    "Cherish": ("이스란", "Ryan S. Jhun, Sofia Quinn, Dewain Whitmore Jr., Louis Schoorl", "Ryan S. Jhun, Louis Schoorl"),
    "Shine With Me": ("장원영", "Ryan S. Jhun, Erike Gustaf Smaaland, Kristoffer Chaka Bwanasi-Tømmerbakke, Alida Garpestad Peck", "Ryan S. Jhun, Erike Gustaf Smaaland, Kristoffer Chaka Bwanasi-Tømmerbakke"),
    "Off the Record": ("서지음", "Ryan S. Jhun, Sivert Hagtvet Hjeltnes, Bård Bonsaken, Hilda Stenmalm", "Ryan S. Jhun, Sivert Hagtvet Hjeltnes"),
    "Baddie": ("Big Naughty, Perrie, Ryan S. Jhun", "Ryan S. Jhun, Christopher Smith, Fin Dow-Smith, Lauren Aquilina", "Ryan S. Jhun, Fin Dow-Smith, Risc, Alawn"),
    "Either Way": ("선우정아", "Ryan S. Jhun, Luke Fitton, Lauren Aquilina, Liam O'Donnell", "Ryan S. Jhun, Luke Fitton"),
    "Holy Moly": ("서지음", "Ryan S. Jhun, Peter Rycroft, Lauren Aquilina, Clarence Coffee Jr.", "Ryan S. Jhun, Peter Rycroft"),
    "OTT": ("장원영", "Ryan S. Jhun, Gustav Nyström, Von Tiger, Canto", "Ryan S. Jhun, Gustav Nyström"),
    "Payback": ("Big Naughty, Young (MUMW), Ryan S. Jhun", "Ryan S. Jhun, Willie Weeks, Ryan Curtis, Maddie Duke", "Ryan S. Jhun, Willie Weeks"),
    "HEYA": ("이스란, Exy, Sohlhee", "Ryan S. Jhun, Dwayne Abernathy Jr., Ido Nadjar, Kloe Latimer, Jack Brady, Jordan Roman", "Ryan S. Jhun, Dem Jointz, Ido Nadjar, The Wavys"),
    "Accendio": ("Gaeko, 서정아, 서지음", "Ryan S. Jhun, Christopher Smith, Alexis Andrea Boyd, Lise Sofie Reppe, Benjamin Samama, Jack Brady, Jordan Roman", "Ryan S. Jhun, Risc, The Wavys"),
    "Blue Heart": ("장원영", "Ryan S. Jhun, Max Thulin, Louise Udin, Mathilde Clara Nyegaard", "Ryan S. Jhun, Max Thulin"),
    "Ice Queen": ("서지음", "서지음, Jack Brady, Jordan Roman, Lauren Aquilina, Roland Spreckley", "Ryan S. Jhun, The Wavys"),
    "WOW": ("이스란", "Ryan S. Jhun, Charlie McClean, Kristine Marie Skolem, Roland Spreckley", "Ryan S. Jhun, Charlie McClean"),
    "RESET": ("서정아", "Ryan S. Jhun, Tre Jean-Marie, Fanny Hultman, Kloe Latimer", "Ryan S. Jhun, Tre Jean-Marie"),
    "REBEL HEART": ("Nietzche", "Emily Harbakk, Ryan S. Jhun, Thomas Gustafsson, Jimmy Jansson, Maia Wright, Jack Brady, Jordan Roman", "Ryan S. Jhun, Gucci Caliente, The Wavys"),
    "FLU": ("황유빈 (XYXX)", "Kim Ju-hyeong, Nok, Ryan S. Jhun, Maria Marcus, Christian Fast", "Kim Ju-hyeong, Nok, Ryan S. Jhun"),
    "You Wanna Cry": ("Exy", "Jason Hahs, Ryan S. Jhun, Lauren Isenberg, Shannon Rubicam", "Ryan S. Jhun, Jason Hahs"),
    "Thank U": ("리즈, Youra (Full8loom)", "Thomas Baxter, Ryan S. Jhun, Cleo Tighe", "Ryan S. Jhun, Thomas Baxter"),
    "ATTITUDE": ("서지음, Nietzche, 장원영", "James Lewis, Ryan S. Jhun, Suzanne Vega, Roland Spreckley, Olga Sundin, Lotte Mørkved", "Ryan S. Jhun, James Lewis"),
    "TKO": ("조윤경", "Sean Fischer, Ryan S. Jhun, David Charles Fischer, Sofia Kay, John Mavrogiannis", "Ryan S. Jhun, Sean Fischer"),
    "XOXZ": ("서지음, 황유빈 (XYXX), 장원영", "Diederik van Elsas, Parrish Warrington, Julie Frost, Emma Rosen, Kristin Carpenter", "Trackside, MLite"),
    "Wild Bird": ("서정아", "Jeppe London Bilsby, Clara Hangman, Sam Merrifield, Musikality", "Jeppe London Bilsby"),
    "Dear, My Feelings": ("Jinooya", "Melanie Fontana, Lindgren, GG Ramirez, Lena Leon, A-Dee", "Lindgren, A-Dee"),
    "GOTCHA (Baddest Eros)": ("황하하 (Full8loom)", "Mike Gonek, Cameron Hunter, Sophie Powers, MLite", "Mike Gonek"),
    "Beats": ("서정아", "Adam Kapit, 1-800-Rudeboy, Gabi Gotts, MLite", "Adam Kampit"),
    "Midnight Kiss": ("조윤경, 리즈", "Askjell Solstrand, Marcus White, Kristin Carpenter, MLite", "Askjell Solstrand"),
    "BLACKHOLE": ("서지음, 황유빈 (XYXX)", "Lee Chae-heon, Sophie Rose, Sarah Troy, Kristin Carpenter, MLite", "Lee Chae-heon, Ido Nadjar"),
    "BANG BANG": ("서지음, 황유빈 (XYXX), 장원영, Exy", "Jack Brady, Jordan Roman, Kristin Carpenter, Sarah Troy, MLite", "The Wavys"),
    "Hush": ("서정아", "Jack Brady, Jordan Roman, Emma Rosen, Mathilde Nyegaard, MLite", "The Wavys"),
    "Stuck In Your Head": ("황유빈", "Jack Brady, Jordan Roman, Emma Rosen, Mathilde Nyegaard, MLite", "The Wavys"),
    "Fireworks": ("서정아", "Audun Agnar Gulbranden, Gucci Caliente, Ido Nadjar, Mathilde Nyegaard, Lauren Aquilina, MLite", "Audun Agnar Gulbranden, Gucci Caliente"),
    "HOT COFFEE": ("조윤경", "Gucci Caliente, Kristine Bogan, Young Chance, MLite", "Gucci Caliente, Young Chance"),
    "8": ("장원영", "Simon Klose, Arineh Karimi, MLite", "Simon Klose"),
    "Odd": ("가을, 안영주", "Peter Rycroft, Tom Mann, Sara Boe, Tove Burman, MLite", "Lostboy"),
    "Super ICY": ("이서, 조윤경", "Lews Jankel, Connor Blake, Jordan Shaw, Lauren Aquilina, MLite", "Shift K3y"),
    "Unreal": ("리즈", "Willie Weeks, Paulina Cerrilla, Ryan Curtis, MLite", "Willie Weeks"),
    "In Your Heart": ("레이, Rick Bridges", "Rick Bridges, Steven Deevan, 레이", "Steven Deevan"),
    "Force": ("김혜인 (Artiffect)", "Dwayne Abernathy Jr., Jazelle Rodriguez, Ido Nadjar, MLite", "Dem Jointz, Ido Nadjar"),
    "Looks Can Kill": ("Gaeko, 서지음, Lil Cherry, 레이, Rick Bridges", "Charles Roberts Nelsen, BAVA, Ashley Fulton, Jason Hahs, MLITE", "Inverness, BAVA, Ashley Fulton"),
    "Mirror Mirror": ("서지음", "Joshua Linne, Nikolay Mohr, Blush Davis, Miranda Glory Inzunza, Natania Lalwani, MLITE", "FriendsFromCollege"),
    "SNAKESKIN": ("서지음", "Jack Brady, Jordan Roman, Kristine Bogan, Lauren Aquilina, MLITE", "The Wavys"),
    "CRUMBS": ("이스란, 오메가사피엔, Lil Cherry, 조윤경, 가을, 리즈", "Jhune, Evan Gartner, Gabriella Grombacher, MLITE", "Jhune, Evan Gartner"),
    "Girls Girls Girls": ("서지음", "Kevin Hickey, Samuel Robert Knowles, Alna Hofmeyr, CASTLE, Sarah Hudson, MLITE", "Zhone, Karma Kid"),
    "Glow Motion": ("조윤경", "Zara Larsson, Caila Betsy Nell Thompson Hannant, Margo Wildman, MLITE", "Caila Betsy Nell Thompson Hannant, Margo Wildman"),
    "I Do Me": ("", "Jinooya Makes", "Jinooya Makes"),
    "DANCING ALONE": ("", "Jinooya Makes", "Jinooya Makes"),
    "404 (New Era)": ("", "Byul Yun", "Byul Yun"),
    "All Night (Feat. Saweetie)": ("Brian Lee, Elof Loelv, Jonathan Sloan, Aino Jawo, Caroline Hjelt, Luke Steele, Nick Littlemore", "Brian Lee, Elof Loelv, Jonathan Sloan, Aino Jawo, Caroline Hjelt, Luke Steele, Nick Littlemore", "Brian Lee, Elof Loelv"),
    "Sunny Day": ("Zozo(ELDORADO), 손가을(ELDORADO)", "장원(ELDORADO), Scarlett Nguyen, 박기왕", "장원(ELDORADO), 박기왕"),
}


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9가-힣]+", "", value.lower())


def photo_category(title: str) -> str:
    text = title.lower()
    if any(token in text for token in ("jacket", "cover", "앨범", "재킷")):
        return "jacket"
    if any(token in text for token in ("concept", "teaser", "photoshoot", "photo shoot", "콘셉트", "컨셉", "티저", "jacket")):
        return "concept"
    return "activity"


def official_video(video: dict) -> bool:
    channel = str(video.get("channel") or "")
    return channel in OFFICIAL_CHANNELS or channel.startswith("STARSHIP") or channel.startswith("IVE") or channel.startswith("KiiiKiii")


def load_contents() -> list[dict]:
    if not CONTENTS.exists():
        return []
    return json.loads(CONTENTS.read_text(encoding="utf-8"))


def album_needles(item: dict) -> list[str]:
    titles = [item["title"], *[track["title"] for track in item["tracks"]]]
    return [norm(title) for title in titles if title]


def build_photos(albums: list[dict], videos: list[dict]) -> list[dict]:
    photos: list[dict] = []
    official = [video for video in videos if official_video(video) and not video.get("shorts")]
    for item in albums:
        meta = ALBUM_META[item["id"]]
        source_name = "STARSHIP Entertainment Official"
        source = f"{source_name} X / Instagram / YouTube / Melon"
        photos.append(
            {
                "id": f"{item['id']}-jacket",
                "album_id": item["id"],
                "group": item["group"],
                "album": item["title"],
                "version": "Official jacket",
                "released": item["released"],
                "source": "Apple Music / Melon official artwork · STARSHIP Entertainment",
                "keywords": [item["group"], item["title"], *item["members"]],
                "query": next((t["title"] for t in item["tracks"] if t["title_track"]), item["title"]),
                "scope": "jacket",
                "category": "jacket",
                "member": None,
                "image": item["cover"],
                "video_id": None,
            }
        )
        for version in meta["versions"]:
            photos.append(
                {
                    "id": f"{item['id']}-jacket-{norm(version)}",
                    "album_id": item["id"],
                    "group": item["group"],
                    "album": item["title"],
                    "version": f"{version} Official jacket",
                    "released": item["released"],
                    "source": source,
                    "keywords": [item["group"], item["title"], version, *item["members"]],
                    "query": f"{item['title']} {version}",
                    "scope": "jacket",
                    "category": "jacket",
                    "member": None,
                    "image": item["cover"],
                    "video_id": None,
                }
            )
        needles = album_needles(item)
        matched = []
        for video in official:
            title = str(video.get("title") or "")
            hay = norm(title)
            if item["group"] == "IVE" and "ive" not in hay and "아이브" not in title:
                if not any(member in title for member in item["members"]):
                    continue
            if item["group"] == "KiiiKiii" and "kiiikiii" not in hay and "키키" not in title:
                continue
            if any(needle and needle in hay for needle in needles):
                matched.append(video)
        matched.sort(key=lambda video: video.get("date") or "", reverse=True)
        seen = set()
        for video in matched[:36]:
            video_id = video.get("video_id")
            if not video_id or video_id in seen:
                continue
            seen.add(video_id)
            title = str(video.get("title") or "")
            members = [name for name in item["members"] if name in str(video.get("member") or "") or name in title]
            member = members[0] if len(members) == 1 else None
            category = photo_category(title)
            photos.append(
                {
                    "id": f"{item['id']}-{video_id}",
                    "album_id": item["id"],
                    "group": item["group"],
                    "album": item["title"],
                    "version": title,
                    "released": video.get("date") or item["released"],
                    "source": f"{video.get('channel') or source_name} Official YouTube",
                    "keywords": [item["group"], item["title"], category, *members],
                    "query": title,
                    "scope": "member" if member else "group",
                    "category": category,
                    "member": member,
                    "image": video.get("thumbnail_url") or f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
                    "video_id": video_id,
                }
            )
    photos.sort(key=lambda photo: (photo["released"], photo["id"]), reverse=True)
    return photos


for item in MUSIC["albums"]:
    meta = ALBUM_META[item["id"]]
    item["description"] = meta["description"]
    item["sales"] = meta.get("sales", "")
    item["certification"] = meta.get("certification", "")
    item["genre"] = meta.get("genre", item["genre"])
    item["agency"] = meta.get("agency", item["agency"])
    item["distributor"] = meta.get("distributor", item["distributor"])
    if item["group"] in MEMBER_ORDER and item["lane"] == "group":
        item["members"] = MEMBER_ORDER[item["group"]]
    for row in item["tracks"]:
        credit = CREDITS.get(row["title"])
        if credit:
            row["lyrics"], row["composer"], row["arranger"] = credit

MUSIC["albums"].sort(key=lambda item: (item["released"], item["title"]), reverse=True)
MUSIC["photos"] = build_photos(MUSIC["albums"], load_contents())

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
        {"date": "2026-12", "group": "KiiiKiii", "member": None, "text": "KiiiKiii, AAA Best Artist · KGMA Grand Honor's Choice"},
        {"date": "2026-11-15", "group": "IVE", "member": None, "text": "BANG BANG, Melon Music Awards 올해의 노래"},
        {"date": "2026-08-10", "group": "KiiiKiii", "member": None, "text": "WhyKiiiKiii 발매, 타이틀곡 Pop Off Pop Off"},
        {"date": "2026-07-31", "group": "IVE", "member": "안유진", "text": "안유진, 청룡시리즈어워즈 OST 인기상 · 슬픈 짠맛"},
        {"date": "2026-02-23", "group": "IVE", "member": None, "text": "REVIVE+ 발매, BLACKHOLE · BANG BANG"},
        {"date": "2026-01-26", "group": "KiiiKiii", "member": None, "text": "Delulu Pack 발매, 404 (New Era) 음방 3관왕"},
        {"date": "2025-12", "group": "IVE", "member": "장원영", "text": "장원영, AAA 아시아 셀러브리티상"},
        {"date": "2025-12", "group": "IVE", "member": None, "text": "REBEL HEART, AAA 올해의 노래"},
        {"date": "2025-08-06", "group": "KiiiKiii", "member": None, "text": "DANCING ALONE, The Show 1위"},
        {"date": "2025-04-05", "group": "KiiiKiii", "member": None, "text": "I DO ME, Show! Music Core 첫 1위"},
        {"date": "2025-03-24", "group": "KiiiKiii", "member": None, "text": "KiiiKiii 데뷔, UNCUT GEM · I DO ME · BTG"},
        {"date": "2024-07-19", "group": "IVE", "member": "안유진", "text": "안유진, 청룡시리즈어워즈 WHY NOT상"},
        {"date": "2024-12", "group": "IVE", "member": "장원영", "text": "장원영, AAA 아시아 셀러브리티상 · 퀸 오브 AAA"},
        {"date": "2023-12-02", "group": "IVE", "member": None, "text": "I've IVE, Melon Music Awards 올해의 앨범"},
        {"date": "2023-12", "group": "IVE", "member": "장원영", "text": "장원영, AAA 아시아 셀러브리티상"},
        {"date": "2022-12", "group": "IVE", "member": None, "text": "LOVE DIVE, MMA · MAMA · AAA 올해의 노래 및 신인상"},
        {"date": "2022-11-26", "group": "IVE", "member": None, "text": "LOVE DIVE, Melon Music Awards 올해의 노래"},
        {"date": "2021-12-31", "group": "IVE", "member": "장원영", "text": "장원영, KBS 연예대상 베스트 커플상"},
        {"date": "2021-12-01", "group": "IVE", "member": None, "text": "IVE 데뷔, ELEVEN"},
    ],
    "shows": [
        {"group": "KiiiKiii", "song": "404 (New Era)", "wins": 3, "date": "2026-02-14", "query": "404 (New Era)"},
        {"group": "IVE", "song": "XOXZ", "wins": 5, "date": "2025-09-07", "query": "XOXZ"},
        {"group": "KiiiKiii", "song": "DANCING ALONE", "wins": 1, "date": "2025-08-12", "query": "DANCING ALONE"},
        {"group": "IVE", "song": "ATTITUDE", "wins": 4, "date": "2025-02-16", "query": "ATTITUDE"},
        {"group": "IVE", "song": "REBEL HEART", "wins": 11, "date": "2025-01-26", "query": "REBEL HEART"},
        {"group": "IVE", "song": "Baddie", "wins": 5, "date": "2023-10-29", "query": "Baddie"},
        {"group": "IVE", "song": "Either Way", "wins": 1, "date": "2023-10-20", "query": "Either Way"},
        {"group": "IVE", "song": "I AM", "wins": 9, "date": "2023-04-23", "query": "I AM"},
        {"group": "IVE", "song": "Kitsch", "wins": 2, "date": "2023-04-02", "query": "Kitsch"},
        {"group": "IVE", "song": "After LIKE", "wins": 14, "date": "2022-09-18", "query": "After LIKE"},
        {"group": "IVE", "song": "LOVE DIVE", "wins": 10, "date": "2022-05-01", "query": "LOVE DIVE"},
        {"group": "KiiiKiii", "song": "I DO ME", "wins": 1, "date": "2025-04-05", "query": "I DO ME"},
        {"group": "IVE", "song": "ELEVEN", "wins": 13, "date": "2022-01-09", "query": "ELEVEN"},
    ],
    "awards": [
        {"year": 2026, "date": "2026-12", "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "member": None, "award": "Best Artist", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii AAA 2026"},
        {"year": 2026, "date": "2026-12", "ceremony": "Korea Grand Music Awards", "group": "KiiiKiii", "member": None, "award": "Grand Honor's Choice", "work": "KiiiKiii", "grade": "Daesang", "query": "KiiiKiii KGMA"},
        {"year": 2026, "date": "2026-11-15", "ceremony": "Melon Music Awards", "group": "IVE", "member": None, "award": "Song of the Year", "work": "BANG BANG", "grade": "Daesang", "query": "BANG BANG MMA"},
        {"year": 2026, "date": "2026-11-15", "ceremony": "Melon Music Awards", "group": "IVE", "member": None, "award": "Best Female Group", "work": "IVE", "grade": "Bonsang", "query": "IVE MMA 2026"},
        {"year": 2026, "date": "2026-07-31", "ceremony": "청룡시리즈어워즈", "group": "IVE", "member": "안유진", "award": "OST 인기상", "work": "슬픈 짠맛", "grade": "Bonsang", "query": "안유진 OST 인기상 청룡시리즈어워즈"},
        {"year": 2026, "date": "2026-01", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Best Album", "work": "IVE EMPATHY", "grade": "Bonsang", "query": "REBEL HEART Golden Disc"},
        {"year": 2026, "date": "2026-01", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Best Digital Song", "work": "REBEL HEART", "grade": "Bonsang", "query": "REBEL HEART Golden Disc"},
        {"year": 2026, "date": "2026-01", "ceremony": "Seoul Music Awards", "group": "KiiiKiii", "member": None, "award": "Bonsang", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii Seoul Music Awards"},
        {"year": 2026, "date": "2026-01", "ceremony": "The Fact Music Awards", "group": "KiiiKiii", "member": None, "award": "Artist of the Year", "work": "KiiiKiii", "grade": "Bonsang", "query": "KiiiKiii TMA"},
        {"year": 2025, "date": "2025-12", "ceremony": "Asia Artist Awards", "group": "IVE", "member": None, "award": "Song of the Year", "work": "REBEL HEART", "grade": "Daesang", "query": "REBEL HEART AAA"},
        {"year": 2025, "date": "2025-12", "ceremony": "Asia Artist Awards", "group": "IVE", "member": "장원영", "award": "아시아 셀러브리티상", "work": "장원영", "grade": "Bonsang", "query": "장원영 AAA"},
        {"year": 2025, "date": "2025-12", "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "member": None, "award": "Rookie of the Year", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii AAA"},
        {"year": 2025, "date": "2025-12", "ceremony": "Asia Artist Awards", "group": "KiiiKiii", "member": None, "award": "Best Performance", "work": "I Do Me", "grade": "Bonsang", "query": "I Do Me AAA"},
        {"year": 2025, "date": "2025-11", "ceremony": "Melon Music Awards", "group": "KiiiKiii", "member": None, "award": "Best Music Video", "work": "I Do Me", "grade": "Bonsang", "query": "I Do Me MMA"},
        {"year": 2025, "date": "2025-11", "ceremony": "MAMA", "group": "IVE", "member": None, "award": "Favorite Female Group", "work": "IVE", "grade": "Bonsang", "query": "IVE MAMA 2025"},
        {"year": 2025, "date": "2025-10", "ceremony": "The Fact Music Awards", "group": "IVE", "member": None, "award": "Artist of the Year", "work": "IVE", "grade": "Daesang", "query": "IVE TMA"},
        {"year": 2025, "date": "2025-08", "ceremony": "K-WORLD DREAM AWARDS", "group": "IVE", "member": None, "award": "K-World Best Artist", "work": "IVE", "grade": "Daesang", "query": "IVE K-WORLD"},
        {"year": 2025, "date": "2025-08", "ceremony": "K-WORLD DREAM AWARDS", "group": "KiiiKiii", "member": None, "award": "Super Rookie Award", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii K-WORLD"},
        {"year": 2025, "date": "2025-01", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Best Album", "work": "IVE SWITCH", "grade": "Bonsang", "query": "HEYA Golden Disc"},
        {"year": 2025, "date": "2025-01", "ceremony": "Seoul Music Awards", "group": "KiiiKiii", "member": None, "award": "Rookie of the Year", "work": "KiiiKiii", "grade": "Rookie", "query": "KiiiKiii Seoul Music Awards"},
        {"year": 2024, "date": "2024-12", "ceremony": "Asia Artist Awards", "group": "IVE", "member": "장원영", "award": "아시아 셀러브리티상", "work": "장원영", "grade": "Bonsang", "query": "장원영 AAA 2024"},
        {"year": 2024, "date": "2024-12", "ceremony": "Asia Artist Awards", "group": "IVE", "member": "장원영", "award": "퀸 오브 AAA", "work": "장원영", "grade": "Daesang", "query": "장원영 퀸 오브 AAA"},
        {"year": 2024, "date": "2024-07-19", "ceremony": "청룡시리즈어워즈", "group": "IVE", "member": "안유진", "award": "WHY NOT상", "work": "크라임씬 리턴즈", "grade": "Bonsang", "query": "안유진 청룡시리즈어워즈"},
        {"year": 2024, "date": "2024-01", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Best Album", "work": "I'VE MINE", "grade": "Bonsang", "query": "I AM Golden Disc"},
        {"year": 2024, "date": "2024-01", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Best Digital Song", "work": "I AM", "grade": "Bonsang", "query": "I AM Golden Disc"},
        {"year": 2023, "date": "2023-12-02", "ceremony": "Melon Music Awards", "group": "IVE", "member": None, "award": "Album of the Year", "work": "I've IVE", "grade": "Daesang", "query": "I've IVE MMA"},
        {"year": 2023, "date": "2023-12", "ceremony": "Asia Artist Awards", "group": "IVE", "member": "장원영", "award": "아시아 셀러브리티상", "work": "장원영", "grade": "Bonsang", "query": "장원영 AAA 2023"},
        {"year": 2023, "date": "2023-01-07", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE Golden Disc"},
        {"year": 2023, "date": "2023-01-07", "ceremony": "Golden Disc Awards", "group": "IVE", "member": None, "award": "Rookie Artist of the Year", "work": "IVE", "grade": "Rookie", "query": "IVE Golden Disc"},
        {"year": 2023, "date": "2023-01", "ceremony": "Seoul Music Awards", "group": "IVE", "member": None, "award": "Bonsang", "work": "IVE", "grade": "Bonsang", "query": "IVE Seoul Music Awards"},
        {"year": 2022, "date": "2022-12-13", "ceremony": "Asia Artist Awards", "group": "IVE", "member": None, "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE AAA"},
        {"year": 2022, "date": "2022-12-13", "ceremony": "Asia Artist Awards", "group": "IVE", "member": None, "award": "Rookie of the Year", "work": "IVE", "grade": "Rookie", "query": "IVE AAA 2022"},
        {"year": 2022, "date": "2022-11-29", "ceremony": "MAMA", "group": "IVE", "member": None, "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE MAMA"},
        {"year": 2022, "date": "2022-11-29", "ceremony": "MAMA", "group": "IVE", "member": None, "award": "Best New Female Artist", "work": "IVE", "grade": "Rookie", "query": "IVE MAMA 2022"},
        {"year": 2022, "date": "2022-11-26", "ceremony": "Melon Music Awards", "group": "IVE", "member": None, "award": "Song of the Year", "work": "LOVE DIVE", "grade": "Daesang", "query": "LOVE DIVE MMA"},
        {"year": 2022, "date": "2022-11-26", "ceremony": "Melon Music Awards", "group": "IVE", "member": None, "award": "Best New Artist", "work": "IVE", "grade": "Rookie", "query": "IVE MMA 2022"},
        {"year": 2021, "date": "2021-12-31", "ceremony": "KBS 연예대상", "group": "IVE", "member": "장원영", "award": "베스트 커플상", "work": "장원영 · 성훈", "grade": "Bonsang", "query": "장원영 KBS 연예대상"},
    ],
}


AWARD_MEDIA = {
    ("2026-12", "Korea Grand Music Awards", "KiiiKiii", None, "Grand Honor's Choice"): "g9L_o6iI9qw",
    ("2026-12", "Asia Artist Awards", "KiiiKiii", None, "Best Artist"): "9wpcUNoY0LQ",
    ("2026-11-15", "Melon Music Awards", "IVE", None, "Song of the Year"): "sU_Tx1i5Q5s",
    ("2026-11-15", "Melon Music Awards", "IVE", None, "Best Female Group"): "ZPmXP5qRQpM",
    ("2026-07-31", "청룡시리즈어워즈", "IVE", "안유진", "OST 인기상"): "nNQgaWSApdE",
    ("2026-01", "The Fact Music Awards", "KiiiKiii", None, "Artist of the Year"): "QgRO9LY-cE0",
    ("2026-01", "Seoul Music Awards", "KiiiKiii", None, "Bonsang"): "ZcytUj3Q-Uc",
    ("2026-01", "Golden Disc Awards", "IVE", None, "Best Digital Song"): "A6e5DEU3mtA",
    ("2026-01", "Golden Disc Awards", "IVE", None, "Best Album"): "BEPK6kO4NJU",
    ("2025-12", "Asia Artist Awards", "IVE", "장원영", "아시아 셀러브리티상"): "R5iqj6vMJ2U",
    ("2025-12", "Asia Artist Awards", "IVE", None, "Song of the Year"): "aQneVhxfa14",
    ("2025-12", "Asia Artist Awards", "KiiiKiii", None, "Rookie of the Year"): "NSHLCM8MNss",
    ("2025-12", "Asia Artist Awards", "KiiiKiii", None, "Best Performance"): "uQzlCzm5euQ",
    ("2025-11", "Melon Music Awards", "KiiiKiii", None, "Best Music Video"): "91xQIsWZ6ds",
    ("2025-11", "MAMA", "IVE", None, "Favorite Female Group"): "9-b3gN547lk",
    ("2025-10", "The Fact Music Awards", "IVE", None, "Artist of the Year"): "R7mPdrky-js",
    ("2025-08", "K-WORLD DREAM AWARDS", "KiiiKiii", None, "Super Rookie Award"): "gBHV4L4acpY",
    ("2025-08", "K-WORLD DREAM AWARDS", "IVE", None, "K-World Best Artist"): "hopYX3IyY9s",
    ("2025-01", "Seoul Music Awards", "KiiiKiii", None, "Rookie of the Year"): "g_ts6iSpvwM",
    ("2025-01", "Golden Disc Awards", "IVE", None, "Best Album"): "4FYHPWYRhcA",
    ("2024-12", "Asia Artist Awards", "IVE", "장원영", "퀸 오브 AAA"): "7W20_VLSoT8",
    ("2024-12", "Asia Artist Awards", "IVE", "장원영", "아시아 셀러브리티상"): "7W20_VLSoT8",
    ("2024-07-19", "청룡시리즈어워즈", "IVE", "안유진", "WHY NOT상"): None,
    ("2024-01", "Golden Disc Awards", "IVE", None, "Best Album"): "M_viEhcSKIY",
    ("2024-01", "Golden Disc Awards", "IVE", None, "Best Digital Song"): "D2NZGW4IZVg",
    ("2023-12-02", "Melon Music Awards", "IVE", None, "Album of the Year"): "mwGOjdXTO_c",
    ("2023-12", "Asia Artist Awards", "IVE", "장원영", "아시아 셀러브리티상"): "w2L0_uI6IuI",
    ("2023-01-07", "Golden Disc Awards", "IVE", None, "Song of the Year"): "AfwY1-__uUA",
    ("2023-01-07", "Golden Disc Awards", "IVE", None, "Rookie Artist of the Year"): "EKA6UQPGu8g",
    ("2023-01", "Seoul Music Awards", "IVE", None, "Bonsang"): "zeI_PMXAkT0",
    ("2022-12-13", "Asia Artist Awards", "IVE", None, "Song of the Year"): "zug4Ui3heBY",
    ("2022-12-13", "Asia Artist Awards", "IVE", None, "Rookie of the Year"): "6uEZX_W6SjQ",
    ("2022-11-29", "MAMA", "IVE", None, "Song of the Year"): "weqhhjkXSWc",
    ("2022-11-29", "MAMA", "IVE", None, "Best New Female Artist"): "v48KcACA8SE",
    ("2022-11-26", "Melon Music Awards", "IVE", None, "Song of the Year"): "xzF-V3gnZ2w",
    ("2022-11-26", "Melon Music Awards", "IVE", None, "Best New Artist"): "KGCDS2aPzp0",
    ("2021-12-31", "KBS 연예대상", "IVE", "장원영", "베스트 커플상"): "CCd7BfvR0Vk",
}

SHOW_MEDIA = {
    "404 (New Era)": "RVpaoTTLpqs",
    "XOXZ": "1IyPs5rrm00",
    "DANCING ALONE": "CVXhNl7_gac",
    "I DO ME": "p62zqzh3NB8",
    "ATTITUDE": "rzPgQkttskw",
    "REBEL HEART": "FbvOiPh0Cvo",
    "Baddie": "Da4P2uT4mVc",
    "Either Way": "yFicHTXYilA",
    "I AM": "5MGr54kHBQk",
    "Kitsch": "pG6iaOMV46I",
    "After LIKE": "t54Gss-3ToU",
    "LOVE DIVE": "vvuixnDBgEI",
    "ELEVEN": "1d_TUKsCnJs",
}

GROUP_COVER = {"IVE": "/covers/ive-ive.jpg", "KiiiKiii": "/covers/kiii-uncut.jpg"}


def attach_award_media(videos: list[dict]) -> None:
    by_id = {video.get("video_id"): video for video in videos if video.get("video_id")}

    def apply(item: dict, video_id: str | None) -> None:
        match = by_id.get(video_id) if video_id else None
        fallback = GROUP_COVER.get(item["group"], "/covers/ive-ive.jpg")
        item["video_id"] = match.get("video_id") if match else None
        item["image"] = (match.get("thumbnail_url") if match else None) or (
            f"https://i.ytimg.com/vi/{match['video_id']}/hqdefault.jpg" if match else fallback
        )
        item["source"] = f"{match.get('channel')} Official" if match else "STARSHIP Entertainment Official"
        item["youtube"] = (
            f"https://www.youtube.com/watch?v={match['video_id']}"
            if match
            else f"https://www.youtube.com/results?search_query={item['query']}"
        )

    for item in AWARDS["awards"]:
        key = (item["date"], item["ceremony"], item["group"], item.get("member"), item["award"])
        apply(item, AWARD_MEDIA.get(key))
    for item in AWARDS["shows"]:
        apply(item, SHOW_MEDIA.get(item["song"]))
    AWARDS["timeline"].sort(key=lambda item: item["date"], reverse=True)
    AWARDS["shows"].sort(key=lambda item: item["date"], reverse=True)
    AWARDS["awards"].sort(key=lambda item: (item["date"], item["ceremony"], item["award"]), reverse=True)


def main() -> None:
    DATA.mkdir(exist_ok=True)
    videos = load_contents()
    attach_award_media(videos)
    (DATA / "music-archive.json").write_text(json.dumps(MUSIC, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not (DATA / "chart-rankings.json").exists():
        (DATA / "chart-rankings.json").write_text(json.dumps(CHARTS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    awards_path = DATA / "awards-archive.json"
    if not awards_path.exists():
        awards_path.write_text(json.dumps(AWARDS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

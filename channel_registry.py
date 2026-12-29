"""Who is allowed to publish into the archive, decided by channel id.

A channel *name* is not evidence. ``STARSHIP`` uploads for every act it manages,
``KBS Kpop`` uploads for every artist on its show, and a fan re-upload can call
itself ``IVE`` - three different meanings behind one word. The id YouTube reports
in ``snippet.channelId`` has one meaning, so this registry keys on ids only.

Four kinds, and the default for anything unlisted is quarantine:

``OFFICIAL``  the group, its label-generated Topic/VEVO channels, the agency, the
              two member channels and the archive operator. These may be shown as
              official work.
``EXTERNAL``  broadcasters, radio, web shows, magazines, awards, brands and
              distributors. They publish *about* the groups, so they stay in the
              archive but never as official.
``FAN``       fan crews that shoot their own fancams. They publish *about* the
              groups from a fan seat, so they are neither official nor external;
              a row is admitted only when its own title is a fancam of the group
              and it carries no live broadcast (``fan_lane.py``). Fan edits,
              re-uploads and clips cut from a fan's live stay quarantine.
``QUARANTINE`` re-uploads, impostors, other artists, and any id nobody has
              reviewed yet. Held in ``data/quarantine.json`` until a human adds
              the id here.

Every entry carries the handle it was verified under, so a review can re-check the
channel instead of trusting a title.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

Kind = Literal["official", "external", "fan", "quarantine"]

OFFICIAL = "official"
EXTERNAL = "external"
FAN = "fan"
QUARANTINE = "quarantine"

# channel_id -> (kind, group or None, label, handle)
OFFICIAL_CHANNELS: dict[str, dict] = {
    "UC-Fnix71vRP64WXeo0ikd0Q": {"group": "IVE", "label": "IVE", "handle": "@ivestarship"},
    "UCaHwGJXFb28TekZMf7iFg5Q": {"group": "KiiiKiii", "label": "KiiiKiii", "handle": "@kiiikiii_starship"},
    "UC_4Y1QqJr60C5Z7-eQWy-mw": {"group": "IVE", "label": "IVE - Topic", "handle": ""},
    "UCfCiP0obFQZOB6fJqN-eF8A": {"group": "KiiiKiii", "label": "KiiiKiii - Topic", "handle": ""},
    "UCuual7Iwv7s-hiZWsdyTqyg": {"group": "IVE", "label": "IVEVEVO", "handle": "@iveofficialvevo"},
    "UCe_oTYByLWQYCUmgmOMU_xw": {"group": "IVE", "label": "official IZ*ONE", "handle": "@officializone"},
    "UCYDmx2Sfpnaxg488yBpZIGg": {"group": None, "label": "STARSHIP", "handle": "@starship_official"},
    "UCCy_q-N7F2FOIZ6ZggHIAKg": {"group": "IVE", "label": "Sony Music (Japan)", "handle": "@sonymusicjapan"},
    "UC4ZF3-w9ENwXTczPPZG6fng": {"group": "IVE", "label": "따라해볼레이", "handle": "@follow_rei"},
    "UCEfXdXf6rDt-X59JjrpeenA": {"group": "IVE", "label": "가을의 온도", "handle": "@gaeul_mood"},
    "UCrc2h8rVQ8reval5l8bYzcw": {"group": None, "label": "전지적시청자의시점", "handle": "@omniscient_viewpoint"},
}

# Channels that carry many artists. They stay, they are just never official.
EXTERNAL_CHANNELS: dict[str, str] = {
    # terrestrial, cable and music-show channels
    "UCeLPm9yH_a_QH8n6445G-Ow": "KBS Kpop",
    "UCe52oeb7Xv_KaJsEzcKXJJg": "MBCkpop",
    "UCTQVIXvcHrR9jYoJ6qaBAow": "M2",
    "UCS_hnpJLQTvBkqALgapi_4g": "SBSKPOP X INKIGAYO",
    "UCM3jwNRfl5-W8VzgT6DsaEQ": "SBSKPOP ZOOM",
    "UCbD8EppRX3ZwJSou-TVo90A": "Mnet K-POP",
    "UC78PMQprrZTbU0IlMDsYZPw": "tvN Joy",
    "UC5BMQOsAB8hKUyHu9KI6yig": "KBS WORLD TV",
    "UCPde4guD9yFBRzkxk2PatoA": "ALL THE K-POP",
    "UCEIi7zFR_wE23jFncVtd6-A": "STUDIO CHOOM",
    "UCqq-ovGE01ErlXakPihhKDA": "1theK Originals",
    "UCQ2O-iftmnlfrBuNsUUTofQ": "채널십오야",
    "UCOHM2N1YQdb-cHWxJxwBMLQ": "아는형님 Knowingbros",
    "UCmjNKt6kITwaZTqvWuaSPLg": "SBS Entertainment",
    "UCesY-UN9tgibpFJ-lw3y_1A": "Golden Disc",
    "UCF3UEVPt5zZTlBVJwDG317g": "JTBC Voyage",
    "UCwNVDlUgdBlmVWRPy4Nk0Dw": "샾잉 #ing",
    "UCWYzc_p0GgfCepIWDHGFmEg": "디글 :Diggle",
    "UCepUWUpH45hRTi-QePdq1Bg": "Mnet TV",
    "UCsRIHt5FkbGc6cQtCxt-ufA": "tvN D ENT",
    "UCKNZsAeQXpvI-Mpoc0ZKhsA": "Mhz 므흐즈: MBC RADIO",
    "UCpBlDSUyOpP1WqWVJxZpGLg": "멜론 Melon",
    "UCTnafh2iyIWh7MhcGBmGU0g": "놀라운 토요일 Amazing Saturday",
    "UCIYOI59PWwwOtsXmTnLOp_w": "ASIA ARTIST AWARDS 스타뉴스",
    "UCoRXPcv8XK5fAplLbk9PTww": "THE K-POP",
    "UCB9e3pof1o83aa0kkaoeJGA": "it's Live",
    "UCU31L3bxdzSFTu2PyfJteBA": "KLAP ENTERTAINMENT",
    "UCiBr0bK06imaMbLc8sAEz0A": "MBCentertainment",
    "UCFL1sCAksD6_7JIZwwHcwjQ": "JTBC Entertainment",
    "UC70u2e8gK14R7QfFs7ehNDw": "MBC WORLD",
    "UCK1sVuXaDvJeNwl9noN5nOA": "KBS Entertain",
    "UCAmff0euQRf6RwVlbB8PLMw": "SBS Radio 에라오",
    "UCbVRtqsTmYh1xhrDSTfSQLg": "KBS CoolFM",
    "UC9LcN9O8amxNcfu0fwGqwgQ": "MUPLY 뮤플리",
    "UC2aul0Y3jUJ9sMzOhWPT9AA": "KCON official",
    "UCSG0f3bvUvbSle58ETp9z2w": "아이돌 라디오 유니버스",
    "UCtCiO5t2voB14CmZKTkIzPQ": "딩고 뮤직 / dingo music",
    "UCaKod3X1Tn4c7Ci0iUKcvzQ": "런닝맨 - 스브스 공식 채널",
    "UCcOYEm78CpaZQvPE6LtoSeA": "SBS",
    "UCnvajgaZO1bjqLpQ6l77lcg": "Spotify Korea",
    "UCR5cyf8hncN_AaQPfmvmlgA": "KBS 레전드 케이팝",
    "UCiwQRG2sCcfjKkgxMEdJGPg": "엠뚜루마뚜루",
    "UC9zY_E8mcAo_Oq772LEZq8Q": "THE FIRST TAKE",
    "UCru-NhkqWnxg7-b5Q579YfA": "아이돌 인간극장",
    "UCed3O-T9sAYz3ICY7IHtZuA": "DICON",
    "UC7i6r7XiJO5i9H_rgIeZTSA": "THE FACT MUSIC AWARDS",
    "UC3m0s5XAQydCtbLHc8j1Uog": "KBS 한국방송",
    "UC1reoal0esOCQkomB97e9wQ": "디스패치 / Dispatch",
    "UC-uIpGINZDL-VIHQQzJW8jw": "TEO 테오",
    "UC2DHU9RPlx9DpY0pMfL7jBg": "VOGUE KOREA",
    "UCchRZl7m_2EZgY60m9qNPDg": "엘르 코리아_ELLE KOREA",
    "UCyXJn8q5OhIumMo4759921Q": "KGMA_OFFICIAL",
    "UC1HWc_zvrY3WQdOAPiAMsFA": "Mnet Plus",
    "UCYyLIlOJyqkAFKlVjzX5img": "MBN Entertainment",
    "UCUsLcIQq0poAfOxRyJbxlLA": "돌고래유괴단",
    "UC_vrqgb3YLoe2MYSJm2aO-A": "KBS WORLD Latino",
    "UCGsJRpGI3iFpf0lIUIgbsBw": "KBS StarTV: 인물사전",
    "UCjO3ji06DxmTM1RrzLVwmkA": "W KOREA",
    "UCcwtrNEHqIKU_1-w6Se1i_w": "Harper's BAZAAR Korea",
    "UCUyfkq9e9ZfPzxOW5WQ9rzQ": "MMTG 문명특급",
    # web shows, radio and press
    "UC64aGo-8uz1dndBAB3VtL2w": "집대성",
    # Kept by an earlier review: external Berriz and Bubble LIVE re-uploads are blocked, its own
    # cuts stay (see tests/berriz-source.test.mjs).
    "UCCAWHeiy1vOexwlLVz_lHWw": "KiiiKiiiD",
    "UCRMA_Nb5VF-YoWApSVeXPVA": "디글 클래식 :Diggle Classic",
    "UCwx6n_4OcLgzAGdty0RWCoA": "워크맨-Workman",
    "UCDIB1DOwPPe58M2fHPyVVDA": "올스",
    "UCsIoa5Hcc4qBKNzVcEcBxXA": "스브스 트렌즈",
    "UCweOkPb1wVVH0Q0Tlj4a5Pw": "1theK (원더케이)",
    "UCVyhgRCO6WREp3-3dL1-odQ": "네이버 NOW.",
    "UCAP8OK0GHFbnL5OkY3j04Xw": "ENA 이엔에이",
    "UC3QsCXXj8b3uu9Elki3TE3A": "존이냐박이냐",
    "UCz2Ck-Rz3zKqcVpMXe2h1hQ": "들어봐! 유리의 숲",
    "UC5xLohcPE65Y-U62X6snmRQ": "빠더너스 BDNS",
    "UC9sWXYfsfyG1A9oNGIe1Gjw": "스튜디오슬램",
    "UCrAhzG4rf642oTUCpdyo5Vw": "동네친구 강나미",
    "UCiEEF51uRAeZeCo8CJFhGWw": "Netflix Korea",
    "UC920m3pMPH45qztdhppZhwA": "유 퀴즈 온 더 튜브",
    "UC2KEmFk5uE9bYvxoHuUFH5g": "땡깡DanceKang",
    "UChdqwmHLPoL3UJmm9Fw-LsA": "차린건 쥐뿔도 없지만",
    "UCkinYTS9IHqOEwR1Sze2JTw": "SBS 뉴스",
    "UC9h7Az08limpxBK7ycxS-SA": "SBS Mandarin",
    "UCF4Wxdo3inmxP-Y59wXDsFw": "MBCNEWS",
    "UCcQTRi69dsVYHN3exePtZ1A": "KBS News",
    "UCvRIeQeTZDHRcqVZRu0XBug": "SBS 옛날 예능 - 빽능",
    "UCmbGE7Y2ov7pTBuUrkXgtTQ": "할명수",
    "UCnx4Fi4cmkLGDiFfZ311wWw": "스브스 예능맛집",
    "UC_6zPf4uuteHFFctnQtEaXQ": "ARIRANG K-POP",
    "UCPRUgAl_MV9PajsrG_BmT9w": "BuzzFeed Celeb",
    "UCZffS3HZmQz18zuCWStcfSA": "셰프 안성재",
    "UCn_T9wIiqniX99nxdLw_0OQ": "KODE 코드",
    "UCsU-I-vHLiaMfV_ceaYz5rQ": "JTBC News",
    "UCnFFOjljp1_sacTz7PfIIyg": "LeoJ Makeup",
    "UCw7ixHhCNLVW_By9i2pCDHg": "티티 스튜디오",
    "UCqBHshsO2gkR9G4nseGXEuA": "BURNT",
    "UCWaWvDRyhmSKOQWah7t7wuA": "일일칠 - 117",
    "UC-hcQbiwXaxt3SBz_jbFXJg": "백수근삼촌",
    "UCpjm6R2yqu1GZjYtsIiXR5w": "odg",
    "UCHI--ogXohWxjI0MecO-xUA": "KBS 슈퍼맨이 돌아왔다",
    "UCUj6rrhMTR9pipbAWBAMvUQ": "침착맨",
    "UChY4PXxJI0aJYsGT1X6INWA": "올끌 (All of MBClassic)",
    "UCtVbt1iTdo2koRu4q2jqMAw": "기자의 사심터뷰 SSTW",
    "UC7lb15P-Hux7A5gBuhCxtuQ": "MBCdrama",
    "UC3re3ueOE_6VZK85zlEUWFA": "SBS Catch",
    "UCYxx7W38NU8JmnU5QayUHIA": "울산MBC_뮤직",
    "UCbZvkG2uAgr6Oiva4FytscQ": "oricon",
    "UCQyxOz9CAWelhRbXYdKaWqA": "스타뉴스 STARPLUS",
    "UC5HpbZB-E-DzFpWZmVlcV9A": "KBS 해피투게더",
    "UC_6KWajhpTGG3LFpBLqkqXg": "NPOP",
    "UCtmqiS_54E4CgpEt9pNX9Rw": "스타뉴스 STARNEWS",
    "UC3egV8AyVrnwUEOkGZB-s2Q": "쑥쑥 SsookSsook",
    "UCw-kXdzxMdMdLNI0ZlFFbmA": "오늘의 주우재",
    "UCfLgOt6z5-2TLGDWCKm-9aQ": "내그그그그",
    "UCXrdAHPGE72mr7wUE3MZACA": "동그란송형준",
    "UCq7mWWbuRhxv0-rVK6bQ0TQ": "ggzz",
    "UCAJnnJPeWf45gPDuQ15-Z6w": "Zach Sang Show",
    "UC0v-tlzsn0QZwJnkiaUSJVQ": "REACT",
    "UCJFp8uSYCjXOMnkUyb3CQ3Q": "Tasty",
    "UC6X_tUVkx8O9UixT-B3yK5Q": "Audacy Music",
    "UCHfF8wFnipMeDpJf8OmMxDg": "FOX 11 Los Angeles",
    "UCZ2wHrgU2nr0CoO0KNSDV5g": "Live Nation",
    "UCQQxuGk_Nnxh2E41pSMOYwQ": "입만열면",
    "UCTcEu0jaf3DrsTjnGwwvsvA": "EPIK HIGH",
    "UC9cDAJjQw2xqNufPRTzMLwA": "APEC 2025 KOREA",
    "UCRbjtZUrNAQe7w5c03JCMXw": "민음사TV",
    "UCIvwq0KixXN8kW4Ml26ptYw": "광 gwang series",
    "UCHw9p667e9l0qoYfY8calaA": "유병재",
    "UCMDHzyo0wIUjKXho-icJDjw": "추성훈 ChooSungHoon",
    "UCv0XxWH9xVxZ8pNyRkEQg8Q": "딩고 스토리 / dingo story",
    "UCyNHdF4hMxHUFSsPbY24p6A": "미미미누",
    "UCfqVrM2cvwxG3-EvxbsN0KQ": "걍밍경",
    "UCRmm8763aqO0CoeLCA2jNSA": "ootb STUDIO",
    "UCR6KxFzwY0D8-lhcUns-Y5w": "이은지",
    "UCIoKLG1bmpB_NxwJJ4ZjSDg": "미연zip MIYEON",
    "UC1HHeTLXHMM5FiEyQpS1toA": "hello82",
    "UCK299tM2j86pzJ2AyGQqX3A": "채널S",
    "UCQIUpdrt5UOD2ykffc1wjBA": "하이슬기 Hi Seulgi",
    "UCoC-ZGuPCvJJrbcz9eMW8zw": "가비 걸 GABEE GIRL",
    "UCzpmbFPlNij2V8pIseMmQ2Q": "나래식",
    "UC3SyT4_WLHzN7JmHQwKQZww": "이지금 [IU Official]",
    "UC41bNMQ0SgVA9tfKjTtuPhg": "Studio 특",
    "UCYsCznFTNJ1UrAxjvz1nrOg": "콩알탄",
    "UCr7ZFxNlDvb3waeoTN1_3mA": "Teen Vogue",
    "UCAyvCxdhYV-Zg7PSGZJoQ2A": "스튜디오 썰",
    "UCGX5sP4ehBkihHwt5bs5wvg": "피식대학Psick Univ",
    "UC2tfQfxl_wmAosF4ES_zULw": "혜리",
    "UCrm9WNC28TyK41MUGGtywuw": "재친구(Jae friends) | ST7",
    "UCbCr1dWFedL5lMcRWthb_bA": "모비딕 Mobidic",
    "UCFzROUVlUhlk988sW2U8VXg": "9700 STUDIO",
    "UCDNvRZRgvkBTUkQzFoT_8rA": "뜬뜬 DdeunDdeun",
    "UC_U34UlsS9Mp5ZgvsEA7irw": "그것이 알고싶다",
    "UCftwRNsjfRo08xYE31tkiyw": "WIRED",
    "UCk-JTg4sjiascKX6ZM2-DEA": "DisneyMusicKoreaVEVO",
    "UCLzKdLArJQvW-D2dw6g5zAQ": "KBS WORLD English",
    "UCOOKj-kWvrsK8CDfHZTw9lw": "Pixid",
    "UCoe-0EVDJnjlSoPK8ygcGwQ": "김종국 GYM JONG KOOK",
    "UCV8Do0nwSrYP7lwPBS4LWpw": "ELLE",
    "UCYtjW8dGkaeHwrMiB01Xa_Q": "스튜디오 와플",
    "UCaZS_XwAu1yBMNoQDD1mR7g": "play 채널A",
    "UCxgK7alZj77Laqyii_9G_KA": "OOTV오오티비",
    "UChWM0DVm3iDT4HFbQkN6sPg": "Y magazine 와이매거진",
    "UCZf4ZESHAIuRtZ-eoMSL97A": "시즌비시즌 Season B Season",
    "UC2-LriIdFw4d-KKVyGvY96A": "팬바타 FANVATAR",
    "UCnWCV3SNQnrrOcABwLJd28A": "[철파엠] 김영철의 파워FM",
    "UCq_NshSNZ8pjuNsEr3PJtiw": "차린건 없지만",
    "UC3_ChjQfVqB8i5z-YmDmY_g": "DIVE Studios / 다이브 스튜디오",
    "UCSc2DcSzzjHgBn8Hg0KG7PA": "꼰대희",
    "UC9-21Edb2YUG10tYglTEuUA": "킅킅킅",
    "UCx4gTnBLHwIbOtsSXDCYg2A": "재정합니다 ParcJaeJung",
    "UCSV9cvLIaqLuVgIogwIEH9w": "효연의 레벨업",
    "UC_-LhZ8WyDSEHVLPlYp0tPg": "슥슥팡팡 스튜디오",
    "UC9kmlDcqksaOnCkC_qzGacA": "RISABAE",
    "UCs29NQY8SdvtjhxYxvy3Grg": "소유기 SOYOUGI",
    "UC9KedF_DfcnG2J_vqLJ08Vg": "샤랄라 스튜디오",
    "UCqEDJgzI5vCrXgYWecUPjTQ": "fastpaper 패스트페이퍼",
    "UC9z71YRH2n8fT7cLB1YS5iA": "이용진 유튜브",
    "UCsebzRfMhwYfjeBIxNX1brg": "BEARS TV",
    "UCs3uzxOtOa3bZ0WzPXeHveA": "동네스타K",
    "UCG1yCJ0i5iAH1lixElahYUw": "코빨간배춘기 [배성재의 텐]",
    # brands, labels and distributors
    "UC8kjdAZAyfnO8nvXVQSGwGA": "MLB Korea",
    "UCVWr5QkOkYupX6fEELMNvuQ": "COSMOPOLITAN Korea",
    "UCRnXtSTg7T8VTjUoNaJ8o5Q": "파파존스",
    "UCNM1fP42FFhNkHngPMCiljw": "DAZED KOREA",
    "UCnXDQbqIdp-HQuDyM4p12ng": "PUBG: BATTLEGROUNDS",
    "UC_pwIXKXNm5KGhdEVzmY60A": "STONE MUSIC",
    "UCL6QZZxb-HR4hCh_eFAnQWA": "LGTWINSTV",
    "UCilp2H6r1B-MsTtPT6d48cQ": "ESQUIRE Korea",
    "UCx_IoWPI_v4jI230YSvAHWQ": "냠냠엔터테인먼트",
    "UCejh7cdlFSkCh_rqQT6WB8Q": "하나TV",
    "UCcc8hGY5L6S874k6o_J1v7w": "고고씽 GOGOSING",
    "UC2k32PeHEJUySITHpPeqN6w": "아이더 EIDER",
    "UCUEbMnl7U4rLoMopD2bqT3Q": "SEOUL MUSIC / 서울뮤직",
    "UCqthEQuNs0jwZ46CkOhU1Pw": "토리뮤직",
    "UC5CTLf-G91F8BCEKMPQEDDg": "지그재그 ZIGZAG",
    "UC0fmjgbVA8iZrPbIR3dppUQ": "더한섬 THEHANDSOME",
    "UCMWya0R_Jm3y9pqaBvN0ANA": "클리오 CLIO",
    "UCcTWmzBmvxAKtM1tQ0VMwZA": "Allure Korea",
    "UCbIt3ZZthkNtmWqHix53uaQ": "광동제약",
    "UC-vfYZ5PUGxt5aNdvSfUSuQ": "네파 NEPA",
    "UC51vSegKn5IMN9tavsbUVOA": "서울가요대상 Seoul Music Awards",
    "UCm2BO5JBNKwja6D34cPk_hQ": "싱글즈",
    "UCYIxlZxTQvixNihWV31-fqA": "Marie Claire Korea",
    "UCcQ9V6nEYVMSRWWOrvHQqLg": "우리은행",
    "UCejQvi_eIWuWJpxNPLd-lfg": "한국출판문화산업진흥원",
    "UCKLyF1Y9Eq5dWIW_M2rBJew": "kakaopage 카카오페이지",
    "UC_MA8-XEaVmvyayPzG66IKg": "키움히어로즈",
    "UCEKRI0fipK4LEgV98nI2CQA": "버거킹",
    "UC37J4muGd0rNeh4lV5ctIRA": "dddm | 두두두뮤직",
}

# Fan crews. Each id was read from ``videos.list`` while the upload was held in
# quarantine, and every one of them shoots fancams of IVE or KiiiKiii itself.
FAN_CHANNELS: dict[str, str] = {
    "UCME0Hl3TSqu6YjtWiF7mrbA": "Just another Dive for IVE (@berettafamily)",
    "UCiKneqJRKYikYIK7tWb-N0w": "Luz Liz",
    "UCdGvo6PB2kpBQ8nDHY7Keqw": "spd studio",
    "UCRK0B74TSnFtOFN69M4e4Ow": "idol_cam",
    "UCwVBHt53SGWokru7Nco_URg": "kcameracrew",
    "UCnrK4ZDEmeDkvu9GhnfCPrg": "Spotted",
    "UCPf45aZQnEHn1J9C-HPlMSA": "RARP",
    "UCrL-50-LPvmWI7_HJpaEkgA": "Queen of Beach",
}

# --- reviewed fan crews (scripts/verify_fan_channels.py --apply) ---
FAN_CHANNELS.update({
    "UC_9hJLzp9qBdxdrUYcCvlhQ": "02김가을",
    "UCK0Cw8r7yodVE5_7exUf14w": "03안유진",
    "UCXmknsMXjobvM1FXN_gvR3A": "04直井 怜(なおい れい)",
    "UCbL7odc3PaJ8r0vSab4e4IQ": "7CLOVER",
    "UCbMFQIyv7U2wIt7NlIil01g": "A.K-MusicLiveTV",
    "UCqpJKjsoW7KjO0srb1JXnSA": "Asia-TV K-POP Live [Vod]",
    "UC867DLFVkjshrricN8oI1mg": "Bliss",
    "UC18Jkl7X_iAscUgVMKMwK2g": "CegooK",
    "UCrTCkJ8377E7JhsMeyLXtKA": "DaftTaengk",
    "UCx9YjUK09M6nnlv716yBUeA": "DukCam",
    "UCichyuwzuEP2zVd7hdBAX9Q": "Five",
    "UC9rD60C54R8ivvN0goM7fcQ": "FMV MAKER",
    "UC0XslLO7evHgOJZYO5bkqqw": "Hyperpink Mashups",
    "UC5ykfhwt5qbjKmoxhv3KJ6A": "jaden marko",
    "UCCMsuMtfZ0Fc_z_x0CA931A": "Jay Chin",
    "UClBlo5KXSzYCHpQPAPDV35Q": "K-ENT PAPA",
    "UCQLfhv_7w8aa7GDigjxOjVw": "K-EVER KPOP LIVE [VOD]",
    "UClnLvs0XHzxqhppH0HZ6Ckw": "K-PLANET",
    "UCtHVhLbsDpUX28spXcWV6zg": "K-POP Issue Pick",
    "UC70Hwe3nc_0I09_hgrYJsSg": "K-POP 날것이 좋아",
    "UC-VOcmfX8oz4ZkSQ_fjR4fg": "K-POP_idol_Shorts",
    "UCDnPR2-kGb5oborzQ2nhZoQ": "kingsley",
    "UCbY3T1RqE5yhuK9DgO3IKiA": "Kpop Fact",
    "UCgVi7-jhY-zEd4b2H7W5j9w": "KPOP NEWS 01",
    "UCtnz3BPMsg4-NZJyxXq3soQ": "KPOPきゅんログ",
    "UCZ5JIegBoPXBZN4QbdDGBxA": "KURØMEI",
    "UCNlGlU1P63p7UjikY_-aagg": "LeeK Shot",
    "UCyE9ve6Qf9h_nNE4pIX33Dg": "LOGMAX 로그맥스",
    "UCHj7F-Humh_jmi-7e6YcXgg": "Look at me",
    "UCo2u1jRa0m7MdmZFe1sk2qQ": "Luckyyy",
    "UCP4bVVGczRGMIrFbElHX-aw": "Luv_yuki",
    "UC07DsvSupvUdGrqi4GnlLYg": "LuvBe",
    "UCQ7OXMxshxGvVzfLQMgHi1Q": "MAO CLUB 🐶💙",
    "UCnXMu6sXbtgaDbFzrLsHaIQ": "MotionHive Dance Studio",
    "UCfH-9wt91R71FxU9NI-iozw": "Narrative",
    "UCfRcTobF1gcUNWYQeVkbxkA": "ppip",
    "UCrm2OlN-gI10IkVZyiIZ1VA": "pupbit",
    "UCI1UuwBA7mzU2uLBga6AwIA": "ruda",
    "UC-RiM1oewCrfs3YqQP2mYNQ": "Seoul Replay",
    "UCSO0heneohpo8jml9tLu9bA": "shiru",
    "UC_KUu9MdvPEFoCeNFE5FhZQ": "Shutterbugs 케이팝",
    "UCVX7FWT4wnHVTpiW_EKhnIw": "shuyeyo",
    "UCswveoUJm6wTEAgTPH9R1yA": "souffle",
    "UCS7W22-coWXOmlyN97S2pvg": "Spinel CAM",
    "UClJDg6SIwcgmZYtXPk5czqA": "style_mong",
    "UCTZX_oYDCNGV1_6xKwioO8A": "supergaga",
    "UC03QfSvEby-JERBBFm62pgA": "supergaga",
    "UCvMJY5Qb3qYgu8CvGv6FNCg": "tanunetoka",
    "UCBDbcPJ--aO-r4qXcgoxlaw": "TCKKPOP",
    "UC9rrq-HDlr2gXXsa5ZTM6Ww": "tetora",
    "UCe6CdwJAqg7JqYIpos4ZsiA": "THE IDOL × Nikon",
    "UCR7p6WnRbXyTspAnBYs9Pcg": "TWOBINPAPA",
    "UCyxBHb85tVar1n3VzHjtJBg": "VZ FANCAM",
    "UCIugMQ2P0wNR5T99u1uaM3Q": "want",
    "UCyfZ0PkJb_su9qT24ql5y1A": "WY",
    "UCIxkoptbMs72N2b6kzzZR9w": "ZCAM",
    "UCEtFtVe0tXSAPlEZHWySIWQ": "​K-FOCUS 케이포커스 | 아이돌 직캠",
    "UCETm01IW6LGjyAZt02qGG4Q": "推しカット",
    "UC5_2fynXBhMjL3IFcierQbQ": "日テレNEWSカルチャー【公式】",
    "UCNudC2C7RuymoUJ37fE-pag": "걸그룹갤러리",
    "UCIlhESAyTLC7dV7-0qdNr_w": "길몽 GILMONG",
    "UC0ArnJjIgp4_zbIR4oBVpZQ": "달고나CAM",
    "UCp9rPs8ost-Mlq9s1p-z9cw": "덕ing",
    "UCX5EYpJt-cJWTpU2yXbDdAA": "도리",
    "UCGzslUFoXuA6DmXznkPX0Tg": "디테일",
    "UCquUvk68G-0CZGxvGeOrCDA": "러브줍",
    "UCpx3fNVMdhbGzx2IwGNAZfQ": "럭키원영",
    "UC7zafKURHcYmMbV77-5Dk-A": "마이돌",
    "UCf5WKpIBAdxHYIlwzIKWvUw": "무슨 말이 필요해",
    "UCEyoocHIYHyZsR7v8IwSgmg": "보고놀랩",
    "UCTORxLkxhENk8fO1izDmpgw": "비하인드 BEHIND",
    "UCG_ybyFrrssSL8zDvI0L7MA": "셀럽모드",
    "UC8cS_1Z7tpPAqaEl_nxgkEw": "숏캐리",
    "UCykMY1lRa9UMEc_ZWKFbnZQ": "스타 브리핑 TV",
    "UCVZkOLFqz9-dGfJRp-6LWAA": "아이브리브",
    "UC0HmHpWW5U16ueQkP5NMewg": "아이브모음",
    "UCCt4rfnA8_ilcBvWxJI2J-Q": "아이브시간 IVETIME",
    "UC0JA2LOrXdX125N8_v2aACA": "아이브시절",
    "UCK0CA_RZ-OyaHr1xxj8s90g": "아이브아카이브",
    "UCAbOxNPMRljia_1ZSFeqgxA": "아이브와덕질",
    "UCkVpvSYSvf5RO1OtwWFz8XA": "언제나리즈",
    "UCbhQRYs39PO_5-xl7meSikg": "엔믹스기특해",
    "UCqWODQ1f8fNv8N3ViP3HuaQ": "이슈[ISSUE]",
    "UCnM2Lw5lOxiKDBx-kOH8sdQ": "이슈쟁이쿄쿄",
    "UCm1_ZM5ktuewSvpG8gy-CLA": "장면도둑",
    "UCwkMWZJpL3PRhD2Su1j0aww": "쭌자카 버스킹 채널",
    "UCm8IooQv-zQwqDX36xP4g9A": "최애아카이브",
    "UCw-X1fJGZbC_YjLwmM9ZYfw": "치즈냥이리즈시절",
    "UCIOhii4nM9QNS3PGTYk8u0Q": "케이돌프리즘 K-idol Prism",
    "UCX9lWpWQ0I3Gbkk08D4a2qg": "팝트포밍 poptforming",
    "UC_tKE9YhSfnZjP8yPIVLF6Q": "하츄몽",
    "UCqWE8kQQRTn1fzRqebFxt6w": "허니라이언",
    "UC6mx8vHGBawpyPy0t1O79Yw": "𝙄⃪𝙑𝙀⃟𝙌𝙐𝙀⃬𝙀𝙉𝙎.",
})
# --- end reviewed fan crews ---

# Held back until a human decides. The reason travels with the row.
QUARANTINED_CHANNELS: dict[str, str] = {
    "UCQP970WEadVV3rQZxL61sxg": "팬 재업로드 (@아이브ii)",
    "UC_25P_cVckNiZ-CtoWVjuMQ": "팬 편집 (@iveq)",
    "UCQ7fpS-8wv2HOb2jvypMXsQ": "팬 편집 (@아이브가게_since_2026)",
    "UCxy8KepDLd30MDWtxz6EMPQ": "팬 뉴스 (@today_izone)",
    "UCjsKeCQnZFP7dTM0pdu3MZw": "사칭 채널 (@starship_notofficial)",
    "UCgZLQUQ7PKFeaWB9PMy8esA": "팬 편집 (@블루지니-c6i)",
    "UCpoX9EN5793JgFKtqllCqPA": "팬 편집 (@kiiikiiimoments)",
    "UCJEOUKIj_yXYnFnMcax9yOA": "팬 편집 (@kiiiboard)",
    "UCCGtjymK-PSGYPi3wmqRyhw": "팬 채널 (@ivephilippines)",
    "UCe1QDL9sF49ODDOaF_EvrJQ": "팬 재업로드 (@diveintoive7307)",
    "UCoQwComGNm85CwLINsX40hQ": "팬 채널 (@kiiikiiitv)",
    "UCt-i4rBW3VCfjvPN7qur0Gg": "팬 채널 (@stan_kiiikiii)",
    "UCKtuvkAqk5FOcd4mZz3pFzQ": "미확인 채널 (@키키-u7d)",
    "UCzd95ubjsLjmp6j-l0WbZeA": "댄스 커버 (@ezdance-official)",
    "UCZvCP6sWj75MwpUP4LVtpNw": "다른 아티스트 (MONSTA X)",
    "UC98Dpw8CHzoPuEYbL9SnXWQ": "다른 아티스트 (M:USB)",
    "UC4Jxwum4U7lwpgdyPX0NvvA": "다른 아티스트 (IDID)",
}


EXTERNAL_CATALOG_PATH = Path(__file__).resolve().parent / "data" / "external-channels.json"


def load_external_catalog(path: Path = EXTERNAL_CATALOG_PATH) -> dict[str, dict]:
    """Reviewed non-agency publishers, with what kind of publisher they are.

    The big dict above answers "may this channel publish at all"; this file adds
    the role (brand, magazine, music platform, foreign media, studio, event,
    press) so the archive can say *why* an outside upload is here. A row whose
    channel is missing from the file is not an error: the dict above still
    decides admission.
    """
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    channels = payload.get("channels") or {}
    return {str(key).strip(): value for key, value in channels.items() if str(key).strip()}


EXTERNAL_CATALOG: dict[str, dict] = load_external_catalog()
for _channel_id, _entry in EXTERNAL_CATALOG.items():
    EXTERNAL_CHANNELS.setdefault(_channel_id, str(_entry.get("label") or _channel_id))


def role_of(channel_id: str | None) -> str | None:
    """brand / magazine / music-platform / global-media / studio / event / press."""
    entry = EXTERNAL_CATALOG.get((channel_id or "").strip())
    role = str((entry or {}).get("role") or "").strip()
    return role or None


# Publishers that upload one clip per artist. Their descriptions list the whole
# line-up, so only the title can say that the video is about IVE or KiiiKiii.
# Studios and music platforms belong here too: 1theK posts one MV per artist and
# Melon posts one acceptance speech per winner, so a description naming a member
# of the group says nothing about the clip.
TITLE_EVIDENCE_ROLES = frozenset({"global-media", "press", "event", "studio", "music-platform"})


def title_evidence_required(channel_id: str | None) -> bool:
    return role_of(channel_id) in TITLE_EVIDENCE_ROLES


def catalog_entry(channel_id: str | None) -> dict:
    return EXTERNAL_CATALOG.get((channel_id or "").strip()) or {}


def classify(channel_id: str | None) -> Kind:
    """The kind of a publisher. An id nobody reviewed is quarantined."""
    key = (channel_id or "").strip()
    if key in OFFICIAL_CHANNELS:
        return OFFICIAL
    if key in EXTERNAL_CHANNELS:
        return EXTERNAL
    if key in FAN_CHANNELS:
        return FAN
    return QUARANTINE


def is_publishable(channel_id: str | None) -> bool:
    return classify(channel_id) in (OFFICIAL, EXTERNAL, FAN)


def is_fan(channel_id: str | None) -> bool:
    return classify(channel_id) == FAN


def is_official(channel_id: str | None) -> bool:
    return classify(channel_id) == OFFICIAL


def quarantine_reason(channel_id: str | None) -> str:
    key = (channel_id or "").strip()
    if not key:
        return "업로더 확인 불가"
    return QUARANTINED_CHANNELS.get(key, "미등록 채널")


def group_of(channel_id: str | None) -> str | None:
    return (OFFICIAL_CHANNELS.get((channel_id or "").strip()) or {}).get("group")


def label_of(channel_id: str | None, fallback: str = "") -> str:
    key = (channel_id or "").strip()
    entry = OFFICIAL_CHANNELS.get(key)
    if entry:
        return entry["label"]
    return EXTERNAL_CHANNELS.get(key) or FAN_CHANNELS.get(key) or fallback


def registry_size() -> dict[str, int]:
    return {
        "official": len(OFFICIAL_CHANNELS),
        "external": len(EXTERNAL_CHANNELS),
        "fan": len(FAN_CHANNELS),
        "quarantined": len(QUARANTINED_CHANNELS),
    }

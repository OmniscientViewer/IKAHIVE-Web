"""Strict Contents buckets for IVE / KiiiKiii official videos.

Priority:
1. MV
2. Stage
3. Concert
4. Original contents
5. Variety
6. Official
Notice posts stay outside this module.
"""

from __future__ import annotations

import re

BUCKETS = (
    "MV",
    "Stage",
    "Concert",
    "Original contents",
    "Variety",
    "Official",
)

BUCKET_IDS = {
    "MV": "mv",
    "Stage": "stage",
    "Concert": "concert",
    "Original contents": "original",
    "Variety": "variety",
    "Official": "official",
}

MV_SERIES = {"mv", "music video"}
STAGE_SERIES = {"ive stage", "kk'stage"}
CONCERT_SERIES = {"kiiikiii festiiival"}
ORIGINAL_SERIES = {
    "1,2,3 ive",
    "ive on",
    "ive off",
    "ive log",
    "앜아이브",
    "알아이브",
    "ive-minute",
    "inside ive",
    "dive into ive",
    "ive's week",
    "ive special clip",
    "looks can kill",
    "behind the scenes",
    "키키팡팡",
    "kiiipoiiint",
    "kiiiword",
    "티키타카",
    "kiiick it",
    "whykiiikiii",
    "kiiideo",
}

MV_TITLE = re.compile(
    r"\bM\s*/\s*V\b|\bMV\b|music video|뮤직비디오|(?<![가-힣A-Za-z])뮤비(?![가-힣A-Za-z])",
    re.IGNORECASE,
)
PERFORMANCE_VIDEO = re.compile(r"performance video", re.IGNORECASE)
TEASER_TITLE = re.compile(r"teaser|trailer|티저|preview|프리뷰|예고", re.IGNORECASE)
BEHIND_TITLE = re.compile(
    r"behind|비하인드|making film|\[making\]|making behind|\bmaking\b|메이킹|"
    r"녹음실|recording film|recording behind|jacket behind|jacket shoot|"
    r"\bjacket\b|자켓|mv shoot",
    re.IGNORECASE,
)
DANCE_PRACTICE = re.compile(
    r"dance practice|dance\s*practice|안무\s*연습|안무연습|"
    r"연습\s*영상|연습영상|rehearsal|리허설",
    re.IGNORECASE,
)
ORIGINAL_SERIES_TITLE = re.compile(
    r"1\s*,\s*2\s*,\s*3\s*IVE|(?<![A-Za-z])IVE ON(?![A-Za-z])|(?<![A-Za-z])IVE OFF(?![A-Za-z])|"
    r"(?<![A-Za-z])IVE LOG(?![A-Za-z])|"
    r"알아이브|앜아이브|IVE-minute|Inside IVE|Inside Scout|DIVE INTO IVE|IVE'S WEEK|"
    r"IVE SPECIAL CLIP|"
    r"키키팡팡|KiiiPoiiint|Kiiiword|티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO",
    re.IGNORECASE,
)
STAGE_TITLE = re.compile(
    r"엠카운트다운|m\s*countdown|mcountdown|엠카|"
    r"뮤직뱅크|music bank|뮤뱅|"
    r"음악중심|music core|쇼음악중심|음중|"
    r"인기가요|inkigayo|(?<![가-힣A-Za-z0-9])인가(?![가-힣A-Za-z0-9])|"
    r"더쇼|the show|쇼챔피언|show champion|쇼챔|"
    r"직캠|입덕직캠|얼빡직캠|페이스캠|fancam|fan cam|face\s*cam|"
    r"eye contact|아이컨택|백스테이지|backstage|"
    r"열린\s*음악회|open concert|"
    r"comeback stage|컴백\s*무대",
    re.IGNORECASE,
)
CONCERT_TITLE = re.compile(
    r"콘서트|concert|팬콘|fan concert|팬\s*콘서트|"
    r"롤라팔루자|lollapalooza|서머소닉|summer sonic|"
    r"가요대전|가요대축제|가요대제전|"
    r"MAMA|MMA|KGMA|골든디스크|golden disc|"
    r"축제|festival|festiiival",
    re.IGNORECASE,
)
ORIGINAL_TITLE = re.compile(
    r"1\s*,\s*2\s*,\s*3\s*IVE|(?<![A-Za-z])IVE ON(?![A-Za-z])|(?<![A-Za-z])IVE OFF(?![A-Za-z])|"
    r"(?<![A-Za-z])IVE LOG(?![A-Za-z])|알아이브|앜아이브|"
    r"IVE-minute|Inside IVE|DIVE INTO IVE|IVE'S WEEK|IVE SPECIAL CLIP|"
    r"Behind|비하인드|making film|\[making\]|making behind|\bmaking\b|메이킹|"
    r"녹음실|recording film|recording behind|jacket behind|jacket shoot|"
    r"\bjacket\b|자켓|mv shoot|"
    r"키키팡팡|KiiiPoiiint|Kiiiword|티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO",
    re.IGNORECASE,
)
VARIETY_SHOW = re.compile(
    r"컬투쇼|가요광장|살롱드립|차쥐뿔|할명수|집대성|"
    r"리무진서비스|킬링보이스|잇츠라이브|it's live|its live|"
    r"스튜디오 춤|studio choom|인간극장|아는 형님|놀라운 토요일|"
    r"런닝맨|지구오락실|워크맨|"
    r"라디오|idol\s*radio|아이돌라디오",
    re.IGNORECASE,
)
VARIETY_GENERIC = re.compile(r"예능|라디오", re.IGNORECASE)


def _norm(value: str | None) -> str:
    return (value or "").strip()


def _series_key(series: str | None) -> str:
    return _norm(series).lower()


def _blob(title: str, description: str, series: str) -> str:
    return f"{title}\n{description}\n{series}"


def is_dance_practice(title: str) -> bool:
    return bool(DANCE_PRACTICE.search(title))


def is_behind(title: str) -> bool:
    return bool(BEHIND_TITLE.search(title))


def is_mv(title: str, series: str) -> bool:
    if TEASER_TITLE.search(title) or is_behind(title):
        return False
    if re.search(
        r"reaction|리액션|making|메이킹|sketch|concept film|coming soon|spoiler|"
        r"acceptance|수상|찍어봄|watch the mv|뮤비 설명|watching the mv",
        title,
        re.IGNORECASE,
    ):
        return False
    if VARIETY_SHOW.search(title):
        return False
    if MV_TITLE.search(title):
        return True
    if PERFORMANCE_VIDEO.search(title) and not STAGE_TITLE.search(title) and not CONCERT_TITLE.search(title):
        return True
    _ = series
    return False


def is_stage(title: str, series: str) -> bool:
    if is_dance_practice(title) or is_behind(title) or TEASER_TITLE.search(title):
        return False
    if VARIETY_SHOW.search(title):
        return False
    if STAGE_TITLE.search(title):
        return True
    if CONCERT_TITLE.search(title) or ORIGINAL_SERIES_TITLE.search(title) or VARIETY_SHOW.search(title):
        return False
    return _series_key(series) in STAGE_SERIES


def is_concert(title: str, description: str, series: str) -> bool:
    if is_behind(title) or is_dance_practice(title) or TEASER_TITLE.search(title):
        return False
    if ORIGINAL_SERIES_TITLE.search(title):
        return False
    if STAGE_TITLE.search(title):
        return False
    if re.search(r"quiz|퀴즈", title, re.IGNORECASE):
        return False
    if CONCERT_TITLE.search(title) or CONCERT_TITLE.search(series):
        return True
    if _series_key(series) in CONCERT_SERIES:
        return True
    return False


def is_original(title: str, series: str) -> bool:
    if is_behind(title):
        return True
    if ORIGINAL_TITLE.search(title) or ORIGINAL_TITLE.search(series):
        return True
    return _series_key(series) in ORIGINAL_SERIES


def is_variety(title: str, description: str) -> bool:
    if VARIETY_SHOW.search(title):
        return True
    if VARIETY_GENERIC.search(title) and not STAGE_TITLE.search(title):
        return True
    return bool(VARIETY_SHOW.search(description[:240]))


def classify_bucket(
    title: str | None,
    description: str | None = None,
    series: str | None = None,
    group: str | None = None,
) -> str:
    title_text = _norm(title)
    description_text = _norm(description)
    series_text = _norm(series)
    _ = group
    if is_mv(title_text, series_text):
        return "MV"
    if is_behind(title_text):
        return "Original contents"
    if VARIETY_SHOW.search(title_text):
        return "Variety"
    if is_dance_practice(title_text):
        return "Official"
    if ORIGINAL_SERIES_TITLE.search(title_text):
        return "Original contents"
    if is_stage(title_text, series_text):
        return "Stage"
    if is_concert(title_text, description_text, series_text):
        return "Concert"
    if is_original(title_text, series_text):
        return "Original contents"
    if is_variety(title_text, description_text):
        return "Variety"
    description_head = description_text[:240]
    if VARIETY_SHOW.search(description_head) and not STAGE_TITLE.search(title_text):
        return "Variety"
    if (
        STAGE_TITLE.search(description_head)
        and not is_dance_practice(title_text)
        and not TEASER_TITLE.search(title_text)
        and not CONCERT_TITLE.search(title_text)
    ):
        return "Stage"
    if (
        CONCERT_TITLE.search(description_head)
        and not is_dance_practice(title_text)
        and not TEASER_TITLE.search(title_text)
        and not STAGE_TITLE.search(title_text)
        and not re.search(r"quiz|퀴즈", title_text, re.IGNORECASE)
    ):
        return "Concert"
    if BEHIND_TITLE.search(description_head) and not TEASER_TITLE.search(title_text):
        return "Original contents"
    return "Official"


def classify_record(record: dict) -> str:
    return classify_bucket(
        record.get("title"),
        record.get("description") or record.get("content"),
        record.get("category"),
        record.get("group"),
    )


def apply_bucket(record: dict) -> str:
    bucket = classify_record(record)
    record["bucket"] = bucket
    return bucket

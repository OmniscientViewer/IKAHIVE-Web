"""Strict Contents buckets for IVE / KiiiKiii official videos.

Priority:
1. Cover
2. MV
3. Stage
4. Concert
5. Original contents
6. Variety
7. Official
Notice posts stay outside this module.
"""

from __future__ import annotations

import re

BUCKETS = (
    "Cover",
    "MV",
    "Stage",
    "Concert",
    "Original contents",
    "Variety",
    "Official",
)

BUCKET_IDS = {
    "Cover": "cover",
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
MV_PLAYLIST_EXCLUDE = re.compile(
    r"teaser|trailer|티저|preview|프리뷰|예고|coming soon|concept film|spoiler|"
    r"logo motion|promotion video|spin-off|theater|crumbs film|hero comics|"
    r"post credit|track film|lyric video",
    re.IGNORECASE,
)
INTERVIEW_TITLE = re.compile(
    r"music\s*bank.{0,40}interview|interview.{0,40}music\s*bank|"
    r"comeback interview|debut interview|컴백\s*인터뷰|"
    r"chart-topping interview|winner'?s ceremony|"
    r"엠카운트다운.{0,20}인터뷰|인터뷰.{0,20}엠카운트다운",
    re.IGNORECASE,
)
MUSIC_SHOW_TITLE = re.compile(
    r"엠카운트다운|m\s*countdown|mcountdown|엠카|"
    r"뮤직뱅크|music\s*bank|뮤뱅|"
    r"음악중심|music core|musiccore|쇼음악중심|음중|"
    r"인기가요|inkigayo|(?<![가-힣A-Za-z0-9])인가(?![가-힣A-Za-z0-9])|"
    r"더쇼|the show|쇼챔피언|show champion|쇼챔|"
    r"comeback stage|컴백\s*무대",
    re.IGNORECASE,
)
FANCAM_TITLE = re.compile(
    r"직캠|입덕직캠|얼빡직캠|페이스캠|fancam|fan cam|face\s*cam|"
    r"eye contact|아이컨택|백스테이지|backstage|"
    r"열린\s*음악회|open concert|"
    r"the first take|THE FIRST TAKE",
    re.IGNORECASE,
)
IMMORTAL_SONGS = re.compile(r"불후의\s*명곡|immortal songs", re.IGNORECASE)
WAITING_ROOM = re.compile(r"대기실|waiting\s*room|토크|talk|인터뷰|interview", re.IGNORECASE)
COVER_SHOW = re.compile(
    r"리무진서비스|leemujin service|더 시즌즈|the seasons|비긴어게인|begin again",
    re.IGNORECASE,
)
BEHIND_TITLE = re.compile(
    r"behind|비하인드|making film|\[making\]|making behind|making of|photo making|메이킹|"
    r"녹음실|recording film|recording behind|jacket behind|jacket shoot|"
    r"\bjacket\b|자켓|mv shoot|reaction|리액션",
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
    r"키키팡팡|KiiiPoiiint|Kiiiword|(?:^|\[)\s*티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO",
    re.IGNORECASE,
)
STAGE_TITLE = re.compile(
    r"엠카운트다운|m\s*countdown|mcountdown|엠카|"
    r"뮤직뱅크|music\s*bank|뮤뱅|"
    r"음악중심|music core|musiccore|쇼음악중심|음중|"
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
    r"가요대전|가요대축제|가요대제전|가요대상|gayo daejeon|gayo daejejeon|"
    r"song festival|music festival|golden disc|inkigayo live|"
    r"MAMA|MMA|KGMA|골든디스크|golden disc|"
    r"축제|festival|festiiival|"
    r"show what i have|the prom queens|prom queens|"
    r"\bkcon\b|asia artist awards|\baaa\b|aaa\s*20|"
    r"world tour|월드투어|showcase|쇼케이스|"
    r"red carpet|레드카펫|수상소감|acceptance speech",
    re.IGNORECASE,
)
ORIGINAL_TITLE = re.compile(
    r"1\s*,\s*2\s*,\s*3\s*IVE|(?<![A-Za-z])IVE ON(?![A-Za-z])|(?<![A-Za-z])IVE OFF(?![A-Za-z])|"
    r"(?<![A-Za-z])IVE LOG(?![A-Za-z])|알아이브|앜아이브|"
    r"IVE-minute|Inside IVE|DIVE INTO IVE|IVE'S WEEK|IVE SPECIAL CLIP|"
    r"Behind|비하인드|making film|\[making\]|making behind|making of|photo making|메이킹|"
    r"녹음실|recording film|recording behind|jacket behind|jacket shoot|"
    r"\bjacket\b|자켓|mv shoot|reaction|리액션|"
    r"키키팡팡|KiiiPoiiint|Kiiiword|(?:^|\[)\s*티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO",
    re.IGNORECASE,
)
VARIETY_SHOW = re.compile(
    r"컬투쇼|가요광장|살롱드립|salon drip|차쥐뿔|할명수|halmyungsoo|집대성|zip daesung|"
    r"킬링보이스|잇츠라이브|it's live|its live|"
    r"스튜디오 춤|studio choom|인간극장|idol human theater|아는 형님|아는형님|knowing bros|"
    r"놀라운 토요일|amazing\s*saturday|놀토|런닝맨|running man|지구오락실|earth arcade|"
    r"우주떡집|space rice cake|space rice|space tteok|woozoo tteok|워크맨|workdol|워크돌|"
    r"주간아이돌|weekly idol|주간아|weekly playlist|위플플|"
    r"놀면 뭐하니|hangout with yoo|놀뭐|전참시|전지적 참견|"
    r"사장님 귀는 당나귀|boss in the mirror|집 나가면 개호강|냉장고를 부탁해|최강야구|"
    r"크레이지 리치 코리안|crazy rich koreans|"
    r"유퀴즈|youquiz|복면가왕|굿모닝\s*fm|정오의 희망곡|친한친구|"
    r"the first take|1thek|1thekillpo|원더킬포|be original|unfiltered cam|"
    r"stage break|스테이지브레이크|dance society|댄스 소사이어티|"
    r"citypop car live|시티팝 카 라이브|kollabo project|콜라보 프로젝트|"
    r"아이돌등판|\biddp\b|출장십오야|game\s*caterers|gamecaterers|hangoutwithyoo|"
    r"k-?909|jtbc\s*뉴스|뉴스룸|즐거움송|tvn joy|"
    r"라디오|idol\s*radio|아이돌라디오|mbc radio",
    re.IGNORECASE,
)
VARIETY_GENERIC = re.compile(r"예\s*능|라\s*디\s*오", re.IGNORECASE)
ALBUM_COVER = re.compile(
    r"album\s*cover|앨범\s*커버|앨범커버|jacket\s*(behind|shoot|cover)|"
    r"자켓\s*(비하인드|촬영|커버)?",
    re.IGNORECASE,
)
MAGAZINE_COVER = re.compile(
    r"cover\s*star|커버\s*걸|커버걸|cover\s*girls?|magazine\s*cover|"
    r"매거진\s*커버|커버\s*스타|화보\s*커버|cover\s*shoot|covergirl|"
    r"print\s*cover|커버\s*촬영|킬커버|kill\s*cover",
    re.IGNORECASE,
)
COVER_TITLE = re.compile(
    r"\bcovered\b|\bcovers?\b|\bcovering\b|(?<!킬)커버|"
    r"dance\s*cover|vocal\s*cover|special\s*stage\s*cover",
    re.IGNORECASE,
)
COVER_DESCRIPTION = re.compile(
    r"\bcovered\s+by\b|dance\s*cover|vocal\s*cover|special\s*stage\s*cover|"
    r"커버곡|커버\s*무대|커버무대|커버\s*댄스|커버댄스",
    re.IGNORECASE,
)


# Titles carry U+3000 and non-breaking spaces next to ordinary ones; a rule that
# only knows " " misses "예　능".
SPACES = re.compile(r"[\u00a0\u3000\u2000-\u200b\s]+")

# Channels that carry many artists. Their uploads are never the agency's own
# series, so an unknown title there is Variety, not "Original contents".
BROADCASTER_CHANNEL = re.compile(
    r"sbs|kbs|mbc|mnet|jtbc|tvn|ena\b|m2\b|1thek|원더케이|studio choom|스튜디오 춤|"
    r"it'?s live|dingo|딩고|디글|diggle|스브스|kcon|melon|멜론|golden disc|골든디스크|"
    r"채널십오야|살롱드립|할명수|집대성|아는형님|knowingbros|런닝맨|running man|놀라운 토요일|"
    r"amazing saturday|놀면 뭐하니|전지적 참견|netflix|넷플릭스|스타뉴스|dispatch|oricon|"
    r"the first take|오락실|아이돌 라디오|idol radio",
    re.IGNORECASE,
)


PROGRAM_LINE = re.compile(r"예\s*능\s*[|｜]\s*(.+)")


def program_label(title: str, description: str, channel: str) -> str:
    """The programme a broadcaster clip belongs to, for the category field.

    ``IVE SPECIAL CLIP`` is a series the agency produces; a clip that arrives on
    a broadcaster's channel is a piece of that programme, so the programme name
    (or the channel) is the honest category.
    """
    match = PROGRAM_LINE.search(description or "")
    if match:
        label = match.group(1).splitlines()[0].strip(" -|")
        if label:
            return label[:60]
    return channel or "Official"


def _norm(value: str | None) -> str:
    return SPACES.sub(" ", value or "").strip()


def _series_key(series: str | None) -> str:
    return _norm(series).lower()


def is_dance_practice(title: str) -> bool:
    return bool(DANCE_PRACTICE.search(title))


def is_behind(title: str) -> bool:
    return bool(BEHIND_TITLE.search(title))


def is_album_cover(text: str) -> bool:
    return bool(ALBUM_COVER.search(text))


def is_magazine_cover(text: str) -> bool:
    return bool(MAGAZINE_COVER.search(text))


def is_cover(
    title: str,
    description: str = "",
    series: str = "",
) -> bool:
    title_text = _norm(title)
    description_head = _norm(description)[:240]
    series_text = _norm(series)
    blob = f"{title_text}\n{series_text}"
    if is_album_cover(blob) or is_album_cover(title_text):
        return False
    if is_magazine_cover(title_text) and not re.search(
        r"covered|dance\s*cover|vocal\s*cover|special\s*stage\s*cover|롤모델\s*커버",
        title_text,
        re.IGNORECASE,
    ):
        return False
    if is_behind(title_text) or is_dance_practice(title_text):
        return False
    if COVER_SHOW.search(title_text) and not WAITING_ROOM.search(title_text):
        return True
    title_is_cover = bool(COVER_TITLE.search(title_text))
    if title_is_cover:
        return True
    if TEASER_TITLE.search(title_text):
        return False
    weekly_playlist_clip = bool(
        re.search(r"weekly playlist|주간아.{0,8}캠", title_text, re.IGNORECASE)
    )
    if (
        VARIETY_SHOW.search(title_text) or re.search(r"weekly idol|주간아이돌", title_text, re.IGNORECASE)
    ) and not weekly_playlist_clip:
        return False
    description_lead = description_head[:160]
    if COVER_DESCRIPTION.search(description_lead) and not is_magazine_cover(description_lead):
        if is_album_cover(description_lead):
            return False
        return True
    if weekly_playlist_clip and re.search(r"원곡", f"{title_text}\n{description_head}"):
        return True
    return False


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
    if MV_TITLE.search(title):
        return True
    if VARIETY_SHOW.search(title):
        return False
    if PERFORMANCE_VIDEO.search(title) and not STAGE_TITLE.search(title) and not CONCERT_TITLE.search(title):
        return True
    return False


def is_stage(title: str, series: str) -> bool:
    if is_dance_practice(title) or is_behind(title) or TEASER_TITLE.search(title):
        return False
    if VARIETY_SHOW.search(title) or INTERVIEW_TITLE.search(title):
        return False
    if IMMORTAL_SONGS.search(title):
        return not WAITING_ROOM.search(title)
    if CONCERT_TITLE.search(title) and not MUSIC_SHOW_TITLE.search(title):
        return False
    if MUSIC_SHOW_TITLE.search(title) or FANCAM_TITLE.search(title):
        return True
    if CONCERT_TITLE.search(title) or ORIGINAL_SERIES_TITLE.search(title) or VARIETY_SHOW.search(title):
        return False
    return _series_key(series) in STAGE_SERIES


def is_concert(title: str, description: str, series: str) -> bool:
    if is_behind(title) or is_dance_practice(title) or TEASER_TITLE.search(title):
        return False
    if INTERVIEW_TITLE.search(title) or VARIETY_SHOW.search(title):
        return False
    if MUSIC_SHOW_TITLE.search(title):
        return False
    if re.search(r"quiz|퀴즈", title, re.IGNORECASE):
        return False
    if ORIGINAL_SERIES_TITLE.search(title) and not re.search(
        r"fan concert|팬콘|팬\s*콘서트|콘서트|concert",
        title,
        re.IGNORECASE,
    ):
        return False
    if CONCERT_TITLE.search(title) or CONCERT_TITLE.search(series):
        return True
    if _series_key(series) in CONCERT_SERIES:
        return True
    _ = description
    return False


def is_original(title: str, series: str) -> bool:
    if is_behind(title):
        return True
    if ORIGINAL_TITLE.search(title) or ORIGINAL_TITLE.search(series):
        return True
    return _series_key(series) in ORIGINAL_SERIES


def is_variety(title: str, description: str) -> bool:
    if IMMORTAL_SONGS.search(title) and WAITING_ROOM.search(title):
        return True
    if VARIETY_SHOW.search(title) or INTERVIEW_TITLE.search(title):
        return True
    if VARIETY_GENERIC.search(title) and not STAGE_TITLE.search(title):
        return True
    description_head = description[:240]
    if VARIETY_SHOW.search(description_head) and not STAGE_TITLE.search(title) and not CONCERT_TITLE.search(title):
        return True
    # Broadcasters label the genre in the description ("예능 | 프로그램명"), which
    # is the only field that says so for a clip whose title is just a moment.
    if VARIETY_GENERIC.search(description_head) and not STAGE_TITLE.search(title) and not CONCERT_TITLE.search(title):
        return True
    return False


def classify_bucket(
    title: str | None,
    description: str | None = None,
    series: str | None = None,
    group: str | None = None,
    channel: str | None = None,
) -> str:
    title_text = _norm(title)
    description_text = _norm(description)
    series_text = _norm(series)
    channel_text = _norm(channel) or _norm(group)
    if is_cover(title_text, description_text, series_text):
        return "Cover"
    if is_mv(title_text, series_text):
        return "MV"
    if IMMORTAL_SONGS.search(title_text):
        return "Variety" if WAITING_ROOM.search(title_text) else "Stage"
    if (
        _series_key(series_text) in MV_SERIES
        and not is_behind(title_text)
        and not TEASER_TITLE.search(title_text)
        and not MV_PLAYLIST_EXCLUDE.search(title_text)
        and re.search(r"music video|뮤직비디오|\bM\s*/\s*V\b|\bMV\b", description_text, re.IGNORECASE)
    ):
        return "MV"
    if is_behind(title_text):
        return "Original contents"
    if is_dance_practice(title_text):
        return "Official"
    if (
        CONCERT_TITLE.search(title_text)
        and re.search(r"performance|무대|직캠|fancam|winner|수상", title_text, re.IGNORECASE)
        and not is_behind(title_text)
    ):
        return "Concert"
    if VARIETY_SHOW.search(title_text) or VARIETY_SHOW.search(channel_text) or INTERVIEW_TITLE.search(title_text):
        return "Variety"
    if ORIGINAL_SERIES_TITLE.search(title_text):
        return "Original contents"
    if is_concert(title_text, description_text, series_text):
        return "Concert"
    if is_stage(title_text, series_text):
        return "Stage"
    if is_variety(title_text, description_text):
        return "Variety"
    if is_original(title_text, series_text):
        return "Original contents"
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
    if BROADCASTER_CHANNEL.search(channel_text) and channel_text != _norm(group):
        # A broadcaster's unknown clip is entertainment from that programme, not
        # a series the agency produced.
        return "Variety"
    return "Official"


def classify_record(record: dict) -> str:
    return classify_bucket(
        record.get("title"),
        record.get("description") or record.get("content"),
        record.get("category"),
        record.get("group"),
        record.get("channel") or record.get("channel_name") or record.get("uploader"),
    )


def apply_bucket(record: dict) -> str:
    bucket = classify_record(record)
    record["bucket"] = bucket
    return bucket

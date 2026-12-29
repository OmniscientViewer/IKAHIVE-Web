"""Classify Shorts by YouTube upload format, not duration or title.

A video is a Short only when youtube.com/shorts/{id} stays on the Shorts
endpoint and the official Shorts artwork is vertical.
"""

from __future__ import annotations

import json
import re
import struct
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHORTS_IDS_PATH = ROOT / "shorts_ids.json"
CONTENTS_PATH = ROOT / "contents.json"

SHORTS_TABS = (
    {
        "handle": "@IVEstarship",
        "urls": ("https://www.youtube.com/@IVEstarship/shorts",),
    },
    {
        "handle": "@KiiiKiii_official",
        "urls": (
            "https://www.youtube.com/@KiiiKiii_official/shorts",
            "https://www.youtube.com/@KiiiKiii_starship/shorts",
        ),
    },
    {
        "handle": "@gaeul_mood",
        "urls": ("https://www.youtube.com/@gaeul_mood/shorts",),
    },
    {
        "handle": "@Follow_Rei",
        "urls": ("https://www.youtube.com/@Follow_Rei/shorts",),
    },
    {
        "handle": "@Omniscient_Viewpoint",
        "urls": ("https://www.youtube.com/@Omniscient_Viewpoint/shorts",),
    },
)


class QuietLogger:
    def debug(self, message: str) -> None:
        return

    def info(self, message: str) -> None:
        return

    def warning(self, message: str) -> None:
        return

    def error(self, message: str) -> None:
        print(message, file=sys.stderr)


def ydl_options() -> dict:
    return {
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "ignoreerrors": True,
        "logger": QuietLogger(),
    }


def list_tab_ids(url: str) -> list[str] | None:
    import yt_dlp
    try:
        with yt_dlp.YoutubeDL(ydl_options()) as ydl:
            info = ydl.extract_info(url, download=False)
    except (yt_dlp.utils.DownloadError, yt_dlp.utils.ExtractorError) as error:
        print(f"skip shorts tab: {url} ({error})", file=sys.stderr)
        return None
    if not info:
        return None
    ids: list[str] = []
    seen: set[str] = set()
    for entry in info.get("entries") or []:
        if not entry:
            continue
        video_id = entry.get("id")
        if isinstance(video_id, str) and video_id and video_id not in seen:
            seen.add(video_id)
            ids.append(video_id)
    return ids


def fetch_shorts_ids() -> dict[str, list[str]]:
    by_channel: dict[str, list[str]] = {}
    for channel in SHORTS_TABS:
        listed: list[str] | None = None
        used = None
        for url in channel["urls"]:
            listed = list_tab_ids(url)
            if listed is not None:
                used = url
                break
        if listed is None:
            print(f"shorts tab unavailable: {channel['handle']}", file=sys.stderr)
            by_channel[channel["handle"]] = []
            continue
        by_channel[channel["handle"]] = listed
        print(f"shorts {channel['handle']}: {len(listed)} from {used}")
    return by_channel


def flatten_ids(by_channel: dict[str, list[str]]) -> set[str]:
    ids: set[str] = set()
    for listed in by_channel.values():
        ids.update(listed)
    return ids


def save_shorts_ids(by_channel: dict[str, list[str]]) -> None:
    SHORTS_IDS_PATH.write_text(json.dumps(by_channel, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_shorts_ids() -> set[str]:
    if not SHORTS_IDS_PATH.exists():
        return set()
    parsed = json.loads(SHORTS_IDS_PATH.read_text(encoding="utf-8"))
    if isinstance(parsed, dict):
        return flatten_ids({key: value for key, value in parsed.items() if isinstance(value, list)})
    if isinstance(parsed, list):
        return {item for item in parsed if isinstance(item, str)}
    return set()


STAGE_SHORTS = re.compile(
    r"엠카운트다운|m\s*countdown|mcountdown|뮤직뱅크|music\s*bank|"
    r"음악중심|music\s*core|musiccore|쇼음악중심|인기가요|inkigayo|"
    r"더쇼|the show|쇼챔피언|show champion|직캠|fancam|음악방송",
    re.IGNORECASE,
)
VARIETY_SHORTS = re.compile(
    r"지구오락실|earth arcade|지락실|차쥐뿔|차린건|살롱드립|salon drip|집대성|"
    r"아는\s*형님|knowing\s*bros|놀라운 토요일|amazing\s*saturday|놀토|"
    r"런닝맨|running man|컬투쇼|가요광장|라디오|radio|"
    r"할명수|워크맨|주간아이돌|놀면 뭐하니",
    re.IGNORECASE,
)
BEHIND_SHORTS = re.compile(
    r"teaser|trailer|티저|preview|프리뷰|예고|behind|비하인드|making|"
    r"highlight|하이라이트|concert|콘서트|festival|페스티벌|tour|투어|"
    r"album|앨범|comeback|컴백|i-?ting|backstage|sound\s*check",
    re.IGNORECASE,
)
MUSIC_CHANNEL = re.compile(
    r"mnet|kbs world|kbs kpop|mbc|sbs|inkigayo|music bank|music core|"
    r"show champion|the show|studio choom|it's live|its live|the first take|"
    r"dingo|simply k-?pop|arirang|ive stage",
    re.IGNORECASE,
)
VARIETY_CHANNEL = re.compile(
    r"teo|살롱드립|집대성|지구오락실|채널십오야|tvn|jtbc|sbs entertainment|"
    r"아는\s*형님|놀라운 토요일|런닝맨|컬투|mbc radio|sbs radio|kbs radio|"
    r"할명수|워크맨|주간아이돌|놀면",
    re.IGNORECASE,
)
OFFICIAL_CHANNEL = re.compile(
    r"^(ive|kiiikiii|starship|ive's week|kiiiword|ive special clip|ive on|why kiiikiii|whykiiikiii)(\b|$)",
    re.IGNORECASE,
)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def jpeg_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 4 or data[0:2] != b"\xff\xd8":
        return None
    index = 2
    while index + 9 < len(data):
        if data[index] != 0xFF:
            index += 1
            continue
        marker = data[index + 1]
        if marker in {0xC0, 0xC1, 0xC2}:
            height, width = struct.unpack(">HH", data[index + 5 : index + 9])
            return width, height
        if marker in {0xD8, 0xD9}:
            index += 2
            continue
        if index + 4 > len(data):
            break
        length = struct.unpack(">H", data[index + 2 : index + 4])[0]
        index += 2 + length
    return None


def fetch_bytes(url: str) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            return response.read()
    except (urllib.error.URLError, TimeoutError, urllib.error.HTTPError):
        return None


def shorts_endpoint_ok(video_id: str) -> bool:
    opener = urllib.request.build_opener(NoRedirect)
    request = urllib.request.Request(
        f"https://www.youtube.com/shorts/{video_id}",
        method="HEAD",
        headers={"User-Agent": "Mozilla/5.0"},
    )
    try:
        with opener.open(request, timeout=15) as response:
            final = response.geturl()
            return response.status == 200 and "/shorts/" in final
    except urllib.error.HTTPError as error:
        location = error.headers.get("Location") or ""
        if error.code in {301, 302, 303, 307, 308} and "/watch" in location:
            return False
        return False
    except (urllib.error.URLError, TimeoutError):
        return False


def vertical_shorts_art(video_id: str) -> bool:
    for name in ("oardefault.jpg", "oar2.jpg", "frame0.jpg"):
        data = fetch_bytes(f"https://i.ytimg.com/vi/{video_id}/{name}")
        size = jpeg_size(data) if data else None
        if size and size[1] > size[0]:
            return True
    return False


def probe_shorts_format(video_id: str) -> dict:
    endpoint = shorts_endpoint_ok(video_id)
    vertical = vertical_shorts_art(video_id) if endpoint else False
    return {
        "video_id": video_id,
        "endpoint": endpoint,
        "vertical": vertical,
        "shorts": bool(endpoint and vertical),
    }


def classify_shorts_bucket(record: dict) -> str:
    title = str(record.get("title") or "")
    description = str(record.get("description") or "")
    channel = str(record.get("channel") or record.get("category") or "")
    title_blob = f"{title}\n{channel}"
    detail_blob = f"{title}\n{description}\n{channel}"
    official = bool(OFFICIAL_CHANNEL.search(channel.strip()))
    if VARIETY_CHANNEL.search(channel):
        return "Variety"
    radio = re.search(r"라디오|radio|굿모닝\s*fm|컬투|리무진", detail_blob, re.IGNORECASE)
    challenge = re.search(r"challenge|챌린지", title, re.IGNORECASE)
    if radio and not challenge:
        return "Variety"
    if MUSIC_CHANNEL.search(channel) or STAGE_SHORTS.search(title_blob):
        if re.search(r"teaser|trailer|preview|behind|making|티저|예고|비하인드", title, re.IGNORECASE) and not STAGE_SHORTS.search(title):
            return "Behind / Teaser"
        return "Stage"
    if not official and VARIETY_SHORTS.search(detail_blob):
        return "Variety"
    if BEHIND_SHORTS.search(title_blob):
        return "Behind / Teaser"
    return "Official / Challenge"


def apply_shorts_flag(record: dict, shorts_ids: set[str] | None = None, format_probe: dict | None = None) -> bool:
    video_id = str(record.get("video_id") or "")
    if str(record.get("source_kind") or "") == "fan":
        # A fan upload belongs to the Fan Contents shelf. The Shorts tab carries
        # the groups' own vertical artwork, so a crew's clip is never re-filed
        # there and needs no format probe.
        changed = record.get("shorts") not in (None, False) or "shorts_bucket" in record
        record["shorts"] = False
        record.pop("shorts_bucket", None)
        if video_id and record.get("url") != f"https://www.youtube.com/watch?v={video_id}":
            record["url"] = f"https://www.youtube.com/watch?v={video_id}"
            changed = True
        return changed
    probe = format_probe or (probe_shorts_format(video_id) if video_id else {"shorts": False})
    shorts = bool(video_id) and bool(probe.get("shorts"))
    changed = record.get("shorts") is not shorts
    record["shorts"] = shorts
    next_url = (
        f"https://www.youtube.com/shorts/{video_id}"
        if shorts
        else (f"https://www.youtube.com/watch?v={video_id}" if video_id else record.get("url"))
    )
    if record.get("url") != next_url:
        record["url"] = next_url
        changed = True
    if shorts:
        bucket = classify_shorts_bucket(record)
        if record.get("shorts_bucket") != bucket:
            record["shorts_bucket"] = bucket
            changed = True
    elif "shorts_bucket" in record:
        record.pop("shorts_bucket", None)
        changed = True
    _ = shorts_ids
    return changed


def reclassify_contents(shorts_ids: set[str] | None = None) -> tuple[int, int]:
    records = json.loads(CONTENTS_PATH.read_text(encoding="utf-8"))
    changed = 0
    shorts_count = 0
    for record in records:
        if apply_shorts_flag(record, shorts_ids):
            changed += 1
        if record.get("shorts") is True:
            shorts_count += 1
    CONTENTS_PATH.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return changed, shorts_count


def refresh_shorts_ids() -> set[str]:
    by_channel = fetch_shorts_ids()
    save_shorts_ids(by_channel)
    return flatten_ids(by_channel)


if __name__ == "__main__":
    from unified import rebuild_catalog

    ids = refresh_shorts_ids()
    changed, shorts_count = reclassify_contents(ids)
    rebuild_catalog()
    print(f"reclassified {changed} records, shorts {shorts_count}, tab ids {len(ids)}")

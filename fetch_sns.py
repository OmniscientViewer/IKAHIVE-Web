"""Collect public IVE / KiiiKiii SNS posts into sns.json.

Usage:
  py -3 fetch_sns.py
  py -3 fetch_sns.py https://www.instagram.com/p/SHORTCODE/
  py -3 fetch_sns.py https://x.com/IVEstarship/status/123
  py -3 fetch_sns.py https://berriz.in/IVE

The default run gathers recent public posts from official Instagram, X, and
Berriz accounts. Passing URLs appends those posts to sns.json.
"""

from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

import yt_dlp

from member_detect import extract_members, format_members

OUTPUT_PATH = Path(__file__).with_name("sns.json")
MEDIA_DIR = Path(__file__).with_name("public") / "sns"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

OFFICIAL_ACCOUNTS = [
    {"group": "IVE", "platform": "Instagram", "url": "https://www.instagram.com/ivestarship/"},
    {"group": "KiiiKiii", "platform": "Instagram", "url": "https://www.instagram.com/kiiikiii.official/"},
    {"group": "IVE", "platform": "X", "handle": "IVEstarship", "community_id": 7},
    {"group": "KiiiKiii", "platform": "X", "handle": "We_KiiiKiii", "community_id": 2},
    {"group": "IVE", "platform": "Berriz", "community_id": 7, "community_key": "ive"},
    {"group": "KiiiKiii", "platform": "Berriz", "community_id": 2, "community_key": "kiiikiii"},
]

INSTAGRAM_LIMIT = 8
INSTAGRAM_FALLBACK = {
    "IVE": [
        ("reel", "DhAH89LNTK-"),
        ("reel", "Dg-FiHoN1z4"),
        ("reel", "Dg9w3sRNzMt"),
        ("reel", "Dg7Z5-PtSwp"),
        ("p", "DgzyH67TAUR"),
        ("p", "DgzW3qdj4ru"),
        ("p", "DgzW4TIj6F1"),
        ("reel", "Dg476IftIQQ"),
    ],
    "KiiiKiii": [
        ("p", "DhIK8IDkfiG"),
        ("p", "DhGCvVDkZD7"),
        ("p", "DhAjgALkcxZ"),
        ("p", "Dg4Sr6tEQJa"),
        ("p", "DgnI428EuI6"),
        ("p", "DghOdCPEY6Q"),
        ("p", "DghUyDlkYd0"),
        ("reel", "DgJMVsKBvbp"),
    ],
}
CONTENTS_PATH = Path(__file__).with_name("contents.json")
YOUTUBE_ID = re.compile(
    r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/))([A-Za-z0-9_-]{11})"
)
OG_TAG = re.compile(r'property="og:([^"]+)" content="([^"]*)"', re.IGNORECASE)
INSTAGRAM_DATE = re.compile(r"on ([A-Z][a-z]+ \d{1,2}, \d{4})")


def request(url: str, accept: str = "text/html,application/json") -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": accept,
        },
    )
    with urllib.request.urlopen(req, timeout=25) as response:
        return response.read().decode("utf-8", "replace")


def request_json(url: str, origin: str | None = None) -> dict:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if origin:
        headers["Origin"] = origin
        headers["Referer"] = origin.rstrip("/") + "/"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))


def unescape(value: str | None) -> str:
    return html.unescape(value or "").replace("\\n", "\n").strip()


def parse_instagram_date(description: str) -> str | None:
    match = INSTAGRAM_DATE.search(description)
    if not match:
        return None
    try:
        return datetime.strptime(match.group(1), "%B %d, %Y").date().isoformat()
    except ValueError:
        return None


def iso_date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        return value[:10] if len(value) >= 10 else None


def youtube_id(text: str) -> str | None:
    match = YOUTUBE_ID.search(text or "")
    return match.group(1) if match else None


def download_media(url: str | None, stem: str) -> str | None:
    if not url:
        return None
    if url.startswith("/sns/"):
        return url
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    suffix = ".jpg"
    lowered = url.lower()
    if ".png" in lowered:
        suffix = ".png"
    elif ".webp" in lowered:
        suffix = ".webp"
    elif ".mp4" in lowered:
        suffix = ".mp4"
    path = MEDIA_DIR / f"{stem}{suffix}"
    if path.exists() and path.stat().st_size > 0:
        return f"/sns/{path.name}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Referer": "https://www.instagram.com/"})
        with urllib.request.urlopen(req, timeout=25) as response:
            path.write_bytes(response.read())
        return f"/sns/{path.name}"
    except (urllib.error.URLError, TimeoutError, OSError) as error:
        print(f"skip media: {url} ({error})", file=sys.stderr)
        return url


def tag_members(text: str, group: str) -> str | None:
    return format_members(extract_members(text, group))


def make_record(
    *,
    post_id: str,
    group: str,
    platform: str,
    media_type: str,
    caption: str,
    date: str | None,
    thumbnail_url: str | None,
    media_url: str | None,
    post_url: str,
    embed_url: str | None = None,
    video_id: str | None = None,
) -> dict:
    lines = [line.strip() for line in caption.splitlines() if line.strip() and line.strip() not in {"[🎥]", "[📸]", "[📺]", "[📢]", "[🗳]"}]
    title = lines[0] if lines else (caption.splitlines()[0].strip() if caption.strip() else f"{group} {platform}")
    local_thumb = download_media(thumbnail_url, post_id)
    local_media = media_url
    if media_url and media_url != thumbnail_url and not video_id:
        local_media = download_media(media_url, f"{post_id}-media") or media_url
    return {
        "id": post_id,
        "group": group,
        "platform": platform,
        "media_type": media_type,
        "title": title[:120],
        "caption": caption,
        "date": date,
        "member": tag_members(caption, group),
        "thumbnail_url": local_thumb or thumbnail_url,
        "media_url": (local_thumb or thumbnail_url) if media_type == "photo" else (local_media or local_thumb or thumbnail_url),
        "embed_url": embed_url,
        "video_id": video_id,
        "post_url": post_url,
    }


def instagram_shortcodes(profile_html: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    seen: set[str] = set()
    for kind, code in re.findall(r"/(p|reel)/([A-Za-z0-9_-]+)", profile_html):
        if code in seen:
            continue
        seen.add(code)
        found.append((kind, code))
    return found


def parse_instagram_embed(page: str) -> tuple[str, str | None, str | None]:
    caption = ""
    match = re.search(r'class="Caption">(.*?)</div>', page, re.S)
    if match:
        text = re.sub(r"<br\s*/?>", "\n", match.group(1), flags=re.I)
        text = re.sub(r"<[^>]+>", "", text)
        caption = unescape(text)
        caption = re.sub(r"^[A-Za-z0-9._]+\n+", "", caption).strip()
    photos = [unescape(item) for item in re.findall(r"https://scontent[^\"']+", page)]
    photos = [item for item in photos if "/v/t51.82787-15/" in item or "/v/t51.71878-15/" in item or "dst-jpg_e35" in item]
    image = photos[0] if photos else None
    date = None
    yymmdd = re.search(r"\b(\d{6})\b", caption)
    if yymmdd:
        raw = yymmdd.group(1)
        date = f"20{raw[:2]}-{raw[2:4]}-{raw[4:6]}"
    return caption, image, date


def ytdlp_instagram(url: str) -> dict | None:
    options = {
        "quiet": True,
        "noprogress": True,
        "skip_download": True,
        "ignore_no_formats_error": True,
        "no_warnings": True,
        "ignoreerrors": True,
    }
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as error:
        print(f"skip instagram ytdlp: {url} ({error})", file=sys.stderr)
        return None
    return info if isinstance(info, dict) else None


def download_instagram_video(url: str, stem: str) -> str | None:
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    path = MEDIA_DIR / f"{stem}.mp4"
    if path.exists() and path.stat().st_size > 0:
        return f"/sns/{path.name}"
    options = {
        "quiet": True,
        "noprogress": True,
        "no_warnings": True,
        "outtmpl": str(MEDIA_DIR / f"{stem}.%(ext)s"),
        "format": "mp4/best",
        "ignoreerrors": True,
    }
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            ydl.download([url])
    except Exception as error:
        print(f"skip instagram video: {url} ({error})", file=sys.stderr)
        return None
    if path.exists() and path.stat().st_size > 0:
        return f"/sns/{path.name}"
    for candidate in MEDIA_DIR.glob(f"{stem}.*"):
        if candidate.suffix.lower() in {".mp4", ".webm", ".mkv"} and candidate.stat().st_size > 0:
            return f"/sns/{candidate.name}"
    return None


def upload_date_iso(value: str | None, timestamp: int | None = None) -> str | None:
    if value and len(value) == 8 and value.isdigit():
        return f"{value[:4]}-{value[4:6]}-{value[6:8]}"
    if timestamp:
        return datetime.fromtimestamp(timestamp, tz=timezone.utc).date().isoformat()
    return None


def fetch_instagram_post(group: str, kind: str, code: str) -> dict | None:
    url = f"https://www.instagram.com/{kind}/{code}/"
    caption = ""
    image = None
    video = None
    date = None
    info = ytdlp_instagram(url)
    if info:
        caption = unescape(info.get("description") or "")
        image = info.get("thumbnail")
        video = info.get("url")
        date = upload_date_iso(info.get("upload_date"), info.get("timestamp"))
        entries = [item for item in (info.get("entries") or []) if item]
        source = info
        if entries:
            source = entries[0]
            caption = caption or unescape(source.get("description") or "")
            image = image or source.get("thumbnail")
            video = video or source.get("url")
            date = date or upload_date_iso(source.get("upload_date"), source.get("timestamp"))
            if any(item.get("url") or item.get("vcodec") not in {None, "none"} for item in entries):
                video = video or next((item.get("url") for item in entries if item.get("url")), None)
        if not image:
            thumbs = source.get("thumbnails") or info.get("thumbnails") or []
            if thumbs:
                image = thumbs[-1].get("url")

    if not image:
        try:
            page = request(url)
            tags = {key: unescape(value) for key, value in OG_TAG.findall(page)}
            caption = caption or tags.get("title") or tags.get("description") or ""
            if "on Instagram:" in caption:
                caption = caption.split("on Instagram:", 1)[1].strip().strip('"')
            description = tags.get("description") or caption
            image = tags.get("image")
            video = video or tags.get("video")
            date = date or parse_instagram_date(description)
        except (urllib.error.URLError, TimeoutError) as error:
            print(f"skip instagram page: {url} ({error})", file=sys.stderr)

    if not image:
        try:
            embed = request(f"https://www.instagram.com/{kind}/{code}/embed/captioned/")
            embed_caption, embed_image, embed_date = parse_instagram_embed(embed)
            caption = caption or embed_caption
            image = embed_image
            date = date or embed_date
        except (urllib.error.URLError, TimeoutError) as error:
            print(f"skip instagram embed: {code} ({error})", file=sys.stderr)

    if not image and not caption:
        return None
    media_type = "video" if kind == "reel" or video else "photo"
    local_video = download_instagram_video(url, f"ig-{code}") if media_type == "video" else None
    return make_record(
        post_id=f"ig-{code}",
        group=group,
        platform="Instagram",
        media_type=media_type,
        caption=caption,
        date=date,
        thumbnail_url=image,
        media_url=local_video or video or image,
        post_url=url,
        embed_url=f"https://www.instagram.com/{kind}/{code}/embed",
    )


def collect_instagram(group: str, profile_url: str) -> list[dict]:
    try:
        page = request(profile_url)
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"skip instagram profile: {profile_url} ({error})", file=sys.stderr)
        return []
    records = []
    codes = instagram_shortcodes(page) or INSTAGRAM_FALLBACK.get(group, [])
    if not instagram_shortcodes(page):
        print(f"instagram {group}: profile list unavailable, using recent public posts", file=sys.stderr)
    for kind, code in codes[:INSTAGRAM_LIMIT]:
        record = fetch_instagram_post(group, kind, code)
        if record:
            records.append(record)
        time.sleep(0.35)
    print(f"instagram {group}: {len(records)}")
    return records


def enrich_x_status(status_url: str) -> dict:
    match = re.search(r"/status/(\d+)", status_url)
    if not match:
        return {}
    handle_match = re.search(r"(?:x|twitter)\.com/([^/]+)/status/", status_url)
    handle = handle_match.group(1) if handle_match else "IVEstarship"
    try:
        payload = request_json(f"https://api.fxtwitter.com/{handle}/status/{match.group(1)}")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return {}
    return payload.get("tweet") or {}


def collect_x(group: str, handle: str, community_id: int) -> list[dict]:
    records = []
    try:
        payload = request_json(
            f"https://svc-api.berriz.in/service/v1/community/main/sns/{community_id}",
            origin="https://berriz.in",
        )
        items = ((payload.get("data") or {}).get("communitySnsContents")) or []
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        print(f"skip x feed: {handle} ({error})", file=sys.stderr)
        items = []

    for item in items:
        if item.get("snsType") != "X":
            continue
        if (item.get("x") or {}).get("isRetweet"):
            continue
        post_url = item.get("snsOutLinkUrl") or ""
        tweet = enrich_x_status(post_url) if post_url else {}
        caption = tweet.get("text") or item.get("snsText") or ""
        media = tweet.get("media") or {}
        photos = media.get("photos") or []
        videos = media.get("videos") or []
        external = media.get("external") or {}
        yt = youtube_id(caption) or youtube_id(external.get("url") or "")
        thumbnail = (
            (photos[0].get("url") if photos else None)
            or (videos[0].get("thumbnail_url") if videos else None)
            or external.get("thumbnail_url")
            or item.get("snsThumbnailUrl")
        )
        media_url = (
            (videos[0].get("url") if videos else None)
            or (photos[0].get("url") if photos else None)
            or thumbnail
        )
        media_type = "video" if videos or yt or "[🎥]" in caption or "🎥" in caption else "photo"
        if not thumbnail and yt:
            thumbnail = f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg"
        if not thumbnail and media_type == "photo":
            continue
        status_id = re.search(r"/status/(\d+)", post_url)
        post_id = f"x-{status_id.group(1) if status_id else abs(hash(post_url))}"
        date = None
        if tweet.get("created_timestamp"):
            date = datetime.fromtimestamp(tweet["created_timestamp"], tz=timezone.utc).date().isoformat()
        else:
            date = iso_date(item.get("snsPublishedAt"))
        records.append(
            make_record(
                post_id=post_id,
                group=group,
                platform="X",
                media_type=media_type,
                caption=caption,
                date=date,
                thumbnail_url=thumbnail or (f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg" if yt else None),
                media_url=media_url,
                post_url=post_url or f"https://x.com/{handle}",
                video_id=yt,
            )
        )
        time.sleep(0.2)
    print(f"x {group}: {len(records)}")
    return records


def contents_video_id(title: str, group: str) -> str | None:
    if not CONTENTS_PATH.exists() or not title:
        return None
    try:
        items = json.loads(CONTENTS_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    needle = title.strip().lower()
    for item in items if isinstance(items, list) else []:
        if item.get("group") == group and str(item.get("title") or "").strip().lower() == needle:
            video_id = item.get("video_id")
            if isinstance(video_id, str) and video_id:
                return video_id
    return None


def collect_berriz(group: str, community_id: int, community_key: str) -> list[dict]:
    records = []
    try:
        payload = request_json(
            f"https://svc-api.berriz.in/service/v1/community/main/{community_id}",
            origin="https://berriz.in",
        )
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        print(f"skip berriz: {group} ({error})", file=sys.stderr)
        return []
    data = payload.get("data") or {}
    for media in data.get("latestMedias") or []:
        if media.get("isFanclubOnly"):
            continue
        media_type = "photo" if media.get("mediaType") == "PHOTO" or media.get("photo") else "video"
        yt = None
        youtube_info = media.get("youtube") or {}
        if isinstance(youtube_info, dict):
            yt = youtube_info.get("videoId") or youtube_id(str(youtube_info))
        caption = media.get("title") or ""
        if media_type == "video" and not yt:
            yt = contents_video_id(caption, group)
        records.append(
            make_record(
                post_id=f"bz-media-{media.get('mediaId')}",
                group=group,
                platform="Berriz",
                media_type=media_type,
                caption=caption,
                date=iso_date(media.get("publishedAt")),
                thumbnail_url=media.get("thumbnailUrl"),
                media_url=media.get("thumbnailUrl"),
                post_url=f"https://berriz.in/{community_key}",
                video_id=yt,
            )
        )

    for card in data.get("artistCards") or []:
        source = card.get("card") or {}
        image = source.get("imageUrl")
        body = source.get("body") or ""
        name = source.get("userNickname") or ""
        if not image and not body:
            continue
        caption = f"{name}\n{body}".strip()
        records.append(
            make_record(
                post_id=f"bz-card-{source.get('contentId')}",
                group=group,
                platform="Berriz",
                media_type="photo" if image else "photo",
                caption=caption,
                date=iso_date(card.get("createdAt")),
                thumbnail_url=image or source.get("profileImageUrl"),
                media_url=image or source.get("profileImageUrl"),
                post_url=f"https://berriz.in/{community_key}",
            )
        )
    print(f"berriz {group}: {len(records)}")
    return records


def detect_group_from_url(url: str) -> str:
    lowered = url.lower()
    if any(token in lowered for token in ("kiiikiii", "we_kiiikiii")):
        return "KiiiKiii"
    return "IVE"


def fetch_url(url: str) -> dict | None:
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    group = detect_group_from_url(url)
    if "instagram.com" in host:
        match = re.search(r"/(p|reel)/([A-Za-z0-9_-]+)", url)
        if not match:
            print(f"skip url: {url}", file=sys.stderr)
            return None
        return fetch_instagram_post(group, match.group(1), match.group(2))
    if "x.com" in host or "twitter.com" in host:
        tweet = enrich_x_status(url)
        if not tweet:
            print(f"skip x url: {url}", file=sys.stderr)
            return None
        caption = tweet.get("text") or ""
        media = tweet.get("media") or {}
        photos = media.get("photos") or []
        videos = media.get("videos") or []
        yt = youtube_id(caption)
        thumbnail = (
            (photos[0].get("url") if photos else None)
            or (videos[0].get("thumbnail_url") if videos else None)
            or (f"https://i.ytimg.com/vi/{yt}/hqdefault.jpg" if yt else None)
        )
        date = None
        if tweet.get("created_timestamp"):
            date = datetime.fromtimestamp(tweet["created_timestamp"], tz=timezone.utc).date().isoformat()
        return make_record(
            post_id=f"x-{tweet.get('id')}",
            group=group,
            platform="X",
            media_type="video" if videos or yt else "photo",
            caption=caption,
            date=date,
            thumbnail_url=thumbnail,
            media_url=(videos[0].get("url") if videos else None) or thumbnail,
            post_url=tweet.get("url") or url,
            video_id=yt,
        )
    if "berriz.in" in host:
        community_id = 2 if group == "KiiiKiii" else 7
        key = "kiiikiii" if group == "KiiiKiii" else "ive"
        collected = collect_berriz(group, community_id, key)
        return collected[0] if collected else None
    print(f"skip unsupported url: {url}", file=sys.stderr)
    return None


def load_existing() -> list[dict]:
    if not OUTPUT_PATH.exists():
        return []
    try:
        parsed = json.loads(OUTPUT_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []
    return parsed if isinstance(parsed, list) else []


def merge_records(existing: list[dict], incoming: list[dict]) -> list[dict]:
    merged = {item["id"]: item for item in existing if item.get("id")}
    for item in incoming:
        merged[item["id"]] = item
    return sorted(merged.values(), key=lambda item: item.get("date") or "", reverse=True)


def collect_official() -> list[dict]:
    records: list[dict] = []
    for account in OFFICIAL_ACCOUNTS:
        if account["platform"] == "Instagram":
            records.extend(collect_instagram(account["group"], account["url"]))
        elif account["platform"] == "X":
            records.extend(collect_x(account["group"], account["handle"], account["community_id"]))
        else:
            records.extend(collect_berriz(account["group"], account["community_id"], account["community_key"]))
    return records


def main() -> None:
    urls = [arg for arg in sys.argv[1:] if arg.startswith("http")]
    incoming: list[dict] = []
    if urls:
        for url in urls:
            if "berriz.in" in url:
                group = detect_group_from_url(url)
                incoming.extend(collect_berriz(group, 2 if group == "KiiiKiii" else 7, "kiiikiii" if group == "KiiiKiii" else "ive"))
            else:
                record = fetch_url(url)
                if record:
                    incoming.append(record)
    else:
        incoming = collect_official()
    merged = merge_records(load_existing(), incoming)
    if not merged:
        print("skip overwrite: no SNS posts collected", file=sys.stderr)
        raise SystemExit(1)
    OUTPUT_PATH.write_text(json.dumps(merged, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"saved {len(merged)} posts -> {OUTPUT_PATH}")
    counts: dict[str, int] = {}
    for item in merged:
        key = f"{item['group']} / {item['platform']} / {item['media_type']}"
        counts[key] = counts.get(key, 0) + 1
    for key, count in sorted(counts.items()):
        print(f"  {key}: {count}")


if __name__ == "__main__":
    main()

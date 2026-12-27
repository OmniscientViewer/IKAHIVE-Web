"""Data contract for the IKAHIVE Moments photo archive.

Every stored record, preview or live, must pass :func:`validate_post`. The
contract is deliberately independent of the video archive: Moments keeps its
own ids, media paths, permission references and snapshot.
"""

from __future__ import annotations

import hashlib
import re
import struct
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import parse_qs, urlparse

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

try:  # Asia/Seoul is the archive's only calendar day (date_contract.py).
    from zoneinfo import ZoneInfo

    KST = ZoneInfo("Asia/Seoul")
except Exception:  # pragma: no cover - zoneinfo is stdlib on supported Pythons
    KST = timezone(timedelta(hours=9))

SCHEMA = 1
DATA_MODES = ("preview", "live")
GROUP_ROSTER: dict[str, tuple[str, ...]] = {
    "IVE": ("가을", "안유진", "장원영", "레이", "리즈", "이서"),
    "KiiiKiii": ("지유", "이솔", "수이", "하음", "키야"),
}
GROUPS = tuple(GROUP_ROSTER)
MEMBER_GROUP = {member: group for group, members in GROUP_ROSTER.items() for member in members}

MEMBER_EN = {
    "가을": "Gaeul",
    "안유진": "Yujin",
    "장원영": "Wonyoung",
    "레이": "Rei",
    "리즈": "Liz",
    "이서": "Leeseo",
    "지유": "Jiyu",
    "이솔": "Isol",
    "수이": "Sui",
    "하음": "Haum",
    "키야": "Kiya",
}

MEMBER_ALIASES: dict[str, str] = {}
for _member, _english in MEMBER_EN.items():
    MEMBER_ALIASES[_member] = _member
    MEMBER_ALIASES[_english.lower()] = _member
MEMBER_ALIASES.update(
    {
        "yujin": "안유진",
        "an yujin": "안유진",
        "anyujin": "안유진",
        "gaeul": "가을",
        "rei": "레이",
        "wonyoung": "장원영",
        "jang wonyoung": "장원영",
        "jangwonyoung": "장원영",
        "liz": "리즈",
        "leeseo": "이서",
        "lee seo": "이서",
        "jiyu": "지유",
        "ji yu": "지유",
        "isol": "이솔",
        "leesol": "이솔",
        "lee sol": "이솔",
        "sui": "수이",
        "haum": "하음",
        "kiya": "키야",
        "kya": "키야",
    }
)

SOURCES: dict[str, dict[str, str]] = {
    "instagram": {"label": "Instagram", "accent": "#E1306C", "host": "instagram.com"},
    "x": {"label": "X", "accent": "#0F1419", "host": "x.com"},
    "berriz": {"label": "Berriz", "accent": "#FF4D6D", "host": "berriz.ai"},
}

MIME_BY_SUFFIX = {
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".avif": "image/avif",
}

POST_ID = re.compile(r"^mom-[a-z0-9][a-z0-9-]{2,63}$")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
HASHTAG = re.compile(r"^#[^\s#]{1,40}$")
URL = re.compile(r"^https://[^\s]+$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

MAX_MEDIA_PER_POST = 20
MIN_ORIGINAL_LONG_EDGE = 1000


def normalize_account(value: Any) -> str:
    return str(value or "").strip().lstrip("@").lower()


def normalize_member(value: Any) -> str | None:
    key = str(value or "").strip().lower()
    if not key:
        return None
    if key in MEMBER_GROUP:
        return key
    return MEMBER_ALIASES.get(key)


def parse_instant(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed


def kst_date(instant: datetime) -> str:
    return instant.astimezone(KST).date().isoformat()


def today_kst(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(KST).date()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def svg_dimensions(head: bytes) -> tuple[int, int] | None:
    text = head[:4096].decode("utf-8", "ignore")
    width = re.search(r'\bwidth="(\d+(?:\.\d+)?)"', text)
    height = re.search(r'\bheight="(\d+(?:\.\d+)?)"', text)
    if width and height:
        return int(float(width.group(1))), int(float(height.group(1)))
    return None


def png_dimensions(head: bytes) -> tuple[int, int] | None:
    if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n":
        width, height = struct.unpack(">II", head[16:24])
        return int(width), int(height)
    return None


def jpeg_dimensions(head: bytes) -> tuple[int, int] | None:
    if not head.startswith(b"\xff\xd8"):
        return None
    index = 2
    while index + 9 < len(head):
        if head[index] != 0xFF:
            index += 1
            continue
        marker = head[index + 1]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            height, width = struct.unpack(">HH", head[index + 5 : index + 9])
            return int(width), int(height)
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            index += 2
            continue
        length = struct.unpack(">H", head[index + 2 : index + 4])[0]
        index += 2 + length
    return None


def image_dimensions(path: Path) -> tuple[int, int] | None:
    with path.open("rb") as handle:
        head = handle.read(65536)
    suffix = path.suffix.lower()
    if suffix == ".png":
        return png_dimensions(head)
    if suffix in (".jpg", ".jpeg"):
        return jpeg_dimensions(head)
    if suffix == ".svg":
        return svg_dimensions(head)
    return None


RESIZE_KEYS = {"w", "h", "width", "height", "s", "crop", "fit", "resize", "size", "maxwidth", "maxheight"}


def has_resize_params(url: str) -> bool:
    """True when a URL points at a re-encoded/resized derivative, not the asset."""
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    for key in query:
        if key.lower() in RESIZE_KEYS:
            return True
    # Instagram's CDN marks derivatives in stp: dst-jpg_e35_s1080x1080, s640x640.
    for value in query.get("stp", []):
        if re.search(r"(?:^|_)s\d{2,}x\d{2,}", value):
            return True
    return False


def host_of(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""


def host_matches_source(url: str, source: str) -> bool:
    host = host_of(url)
    if not host:
        return False
    expected = SOURCES.get(source, {}).get("host", "")
    if not expected:
        return False
    return host == expected or host.endswith("." + expected)


def media_path_problem(path_value: Any) -> str | None:
    if not isinstance(path_value, str) or not path_value.startswith("/moments-media/"):
        return "path must live under /moments-media/"
    if ".." in path_value or "//" in path_value:
        return "path is not canonical"
    suffix = Path(path_value).suffix.lower()
    if suffix not in MIME_BY_SUFFIX:
        return f"unsupported media suffix {suffix or '(none)'}"
    return None


def validate_media(image: Any, mode: str, where: str) -> list[str]:
    problems: list[str] = []
    if not isinstance(image, dict):
        return [f"{where}: image must be an object"]
    if not isinstance(image.get("id"), str) or not image["id"].strip():
        problems.append(f"{where}: missing image id")
    if not isinstance(image.get("alt"), str) or not image["alt"].strip():
        problems.append(f"{where}: missing alt text")

    original = image.get("original")
    if not isinstance(original, dict):
        return problems + [f"{where}: missing original"]
    if original.get("transcoded") is not False:
        problems.append(f"{where}: original must not be transcoded")
    width, height = original.get("width"), original.get("height")
    if not isinstance(width, int) or not isinstance(height, int) or width <= 0 or height <= 0:
        problems.append(f"{where}: original needs positive integer width/height")
        width = height = 0
    if max(width, height) < MIN_ORIGINAL_LONG_EDGE:
        problems.append(f"{where}: original {width}x{height} is below the {MIN_ORIGINAL_LONG_EDGE}px long edge")
    if not isinstance(original.get("bytes"), int) or original["bytes"] <= 0:
        problems.append(f"{where}: original needs a positive byte size")
    if not isinstance(original.get("sha256"), str) or not HEX64.match(original["sha256"]):
        problems.append(f"{where}: original needs a sha256")
    path_problem = media_path_problem(original.get("path"))
    if path_problem:
        problems.append(f"{where}: original {path_problem}")

    source_url = original.get("source_url")
    if mode == "live":
        if original.get("placeholder"):
            problems.append(f"{where}: live media cannot be a placeholder")
        if not isinstance(source_url, str) or not URL.match(source_url):
            problems.append(f"{where}: live media needs the https source_url")
        elif has_resize_params(source_url):
            problems.append(f"{where}: source_url points at a resized derivative")
    else:
        if original.get("placeholder") is not True:
            problems.append(f"{where}: preview media must be marked placeholder")
        if source_url is not None:
            problems.append(f"{where}: preview media must not claim a source_url")

    thumb = image.get("thumb")
    if thumb is not None:
        if not isinstance(thumb, dict):
            problems.append(f"{where}: thumb must be an object")
        else:
            if not isinstance(thumb.get("path"), str) or thumb.get("path") == original.get("path"):
                problems.append(f"{where}: thumb must be a separate file")
            tw, th = thumb.get("width"), thumb.get("height")
            if not isinstance(tw, int) or not isinstance(th, int) or tw <= 0 or th <= 0:
                problems.append(f"{where}: thumb needs positive integer width/height")
            elif width and height and tw * th >= width * height:
                problems.append(f"{where}: thumb must be smaller than the original")
            if not isinstance(thumb.get("sha256"), str) or not HEX64.match(thumb["sha256"]):
                problems.append(f"{where}: thumb needs a sha256")
            if not isinstance(thumb.get("bytes"), int) or thumb["bytes"] <= 0:
                problems.append(f"{where}: thumb needs a positive byte size")
            thumb_problem = media_path_problem(thumb.get("path"))
            if thumb_problem:
                problems.append(f"{where}: thumb {thumb_problem}")
    return problems


def validate_post(post: Any, mode: str) -> list[str]:
    """Return every contract violation for one stored post."""
    if not isinstance(post, dict):
        return ["post must be an object"]
    problems: list[str] = []
    post_id = post.get("id")
    if not isinstance(post_id, str) or not POST_ID.match(post_id):
        problems.append(f"{post_id!r}: id must look like mom-ive-ig-001")
        post_id = "?"
    source = post.get("source")
    if source not in SOURCES:
        problems.append(f"{post_id}: unknown source {source!r}")
    group = post.get("group")
    if group not in GROUPS:
        problems.append(f"{post_id}: unknown group {group!r}")
        return problems

    members = post.get("members")
    if not isinstance(members, list):
        problems.append(f"{post_id}: members must be a list")
        members = []
    canonical: list[str] = []
    for value in members:
        if not isinstance(value, str):
            problems.append(f"{post_id}: member {value!r} is not a string")
            continue
        member = normalize_member(value)
        if member is None:
            problems.append(f"{post_id}: unknown member {value!r}")
            continue
        if member != value:
            problems.append(f"{post_id}: member {value!r} must be stored as {member}")
        if MEMBER_GROUP.get(member) != group:
            problems.append(f"{post_id}: {member} belongs to {MEMBER_GROUP.get(member)}, not {group}")
        if member not in canonical:
            canonical.append(member)
    if len(canonical) != len(members):
        problems.append(f"{post_id}: duplicate members")

    instant = parse_instant(post.get("posted_at"))
    if instant is None:
        problems.append(f"{post_id}: posted_at must be an ISO instant with an offset")
    stored_date = post.get("date")
    if not isinstance(stored_date, str) or not DATE.match(stored_date):
        problems.append(f"{post_id}: date must be YYYY-MM-DD")
    elif instant is not None and stored_date != kst_date(instant):
        problems.append(f"{post_id}: date {stored_date} is not the Asia/Seoul day of posted_at")

    caption = post.get("caption")
    if not isinstance(caption, str) or not caption.strip():
        problems.append(f"{post_id}: caption must be a non-empty string")
    hashtags = post.get("hashtags")
    if not isinstance(hashtags, list):
        problems.append(f"{post_id}: hashtags must be a list")
        hashtags = []
    for tag in hashtags:
        if not isinstance(tag, str) or not HASHTAG.match(tag):
            problems.append(f"{post_id}: invalid hashtag {tag!r}")

    if not isinstance(post.get("account"), str) or not normalize_account(post.get("account")):
        problems.append(f"{post_id}: missing account")
    if not isinstance(post.get("account_name"), str) or not post["account_name"].strip():
        problems.append(f"{post_id}: missing account_name")

    post_url = post.get("post_url")
    if mode == "live":
        if not isinstance(post_url, str) or not URL.match(post_url):
            problems.append(f"{post_id}: live post needs an https post_url")
        elif source in SOURCES and not host_matches_source(post_url, source):
            problems.append(f"{post_id}: post_url host does not match {source}")
    elif post_url is not None:
        problems.append(f"{post_id}: preview post must not claim a post_url")
    if not isinstance(post.get("source_ref"), str) or not post["source_ref"].strip():
        problems.append(f"{post_id}: missing source_ref")

    media = post.get("media")
    if not isinstance(media, list) or not media:
        problems.append(f"{post_id}: media must be a non-empty list")
        media = []
    if len(media) > MAX_MEDIA_PER_POST:
        problems.append(f"{post_id}: {len(media)} images exceeds the {MAX_MEDIA_PER_POST} per-post cap")
    seen_ids: set[str] = set()
    seen_hashes: set[str] = set()
    for index, image in enumerate(media):
        problems.extend(validate_media(image, mode, f"{post_id}/media[{index}]"))
        if isinstance(image, dict):
            image_id = image.get("id")
            if isinstance(image_id, str):
                if image_id in seen_ids:
                    problems.append(f"{post_id}: duplicate image id {image_id}")
                seen_ids.add(image_id)
            original = image.get("original")
            digest = original.get("sha256") if isinstance(original, dict) else None
            if isinstance(digest, str):
                if digest in seen_hashes:
                    problems.append(f"{post_id}: duplicate image bytes {digest[:12]}")
                seen_hashes.add(digest)

    if not isinstance(post.get("permission_ref"), str) or not post["permission_ref"].strip():
        problems.append(f"{post_id}: missing permission_ref")
    verification = post.get("verification")
    if not isinstance(verification, dict):
        problems.append(f"{post_id}: missing verification block")
    else:
        status = verification.get("status")
        allowed = {"verified"} if mode == "live" else {"preview", "verified"}
        if status not in allowed:
            problems.append(f"{post_id}: verification status {status!r} is not allowed in {mode} mode")
        if not isinstance(verification.get("checked_at"), str) or not verification["checked_at"].strip():
            problems.append(f"{post_id}: verification.checked_at is required")
        if not isinstance(verification.get("method"), str) or not verification["method"].strip():
            problems.append(f"{post_id}: verification.method is required")

    preview = post.get("preview")
    if mode == "live" and preview:
        problems.append(f"{post_id}: preview rows cannot be published live")
    if mode == "preview" and preview is not True:
        problems.append(f"{post_id}: preview dataset rows must set preview: true")

    problems.extend(identity_problems(post, group, canonical))
    return problems


def identity_problems(post: dict[str, Any], group: str, members: list[str]) -> list[str]:
    """Reject rows whose own text names a member of the other group."""
    post_id = post.get("id", "?")
    caption = post.get("caption") if isinstance(post.get("caption"), str) else ""
    hashtags = post.get("hashtags") if isinstance(post.get("hashtags"), list) else []
    text = " ".join([caption, " ".join(tag for tag in hashtags if isinstance(tag, str)), str(post.get("account_name", ""))])
    try:  # Reuse the archive's identity matcher instead of a second rulebook.
        import member_detect
    except Exception:
        return []
    problems: list[str] = []
    mentioned = {mention.member for mention in member_detect.member_mentions(text)}
    for member in mentioned:
        if MEMBER_GROUP.get(member) != group:
            problems.append(f"{post_id}: text names {member} of {MEMBER_GROUP.get(member)}")
    supported = {mention.member for mention in member_detect.member_mentions(text, group)}
    for member in members:
        if member not in supported:
            problems.append(f"{post_id}: declared member {member} has no evidence in the post text")
    return problems


def duplicate_key(post: dict[str, Any]) -> str:
    url = post.get("post_url")
    if isinstance(url, str) and url:
        parsed = urlparse(url)
        clean = f"{parsed.scheme}://{parsed.hostname}{(parsed.path or '').rstrip('/')}".lower()
        return "url:" + clean
    source = str(post.get("source") or "")
    account = normalize_account(post.get("account"))
    ref = str(post.get("source_ref") or "").strip().lower()
    if ref:
        return f"ref:{source}:{account}:{ref}"
    caption = re.sub(r"\s+", " ", str(post.get("caption") or "")).strip().lower()
    return f"body:{source}:{account}:{post.get('date')}:{caption[:80]}"


def iter_media(dataset: dict[str, Any]) -> Iterable[tuple[dict[str, Any], dict[str, Any]]]:
    for post in dataset.get("posts", []) or []:
        if isinstance(post, dict):
            for image in post.get("media", []) or []:
                if isinstance(image, dict):
                    yield post, image

"""Source adapters for the IKAHIVE Moments collector.

Live collection talks to the official APIs only, with an explicit token and
``--allow-network``. Instagram and X pages are never scraped. Berriz has no
public read API, so it uses an official export file. Parsing and download are
separated from validation so the collector can refuse a row before it lands in
the archive.
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import tempfile
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .model import (
    KST,
    MIME_BY_SUFFIX,
    has_resize_params,
    image_dimensions,
    kst_date,
    normalize_account,
    parse_instant,
    sha256_file,
)

USER_AGENT = "IKAHIVE-Moments-Collector/0.1.2 (+https://www.ikahive.kr/moments)"
MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp", "image/avif", "image/svg+xml"}
HASHTAG = re.compile(r"#[^\s#]{1,40}")


class AdapterError(RuntimeError):
    pass


class NeedsCredentials(AdapterError):
    pass


class NeedsConsent(AdapterError):
    pass


@dataclass
class Downloaded:
    path: Path
    width: int
    height: int
    bytes: int
    sha256: str
    mime: str


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")[:48]


def _hashtags(*texts: str) -> list[str]:
    found: list[str] = []
    for text in texts:
        for tag in HASHTAG.findall(text or ""):
            if tag not in found:
                found.append(tag)
    return found


def _detect_members(text: str, group: str) -> list[str]:
    try:
        import member_detect

        return list(member_detect.extract_members(text, group))
    except Exception:
        return []


def _instant(value: Any) -> str:
    if isinstance(value, str):
        parsed = parse_instant(value)
        if parsed is None and value.endswith("+0000"):
            parsed = parse_instant(value[:-5] + "+00:00")
        if parsed is not None:
            return parsed.astimezone(KST).isoformat()
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=timezone.utc).astimezone(KST).isoformat()
    raise AdapterError(f"unreadable timestamp {value!r}")


def _media_entry(media_id: str, url: str, width: Any, height: Any, alt: str) -> dict[str, Any]:
    if not isinstance(url, str) or not url.startswith("https://"):
        raise AdapterError(f"media {media_id}: https url required")
    if has_resize_params(url):
        raise AdapterError(f"media {media_id}: url is a resized derivative")
    # Graph API carousel children do not always carry dimensions; the
    # downloader measures the real bytes and fills them in before validation.
    width = width if isinstance(width, int) and width > 0 else 0
    height = height if isinstance(height, int) and height > 0 else 0
    suffix = Path(urllib.parse.urlparse(url).path).suffix.lower()
    mime = MIME_BY_SUFFIX.get(suffix) or mimetypes.guess_type(url)[0] or "application/octet-stream"
    if mime not in ALLOWED_MIME:
        raise AdapterError(f"media {media_id}: unsupported mime {mime}")
    return {
        "id": f"img-{_slug(media_id)}",
        "alt": alt or "IVE · KiiiKiii Moments photo",
        "original": {
            "path": "",
            "width": width,
            "height": height,
            "bytes": 0,
            "sha256": "",
            "mime": mime,
            "transcoded": False,
            "placeholder": False,
            "source_url": url,
        },
    }


def _post(
    *,
    source: str,
    group: str,
    account: str,
    account_name: str,
    source_ref: str,
    post_url: str,
    posted_at: Any,
    caption: str,
    permission_ref: str,
    images: list[dict[str, Any]],
    method: str,
) -> dict[str, Any]:
    instant = _instant(posted_at)
    members = _detect_members(caption, group)
    return {
        "id": f"mom-{source}-{group.lower()}-{_slug(source_ref)}",
        "source": source,
        "account": normalize_account(account),
        "account_name": account_name,
        "post_url": post_url,
        "source_ref": source_ref,
        "posted_at": instant,
        "date": kst_date(parse_instant(instant)),
        "group": group,
        "members": members,
        "caption": caption.strip(),
        "hashtags": _hashtags(caption),
        "permission_ref": permission_ref,
        "media": images,
        "verification": {
            "status": "verified",
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "method": method,
            "evidence": post_url,
        },
    }


def parse_instagram(payload: dict[str, Any], group: str, permission_ref: str) -> list[dict[str, Any]]:
    account = payload.get("account")
    account_name = payload.get("account_name") or f"{group} OFFICIAL"
    rows: list[dict[str, Any]] = []
    for entry in payload.get("posts", []) or []:
        media = [
            _media_entry(
                str(item.get("id") or f"{entry.get('shortcode')}-{index}"),
                item.get("url"),
                item.get("width"),
                item.get("height"),
                item.get("alt") or "",
            )
            for index, item in enumerate(entry.get("media", []) or [])
        ]
        if not media:
            continue
        caption = entry.get("caption") or ""
        rows.append(
            _post(
                source="instagram",
                group=group,
                account=account,
                account_name=account_name,
                source_ref=str(entry.get("shortcode") or entry.get("id")),
                post_url=entry.get("permalink"),
                posted_at=entry.get("timestamp"),
                caption=caption,
                permission_ref=permission_ref,
                images=media,
                method="instagram-graph-api",
            )
        )
    return rows


def parse_x(payload: dict[str, Any], group: str, permission_ref: str) -> list[dict[str, Any]]:
    account = payload.get("account")
    account_name = payload.get("account_name") or f"{group} OFFICIAL"
    rows: list[dict[str, Any]] = []
    for entry in payload.get("posts", []) or []:
        images = []
        for index, item in enumerate(entry.get("media", []) or []):
            if item.get("type") not in (None, "photo"):
                continue
            images.append(
                _media_entry(
                    str(item.get("media_key") or item.get("id") or f"{entry.get('id')}-{index}"),
                    item.get("url"),
                    item.get("width"),
                    item.get("height"),
                    item.get("alt_text") or "",
                )
            )
        if not images:
            continue
        rows.append(
            _post(
                source="x",
                group=group,
                account=account,
                account_name=account_name,
                source_ref=str(entry.get("id")),
                post_url=entry.get("url"),
                posted_at=entry.get("created_at"),
                caption=entry.get("text") or "",
                permission_ref=permission_ref,
                images=images,
                method="x-api-v2",
            )
        )
    return rows


def parse_berriz(payload: dict[str, Any], group: str, permission_ref: str) -> list[dict[str, Any]]:
    account = payload.get("account")
    account_name = payload.get("account_name") or f"{group} · BERRIZ"
    rows: list[dict[str, Any]] = []
    for entry in payload.get("posts", []) or []:
        images = [
            _media_entry(
                str(item.get("id") or f"{entry.get('id')}-{index}"),
                item.get("url"),
                item.get("width"),
                item.get("height"),
                item.get("alt") or "",
            )
            for index, item in enumerate(entry.get("images", []) or [])
        ]
        if not images:
            continue
        rows.append(
            _post(
                source="berriz",
                group=group,
                account=account,
                account_name=account_name,
                source_ref=str(entry.get("id")),
                post_url=entry.get("url"),
                posted_at=entry.get("published_at"),
                caption=entry.get("body") or "",
                permission_ref=permission_ref,
                images=images,
                method="berriz-official-export",
            )
        )
    return rows


PARSERS = {"instagram": parse_instagram, "x": parse_x, "berriz": parse_berriz}


def parse_payload(source: str, payload: dict[str, Any], group: str, permission_ref: str) -> list[dict[str, Any]]:
    parser = PARSERS.get(source)
    if parser is None:
        raise AdapterError(f"no adapter for {source}")
    return parser(payload, group, permission_ref)


def download_originals(
    post: dict[str, Any],
    destination: Path,
    opener: Callable[..., Any] = urllib.request.urlopen,
) -> list[Downloaded]:
    """Copy the source bytes without re-encoding and record their identity."""
    staging = Path(tempfile.mkdtemp(prefix="moments-download-"))
    downloaded: list[Downloaded] = []
    try:
        for index, image in enumerate(post["media"]):
            original = image["original"]
            url = original.get("source_url")
            if not isinstance(url, str):
                raise AdapterError(f"{post['id']}: image {image['id']} has no source url")
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "image/*"})
            with opener(request, timeout=45) as response:
                mime = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                data = response.read(MAX_DOWNLOAD_BYTES + 1)
            if len(data) > MAX_DOWNLOAD_BYTES:
                raise AdapterError(f"{post['id']}: image {image['id']} exceeds {MAX_DOWNLOAD_BYTES} bytes")
            if mime and mime not in ALLOWED_MIME:
                raise AdapterError(f"{post['id']}: image {image['id']} content type {mime!r}")
            suffix = Path(urllib.parse.urlparse(url).path).suffix.lower() or ".jpg"
            temp_path = staging / f"{index:02d}{suffix}"
            temp_path.write_bytes(data)
            dimensions = image_dimensions(temp_path)
            if dimensions is None:
                raise AdapterError(f"{post['id']}: image {image['id']} has no readable dimensions")
            width, height = dimensions
            declared = (original.get("width"), original.get("height"))
            if declared[0] and declared[1] and (width, height) != declared:
                raise AdapterError(
                    f"{post['id']}: image {image['id']} is {width}x{height}, source declared "
                    f"{original['width']}x{original['height']}"
                )
            downloaded.append(
                Downloaded(
                    path=temp_path,
                    width=width,
                    height=height,
                    bytes=len(data),
                    sha256=sha256_file(temp_path),
                    mime=mime or MIME_BY_SUFFIX.get(suffix, "image/jpeg"),
                )
            )
        destination.mkdir(parents=True, exist_ok=True)
        for index, (image, asset) in enumerate(zip(post["media"], downloaded), start=1):
            suffix = asset.path.suffix
            final = destination / f"original-{index:02d}{suffix}"
            shutil.copyfile(asset.path, final)
            image["original"].update(
                {
                    "path": f"/moments-media/{destination.name}/original-{index:02d}{suffix}",
                    "bytes": asset.bytes,
                    "sha256": asset.sha256,
                    "mime": asset.mime,
                    "width": asset.width,
                    "height": asset.height,
                }
            )
            asset.path = final
        return downloaded
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def _request_json(url: str, headers: dict[str, str]) -> dict[str, Any]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **headers})
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode("utf-8"))


def fetch_instagram(account: str, allow_network: bool, limit: int = 30) -> dict[str, Any]:
    token = os.environ.get("INSTAGRAM_GRAPH_TOKEN", "").strip()
    user_id = os.environ.get("INSTAGRAM_USER_ID", "").strip()
    if not allow_network:
        raise NeedsConsent("live collection needs --allow-network")
    if not token or not user_id:
        raise NeedsCredentials("set INSTAGRAM_GRAPH_TOKEN and INSTAGRAM_USER_ID")
    fields = "id,caption,media_type,media_url,permalink,timestamp,children{media_url,media_type,width,height}"
    url = (
        f"https://graph.facebook.com/v21.0/{urllib.parse.quote(user_id)}/media"
        f"?fields={urllib.parse.quote(fields)}&limit={limit}&access_token={urllib.parse.quote(token)}"
    )
    payload = _request_json(url, {})
    posts = []
    for entry in payload.get("data", []):
        if entry.get("media_type") == "VIDEO":
            continue
        children = (entry.get("children") or {}).get("data") or []
        media = [
            {
                "id": child.get("id"),
                "url": child.get("media_url"),
                "width": child.get("width"),
                "height": child.get("height"),
                "alt": entry.get("caption", "")[:120],
            }
            for child in children
            if child.get("media_type") != "VIDEO"
        ]
        if not children and entry.get("media_type") == "IMAGE":
            media = [
                {
                    "id": entry.get("id"),
                    "url": entry.get("media_url"),
                    "width": None,
                    "height": None,
                    "alt": entry.get("caption", "")[:120],
                }
            ]
        posts.append(
            {
                "id": entry.get("id"),
                "shortcode": (entry.get("permalink") or "").rstrip("/").split("/")[-1],
                "permalink": entry.get("permalink"),
                "timestamp": entry.get("timestamp"),
                "caption": entry.get("caption") or "",
                "media": media,
            }
        )
    return {"account": account, "posts": posts}


def fetch_x(account: str, allow_network: bool, limit: int = 30) -> dict[str, Any]:
    token = os.environ.get("X_BEARER_TOKEN", "").strip()
    if not allow_network:
        raise NeedsConsent("live collection needs --allow-network")
    if not token:
        raise NeedsCredentials("set X_BEARER_TOKEN")
    headers = {"Authorization": f"Bearer {token}"}
    user = _request_json(f"https://api.x.com/2/users/by/username/{urllib.parse.quote(account)}", headers)
    user_id = (user.get("data") or {}).get("id")
    if not user_id:
        raise AdapterError(f"X account {account!r} was not found")
    query = urllib.parse.urlencode(
        {
            "max_results": max(5, min(limit, 100)),
            "tweet.fields": "created_at",
            "expansions": "attachments.media_keys",
            "media.fields": "url,width,height,alt_text,type",
        }
    )
    payload = _request_json(f"https://api.x.com/2/users/{user_id}/tweets?{query}", headers)
    media_by_key = {item.get("media_key"): item for item in (payload.get("includes") or {}).get("media", [])}
    posts = []
    for entry in payload.get("data", []) or []:
        keys = ((entry.get("attachments") or {}).get("media_keys")) or []
        media = [media_by_key[key] for key in keys if key in media_by_key]
        posts.append(
            {
                "id": entry.get("id"),
                "created_at": entry.get("created_at"),
                "text": entry.get("text") or "",
                "url": f"https://x.com/{account}/status/{entry.get('id')}",
                "media": media,
            }
        )
    return {"account": account, "posts": posts}


def fetch_berriz(account: str, allow_network: bool, limit: int = 30) -> dict[str, Any]:
    raise AdapterError("Berriz has no public read API; use the official export file with --input")


FETCHERS = {"instagram": fetch_instagram, "x": fetch_x, "berriz": fetch_berriz}

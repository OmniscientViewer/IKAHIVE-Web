"""Source classification and dedupe for IKAHIVE Moments."""

from __future__ import annotations

import re
from typing import Any, Iterable
from urllib.parse import urlparse

from .model import SOURCES, duplicate_key, normalize_account, sha256_bytes

INSTAGRAM_PATH = re.compile(r"^/(?:p|reel|reels|tv)/[A-Za-z0-9_-]+/?$")
X_PATH = re.compile(r"^/[A-Za-z0-9_]{1,15}/status/\d+/?$")
BERRIZ_PATH = re.compile(r"^/(?:post|posts|media|p)/[A-Za-z0-9_-]+/?$")


def classify_source_url(url: str) -> str | None:
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https"):
        return None
    host = (parsed.hostname or "").lower()
    path = parsed.path or "/"
    if host in ("instagram.com", "www.instagram.com", "instagr.am") and INSTAGRAM_PATH.match(path):
        return "instagram"
    if host in ("x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com") and X_PATH.match(path):
        return "x"
    if (host == "berriz.ai" or host.endswith(".berriz.ai") or host == "www.berriz.com") and BERRIZ_PATH.match(path):
        return "berriz"
    return None


def source_label(source: str) -> str:
    return SOURCES.get(source, {}).get("label", source)


def normalize_tweet_url(url: str) -> str:
    parsed = urlparse(url)
    host = "x.com" if (parsed.hostname or "").lower() in ("twitter.com", "www.twitter.com", "mobile.twitter.com", "x.com", "www.x.com") else (parsed.hostname or "").lower()
    return f"https://{host}{parsed.path.rstrip('/')}"


def media_signature(image: dict[str, Any]) -> str:
    original = image.get("original") if isinstance(image.get("original"), dict) else {}
    digest = original.get("sha256")
    if isinstance(digest, str) and digest:
        return digest
    return sha256_bytes(str(image.get("id", "")).encode("utf-8"))


def dedupe_posts(posts: Iterable[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Group rows by post, merge their images, and report what was merged.

    Returns ``(posts, merges, conflicts)``. The surviving row is the one with
    verified permission, then the richest media set, then the earliest upload.
    """
    grouped: dict[str, list[dict[str, Any]]] = {}
    order: list[str] = []
    for post in posts:
        key = duplicate_key(post)
        if key not in grouped:
            grouped[key] = []
            order.append(key)
        grouped[key].append(post)

    merged: list[dict[str, Any]] = []
    merges: list[dict[str, Any]] = []
    conflicts: list[dict[str, Any]] = []

    for key in order:
        candidates = grouped[key]
        candidates.sort(key=_rank_key)
        primary = dict(candidates[0])
        images: dict[str, dict[str, Any]] = {}
        for image in primary.get("media", []) or []:
            images[media_signature(image)] = image
        members = list(primary.get("members", []) or [])
        hashtags = list(primary.get("hashtags", []) or [])
        merged_from: list[str] = []
        for duplicate in candidates[1:]:
            merged_from.append(str(duplicate.get("id")))
            for image in duplicate.get("media", []) or []:
                images.setdefault(media_signature(image), image)
            for member in duplicate.get("members", []) or []:
                if member not in members:
                    members.append(member)
            for tag in duplicate.get("hashtags", []) or []:
                if tag not in hashtags:
                    hashtags.append(tag)
            if len(str(duplicate.get("caption") or "")) > len(str(primary.get("caption") or "")):
                primary["caption"] = duplicate.get("caption")
            source_refs = primary.get("merged_source_refs") or []
            ref = duplicate.get("source_ref")
            if isinstance(ref, str) and ref and ref != primary.get("source_ref") and ref not in source_refs:
                source_refs.append(ref)
            if source_refs:
                primary["merged_source_refs"] = source_refs
            if _content_differs(primary, duplicate):
                conflicts.append(
                    {
                        "key": key,
                        "kept": primary.get("id"),
                        "dropped": duplicate.get("id"),
                        "reason": "same post identity, different caption and different bytes",
                    }
                )
        primary["media"] = list(images.values())
        primary["members"] = members
        primary["hashtags"] = hashtags
        if merged_from:
            primary["merged_from"] = merged_from
            merges.append({"key": key, "kept": primary.get("id"), "merged": merged_from, "images": len(primary["media"])})
        merged.append(primary)
    return merged, merges, conflicts


def _rank_key(post: dict[str, Any]) -> tuple[int, int, str]:
    verification = post.get("verification") if isinstance(post.get("verification"), dict) else {}
    verified = 0 if verification.get("status") == "verified" else 1
    return (verified, -len(post.get("media", []) or []), str(post.get("posted_at") or ""))


def _content_differs(left: dict[str, Any], right: dict[str, Any]) -> bool:
    left_caption = re.sub(r"\s+", " ", str(left.get("caption") or "")).strip()
    right_caption = re.sub(r"\s+", " ", str(right.get("caption") or "")).strip()
    left_images = {media_signature(image) for image in left.get("media", []) or []}
    right_images = {media_signature(image) for image in right.get("media", []) or []}
    return left_caption != right_caption and not (left_images & right_images)


def image_duplicate_report(posts: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    owners: dict[str, list[str]] = {}
    for post in posts:
        for image in post.get("media", []) or []:
            owners.setdefault(media_signature(image), []).append(str(post.get("id")))
    return [
        {"sha256": digest, "posts": sorted(set(ids))}
        for digest, ids in owners.items()
        if len(set(ids)) > 1
    ]

"""Permission gate for IKAHIVE Moments.

A photo may only be published when a registry grant proves that the archive is
allowed to keep it. The gate is deliberately strict: unknown, pending, expired
or revoked grants are refused, and preview placeholders can never reach the
live dataset.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from .model import (
    MEMBER_GROUP,
    normalize_account,
    normalize_member,
    parse_instant,
    today_kst,
)

ALLOWED_BASES = ("official-account", "written-permission", "public-domain", "preview-placeholder")
GRANT_STATUSES = ("active", "pending-review", "revoked")
URL = re.compile(r"^https://[^\s]+$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class Verdict:
    status: str  # verified | preview | rejected
    grant_id: str | None
    reasons: tuple[str, ...] = ()
    basis: str | None = None


@dataclass
class Registry:
    schema: int
    grants: list[dict[str, Any]] = field(default_factory=list)

    def by_id(self, grant_id: str | None) -> dict[str, Any] | None:
        if not grant_id:
            return None
        for grant in self.grants:
            if grant.get("id") == grant_id:
                return grant
        return None


def load_registry(path: Path) -> Registry:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or payload.get("schema") != 1:
        raise ValueError(f"{path}: unsupported permission registry schema")
    grants = payload.get("grants")
    if not isinstance(grants, list):
        raise ValueError(f"{path}: grants must be a list")
    seen: set[str] = set()
    for grant in grants:
        if not isinstance(grant, dict) or not isinstance(grant.get("id"), str):
            raise ValueError(f"{path}: every grant needs an id")
        if grant["id"] in seen:
            raise ValueError(f"{path}: duplicate grant {grant['id']}")
        seen.add(grant["id"])
    return Registry(schema=1, grants=grants)


def _post_text(post: dict[str, Any]) -> str:
    caption = post.get("caption") if isinstance(post.get("caption"), str) else ""
    hashtags = post.get("hashtags") if isinstance(post.get("hashtags"), list) else []
    return " ".join([caption, " ".join(tag for tag in hashtags if isinstance(tag, str)), str(post.get("account_name", ""))])


def _supported_members(post: dict[str, Any], grant: dict[str, Any]) -> set[str]:
    declared = [normalize_member(value) for value in post.get("members", []) or []]
    declared_set = {member for member in declared if member}
    scope = grant.get("scope") if isinstance(grant.get("scope"), dict) else {}
    scope_members = {normalize_member(value) for value in scope.get("members", []) or []}
    scope_members = {member for member in scope_members if member}
    if declared_set and declared_set == scope_members:
        return set(declared_set)
    try:
        import member_detect

        detected = {mention.member for mention in member_detect.member_mentions(_post_text(post), post.get("group"))}
    except Exception:
        detected = set()
    return declared_set & detected


def check_permission(
    post: dict[str, Any],
    registry: Registry,
    mode: str,
    now: datetime | None = None,
) -> Verdict:
    if mode not in ("preview", "live"):
        return Verdict("rejected", None, (f"unknown data mode {mode!r}",))
    reference = post.get("permission_ref")
    grant = registry.by_id(reference if isinstance(reference, str) else None)
    if grant is None:
        return Verdict("rejected", None, (f"permission grant {reference!r} is not registered",))

    reasons: list[str] = []
    grant_id = str(grant.get("id"))
    basis = grant.get("basis") if isinstance(grant.get("basis"), str) else None

    if basis not in ALLOWED_BASES:
        reasons.append(f"grant basis {basis!r} is not allowed")
    if grant.get("status") not in GRANT_STATUSES:
        reasons.append(f"grant status {grant.get('status')!r} is not allowed")
    elif grant.get("status") != "active":
        reasons.append(f"grant is {grant.get('status')}")

    if post.get("source") != grant.get("source"):
        reasons.append("grant source does not match the post")
    if normalize_account(post.get("account")) != normalize_account(grant.get("account")):
        reasons.append("grant account does not match the post")

    if basis == "preview-placeholder":
        if mode == "live":
            reasons.append("preview placeholders cannot be published live")
        if post.get("preview") is not True:
            reasons.append("preview grant used by a non-preview row")
    elif post.get("preview"):
        reasons.append("preview row needs a preview-placeholder grant")

    evidence = grant.get("evidence")
    if not isinstance(evidence, str) or not URL.match(evidence):
        reasons.append("grant evidence must be an https URL")
    verified_at = grant.get("verified_at")
    if not isinstance(verified_at, str) or not DATE.match(verified_at):
        reasons.append("grant verified_at must be YYYY-MM-DD")
    elif basis != "preview-placeholder":
        if not isinstance(grant.get("reviewer"), str) or not grant["reviewer"].strip():
            reasons.append("grant needs the reviewer who confirmed it")
        if basis == "official-account" and grant.get("account_verified") is not True:
            reasons.append("official account is not confirmed by the platform API")

    expires_at = grant.get("expires_at")
    if expires_at is not None:
        if not isinstance(expires_at, str) or not DATE.match(expires_at):
            reasons.append("grant expires_at must be YYYY-MM-DD")
        else:
            try:
                if date.fromisoformat(expires_at) < today_kst(now):
                    reasons.append("grant expired")
            except ValueError:
                reasons.append("grant expires_at is not a real date")

    scope = grant.get("scope") if isinstance(grant.get("scope"), dict) else {}
    groups = scope.get("groups") if isinstance(scope.get("groups"), list) else []
    if post.get("group") not in groups:
        reasons.append(f"grant does not cover group {post.get('group')!r}")
    scope_members = scope.get("members") if isinstance(scope.get("members"), list) else []
    if scope_members:
        allowed = {normalize_member(value) for value in scope_members}
        declared = {normalize_member(value) for value in post.get("members", []) or []}
        if not declared or not declared.issubset(allowed):
            reasons.append("grant member scope does not cover every tagged member")

    declared = [normalize_member(value) for value in post.get("members", []) or []]
    for member in declared:
        if member and MEMBER_GROUP.get(member) != post.get("group"):
            reasons.append(f"{member} is not a {post.get('group')} member")
    if reasons:
        return Verdict("rejected", grant_id, tuple(dict.fromkeys(reasons)), basis)
    if post.get("preview") is True:
        return Verdict("preview", grant_id, (), basis)

    unsupported = [
        member
        for member in declared
        if member and member not in _supported_members(post, grant)
    ]
    if unsupported:
        return Verdict("rejected", grant_id, (f"member evidence missing for {', '.join(unsupported)}",), basis)
    return Verdict("verified", grant_id, (), basis)


def registry_summary(registry: Registry) -> list[dict[str, Any]]:
    """Public-facing grant summary used by the /moments policy panel."""
    rows: list[dict[str, Any]] = []
    for grant in registry.grants:
        scope = grant.get("scope") if isinstance(grant.get("scope"), dict) else {}
        rows.append(
            {
                "id": grant.get("id"),
                "source": grant.get("source"),
                "account": grant.get("account"),
                "basis": grant.get("basis"),
                "status": grant.get("status"),
                "groups": list(scope.get("groups") or []),
                "members": list(scope.get("members") or []),
                "evidence": grant.get("evidence"),
                "verified_at": grant.get("verified_at"),
                "expires_at": grant.get("expires_at"),
                "account_verified": bool(grant.get("account_verified")),
            }
        )
    return sorted(rows, key=lambda row: (str(row["source"]), str(row["account"]), str(row["id"])))


def requires_review(grant: dict[str, Any], now: datetime | None = None) -> bool:
    if grant.get("status") == "pending-review":
        return True
    expires_at = grant.get("expires_at")
    if isinstance(expires_at, str) and DATE.match(expires_at):
        try:
            return date.fromisoformat(expires_at) < today_kst(now)
        except ValueError:
            return True
    return grant.get("basis") == "official-account" and grant.get("account_verified") is not True

"""Re-check the stored Moments archive against its contracts.

Verification is read-only unless ``--write`` is passed. It answers one question:
can every stored row still be shown, with a live permission grant, intact
original bytes and no duplicate post? ``data/moments/verification.json`` is the
record the refresh workflow publishes.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .model import (
    GROUPS,
    SOURCES,
    image_dimensions,
    parse_instant,
    sha256_file,
    validate_post,
)
from .permissions import check_permission, load_registry, registry_summary
from .sources import dedupe_posts, image_duplicate_report

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "moments"
PUBLIC = ROOT / "public"


def load_dataset(path: Path = DATA / "photos.json") -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or payload.get("schema") != 1:
        raise ValueError(f"{path}: unsupported dataset schema")
    if payload.get("data_mode") not in ("preview", "live"):
        raise ValueError(f"{path}: data_mode must be preview or live")
    if not isinstance(payload.get("posts"), list):
        raise ValueError(f"{path}: posts must be a list")
    return payload


def verify_media_files(post: dict[str, Any]) -> list[str]:
    problems: list[str] = []
    for image in post.get("media", []) or []:
        for label in ("original", "thumb"):
            asset = image.get(label)
            if not isinstance(asset, dict):
                continue
            relative = str(asset.get("path") or "").lstrip("/")
            file_path = PUBLIC / relative
            where = f"{post.get('id')}/{image.get('id')}/{label}"
            if not file_path.is_file():
                problems.append(f"{where}: file missing at public/{relative}")
                continue
            size = file_path.stat().st_size
            if size != asset.get("bytes"):
                problems.append(f"{where}: {size} bytes on disk, {asset.get('bytes')} recorded")
            if sha256_file(file_path) != asset.get("sha256"):
                problems.append(f"{where}: sha256 mismatch")
            dimensions = image_dimensions(file_path)
            if dimensions and dimensions != (asset.get("width"), asset.get("height")):
                problems.append(f"{where}: {dimensions[0]}x{dimensions[1]} on disk, {asset.get('width')}x{asset.get('height')} recorded")
    return problems


def verify_dataset(
    dataset: dict[str, Any],
    registry,
    now: datetime | None = None,
    check_files: bool = True,
) -> dict[str, Any]:
    mode = dataset["data_mode"]
    failures: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    verified_posts: list[dict[str, Any]] = []
    ids: set[str] = set()

    for post in dataset["posts"]:
        post_id = str(post.get("id"))
        if post_id in ids:
            failures.append({"id": post_id, "reasons": ["duplicate post id"]})
            continue
        ids.add(post_id)
        reasons = validate_post(post, mode)
        verdict = check_permission(post, registry, mode, now)
        if verdict.status == "rejected":
            reasons.extend(verdict.reasons)
        verification = post.get("verification") if isinstance(post.get("verification"), dict) else {}
        if verification.get("status") != verdict.status:
            reasons.append(
                f"stored verification {verification.get('status')!r} does not match the gate result {verdict.status!r}"
            )
        if check_files:
            reasons.extend(verify_media_files(post))
        instant = parse_instant(post.get("posted_at"))
        if instant and instant > datetime.now(timezone.utc):
            warnings.append({"id": post_id, "reason": "posted_at is in the future"})
        if reasons:
            failures.append({"id": post_id, "reasons": reasons})
        else:
            verified_posts.append(post)

    survivors, merges, conflicts = dedupe_posts(dataset["posts"])
    for merge in merges:
        failures.append({"id": merge["kept"], "reasons": [f"duplicate post not removed: {', '.join(merge['merged'])}"]})
    for conflict in conflicts:
        failures.append({"id": conflict["kept"], "reasons": [f"conflicting duplicate: {conflict['reason']}"]})

    duplicate_images = image_duplicate_report(survivors)
    for duplicate in duplicate_images:
        warnings.append({"id": duplicate["sha256"][:12], "reason": f"same bytes in {', '.join(duplicate['posts'])}"})

    groups = Counter(post.get("group") for post in verified_posts)
    sources = Counter(post.get("source") for post in verified_posts)
    members = Counter(member for post in verified_posts for member in post.get("members", []))
    images = sum(len(post.get("media", []) or []) for post in verified_posts)
    pending = [grant["id"] for grant in registry_summary(registry) if grant["status"] != "active"]
    report = {
        "schema": 1,
        "checked_at": (now or datetime.now(timezone.utc)).isoformat(),
        "data_mode": mode,
        "ok": not failures,
        "posts": len(dataset["posts"]),
        "verified_posts": len(verified_posts),
        "images": images,
        "groups": {group: groups.get(group, 0) for group in GROUPS},
        "sources": {source: sources.get(source, 0) for source in SOURCES},
        "members": dict(sorted(members.items(), key=lambda item: (-item[1], item[0]))),
        "duplicate_images": duplicate_images,
        "pending_grants": pending,
        "failures": failures,
        "warnings": warnings,
    }
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify the IKAHIVE Moments archive")
    parser.add_argument("--dataset", default=str(DATA / "photos.json"))
    parser.add_argument("--registry", default=str(DATA / "permission-registry.json"))
    parser.add_argument("--write", action="store_true", help="write data/moments/verification.json")
    parser.add_argument("--json", action="store_true", help="print the full report")
    parser.add_argument("--no-files", action="store_true", help="skip media file checks")
    parser.add_argument("--allow-preview", action="store_true", help="treat a preview dataset as acceptable")
    args = parser.parse_args(argv)

    dataset = load_dataset(Path(args.dataset))
    registry = load_registry(Path(args.registry))
    report = verify_dataset(dataset, registry, check_files=not args.no_files)

    if dataset["data_mode"] == "preview" and not args.allow_preview:
        report["warnings"].append({"id": "dataset", "reason": "preview dataset: not publishable as live content"})

    if args.write:
        target = DATA / "verification.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        state = "OK" if report["ok"] else "FAILED"
        print(
            f"{state}: {report['verified_posts']}/{report['posts']} posts, {report['images']} images, "
            f"mode={report['data_mode']}, failures={len(report['failures'])}, warnings={len(report['warnings'])}"
        )
        for failure in report["failures"][:20]:
            print(f"  - {failure['id']}: {'; '.join(failure['reasons'])}")
        for warning in report["warnings"][:10]:
            print(f"  ! {warning['id']}: {warning['reason']}")
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())

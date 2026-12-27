"""Refresh the published Moments snapshot without touching the video archive.

The scheduled job runs this after ``verify --write`` so the app snapshot and the
verification record always describe the same bytes. Live collection stays an
explicit ``collect`` call: an eligible grant is reported, never downloaded
silently.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from .permissions import load_registry, registry_summary
from .verify import DATA, load_dataset, verify_dataset

ROOT = Path(__file__).resolve().parents[2]
VERIFICATION = DATA / "verification.json"
SNAPSHOT = ROOT / "scripts" / "moments_snapshot.mjs"


def eligible_live_grants(registry, now: datetime | None = None) -> list[dict[str, Any]]:
    today = (now or datetime.now(timezone.utc)).date()
    rows: list[dict[str, Any]] = []
    for grant in registry_summary(registry):
        if grant.get("basis") != "official-account":
            continue
        if grant.get("status") != "active" or not grant.get("account_verified"):
            continue
        expires = grant.get("expires_at")
        if isinstance(expires, str):
            try:
                if date.fromisoformat(expires) < today:
                    continue
            except ValueError:
                continue
        rows.append(grant)
    return rows


def build_snapshot() -> int:
    node = shutil.which("node")
    if not node:
        print("refresh failed: node is required to build public/moments-snapshot.json", file=sys.stderr)
        return 1
    result = subprocess.run([node, str(SNAPSHOT)], cwd=ROOT, text=True, capture_output=True)
    if result.stdout.strip():
        print(result.stdout.strip())
    if result.returncode != 0:
        print(result.stderr.strip(), file=sys.stderr)
    return result.returncode


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh the IKAHIVE Moments snapshot")
    parser.add_argument("--mode", choices=("auto", "verify"), default="auto")
    parser.add_argument("--write", action="store_true", help="write data/moments/verification.json")
    parser.add_argument("--skip-snapshot", action="store_true")
    args = parser.parse_args(argv)

    dataset = load_dataset()
    registry = load_registry(DATA / "permission-registry.json")
    now = datetime.now(timezone.utc)
    report = verify_dataset(dataset, registry, now)
    if not report["ok"]:
        print(f"refresh refused: {len(report['failures'])} row(s) failed verification", file=sys.stderr)
        for failure in report["failures"][:5]:
            print(f"  {failure['id']}: {'; '.join(failure['reasons'])}", file=sys.stderr)
        return 1

    eligible = eligible_live_grants(registry, now)
    if args.mode == "auto":
        if eligible:
            summary = ", ".join(f"{grant['source']}/{grant['account']}" for grant in eligible)
            print(f"live grants ready: {summary}")
            print("live collection is explicit: python3 -m scripts.moments.collect --mode live ...")
        else:
            pending = sum(1 for grant in registry_summary(registry) if grant.get("basis") == "official-account")
            print(f"live collection skipped: {pending} official account grant(s) still await owner confirmation")

    if args.write:
        VERIFICATION.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {VERIFICATION.relative_to(ROOT)}")

    print(
        f"verified {report['verified_posts']}/{report['posts']} posts, {report['images']} images, "
        f"mode={report['data_mode']}, failures=0, warnings={len(report['warnings'])}"
    )
    if args.skip_snapshot:
        return 0
    return build_snapshot()


if __name__ == "__main__":
    sys.exit(main())

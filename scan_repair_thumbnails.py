"""Scan archive thumbnail URLs and repair missing, invalid, or expired entries."""

from __future__ import annotations

import json
import ssl
import struct
import sys
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = [
    ROOT / "catalog.json",
    ROOT / "contents.json",
    ROOT / "videos.json",
    ROOT / "youtube_lives.json",
    ROOT / "notices.json",
    ROOT / "posts.json",
]
NOTICE_FALLBACK = "/logo.png"
HQ_TEMPLATE = "https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
WORKERS = 32
TIMEOUT = 12
UA = "Mozilla/5.0 (compatible; IKAHIVE-thumb-audit/1.0)"
CTX = ssl.create_default_context()


def load_records(path: Path) -> list[dict] | None:
    if not path.exists():
        return None
    parsed = json.loads(path.read_text(encoding="utf-8"))
    return parsed if isinstance(parsed, list) else None


def save_records(path: Path, records: list[dict]) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def video_id_of(record: dict) -> str:
    for key in ("video_id", "id"):
        value = record.get(key)
        if isinstance(value, str) and value.strip() and record.get("type") != "notice":
            return value.strip()
    return ""


def thumb_of(record: dict) -> str:
    for key in ("thumbnail_url", "thumbnail"):
        value = record.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def is_notice(record: dict) -> bool:
    return record.get("type") == "notice" or ("post_id" in record and "video_id" not in record)


def looks_invalid(url: str) -> bool:
    if not url:
        return True
    lowered = url.lower()
    if lowered in {"none", "null", "undefined"}:
        return True
    if url.startswith("/"):
        return False
    if not (url.startswith("http://") or url.startswith("https://")):
        return True
    if "dummy" in lowered or "placeholder" in lowered or "noimage" in lowered:
        return True
    return False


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


def fetch_status(url: str) -> tuple[str, str]:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": ""})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT, context=CTX) as response:
            data = response.read(65536)
            status = getattr(response, "status", 200)
            if status >= 400:
                return url, "http_error"
            size = jpeg_size(data)
            if size and size[0] <= 120:
                return url, "dummy"
            if "ytimg.com" in url and len(data) < 2000 and (not size or size[0] <= 120):
                return url, "dummy"
            return url, "ok"
    except urllib.error.HTTPError as error:
        return url, f"http_{error.code}"
    except Exception:
        return url, "fetch_error"


def hq_url(video_id: str) -> str:
    return HQ_TEMPLATE.format(video_id=video_id)


def apply_thumb(record: dict, url: str) -> None:
    if "thumbnail_url" in record or "video_id" in record or "post_id" in record:
        record["thumbnail_url"] = url
    if "thumbnail" in record or "type" in record:
        record["thumbnail"] = url


def scan_file(path: Path, check_network: bool) -> dict:
    records = load_records(path)
    result = {
        "file": path.name,
        "exists": records is not None,
        "total": 0,
        "empty": 0,
        "invalid": 0,
        "expired": 0,
        "dummy": 0,
        "ok": 0,
        "repaired": 0,
        "notice_fallback": 0,
    }
    if records is None:
        return result
    result["total"] = len(records)
    pending: list[tuple[int, str]] = []
    broken_idx: set[int] = set()

    for index, record in enumerate(records):
        url = thumb_of(record)
        if not url:
            result["empty"] += 1
            broken_idx.add(index)
            continue
        if looks_invalid(url):
            result["invalid"] += 1
            broken_idx.add(index)
            continue
        if check_network and url.startswith("http"):
            pending.append((index, url))
        else:
            result["ok"] += 1

    statuses: dict[str, str] = {}
    if pending:
        unique_urls = sorted({url for _, url in pending})
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            futures = [pool.submit(fetch_status, url) for url in unique_urls]
            for future in as_completed(futures):
                url, status = future.result()
                statuses[url] = status
        for index, url in pending:
            status = statuses.get(url, "fetch_error")
            if status == "ok":
                result["ok"] += 1
            elif status == "dummy":
                result["dummy"] += 1
                broken_idx.add(index)
            else:
                result["expired"] += 1
                broken_idx.add(index)

    result["broken_indexes"] = sorted(broken_idx)
    result["records"] = records
    return result


def repair_file(path: Path, scan: dict) -> dict:
    records = scan.get("records")
    if not isinstance(records, list):
        return scan
    repaired = 0
    notice_fallback = 0
    for index in scan.get("broken_indexes", []):
        record = records[index]
        if is_notice(record):
            apply_thumb(record, NOTICE_FALLBACK)
            notice_fallback += 1
            repaired += 1
            continue
        video_id = video_id_of(record)
        if not video_id:
            continue
        apply_thumb(record, hq_url(video_id))
        repaired += 1
    if repaired:
        save_records(path, records)
    scan["repaired"] = repaired
    scan["notice_fallback"] = notice_fallback
    scan.pop("records", None)
    scan.pop("broken_indexes", None)
    return scan


def main() -> int:
    repair = "--repair" in sys.argv
    check_network = "--local-only" not in sys.argv
    reports = []
    totals = Counter()
    for path in FILES:
        scan = scan_file(path, check_network=check_network)
        if repair:
            scan = repair_file(path, scan)
        else:
            scan.pop("records", None)
            scan.pop("broken_indexes", None)
        reports.append(scan)
        if scan["exists"]:
            for key in ("total", "empty", "invalid", "expired", "dummy", "ok", "repaired", "notice_fallback"):
                totals[key] += scan[key]
        print(
            f"{scan['file']}: exists={scan['exists']} total={scan['total']} "
            f"empty={scan['empty']} invalid={scan['invalid']} expired={scan['expired']} "
            f"dummy={scan['dummy']} ok={scan['ok']} repaired={scan['repaired']} "
            f"notice_fallback={scan['notice_fallback']}"
        )
    print(
        "TOTAL "
        f"items={totals['total']} empty={totals['empty']} invalid={totals['invalid']} "
        f"expired={totals['expired']} dummy={totals['dummy']} ok={totals['ok']} "
        f"repaired={totals['repaired']} notice_fallback={totals['notice_fallback']}"
    )
    report_path = ROOT / "thumbnail_scan_report.json"
    report_path.write_text(json.dumps({"repair": repair, "files": reports, "totals": totals}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    remaining = totals["empty"] + totals["invalid"] + totals["expired"] + totals["dummy"]
    if repair:
        return 0
    return 1 if remaining else 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Keep data/release-notes.json in sync with catalog rebuilds."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NOTES_PATH = ROOT / "data" / "release-notes.json"
CATALOG_PATH = ROOT / "catalog.json"
KST = timezone(timedelta(hours=9))
MAJOR_ADD_THRESHOLD = 20

DISCLAIMER_KO = (
    "IKAHIVE는 IVE와 KiiiKiii의 공식 활동 기록을 체계적으로 보존하고 팬들과 함께 나누기 위해 운영되는 "
    "Non-Profit Fan Page입니다. 사이트 내 모든 영상 및 미디어의 저작권은 STARSHIP Entertainment, "
    "방송국 및 원저작자에게 있습니다."
)

DISCLAIMER = (
    "IKAHIVE is a Non-Profit Fan Page created solely for archiving and celebrating "
    "the official activities of IVE and KiiiKiii. All copyrights and media rights "
    "belong to STARSHIP Entertainment, broadcasters, and official creators."
)

SEED_RELEASE = {
    "version": "v1.0",
    "title": "IKAHIVE(아이카이브) 시스템 구축 및 최적화 개발 노트 (2026.12.19 – 2026.12.20)",
    "period": "2026.12.19 – 2026.12.20",
    "sections": [
        {
            "heading": "[Build Timeline · 구축 경과]",
            "items": [
                {
                    "label": "2026.12.19 AM ~ PM",
                    "text": "IVE · KiiiKiii 공식 유튜브, 쇼츠, 유튜브·베리즈 라이브 및 커뮤니티 공지 초기 데이터 파이프라인 설계 및 약 4,600편 1차 아카이빙 완료.",
                },
                {
                    "label": "2026.12.19 Night ~ 12.20 AM",
                    "text": "8대 엄격 카테고리 분류 엔진 및 11인 멤버 퍼스널 컬러 테마 연동, 24시간 무인 자동 감시(GitHub Actions) 가동, 정식 도메인(ikahive.kr) DNS·SSL 배포 완료.",
                },
                {
                    "label": "2026.12.20 AM",
                    "text": "국내외 시상식·해외 월드투어·페스티벌·음악 예능 전수 확장(총 4,898편) 및 모바일 전용 앱 뷰 경량화·안정화 완료.",
                },
            ],
        },
        {
            "heading": "[Troubleshooting & Bug Fixes · 주요 오류 해결 내역]",
            "items": [
                {
                    "label": "(Data Integrity)",
                    "text": "해외 서버 IP 환경에서 제목이 영어로 강제 번역 수집되던 이슈를 한국 유튜브 실제 게시 원제(ko-KR) 원형 동기화로 전수 복구.",
                },
                {
                    "label": "(Format & Metadata)",
                    "text": "재생 시간 기준 쇼츠 오분류를 유튜브 실제 업로드 포맷(/shorts/) 기준으로 재정립하고, 누락 썸네일 3단계 폴백(maxres → sd → hq) 및 메타 표기 순서('● 카테고리 · 멤버 · 채널명 · 날짜') 일괄 통일.",
                },
                {
                    "label": "(Mobile & Navigation)",
                    "text": "모바일 가로 회전·전체화면 시 PC 뷰로 전환되던 뷰포트 판별 오류를 터치 기기 감지(pointer: coarse)로 고정하고, 이중 iframe 제거 및 preconnect 적용으로 모바일 재생 지연·렉 해소. 브라우저 뒤로 가기(직전 목록 복귀) 및 로고 클릭(기본 도메인 초기화) 내비게이션 구현.",
                },
            ],
        },
    ],
}


def _now_stamp() -> str:
    return datetime.now(KST).isoformat(timespec="seconds")


def _catalog_count() -> int:
    if not CATALOG_PATH.exists():
        return 0
    parsed = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return len(parsed) if isinstance(parsed, list) else 0


def _load_notes() -> dict:
    if NOTES_PATH.exists():
        parsed = json.loads(NOTES_PATH.read_text(encoding="utf-8"))
        if isinstance(parsed, dict):
            return parsed
    return {}


def _existing_texts(notes: dict) -> set[str]:
    texts: set[str] = set()
    for release in notes.get("releases", []):
        if not isinstance(release, dict):
            continue
        for section in release.get("sections", []):
            if not isinstance(section, dict):
                continue
            for item in section.get("items", []):
                if isinstance(item, dict) and isinstance(item.get("text"), str):
                    texts.add(item["text"].strip())
    return texts


def _has_auto_release_for_day(notes: dict, day: str) -> bool:
    for release in notes.get("releases", []):
        if isinstance(release, dict) and release.get("version") == "auto" and release.get("period") == day:
            return True
    return False


def _ensure_seed(notes: dict) -> dict:
    releases = notes.get("releases")
    if not isinstance(releases, list):
        releases = []
    if not any(isinstance(item, dict) and item.get("version") == "v1.0" for item in releases):
        releases.append(SEED_RELEASE)
    notes["releases"] = releases
    notes["disclaimer_ko"] = DISCLAIMER_KO
    notes["disclaimer"] = DISCLAIMER
    status = notes.get("status")
    if not isinstance(status, dict):
        status = {}
    status.setdefault("auto_sync", "24H Auto-Sync Active")
    status.setdefault("pending_added", 0)
    notes["status"] = status
    return notes


def _append_major_collection(notes: dict, day: str, added: int, count: int) -> bool:
    text = f"신규 영상·라이브 {added}편을 자동 수집해 총 아카이빙 {count}편으로 반영."
    if text in _existing_texts(notes) or _has_auto_release_for_day(notes, day):
        return False
    notes["releases"].insert(
        0,
        {
            "version": "auto",
            "title": f"자동 수집 업데이트 ({day})",
            "period": day,
            "sections": [
                {
                    "heading": "[Major Updates · 주요 업데이트]",
                    "items": [{"label": day, "text": text}],
                }
            ],
        },
    )
    return True


def sync_release_notes(archive_count: int | None = None) -> dict:
    count = _catalog_count() if archive_count is None else archive_count
    loaded = _load_notes()
    disclaimer_stale = loaded.get("disclaimer_ko") != DISCLAIMER_KO or loaded.get("disclaimer") != DISCLAIMER
    notes = _ensure_seed(loaded)
    status = notes["status"]
    previous = status.get("archive_count")
    previous_count = previous if isinstance(previous, int) else None
    pending = status.get("pending_added")
    pending_added = pending if isinstance(pending, int) and pending > 0 else 0
    changed = previous_count != count
    missing = not NOTES_PATH.exists()

    if changed or missing or disclaimer_stale:
        stamp = _now_stamp()
        if previous_count is not None and count > previous_count:
            pending_added += count - previous_count
        status["archive_count"] = count
        status["updated_at"] = stamp if changed or missing else status.get("updated_at") or stamp
        status["auto_sync"] = "24H Auto-Sync Active"
        status["pending_added"] = pending_added
        if pending_added >= MAJOR_ADD_THRESHOLD:
            day = stamp[:10].replace("-", ".")
            if _append_major_collection(notes, day, pending_added, count):
                status["pending_added"] = 0
        notes["disclaimer_ko"] = DISCLAIMER_KO
        notes["disclaimer"] = DISCLAIMER
        NOTES_PATH.parent.mkdir(parents=True, exist_ok=True)
        NOTES_PATH.write_text(json.dumps(notes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"release-notes {count}")
    return notes


if __name__ == "__main__":
    sync_release_notes()

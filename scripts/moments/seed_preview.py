"""Build the preview dataset and its local placeholder stills.

The preview cannot ship photographs: no owner-approved photo grant exists yet,
and the brief forbids bulk collection of unverified material. So this script
creates clearly watermarked stand-in stills, one per image slot, that exercise
the real pipeline (post ids, member tags, multi-image slideshows, separate
original/thumbnail files, checksums, snapshot and viewer). The live collector in
``collect.py`` replaces them with untouched originals once the owner approves a
grant.
"""

from __future__ import annotations

import json
import os
import shutil
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from .model import KST, MIME_BY_SUFFIX, SOURCES, sha256_bytes, sha256_file, validate_post

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "moments"
MEDIA = ROOT / "public" / "moments-media"

BASE = datetime(2026, 12, 26, 20, 0, tzinfo=KST)

ACCOUNTS = {
    ("instagram", "IVE"): ("ivestarship", "IVE OFFICIAL"),
    ("instagram", "KiiiKiii"): ("kiii_kiii", "KiiiKiii OFFICIAL"),
    ("x", "IVE"): ("IVEstarship", "IVE OFFICIAL"),
    ("x", "KiiiKiii"): ("KiiiKiii", "KiiiKiii OFFICIAL"),
    ("berriz", "IVE"): ("IVE", "IVE · BERRIZ"),
    ("berriz", "KiiiKiii"): ("KiiiKiii", "KiiiKiii · BERRIZ"),
}

PREVIEW_GRANTS = {
    ("instagram", "IVE"): "grant-preview-instagram-ive",
    ("instagram", "KiiiKiii"): "grant-preview-instagram-kiiikiii",
    ("x", "IVE"): "grant-preview-x-ive",
    ("x", "KiiiKiii"): "grant-preview-x-kiiikiii",
    ("berriz", "IVE"): "grant-preview-berriz-ive",
    ("berriz", "KiiiKiii"): "grant-preview-berriz-kiiikiii",
}

GROUP_COLORS = {"IVE": ("#0EA5E9", "#1E3A8A"), "KiiiKiii": ("#F472B6", "#4C1D95")}
TINTS = ["#FDE68A", "#A5F3FC", "#FBCFE8", "#C7D2FE", "#BBF7D0", "#FECACA"]

# (slug, source, group, members, days_ago, hour, minute, photos, caption, hashtags)
POSTS: list[tuple[str, str, str, list[str], int, int, int, int, str, list[str]]] = [
    ("ive-ig-001", "instagram", "IVE", ["가을", "안유진", "장원영", "레이", "리즈", "이서"], 2, 18, 40, 6,
     "겨울 화보 비하인드. 가을 · 안유진 · 장원영 · 레이 · 리즈 · 이서가 함께한 하루.", ["#IVE", "#WONYOUNG", "#LEESEO"]),
    ("ive-ig-002", "instagram", "IVE", ["장원영", "이서"], 3, 21, 10, 3,
     "장원영 · 이서, 스튜디오의 마지막 컷.", ["#IVE", "#WONYOUNG", "#LEESEO"]),
    ("ive-x-003", "x", "IVE", ["안유진"], 4, 12, 5, 2,
     "안유진 오늘의 셀카 🤍", ["#IVE", "#YUJIN"]),
    ("ive-x-004", "x", "IVE", [], 5, 10, 0, 1,
     "IVE 컴백 카운트다운이 시작됩니다.", ["#IVE"]),
    ("ive-bz-005", "berriz", "IVE", ["레이", "리즈"], 6, 19, 30, 4,
     "레이 · 리즈, BERRIZ 독점 비하인드 컷.", ["#IVE", "#REI", "#LIZ"]),
    ("ive-ig-006", "instagram", "IVE", ["가을"], 7, 14, 20, 3,
     "가을, 봄 햇살 아래에서.", ["#IVE", "#GAEUL"]),
    ("ive-bz-007", "berriz", "IVE", [], 8, 20, 0, 2,
     "IVE 단체 보이스 메시지, 녹음실 비하인드.", ["#IVE"]),
    ("ive-x-008", "x", "IVE", ["리즈", "이서"], 9, 17, 45, 2,
     "리즈 & 이서 케미 업로드.", ["#IVE", "#LIZ", "#LEESEO"]),
    ("ive-ig-009", "instagram", "IVE", ["장원영"], 10, 22, 15, 5,
     "장원영, 파리 일정 스케치.", ["#IVE", "#WONYOUNG"]),
    ("ive-bz-010", "berriz", "IVE", ["안유진"], 11, 11, 40, 3,
     "안유진 BERRIZ 포토 타임.", ["#IVE", "#YUJIN"]),
    ("ive-ig-011", "instagram", "IVE", ["레이"], 13, 15, 0, 2,
     "레이, 스튜디오 데이.", ["#IVE", "#REI"]),
    ("ive-x-012", "x", "IVE", ["가을"], 14, 9, 25, 2,
     "가을의 아침 인사.", ["#IVE", "#GAEUL"]),
    ("ive-ig-013", "instagram", "IVE", ["가을", "안유진", "장원영", "레이", "리즈", "이서"], 16, 20, 30, 4,
     "시즌 그리팅 단체컷. 가을, 안유진, 장원영, 레이, 리즈, 이서.", ["#IVE"]),
    ("kii-ig-014", "instagram", "KiiiKiii", ["지유", "이솔", "수이", "하음", "키야"], 2, 20, 10, 6,
     "데뷔 기념 비하인드. 지유 · 이솔 · 수이 · 하음 · 키야.", ["#KiiiKiii", "#JIYU", "#KIYA"]),
    ("kii-ig-015", "instagram", "KiiiKiii", ["지유", "하음"], 3, 13, 30, 3,
     "지유 · 하음, 오후의 뽀틴즈.", ["#KiiiKiii", "#JIYU", "#HAUM"]),
    ("kii-x-016", "x", "KiiiKiii", ["키야"], 4, 22, 50, 2,
     "키야, 오늘도 수고했어요.", ["#KiiiKiii", "#KIYA"]),
    ("kii-bz-017", "berriz", "KiiiKiii", [], 5, 18, 0, 3,
     "KiiiKiii BERRIZ 오프닝 비하인드.", ["#KiiiKiii"]),
    ("kii-ig-018", "instagram", "KiiiKiii", ["수이"], 6, 16, 45, 3,
     "수이, 자켓 촬영 비하인드.", ["#KiiiKiii", "#SUI"]),
    ("kii-x-019", "x", "KiiiKiii", ["이솔", "수이"], 8, 11, 15, 2,
     "이솔 & 수이, 연습실 셀카.", ["#KiiiKiii", "#ISOL", "#SUI"]),
    ("kii-bz-020", "berriz", "KiiiKiii", ["하음", "키야"], 9, 21, 5, 4,
     "하음 · 키야 유닛컷 공개.", ["#KiiiKiii", "#HAUM", "#KIYA"]),
    ("kii-ig-021", "instagram", "KiiiKiii", ["이솔"], 10, 10, 30, 2,
     "이솔, 봄 스케치.", ["#KiiiKiii", "#ISOL"]),
    ("kii-x-022", "x", "KiiiKiii", [], 12, 12, 0, 1,
     "KiiiKiii 다음 주 스케줄 안내.", ["#KiiiKiii"]),
    ("kii-ig-023", "instagram", "KiiiKiii", ["지유"], 13, 19, 15, 2,
     "지유, 늦은 연습실.", ["#KiiiKiii", "#JIYU"]),
    ("kii-bz-024", "berriz", "KiiiKiii", ["수이", "하음"], 15, 17, 20, 3,
     "수이 · 하음 포토카드 비하인드.", ["#KiiiKiii", "#SUI", "#HAUM"]),
    ("kii-ig-025", "instagram", "KiiiKiii", ["키야"], 17, 0, 30, 3,
     "키야, 겨울 산책.", ["#KiiiKiii", "#KIYA"]),
    ("kii-x-026", "x", "KiiiKiii", ["지유", "이솔"], 19, 14, 10, 2,
     "지유 & 이솔, 케미 컷.", ["#KiiiKiii", "#JIYU", "#ISOL"]),
    ("kii-ig-027", "instagram", "KiiiKiii", ["지유", "이솔", "수이", "하음", "키야"], 21, 20, 45, 4,
     "단체컷. 지유, 이솔, 수이, 하음, 키야.", ["#KiiiKiii"]),
]


def _escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def still_svg(width: int, height: int, group: str, source: str, tint: str, index: int, caption: str, compact: bool = False, serial: str = "") -> str:
    accent, deep = GROUP_COLORS[group]
    motif = ["circle", "bar", "arc"][index % 3]
    art = {
        "circle": f'<circle cx="{width * 0.66:.0f}" cy="{height * 0.34:.0f}" r="{width * 0.3:.0f}" fill="{tint}" opacity="0.5"/>'
        f'<circle cx="{width * 0.3:.0f}" cy="{height * 0.62:.0f}" r="{width * 0.22:.0f}" fill="{accent}" opacity="0.42"/>',
        "bar": f'<rect x="{width * 0.12:.0f}" y="{height * 0.18:.0f}" width="{width * 0.46:.0f}" height="{height * 0.62:.0f}" fill="{tint}" opacity="0.38"/>'
        f'<rect x="{width * 0.52:.0f}" y="{height * 0.34:.0f}" width="{width * 0.36:.0f}" height="{height * 0.44:.0f}" fill="{accent}" opacity="0.4"/>',
        "arc": f'<path d="M{width * 0.1:.0f} {height * 0.9:.0f} Q {width * 0.5:.0f} {height * 0.05:.0f} {width * 0.94:.0f} {height * 0.86:.0f}" fill="none" stroke="{tint}" stroke-width="{width * 0.12:.0f}" opacity="0.4"/>'
        f'<circle cx="{width * 0.5:.0f}" cy="{height * 0.5:.0f}" r="{width * 0.18:.0f}" fill="{accent}" opacity="0.4"/>',
    }[motif]
    label = f"{group.upper()} · {source.upper()}"
    sample = serial.upper() if serial else f"PREVIEW STILL · SAMPLE {index + 1:02d}"
    scale = width / 1200
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 1200 1500" role="img">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{deep}"/><stop offset="0.55" stop-color="{accent}"/><stop offset="1" stop-color="#0B1020"/></linearGradient>
<linearGradient id="veil" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="#05070F" stop-opacity="0"/><stop offset="1" stop-color="#05070F" stop-opacity="0.72"/></linearGradient>
<filter id="soft"><feGaussianBlur stdDeviation="46"/></filter>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>
<rect width="1200" height="1500" fill="url(#bg)"/>
<g filter="url(#soft)" opacity="0.9">{art}</g>
<rect width="1200" height="1500" fill="url(#veil)"/>
<rect width="1200" height="1500" filter="url(#grain)" opacity="0.14"/>
<g fill="#F8FAFC" font-family="'Plus Jakarta Sans', 'Pretendard', system-ui, sans-serif">
<text x="72" y="96" font-size="26" letter-spacing="9" opacity="0.72">IKAHIVE MOMENTS</text>
<text x="72" y="136" font-size="20" letter-spacing="5" opacity="0.5">{_escape(SOURCES[source]['label'].upper())} · PREVIEW STILL</text>
{'' if compact else f'<text x="72" y="1310" font-size="34" font-weight="600" opacity="0.82">{label}</text>'}
<text x="72" y="1368" font-size="22" letter-spacing="4" opacity="0.5">{sample}</text>
<text x="72" y="1424" font-size="19" letter-spacing="3" opacity="0.34">NOT A REAL PHOTO — PERMISSION NOT YET GRANTED</text>
</g>
<g opacity="0.16" fill="none" stroke="#F8FAFC" stroke-width="{max(1, 2 * scale):.0f}">
<rect x="34" y="34" width="1132" height="1432" rx="18"/>
</g>
</svg>
"""


def build_dataset() -> dict[str, Any]:
    posts: list[dict[str, Any]] = []
    for slug, source, group, members, days_ago, hour, minute, count, caption, hashtags in POSTS:
        account, account_name = ACCOUNTS[(source, group)]
        posted = (BASE - timedelta(days=days_ago)).replace(hour=hour, minute=minute, second=0, microsecond=0)
        media: list[dict[str, Any]] = []
        for index in range(count):
            media.append(
                {
                    "id": f"img-{slug}-{index + 1:02d}",
                    "alt": f"{group} 프리뷰 스틸 {index + 1} — {caption[:40]}",
                    "original": {
                        "path": f"/moments-media/{slug}/original-{index + 1:02d}.svg",
                        "width": 1200,
                        "height": 1500,
                        "bytes": 0,
                        "sha256": "",
                        "mime": "image/svg+xml",
                        "transcoded": False,
                        "placeholder": True,
                        "source_url": None,
                    },
                    "thumb": {
                        "path": f"/moments-media/{slug}/thumb-{index + 1:02d}.svg",
                        "width": 360,
                        "height": 450,
                        "bytes": 0,
                        "sha256": "",
                        "mime": "image/svg+xml",
                    },
                }
            )
        posts.append(
            {
                "id": f"mom-{slug}",
                "preview": True,
                "source": source,
                "account": account,
                "account_name": account_name,
                "post_url": None,
                "source_ref": f"preview-{slug}",
                "posted_at": posted.isoformat(),
                "date": posted.date().isoformat(),
                "group": group,
                "members": members,
                "caption": caption,
                "hashtags": hashtags,
                "permission_ref": PREVIEW_GRANTS[(source, group)],
                "media": media,
                "verification": {
                    "status": "preview",
                    "checked_at": datetime(2026, 12, 26, 22, 0, tzinfo=KST).isoformat(),
                    "method": "preview-placeholder",
                    "evidence": "docs/MOMENTS-PREVIEW-DATA.md",
                },
            }
        )
    posts.sort(key=lambda row: row["posted_at"], reverse=True)
    return {
        "schema": 1,
        "data_mode": "preview",
        "generated_at": datetime(2026, 12, 26, 22, 0, tzinfo=KST).isoformat(),
        "posts": posts,
    }


def write_media(dataset: dict[str, Any]) -> None:
    if MEDIA.exists():
        shutil.rmtree(MEDIA)
    MEDIA.mkdir(parents=True)
    for post in dataset["posts"]:
        slug = str(post["source_ref"]).removeprefix("preview-")
        folder = MEDIA / slug
        folder.mkdir(parents=True, exist_ok=True)
        tint = TINTS[sum(ord(char) for char in slug) % len(TINTS)]
        for index, image in enumerate(post["media"]):
            original = image["original"]
            thumb = image["thumb"]
            original_bytes = still_svg(1200, 1500, post["group"], post["source"], tint, index, post["caption"], serial=f"{slug}-{index + 1:02d}").encode("utf-8")
            thumb_bytes = still_svg(360, 450, post["group"], post["source"], tint, index, post["caption"], compact=True, serial=f"{slug}-{index + 1:02d}").encode("utf-8")
            (ROOT / "public" / original["path"].lstrip("/")).write_bytes(original_bytes)
            (ROOT / "public" / thumb["path"].lstrip("/")).write_bytes(thumb_bytes)
            original["bytes"] = len(original_bytes)
            original["sha256"] = sha256_bytes(original_bytes)
            thumb["bytes"] = len(thumb_bytes)
            thumb["sha256"] = sha256_bytes(thumb_bytes)
            assert MIME_BY_SUFFIX[Path(original["path"]).suffix] == original["mime"]
            assert sha256_file(ROOT / "public" / original["path"].lstrip("/")) == original["sha256"]


def write_dataset(dataset: dict[str, Any], path: Path = DATA / "photos.json") -> None:
    problems: list[str] = []
    for post in dataset["posts"]:
        problems.extend(validate_post(post, dataset["data_mode"]))
    if problems:
        raise SystemExit("preview dataset violates the contract:\n" + "\n".join(problems[:20]))
    payload = json.dumps(dataset, ensure_ascii=False, indent=2) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(payload, encoding="utf-8")
    os.replace(temporary, path)


def main() -> None:
    dataset = build_dataset()
    write_media(dataset)
    write_dataset(dataset)
    photos = sum(len(post["media"]) for post in dataset["posts"])
    print(f"preview dataset: {len(dataset['posts'])} posts, {photos} stills -> {DATA / 'photos.json'}")


if __name__ == "__main__":
    main()

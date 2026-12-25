"""Search queries shared by every discovery path.

One matrix keeps the 5-minute radar, the daily sweep, and the historical
backfill on the same coverage: both groups, every member under both her Korean
and romanized name, and the broadcast / event / fancam families that official
channels publish under titles that never mention the group.
"""

from __future__ import annotations

GROUP_QUERIES = ("IVE", "아이브", "KiiiKiii", "키키", "Kiii Kiii")

MEMBER_QUERIES = (
    "안유진", "YUJIN IVE", "가을 IVE", "GAEUL IVE", "레이 IVE", "REI IVE",
    "장원영", "WONYOUNG IVE", "리즈 IVE", "LIZ IVE", "이서 IVE", "LEESEO IVE",
    "지유 KiiiKiii", "JIYU KiiiKiii", "이솔 KiiiKiii", "LEESOL KiiiKiii",
    "수이 KiiiKiii", "SUI KiiiKiii", "하음 KiiiKiii", "HAUM KiiiKiii",
    "키야 KiiiKiii", "KYA KiiiKiii",
)

EVENT_QUERIES = (
    "SBS 가요대전 IVE", "SBS 가요대전 KiiiKiii", "SBS 가요대전 안유진",
    "SBS 가요대전 키키", "2026 SBS 가요대전", "가요대전 직캠 IVE",
    "KBS 가요대축제 IVE", "KBS 가요대축제 KiiiKiii", "MBC 가요대제전 IVE",
    "MBC 가요대제전 KiiiKiii", "골든디스크 IVE", "골든디스크 KiiiKiii",
    "MAMA IVE", "MAMA KiiiKiii", "MMA IVE", "MMA KiiiKiii", "AAA IVE",
    "TMA KiiiKiii", "KGMA IVE", "인기가요 IVE", "인기가요 KiiiKiii",
    "음악중심 IVE", "음악중심 KiiiKiii", "엠카운트다운 IVE", "엠카운트다운 KiiiKiii",
    "뮤직뱅크 IVE", "뮤직뱅크 KiiiKiii", "IVE 직캠", "KiiiKiii 직캠",
    "IVE 풀캠", "KiiiKiii 풀캠", "IVE 페이스캠", "KiiiKiii 페이스캠",
    "IVE 레드카펫", "KiiiKiii 레드카펫", "IVE 인터뷰", "KiiiKiii 인터뷰",
    "IVE 비하인드", "KiiiKiii 비하인드", "IVE 리허설", "KiiiKiii 리허설",
    "IVE 티저", "KiiiKiii 티저", "IVE 쇼츠", "KiiiKiii 쇼츠",
    "IVE 스페셜 무대", "KiiiKiii 스페셜 무대", "IVE 컬래버 무대",
    "IVE 커버 무대", "KiiiKiii 커버 무대", "IVE 수상 소감", "KiiiKiii 수상 소감",
)

QUERY_MATRIX = GROUP_QUERIES + MEMBER_QUERIES + EVENT_QUERIES

BACKFILL_QUERIES = GROUP_QUERIES + EVENT_QUERIES

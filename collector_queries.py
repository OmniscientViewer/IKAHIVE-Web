"""Search queries shared by every discovery path.

One matrix keeps the 5-minute radar, the daily sweep, and the historical
backfill on the same coverage: both groups, every member under both her Korean
and romanized name, and the broadcast / event / fancam families that official
channels publish under titles that never mention the group.
"""

from __future__ import annotations

import keyword_dictionary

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

# The extended net (``keyword_dictionary``) is a second pool: multilingual
# spellings, album and song titles, campaigns, unit pairs and pre-debut material,
# regenerated from the archive. It is asked on a slow rotation so it can never
# crowd the event queries out of the free quota.
EXTENDED_QUERIES = tuple(
    query
    for query in keyword_dictionary.queries()
    if query and query not in QUERY_MATRIX
)

ALL_QUERIES = QUERY_MATRIX + EXTENDED_QUERIES

BACKFILL_QUERIES = GROUP_QUERIES + EVENT_QUERIES

# Broadcast stages, fancams and award shows are the uploads the official
# channels never carry, so they are due more often than another sweep of a group
# name. Each kind has a target interval; a query is picked when it is the most
# overdue relative to its own interval, so nothing is starved while events lead.
KIND_INTERVAL_HOURS = {"event": 36, "member": 96, "group": 168, "extended": 336}
KIND_OF = (
    {query: "group" for query in GROUP_QUERIES}
    | {query: "member" for query in MEMBER_QUERIES}
    | {query: "event" for query in EVENT_QUERIES}
    | {query: "extended" for query in EXTENDED_QUERIES}
)


def kind_of(query: str) -> str:
    return KIND_OF.get(query, "event")


def overdue_ratio(query: str, last_run: dict, now: float) -> float:
    """Age divided by the kind's interval. Higher runs first; never run wins."""
    try:
        stamp = float(last_run.get(query) or 0)
    except (TypeError, ValueError):
        stamp = 0.0
    if not stamp:
        return float("inf")
    age_hours = max(0.0, (now - stamp) / 3600)
    return age_hours / KIND_INTERVAL_HOURS[kind_of(query)]


def next_queries(count: int, last_run: dict, now: float, matrix=None, pool: str = "core") -> list[str]:
    """The ``count`` most overdue queries, one per pick.

    ``pool="extended"`` rotates the keyword dictionary instead, with its own
    cursor, so the two nets never spend each other's budget.
    """
    default = QUERY_MATRIX if pool == "core" else EXTENDED_QUERIES
    pool_rows = list(matrix if matrix is not None else default)
    order = {query: index for index, query in enumerate(pool_rows)}
    pool_rows.sort(key=lambda query: (-overdue_ratio(query, last_run, now), order[query]))
    return pool_rows[:max(0, count)]


def mark_run(last_run: dict, queries, stamp: float) -> dict:
    updated = dict(last_run or {})
    for query in queries:
        updated[query] = stamp
    return updated


def coverage_report(last_run: dict, now: float, matrix=None) -> list[tuple[str, str, float | None]]:
    """Per-query age in hours, for the status command and the tests."""
    rows = []
    for query in (matrix if matrix is not None else QUERY_MATRIX):
        stamp = last_run.get(query)
        age = None if not stamp else max(0.0, (now - float(stamp)) / 3600)
        rows.append((kind_of(query), query, age))
    return rows

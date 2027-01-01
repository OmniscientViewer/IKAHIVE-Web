"""Collect IVE / KiiiKiii videos through the official YouTube Data API.

Three discovery paths run against one shared unit budget:

  uploads  the uploads playlist of every official channel (1 unit per 50 items)
  search   the group / member / event query matrix (100 units per query, rotated
           across runs so a 5-minute schedule stays inside the daily quota)
  backfill one date window per run, paging to the end, resumable via a cursor

RSS stays the near-real-time source in ``watch_youtube.py``; this module is the
open-ended discovery that a scraper cannot do on hosted runners.

    python3 api_collect.py --uploads --search --budget 900
    python3 api_collect.py --backfill --budget 2500 --dry-run
    python3 api_collect.py --status

Duplicate protection is structural: a video id that exists anywhere in the
archive is never re-added, and a new id whose (channel, date, normalized title)
already exists is skipped, so repeated runs are idempotent.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import channel_registry
import collector_queries
import identity
import quarantine
from api_records import build_api_record, build_berriz_record
from berriz_source import is_berriz_title, is_operator_channel
from collect_external import (
    fill_thumbnail,
    known_fingerprints,
    known_ids,
    load_records,
    title_fingerprint,
)
from shorts_tabs import apply_shorts_flag, load_shorts_ids
from unified import rebuild_catalog
from watch_youtube import prepend_records
from youtube_api import (
    COST,
    ApiError,
    BudgetError,
    Client,
    api_key,
    candidate_from_playlist_item,
    candidate_from_search,
    uploads_playlist,
)

ROOT = Path(__file__).resolve().parent
CONTENTS_PATH = ROOT / "contents.json"
VIDEOS_PATH = ROOT / "videos.json"
YOUTUBE_LIVES_PATH = ROOT / "youtube_lives.json"
CATALOG_PATH = ROOT / "catalog.json"
CHANNELS_PATH = ROOT / "data" / "youtube-channels.json"
CURSOR_PATH = ROOT / "data" / "collector-cursor.json"
ON_AIR_PATH = ROOT / "data" / "on-air.json"

# The two group channels the live banner watches. Mirrors the map in
# ``app/api/on-air/route.ts``; ``test_on_air_state.py`` fails when they drift.
ON_AIR_CHANNEL_IDS = ("UC-Fnix71vRP64WXeo0ikd0Q", "UCaHwGJXFb28TekZMf7iFg5Q")
ON_AIR_HANDLES = ("@ivestarship", "@kiiikiii_starship")
# A broadcast confirmed longer ago than this stops counting: a stream that ended
# while the collector was idle must not stay "live" in the banner.
ON_AIR_TTL_SECONDS = 45 * 60

QUERY_MATRIX = collector_queries.QUERY_MATRIX

# Share of one search run that goes to the keyword dictionary instead of the
# event matrix. The dictionary rotates slowly by design; three searches a day
# walk it end to end inside a season without taking a unit from the events.
EXTENDED_SHARE = 3
BACKFILL_QUERIES = collector_queries.BACKFILL_QUERIES

# Discovery is cheap per id but expensive per call (search.list is 100 units), while
# saving what it finds costs one videos.list batch per 50 ids. Keeping this much back
# means a run that spends its whole discovery budget can still publish its findings
# instead of throwing them away at the details step.
DETAILS_RESERVE_UNITS = 100

OFFICIAL_HANDLES = (
    "@IVEstarship", "@KiiiKiii_official", "@KiiiKiii_starship", "@Omniscient_Viewpoint",
    "@SBSenter.official", "@SBSKPOP", "@SBSKPOP_INKIGAYO", "@SBSKPOP_ZOOM",
    "@MBCkpop", "@KBSKpop", "@KBSWORLD", "@Mnet", "@MnetMAMA", "@M2",
    "@STUDIOCHOOM", "@dingomusic", "@itsLiveOfficial", "@The_FirstTake",
    "@KCONofficial", "@SBScatch", "@kbsworldtv", "@Lollapalooza", "@SUMMERSONIC",
    "@TEO_universe", "@ZIP_DS", "@youngji_boxmedia", "@GoldenDiscAwards",
)

# Publishers outside the agency that a person reviewed into
# ``data/external-channels.json``: brands, magazines, foreign media, event
# organisers. They are read through the same uploads sweep because that is the
# only path that costs one unit per channel; the near-real-time lane stays with
# the group channels so an ad campaign cannot delay a music-show stage.
EXTERNAL_HANDLES = tuple(
    str(entry.get("handle") or "").strip().lstrip("/")
    for entry in channel_registry.EXTERNAL_CATALOG.values()
    if str(entry.get("handle") or "").strip()
)
UPLOAD_HANDLES = OFFICIAL_HANDLES + EXTERNAL_HANDLES


def load_json(path: Path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def save_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, path)


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


FAN_GROUPS_PATH = ROOT / "data" / "fan-channel-groups.json"
# Holds whose only reason was that nobody had reviewed the channel. Anything else
# (a re-upload, a live, an impostor) keeps its hold even after registration.
# Holds that only say "nobody had reviewed this channel yet", plus the fan holds
# whose title did not prove the group: a later rule (member surface, chapters) can
# make those provable, and only then is the id re-submitted.
REQUEUE_REASONS = frozenset({"미등록 채널", "fan-title-unproven"})


def fan_group(channel_id: str) -> str | None:
    """The group a fan crew films, from the review that registered it."""
    groups = load_json(FAN_GROUPS_PATH, {})
    entry = groups.get(channel_id) if isinstance(groups, dict) else None
    return entry if isinstance(entry, str) and entry else None


def pick_fan_channels(ids: list[str], checked: dict, per_run: int,
                      group_of=lambda key: None, recent_groups=()) -> list[str]:
    """Least-recently-read crews first, alternating groups while they are behind.

    ``checked`` is the waterline (channel id -> ISO stamp). A crew never read sorts
    before any crew read once, so a newly registered channel is seen on the next
    run instead of waiting for the index to come round.
    """
    limit = max(0, min(int(per_run), len(ids)))
    if not limit:
        return []
    roster = list(dict.fromkeys(ids))
    waiting = sorted(roster, key=lambda key: (str(checked.get(key) or ""), key))
    picked: list[str] = []
    while waiting and len(picked) < limit:
        if not picked:
            picked.append(waiting.pop(0))
            continue
        # Prefer a group that has had fewer reads in the recent history, but only
        # among the crews at the waterline: fairness never jumps the queue.
        depth = min(3, len(waiting))
        head = waiting[:depth]
        counts = {group: sum(1 for item in recent_groups if item == group)
                  for group in {group_of(key) or "" for key in head}}
        best = min(head, key=lambda key: (counts.get(group_of(key) or "", 0), str(checked.get(key) or ""), key))
        waiting.remove(best)
        picked.append(best)
    return picked


def write_on_air(items, *, seen=(), path: Path | None = None, now: float | None = None) -> int:
    """Keep the live banner's state from what the collector already read.

    ``app/api/on-air/route.ts`` used to call the Data API once a minute per site
    visitor, which is several thousand units a day and none of them in
    ``quota_plan.py``. The sweep holds the same items, so the banner reads this
    file instead: a broadcast stays listed only while a later sweep confirms it,
    and an ended stream leaves at once when ``seen`` says YouTube answered for it.
    """
    # Resolved at call time: a test that patches ON_AIR_PATH must not fall back to
    # the repository copy through a default bound at import.
    target = ON_AIR_PATH if path is None else path
    stamp = time.time() if now is None else now
    payload = load_json(target, {}) or {}
    kept = {str(item.get("id")): item for item in payload.get("items") or []
            if isinstance(item, dict) and item.get("id")}
    confirmed = {str(key): value for key, value in (payload.get("confirmed") or {}).items()}
    for video_id in seen:
        # YouTube answered for this id and no longer calls it live.
        kept.pop(str(video_id), None)
        confirmed.pop(str(video_id), None)
    for item in (items.values() if isinstance(items, dict) else items) or []:
        video_id = str((item or {}).get("id") or "")
        live = (item or {}).get("liveStreamingDetails") or {}
        if not video_id or not live:
            continue
        if live.get("actualEndTime"):
            kept.pop(video_id, None)
            confirmed.pop(video_id, None)
            continue
        kept[video_id] = item
        confirmed[video_id] = stamp
    stale = [video_id for video_id, at in confirmed.items()
             if stamp - float(at or 0) > ON_AIR_TTL_SECONDS]
    for video_id in stale:
        kept.pop(video_id, None)
        confirmed.pop(video_id, None)
    merged = {
        "note": "Live state of the group channels, written by the collector sweep.",
        "generated_at": iso_now(),
        "checked": int(stamp * 1000),
        "channels": list(ON_AIR_CHANNEL_IDS),
        "items": list(kept.values()),
        "confirmed": confirmed,
    }
    save_json(target, merged)
    return len(kept)


class Collector:
    def __init__(self, client: Client, dry_run: bool = False):
        self.client = client
        self.dry_run = dry_run
        self.contents = load_records(CONTENTS_PATH)
        self.videos = load_records(VIDEOS_PATH)
        self.lives = load_records(YOUTUBE_LIVES_PATH)
        self.known = known_ids(self.contents, self.videos, self.lives)
        self.prints = known_fingerprints(self.contents, self.videos, self.lives)
        self.shorts_ids = load_shorts_ids()
        self.candidates: dict[str, dict] = {}
        self.stats = {"seen": 0, "new_ids": 0, "rejected": 0, "duplicate_title": 0, "added": 0}
        self.added: list[dict] = []
        self.added_contents: list[dict] = []
        self.added_videos: list[dict] = []
        self.on_air_ids: list[str] = []

    def _discovery_allowed(self) -> bool:
        return self.client.remaining >= COST["search"] + DETAILS_RESERVE_UNITS

    def _reserve_note(self, step: str) -> None:
        print(f"{step} stops with {self.client.remaining} units left "
              f"(keeping {DETAILS_RESERVE_UNITS} for details)")

    @staticmethod
    def _interval_elapsed(stamp, minutes: int, now=None) -> bool:
        """True when ``stamp`` is missing, unreadable, or older than ``minutes``."""
        if not minutes:
            return True
        try:
            previous = datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            return True
        current = now or datetime.now(timezone.utc)
        return (current - previous) >= timedelta(minutes=minutes)

    # -- discovery ---------------------------------------------------------

    def add_candidate(self, candidate: dict | None) -> None:
        if not candidate:
            return
        video_id = candidate["video_id"]
        self.stats["seen"] += 1
        if video_id in self.known:
            return
        self.candidates.setdefault(video_id, candidate)

    def channel_uploads(self, handles, per_channel: int = 50) -> dict[str, str]:
        """Read each channel's uploads playlist and report what actually ran.

        The caller needs to know which channels were measured, so a partial
        sweep (budget stop, one channel error) is never reported as complete.
        """
        registry = load_json(CHANNELS_PATH, {})
        outcomes: dict[str, str] = {}
        pending = list(handles)
        while pending:
            # Leave room for the two videos.list calls that run after the sweep:
            # one batch per 50 candidates for publish, plus one for the on-air
            # banner. Without this the hourly recheck spent its whole budget on
            # channel reads and published nothing it found.
            details = max(1, -(-len(self.candidates) // 50)) + 1
            head = registry.get(pending[0]) or {}
            if self.client.remaining < (1 if head.get("uploads") else 2) + details:
                print(f"budget stop in uploads: keeping {details} units for details")
                for rest in pending:
                    outcomes[rest] = "budget"
                break
            handle = pending.pop(0)
            entry = registry.get(handle) or {}
            playlist = entry.get("uploads")
            try:
                if not playlist:
                    info = self.client.channel(handle=handle)
                    if not info:
                        print(f"channel skip: {handle} not found")
                        outcomes[handle] = "missing"
                        continue
                    playlist = uploads_playlist(info)
                    registry[handle] = {
                        "id": info.get("id"),
                        "uploads": playlist,
                        "resolved_at": iso_now(),
                    }
                payload = self.client.playlist_items(playlist, max_results=per_channel)
            except BudgetError as error:
                print(f"budget stop in uploads: {error}")
                outcomes[handle] = "budget"
                for rest in pending:
                    outcomes[rest] = "budget"
                break
            except ApiError as error:
                print(f"channel error {handle}: {error}")
                outcomes[handle] = "error"
                continue
            items = payload.get("items") or []
            for item in items:
                self.add_candidate(candidate_from_playlist_item(item))
            newest = ((items[0] or {}).get("contentDetails") or {}).get("videoId") if items else None
            if newest and handle in ON_AIR_HANDLES:
                self.on_air_ids.append(str(newest))
            outcomes[handle] = "checked"
            print(f"uploads {handle}: items {len(items)} new_ids {self.stats['new_ids']}")
        if not self.dry_run:
            save_json(CHANNELS_PATH, registry)
        return outcomes

    def fan_uploads(self, per_run: int = 2, per_channel: int = 5, min_interval: int = 25) -> dict:
        """Read the fan crews whose turn came last, newest uploads first.

        The roster is far larger than the three units a run is allowed, so the
        slice is chosen by a waterline (``fan_checked`` in the cursor) instead of
        a blind index: the crews waiting longest are read first, and inside that
        order the group with fewer recent reads wins, so a long IVE tail can never
        starve the KiiiKiii crews. ``min_interval`` stops a five-minute schedule
        from spending the daily budget in an hour.
        """
        cursor = load_json(CURSOR_PATH, {})
        if min_interval and not self._interval_elapsed(cursor.get("fan_at"), min_interval):
            print(f"fan uploads skipped: last run was under {min_interval} minutes ago")
            return {}
        ids = list(channel_registry.FAN_CHANNELS)
        checked = cursor.get("fan_checked") if isinstance(cursor.get("fan_checked"), dict) else {}
        recent_groups = cursor.get("fan_recent_groups") if isinstance(cursor.get("fan_recent_groups"), list) else []
        picked = pick_fan_channels(ids, checked, per_run, fan_group, recent_groups)
        outcomes: dict[str, str] = {}
        for channel_id in picked:
            label = channel_registry.FAN_CHANNELS[channel_id]
            try:
                payload = self.client.playlist_items(uploads_playlist({"id": channel_id}),
                                                     max_results=per_channel)
            except BudgetError as error:
                print(f"budget stop in fan uploads: {error}")
                outcomes[channel_id] = "budget"
                break
            except ApiError as error:
                print(f"fan channel error {label}: {error}")
                outcomes[channel_id] = "error"
                continue
            items = payload.get("items") or []
            for item in items:
                self.add_candidate(candidate_from_playlist_item(item))
            outcomes[channel_id] = "checked"
            print(f"fan uploads {label}: items {len(items)} new_ids {self.stats['new_ids']}")
        # The third planned unit: one older page, so history fills while the
        # newest uploads keep arriving. A stop here is not a run failure.
        history = self.fan_history(channels=self.history_targets(picked), pages=1, per_page=50)
        outcomes.update({f"history:{key}": value for key, value in history.items()})
        if not self.dry_run:
            cursor = load_json(CURSOR_PATH, {})  # fan_history just wrote its own keys
            checked = cursor.get("fan_checked") if isinstance(cursor.get("fan_checked"), dict) else checked
            recent_groups = cursor.get("fan_recent_groups") if isinstance(cursor.get("fan_recent_groups"), list) else recent_groups
            stamp = iso_now()
            for channel_id in picked:
                if outcomes.get(channel_id) == "checked":
                    checked[channel_id] = stamp
            groups = recent_groups + [fan_group(channel_id) or "" for channel_id in picked]
            cursor.update({"fan_checked": checked, "fan_recent_groups": groups[-6:],
                           "fan_at": stamp, "fan_total": len(ids)})
            save_json(CURSOR_PATH, cursor)
        return outcomes

    def requeue_fan_holds(self, limit: int | None = None) -> int:
        """Re-submit uploads held only because their channel was unknown.

        A crew registered by ``scripts/verify_fan_channels.py`` already had its
        uploads met by a collector; they wait in ``data/quarantine.json``. Reading
        their details is one unit per fifty ids, so the whole backlog is settled
        for a dozen units instead of waiting for the rotation to come round.
        """
        queue = quarantine.load()
        settled: list[str] = []
        seeded = 0
        for item in queue.get("items") or []:
            if not isinstance(item, dict) or not item.get("video_id"):
                continue
            reason = str(item.get("reason") or "")
            if reason not in REQUEUE_REASONS:
                continue
            channel_id = str(item.get("channel_id") or "").strip()
            if not channel_registry.is_publishable(channel_id):
                continue
            if reason == "fan-title-unproven" and not identity.verify(
                str(item.get("title") or ""), "", str(item.get("channel") or ""),
                channel_id=channel_id,
            ).ok:
                # Still somebody else's clip: it stays held instead of spending a unit.
                continue
            self.add_candidate({"video_id": str(item["video_id"])})
            settled.append(str(item["video_id"]))
            seeded += 1
            if limit and seeded >= limit:
                break
        self.requeued = settled
        return seeded

    def refresh_on_air(self) -> int:
        """One videos.list for the newest upload of each watched channel.

        Inside the uploads sweep the ids are already known, so the state costs a
        single unit per run instead of one call per visitor.
        """
        ids = [video_id for video_id in dict.fromkeys(self.on_air_ids) if video_id]
        if not ids:
            return 0
        try:
            details = self.client.video_details(ids)
        except BudgetError as error:
            print(f"on-air refresh skipped (budget): {error}")
            return 0
        except ApiError as error:
            print(f"on-air refresh skipped: {error}")
            return 0
        if self.dry_run:
            return 0
        return write_on_air(details, seen=ids, path=ON_AIR_PATH)

    def history_targets(self, picked: list[str], count: int = 1) -> list[str]:
        """The crews whose history page is due: oldest history read first."""
        cursor = load_json(CURSOR_PATH, {})
        at = cursor.get("fan_history_at") if isinstance(cursor.get("fan_history_at"), dict) else {}
        roster = [key for key in channel_registry.FAN_CHANNELS]
        ordered = sorted(roster, key=lambda key: (str(at.get(key) or ""), str(cursor.get("fan_history", {}).get(key) or ""), key))
        # A crew read for its newest uploads this run is already touched; its
        # history page waits so one run never spends two units on one channel.
        ordered = [key for key in ordered if key not in picked] or ordered
        return ordered[:count]

    def fan_history(self, channels=None, pages: int = 1, per_page: int = 50) -> dict:
        """Walk older pages of the fan crews' uploads playlists, a page at a time.

        The fan roster grows faster than the newest-five read can follow, so the
        spare unit of each ``fan_uploads`` run goes to one historical page. The
        page token is kept per channel in the cursor, so a channel with 400
        uploads is swept over several days without ever re-reading a page.
        """
        cursor = load_json(CURSOR_PATH, {})
        state = cursor.get("fan_history")
        state = dict(state) if isinstance(state, dict) else {}
        targets = list(channels or channel_registry.FAN_CHANNELS)
        outcomes: dict[str, str] = {}
        for channel_id in targets:
            if channel_registry.classify(channel_id) != channel_registry.FAN:
                continue
            token = state.get(channel_id)
            token = token if isinstance(token, str) and token else None
            for _ in range(max(1, pages)):
                try:
                    payload = self.client.playlist_items(uploads_playlist({"id": channel_id}),
                                                         max_results=per_page, page_token=token)
                except BudgetError as error:
                    print(f"budget stop in fan history: {error}")
                    outcomes[channel_id] = "budget"
                    break
                except ApiError as error:
                    print(f"fan history error {channel_id}: {error}")
                    outcomes[channel_id] = "error"
                    break
                items = payload.get("items") or []
                for item in items:
                    self.add_candidate(candidate_from_playlist_item(item))
                outcomes[channel_id] = f"page {len(items)}"
                token = payload.get("nextPageToken") or None
                if not token:
                    break
            if outcomes.get(channel_id) == "budget":
                break
            stamp = iso_now()
            at = cursor.get("fan_history_at") if isinstance(cursor.get("fan_history_at"), dict) else {}
            at[channel_id] = stamp
            cursor["fan_history_at"] = at
            if token:
                state[channel_id] = token
            else:
                state.pop(channel_id, None)
        if not self.dry_run:
            cursor["fan_history"] = state
            save_json(CURSOR_PATH, cursor)
        return outcomes

    def search_matrix(self, limit: int = 3, max_results: int = 25, min_interval: int = 0) -> dict:
        cursor = load_json(CURSOR_PATH, {})
        if min_interval and not self._interval_elapsed(cursor.get("search_at"), min_interval):
            print(f"search skipped: last run was under {min_interval} minutes ago")
            return cursor
        now_ts = time.time()
        last_run = cursor.get("query_last_run") if isinstance(cursor.get("query_last_run"), dict) else {}
        net_last = cursor.get("net_last_run") if isinstance(cursor.get("net_last_run"), dict) else {}
        # The extended net takes the tail of the same budget, so the keyword
        # dictionary never costs a unit the event queries were promised.
        # Only a wide run shares: the two-query radar tick is the event lane and
        # keeps every unit it was planned with.
        wide = limit >= 2 * EXTENDED_SHARE and bool(collector_queries.EXTENDED_QUERIES)
        net_limit = EXTENDED_SHARE if wide else 0
        core_limit = limit - net_limit
        planned = [
            (query, "core") for query in collector_queries.next_queries(core_limit, last_run, now_ts, QUERY_MATRIX)
        ]
        planned += [
            (query, "extended")
            for query in collector_queries.next_queries(net_limit, net_last, now_ts, pool="extended")
        ]
        ran = []
        ran_core: list[str] = []
        ran_net: list[str] = []
        for query, pool in planned:
            if not self._discovery_allowed():
                self._reserve_note("search")
                break
            try:
                payload = self.client.search(query, max_results=max_results)
            except BudgetError as error:
                print(f"budget stop in search: {error}")
                break
            except ApiError as error:
                print(f"search error {query}: {error}")
                continue
            items = payload.get("items") or []
            for item in items:
                self.add_candidate(candidate_from_search(item))
            ran.append(f"{query}:{len(items)}")
            (ran_core if pool == "core" else ran_net).append(query)
        if not self.dry_run:
            cursor.update({"query_last_run": collector_queries.mark_run(last_run, ran_core, now_ts),
                           "net_last_run": collector_queries.mark_run(net_last, ran_net, now_ts),
                           "query_at": iso_now(), "search_at": iso_now(),
                           "query_total": len(QUERY_MATRIX),
                           "net_total": len(collector_queries.EXTENDED_QUERIES)})
            save_json(CURSOR_PATH, cursor)
        print(f"search ran {len(ran)} queries: {', '.join(ran) or 'none'}")
        return cursor

    def backfill(self, window_days: int = 7, max_results: int = 50) -> dict:
        cursor = load_json(CURSOR_PATH, {})
        state = cursor.get("backfill") or {}
        today = date.today()
        end = state.get("window_end") or today.isoformat()
        try:
            end_date = date.fromisoformat(end)
        except ValueError:
            end_date = today
        start_date = max(date(2019, 1, 1), end_date - timedelta(days=window_days - 1))
        after = f"{start_date.isoformat()}T00:00:00Z"
        before = f"{(end_date + timedelta(days=1)).isoformat()}T00:00:00Z"
        page_token = state.get("page_token") if state.get("window_end") == end else None
        queries = state.get("queries") or list(BACKFILL_QUERIES)
        query_index = int(state.get("query_index") or 0)
        pages = 0
        while query_index < len(queries):
            if not self._discovery_allowed():
                self._reserve_note("backfill")
                break
            query = queries[query_index]
            try:
                payload = self.client.search(query, max_results=max_results, page_token=page_token,
                                             published_after=after, published_before=before)
            except BudgetError as error:
                print(f"budget stop in backfill: {error}")
                break
            except ApiError as error:
                print(f"backfill error {query}: {error}")
                query_index += 1
                page_token = None
                continue
            for item in payload.get("items") or []:
                self.add_candidate(candidate_from_search(item))
            pages += 1
            page_token = payload.get("nextPageToken")
            if not page_token:
                query_index += 1
            print(f"backfill {start_date}..{end_date} {query}: page {pages} "
                  f"new_ids {self.stats['new_ids']}")
        done = query_index >= len(queries)
        if not self.dry_run:
            cursor["backfill"] = {
                "window_end": (start_date - timedelta(days=1)).isoformat() if done else end,
                "query_index": 0 if done else query_index,
                "page_token": None if done else page_token,
                "queries": list(BACKFILL_QUERIES),
                "last_window": f"{start_date.isoformat()}..{end_date.isoformat()}",
                "completed": done,
                "updated_at": iso_now(),
            }
            save_json(CURSOR_PATH, cursor)
        return cursor["backfill"]

    # -- publication -------------------------------------------------------

    def publish(self, *, event_only: bool = False) -> int:
        if not self.candidates:
            print("candidates 0")
            return 0
        ids = list(self.candidates)
        self.stats["new_ids"] = len(ids)
        details: dict[str, dict] = {}
        try:
            details = self.client.video_details(ids)
        except BudgetError as error:
            if event_only:
                raise
            print(f"budget stop in details: {error}")
        except ApiError as error:
            if event_only:
                raise
            print(f"details error: {error}")
        if details and not self.dry_run:
            write_on_air(details, seen=list(details), path=ON_AIR_PATH)
        examined: set[str] = set()
        for video_id, candidate in self.candidates.items():
            item = details.get(video_id)
            if item is None:
                continue
            examined.add(video_id)
            # An upcoming or still-running live has no final duration yet. It
            # waits for the RSS path; a finished live replay and every ordinary
            # upload (including operator Berriz) use the same record builder.
            if event_only and item.get("liveStreamingDetails") and not item["liveStreamingDetails"].get("actualEndTime"):
                continue
            snippet = item.get("snippet") or {}
            channel_id = str(snippet.get("channelId") or "").strip()
            title = str(snippet.get("title") or "")
            if is_operator_channel(channel_id) and is_berriz_title(title):
                record = build_berriz_record(item)
                destination = "videos"
            else:
                record = build_api_record(item)
                destination = "contents"
            if not record:
                self.stats["rejected"] += 1
                continue
            fingerprint = title_fingerprint(record)
            if record["video_id"] in self.known or (fingerprint and fingerprint in self.prints):
                self.stats["duplicate_title"] += 1
                continue
            if destination == "contents":
                apply_shorts_flag(record, self.shorts_ids)
                fill_thumbnail(record)
            self.added.append(record)
            (self.added_videos if destination == "videos" else self.added_contents).append(record)
            self.known.add(record["video_id"])
            if fingerprint:
                self.prints.add(fingerprint)
            print(f"add {destination} {record['video_id']} {record['date']} {record['channel']} | {record['title'][:70]}")
        self.stats["added"] = len(self.added)
        if getattr(self, "requeued", None):
            # Every re-submitted id YouTube answered for has been looked at:
            # published rows are archived, refused ones were held again with
            # their own reason. Releasing here keeps a refused id from being
            # re-submitted and re-read on every future run.
            quarantine.release([video_id for video_id in self.requeued if video_id in examined])
            self.requeued = [video_id for video_id in self.requeued if video_id not in examined]
        if self.dry_run or not self.added:
            return 0
        prepend_records(CONTENTS_PATH, self.added_contents)
        prepend_records(VIDEOS_PATH, self.added_videos)
        rebuild_catalog()
        return len(self.added)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uploads", action="store_true", help="scan official channel uploads")
    parser.add_argument("--fan-uploads", action="store_true", help="scan the fan crews' uploads")
    parser.add_argument("--fan-per-run", type=int, default=2, help="fan channels per run")
    parser.add_argument("--fan-requeue", action="store_true",
                        help="re-submit uploads held only because their fan channel was unknown")
    parser.add_argument("--fan-requeue-limit", type=int, default=0,
                        help="settle at most N held ids this run (0 = whole backlog)")
    parser.add_argument("--fan-backfill", action="store_true",
                        help="walk older pages of every fan crew's uploads")
    parser.add_argument("--fan-pages", type=int, default=1, help="history pages per fan channel")
    parser.add_argument("--search", action="store_true", help="run the rotating query matrix")
    parser.add_argument("--backfill", action="store_true", help="walk one historical date window")
    parser.add_argument("--budget", type=int, default=900, help="unit budget for this run")
    parser.add_argument("--search-queries", type=int, default=3, help="matrix queries this run")
    parser.add_argument("--min-interval", type=int, default=0,
                        help="skip search when the last one was under N minutes ago")
    parser.add_argument("--per-channel", type=int, default=50)
    parser.add_argument("--handles", help="comma separated handles for --uploads (default: every official channel plus the reviewed external catalog)")
    parser.add_argument("--pool", choices=("all", "official", "external"), default="all",
                        help="which roster --uploads reads when --handles is absent")
    parser.add_argument("--backfill-days", type=int, default=7)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--status", action="store_true")
    args = parser.parse_args(argv)

    if args.status:
        cursor = load_json(CURSOR_PATH, {})
        print(json.dumps({"cursor": cursor, "channels": len(load_json(CHANNELS_PATH, {}))},
                         ensure_ascii=False, indent=2))
        return 0

    key = api_key()
    if not key:
        print("YOUTUBE_API_KEY is not set; API discovery skipped and existing data preserved")
        return 0
    client = Client(key, budget=args.budget)
    collector = Collector(client, dry_run=args.dry_run)
    try:
        if args.uploads or not (args.search or args.backfill or args.fan_uploads
                               or args.fan_backfill or args.fan_requeue):
            handles = tuple(h.strip() for h in (args.handles or "").split(",") if h.strip())
            pool = {"all": UPLOAD_HANDLES, "official": OFFICIAL_HANDLES, "external": EXTERNAL_HANDLES}
            collector.channel_uploads(handles or pool[args.pool], per_channel=args.per_channel)
            collector.refresh_on_air()
        if args.fan_requeue:
            print(json.dumps({"fan_requeue": collector.requeue_fan_holds(limit=args.fan_requeue_limit or None)},
                             ensure_ascii=False))
        if args.fan_uploads:
            collector.fan_uploads(per_run=args.fan_per_run, per_channel=args.per_channel,
                                  min_interval=args.min_interval)
        if args.fan_backfill:
            print(json.dumps({"fan_backfill": collector.fan_history(pages=args.fan_pages,
                                                                    per_page=args.per_channel)},
                             ensure_ascii=False))
        if args.search:
            collector.search_matrix(limit=args.search_queries, min_interval=args.min_interval)
        if args.backfill:
            collector.backfill(window_days=args.backfill_days)
    except ApiError as error:
        print(f"api error: {error}")
    added = collector.publish()
    print(json.dumps({
        "units_used": client.used,
        "budget": client.budget,
        "calls": client.calls,
        "added": added,
        **collector.stats,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

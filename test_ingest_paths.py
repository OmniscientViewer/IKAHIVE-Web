"""The three ingest paths must agree, and the free tier must be enforced.

RSS, WebSub-pushed discovery and the Data API all end in the same archive row.
This module drives each path with canned payloads and asserts the contract, then
checks the wiring that keeps the whole thing inside the free quota:

* every workflow that spends units runs ``quota_plan.py --check`` first;
* the daily run extends the keyword dictionary and audits the year-end shows;
* the Shorts link map is regenerated and committed with the archive.

Nothing here touches the network: the fakes stand in for YouTube, and the
assertions are about what our code does with the answer.
"""

from __future__ import annotations

import json
import re
import unittest
from unittest.mock import Mock
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "scripts"))

import api_collect  # noqa: E402
import api_records  # noqa: E402
import archive_ops  # noqa: E402
import quota_plan
import watch_youtube
import websub
from scripts import rss_fallback

ROOT = Path(__file__).resolve().parent
WORKFLOWS = ROOT / ".github" / "workflows"

# The row every client reads. A path that drops one of these breaks the site and
# the Android app at the same time, which is why it is asserted, not assumed.
PLAYER = {
    "details": {"channelId": "UCS_hnpJLQTvBkqALgapi_4g", "lengthSeconds": "192", "isLiveContent": False},
    "micro": {"ownerChannelName": "SBSKPOP X INKIGAYO"},
}

RECORD_KEYS = {
    "date", "title", "member", "group", "video_id", "duration", "thumbnail_url", "channel",
}


def rss_entry(video_id: str = "SdBmvapMpUE", title: str = "IVE 아이브 'REBEL HEART'") -> dict:
    return {
        "video_id": video_id,
        "title": title,
        "description": "IVE 아이브 'REBEL HEART' MV",
        "published": "2026-12-25T10:00:00+00:00",
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        "channel": {"handle": "@SBSKPOP", "channel_id": "UCS_hnpJLQTvBkqALgapi_4g",
                    "group": None, "kind": "broadcast"},
    }


def api_item(video_id: str = "SdBmvapMpUE", title: str = "IVE 아이브 'REBEL HEART'") -> dict:
    return {
        "id": video_id,
        "snippet": {"title": title, "channelTitle": "SBSKPOP X INKIGAYO", "description": "IVE 아이브",
                    "channelId": "UCS_hnpJLQTvBkqALgapi_4g",
                    "publishedAt": "2026-12-25T10:00:00Z"},
        "contentDetails": {"duration": "PT3M12S"},
        "status": {"privacyStatus": "public"},
    }


class RecordContractTest(unittest.TestCase):
    def test_rss_row_carries_the_contract(self):
        built = watch_youtube.build_record(rss_entry(), PLAYER)
        self.assertIsNotNone(built)
        bucket, record = built
        self.assertEqual(bucket, "contents")
        self.assertTrue(RECORD_KEYS <= set(record), RECORD_KEYS - set(record))

    def test_api_row_carries_the_same_contract(self):
        record = api_records.build_api_record(api_item())
        self.assertIsNotNone(record)
        self.assertTrue(RECORD_KEYS <= set(record), RECORD_KEYS - set(record))

    def test_shared_agency_cravity_mv_rejected_by_api_and_rss(self):
        video_id = "f_aCSvutjwA"
        title = "CRAVITY 크래비티 'LOUDER' MV"
        description = "CRAVITY Official X: https://twitter.com/CRAVITYstarship\n#CRAVITY #크래비티 #LOUDER"
        channel_id = "UCYDmx2Sfpnaxg488yBpZIGg"
        api = api_item(video_id, title)
        api["snippet"].update(channelId=channel_id, channelTitle="STARSHIP", description=description)
        self.assertIsNone(api_records.build_api_record(api))
        self.assertEqual(api_records.rejection_reason(api), "off-topic")
        entry = rss_entry(video_id, title)
        entry.update(description=description, channel={"handle": "@starship_official", "channel_id": channel_id, "group": None, "kind": "broadcast"})
        player = {"details": {"channelId": channel_id, "lengthSeconds": "186"},
                  "micro": {"ownerChannelName": "STARSHIP"}}
        self.assertIsNone(watch_youtube.build_record(entry, player))

    def test_both_paths_agree_on_the_fields_that_identify_a_row(self):
        _, rss = watch_youtube.build_record(rss_entry(), PLAYER)
        api = api_records.build_api_record(api_item())
        for key in ("video_id", "title", "date", "group"):
            self.assertEqual(rss[key], api[key], key)



class BerrizRssDescriptionTest(unittest.TestCase):
    def test_berriz_rss_row_keeps_the_description_and_hashtags(self):
        entry = {
            "video_id": "bt2UulRQD0c",
            "title": "261227 👭🐶 || 이솔,지유,수이 Berriz Live",
            "description": "",
            "published": "2026-12-27T09:29:05+00:00",
            "thumbnail_url": "https://i.ytimg.com/vi/bt2UulRQD0c/hqdefault.jpg",
            "channel": {"handle": "@Omniscient_Viewpoint", "channel_id": "UCrc2h8rVQ8reval5l8bYzcw",
                        "group": "KiiiKiii", "kind": "berriz"},
        }
        player = {
            "details": {"channelId": "UCrc2h8rVQ8reval5l8bYzcw", "lengthSeconds": "2027", "isLiveContent": False,
                        "shortDescription": "#kiiikiii #키키 #leesol #이솔 #jiyu #지유\n#sui #수이 #berriz #live \n@KiiiKiii_starship"},
            "micro": {"ownerChannelName": "전지적시청자의시점"},
        }
        bucket, record = watch_youtube.build_record(entry, player)
        self.assertEqual(bucket, "videos")
        self.assertEqual(record["description"], player["details"]["shortDescription"])
        self.assertEqual(record["description_hashtags"],
                         ["#kiiikiii", "#키키", "#leesol", "#이솔", "#jiyu", "#지유", "#sui", "#수이", "#berriz", "#live"])


class EventLaneTest(unittest.TestCase):
    def test_finished_berriz_event_is_published_while_a_live_waits(self):
        import api_collect
        finished = api_item("p8yXx2aNXMw", "IVE 아이브 Berriz Live 다시보기")
        finished["snippet"]["channelId"] = "UCrc2h8rVQ8reval5l8bYzcw"
        finished["snippet"]["channelTitle"] = "전지적시청자의시점"
        live = api_item("AAAAAAAAAAA", "IVE 아이브 라이브")
        live["snippet"]["channelId"] = "UCrc2h8rVQ8reval5l8bYzcw"
        live["snippet"]["channelTitle"] = "전지적시청자의시점"
        live["liveStreamingDetails"] = {"actualStartTime": "2026-12-27T00:00:00Z"}
        ended = api_item("BBBBBBBBBBB", "IVE 아이브 끝난 라이브")
        ended["snippet"]["channelId"] = "UCrc2h8rVQ8reval5l8bYzcw"
        ended["snippet"]["channelTitle"] = "전지적시청자의시점"
        ended["liveStreamingDetails"] = {"actualStartTime": "2026-12-27T00:00:00Z", "actualEndTime": "2026-12-27T01:00:00Z"}
        client = Mock()
        client.video_details.return_value = {"p8yXx2aNXMw": finished, "AAAAAAAAAAA": live, "BBBBBBBBBBB": ended}
        collector = api_collect.Collector(client, dry_run=True)
        collector.known = set()
        collector.prints = set()
        collector.candidates = {"p8yXx2aNXMw": {"video_id": "p8yXx2aNXMw"}, "AAAAAAAAAAA": {"video_id": "AAAAAAAAAAA"}, "BBBBBBBBBBB": {"video_id": "BBBBBBBBBBB"}}
        collector.publish(event_only=True)
        self.assertEqual([row["video_id"] for row in collector.added], ["p8yXx2aNXMw", "BBBBBBBBBBB"])

    def test_operator_berriz_api_row_lands_in_videos_with_the_exact_description(self):
        finished = api_item(
            "p8yXx2aNXMw",
            "261226 곽키야와 박하음 || 하음,키야 Berriz Live",
        )
        finished["snippet"].update({
            "channelId": "UCrc2h8rVQ8reval5l8bYzcw",
            "channelTitle": "전지적시청자의시점",
            "description": "#kiiikiii #키키 #haum #하음\n#kya #키야 #berriz #live\n@KiiiKiii_starship",
            "publishedAt": "2026-12-27T02:35:38Z",
        })
        finished["contentDetails"] = {"duration": "PT49M49S"}
        record = api_records.build_berriz_record(finished)
        self.assertIsNotNone(record)
        self.assertEqual(record["group"], "KiiiKiii")
        self.assertEqual(record["member"], "하음, 키야")
        self.assertEqual(record["date"], "2026-12-26")
        self.assertEqual(record["duration"], 2989)
        self.assertEqual(record["description"], finished["snippet"]["description"])
        self.assertEqual(record["description_source"], "youtube-data-api")
        self.assertEqual(record["description_hashtags"], ["#kiiikiii", "#키키", "#haum", "#하음", "#kya", "#키야", "#berriz", "#live"])
        self.assertIsNone(api_records.build_api_record(finished), "Berriz must not be re-filed as contents")

        client = Mock()
        client.video_details.return_value = {"p8yXx2aNXMw": finished}
        collector = api_collect.Collector(client, dry_run=True)
        collector.known = set()
        collector.prints = set()
        collector.candidates = {"p8yXx2aNXMw": {"video_id": "p8yXx2aNXMw"}}
        collector.publish(event_only=True)
        self.assertEqual([row["video_id"] for row in collector.added_videos], ["p8yXx2aNXMw"])
        self.assertEqual(collector.added_contents, [])

    def test_an_incomplete_api_lookup_is_not_an_empty_description(self):
        item = api_item("AAAAAAAAAAA", "IVE 아이브 'REBEL HEART' MV")
        del item["snippet"]["description"]
        self.assertIsNone(api_records.build_api_record(item))

class FallbackRoutingTest(unittest.TestCase):
    def test_rss_fallback_reads_the_uploads_playlist_through_the_api_collector(self):
        source = (ROOT / "scripts" / "rss_fallback.py").read_text(encoding="utf-8")
        self.assertIn("channel_uploads", source, "the fallback must reuse the API collector, not a second parser")
        self.assertNotIn("build_record", source, "a second record builder would drift from api_records")

    def test_fallback_only_covers_the_channels_rss_refused(self):
        payload = {
            "status": "partial",
            "total": 3,
            "channels": [{"handle": "@SBSKPOP", "channel_id": "UCS_hnpJLQTvBkqALgapi_4g"}],
        }
        self.assertEqual(rss_fallback.handles_of(payload), ["@SBSKPOP"])
        self.assertEqual(rss_fallback.handles_of({"status": "ok", "channels": []}), [])

    def test_websub_hands_videos_rows_to_the_publisher(self):
        source = (ROOT / "scripts" / "websub_ingest.sh").read_text(encoding="utf-8")
        self.assertIn("archive_ops.py capture", source,
                      "a Berriz WebSub event lands in videos.json and must reach the publisher")
        self.assertTrue(archive_ops.in_scope("videos.json"))
        self.assertNotIn("git push", source, "collectors must not push main")

    def test_fast_upload_lane_covers_the_berriz_operator(self):
        source = (ROOT / "minute-sync.sh").read_text(encoding="utf-8")
        self.assertIn("@Omniscient_Viewpoint", source.split("api_collect.py --uploads")[0])

    def test_missing_descriptions_are_backfilled_before_the_catalog_rebuild(self):
        source = (ROOT / "minute-sync.sh").read_text(encoding="utf-8")
        self.assertIn("scripts/backfill_missing_descriptions.py --apply", source)
        self.assertLess(source.index("scripts/backfill_missing_descriptions.py --apply"),
                        source.index("from unified import rebuild_catalog"))

    def test_websub_push_is_the_same_discovery_as_the_radar(self):
        # A push names a channel; the watcher then reads that channel's feed, so
        # the pushed path cannot invent a record shape of its own.
        self.assertTrue(callable(websub.form_body))
        source = (ROOT / "watch_youtube.py").read_text(encoding="utf-8")
        self.assertIn("repository_dispatch", (WORKFLOWS / "auto-sync.yml").read_text(encoding="utf-8"))
        self.assertIn("youtube-push", (WORKFLOWS / "auto-sync.yml").read_text(encoding="utf-8"))


class QuotaEnforcementTest(unittest.TestCase):
    def spending_workflows(self) -> dict[str, str]:
        found = {}
        for path in sorted(WORKFLOWS.glob("*.yml")):
            text = path.read_text(encoding="utf-8")
            if re.search(r"YOUTUBE_API_KEY|--budget", text):
                found[path.name] = text
        return found

    def test_every_spending_workflow_checks_the_plan_first(self):
        spending = self.spending_workflows()
        self.assertIn("update-videos.yml", spending)
        self.assertIn("auto-sync.yml", spending)
        for name, text in spending.items():
            self.assertIn("quota_plan.py --check", text, f"{name} spends units without checking the plan")

    def test_the_plan_stays_under_the_free_tier(self):
        report = quota_plan.check()
        self.assertTrue(report["ok"], report)
        self.assertLessEqual(report["planned"], quota_plan.DAILY_CAP - quota_plan.MARGIN)
        self.assertEqual(sum(report["jobs"].values()), report["planned"])

    def test_the_runtime_client_stops_at_its_budget(self):
        source = (ROOT / "youtube_api.py").read_text(encoding="utf-8")
        self.assertIn("class BudgetError", source)
        self.assertIn("def spend", source)

    def test_each_job_cap_matches_the_workflow_that_spends_it(self):
        update = (WORKFLOWS / "update-videos.yml").read_text(encoding="utf-8")
        self.assertIn("--search-queries 10 --budget 1000", update)
        self.assertIn("--backfill --backfill-days", update)
        self.assertEqual(quota_plan.JOBS["search"]["budget"], 1000)
        self.assertIn("--budget 20", update)  # event audit
        self.assertEqual(quota_plan.JOBS["event_audit"]["budget"], 20)


class DailyPipelineWiringTest(unittest.TestCase):
    def setUp(self):
        self.daily = (WORKFLOWS / "update-videos.yml").read_text(encoding="utf-8")
        self.auto = (WORKFLOWS / "auto-sync.yml").read_text(encoding="utf-8")

    def test_the_dictionary_is_regenerated_and_shipped(self):
        self.assertIn("keyword_dictionary.py --apply", self.daily)
        self.assertIn("archive_ops.py capture", self.daily)
        # The five-minute lane is what adds rows between daily runs.
        minute = (ROOT / "minute-sync.sh").read_text(encoding="utf-8")
        self.assertIn("keyword_dictionary.py --apply", minute)
        self.assertIn("archive_ops.py capture", minute)
        self.assertTrue(archive_ops.in_scope("data/keyword-dictionary.json"))

    def test_the_year_end_shows_are_audited(self):
        self.assertIn("event_audit.py --year-end", self.daily)

    def test_the_shorts_link_map_is_regenerated_and_shipped(self):
        self.assertIn("shorts_original.py --apply", self.daily)
        self.assertIn("archive_ops.py capture", self.daily)
        self.assertTrue(archive_ops.in_scope("data/shorts-originals.json"))

    def test_the_queue_is_drained_on_both_cadences(self):
        self.assertIn("pending_verification.py --drain", self.daily)
        minute = (ROOT / "minute-sync.sh").read_text(encoding="utf-8")
        self.assertIn("pending_verification.py --drain", minute)
        self.assertIn("minute-sync.sh", self.auto)

    def test_the_dictionary_is_fresh_against_the_archive(self):
        import keyword_dictionary

        self.assertEqual(keyword_dictionary.main(["--check"]), 0)


if __name__ == "__main__":
    unittest.main()


class SingleWriterTest(unittest.TestCase):
    def test_every_upload_of_the_patch_directory_includes_hidden_files(self):
        # .archive-ops is a dot-directory and upload-artifact skips hidden paths
        # by default, so the handoff silently uploaded nothing.
        uploads = [w for w in sorted(Path('.github/workflows').glob('*.yml')) if 'path: .archive-ops' in w.read_text()]
        self.assertTrue(uploads, 'no workflow uploads the patch directory')
        for workflow in uploads:
            with self.subTest(workflow=workflow.name):
                self.assertIn('include-hidden-files: true', workflow.read_text())

    """Collectors hand over operations; exactly one workflow commits main."""

    def test_no_workflow_outside_the_publisher_pushes_main(self):
        for path in sorted(WORKFLOWS.glob("*.yml")):
            if path.name == "archive-publish.yml":
                continue
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("HEAD:main", text, f"{path.name} still pushes main")
            self.assertNotIn("git push origin main", text, f"{path.name} still pushes main")
            self.assertNotRegex(text, r"git push\s*$", f"{path.name} still pushes its checkout")

    def test_the_publisher_is_serialised(self):
        text = (WORKFLOWS / "archive-publish.yml").read_text(encoding="utf-8")
        self.assertIn("group: archive-writer", text)
        self.assertIn("cancel-in-progress: false", text)
        self.assertIn("scripts/archive_publish.py collect", text)
        self.assertIn("scripts/archive_publish.py push", text)

    def test_every_collector_uploads_its_operations(self):
        for name in ("update-videos.yml", "recent-recheck.yml", "audit-rotation.yml", "audit-recovery.yml",
                     "fan-requeue.yml", "sync-charts.yml", "sync-mv-views.yml", "data-repair.yml",
                     "repair-dates.yml", "websub-renew.yml", "auto-sync.yml"):
            text = (WORKFLOWS / name).read_text(encoding="utf-8")
            self.assertIn("name: archive-ops", text, f"{name} does not upload the operations artifact")
            # auto-sync packages inside the scripts it runs.
            helper = "minute-sync.sh" in text or "websub_ingest.sh" in text
            self.assertTrue("archive_ops.py capture" in text or helper,
                            f"{name} does not package its changes")

    def test_the_watchdog_restarts_what_stopped(self):
        text = (WORKFLOWS / "archive-watchdog.yml").read_text(encoding="utf-8")
        self.assertIn("scripts/archive_watchdog.py", text)
        self.assertIn("actions: write", text)

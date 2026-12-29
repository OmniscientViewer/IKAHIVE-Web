"""The reviewed non-agency publishers, and the net that finds the next one.

Two things have to stay true for the expanded collection to mean anything:

* an id in ``data/external-channels.json`` is a publisher a person reviewed,
  with a role, a handle and evidence, and it never collides with an official,
  fan or quarantined id;
* every roster that spends API units or writes to the archive reads that same
  file, so a channel cannot be "registered" and still be invisible to the
  collector.
"""

from __future__ import annotations

import importlib.util
import json
import re
import tempfile
import unittest
from pathlib import Path

import api_collect
import api_records
import channel_registry
import collect_external
import identity
import keyword_dictionary

ROOT = Path(__file__).resolve().parent
CATALOG_PATH = ROOT / "data" / "external-channels.json"
QUERIES_PATH = ROOT / "data" / "external-survey-queries.json"
CHANNEL_ID = re.compile(r"^UC[\w-]{22}$")
VIDEO_ID = re.compile(r"^[\w-]{11}$")


def load_script(name: str):
    path = ROOT / "scripts" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(f"scripts_{name}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CatalogShapeTest(unittest.TestCase):
    def setUp(self):
        self.payload = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        self.channels = self.payload["channels"]

    def test_every_row_is_a_reviewed_publisher(self):
        self.assertGreaterEqual(len(self.channels), 20)
        for channel_id, row in self.channels.items():
            self.assertRegex(channel_id, CHANNEL_ID)
            self.assertTrue(str(row.get("label") or "").strip(), channel_id)
            self.assertIn(row.get("role"), load_script("verify_external_channels").ROLES, channel_id)
            self.assertTrue(str(row.get("handle") or "").startswith("@"), channel_id)
            self.assertRegex(str(row.get("verified_at") or ""), r"^\d{4}-\d{2}-\d{2}T", channel_id)
            for video_id in row.get("evidence") or []:
                self.assertRegex(video_id, VIDEO_ID, channel_id)

    def test_no_row_shadows_another_kind(self):
        for channel_id in self.channels:
            self.assertNotIn(channel_id, channel_registry.OFFICIAL_CHANNELS)
            self.assertNotIn(channel_id, channel_registry.FAN_CHANNELS)
            self.assertNotIn(channel_id, channel_registry.QUARANTINED_CHANNELS)

    def test_handles_are_unique(self):
        handles = [row["handle"].lower() for row in self.channels.values()]
        self.assertEqual(len(handles), len(set(handles)))


class RegistryTest(unittest.TestCase):
    def test_catalog_is_publishable_and_labelled(self):
        for channel_id, row in channel_registry.EXTERNAL_CATALOG.items():
            self.assertEqual(channel_registry.classify(channel_id), channel_registry.EXTERNAL)
            self.assertTrue(channel_registry.is_publishable(channel_id))
            self.assertFalse(channel_registry.is_fan(channel_id))
            self.assertFalse(channel_registry.is_official(channel_id))
            self.assertEqual(channel_registry.label_of(channel_id), row["label"])

    def test_role_is_separate_from_kind(self):
        self.assertEqual(channel_registry.role_of("UCsVcseUYbYjldc-XgcsiEbg"), "global-media")
        self.assertEqual(channel_registry.role_of("UC4LADtN8xwppFydHUB1s5uA"), "magazine")
        self.assertIsNone(channel_registry.role_of("UCS_hnpJLQTvBkqALgapi_4g"))
        self.assertIsNone(channel_registry.role_of(None))

    def test_unknown_channel_stays_quarantined(self):
        self.assertEqual(channel_registry.classify("UC" + "x" * 22), channel_registry.QUARANTINE)


class CollectorRosterTest(unittest.TestCase):
    def test_upload_sweep_covers_the_catalog(self):
        self.assertEqual(len(api_collect.EXTERNAL_HANDLES), len(channel_registry.EXTERNAL_CATALOG))
        for handle in api_collect.EXTERNAL_HANDLES:
            self.assertTrue(handle.startswith("@"), handle)
            self.assertNotIn("//", handle)
        self.assertEqual(api_collect.UPLOAD_HANDLES, api_collect.OFFICIAL_HANDLES + api_collect.EXTERNAL_HANDLES)
        self.assertEqual(len(api_collect.UPLOAD_HANDLES), len(set(api_collect.UPLOAD_HANDLES)))

    def test_local_discovery_net_covers_the_catalog(self):
        handles = {handle for handle, _queries in collect_external.CHANNEL_SEARCHES}
        for entry in channel_registry.EXTERNAL_CATALOG.values():
            self.assertIn(entry["handle"], handles)


class TitleEvidenceTest(unittest.TestCase):
    """A line-up description is not evidence about a single clip."""

    def test_title_names_the_subject(self):
        self.assertTrue(identity.title_names_subject("IVE - Looks Can Kill | 2026 SBS Gayo Daejeon", "IVE"))
        self.assertTrue(identity.title_names_subject("장원영 화보 비하인드", "IVE"))
        self.assertTrue(identity.title_names_subject("WEGO 2026 SUMMER VISUAL with REI from IVE", "IVE"))
        self.assertFalse(identity.title_names_subject("SHINee - Replay | 2026 SBS Gayo Daejeon 30th", "IVE"))
        self.assertFalse(identity.title_names_subject("Thursday Island 26 SUMMER CAMPAIGN", "KiiiKiii"))
        self.assertFalse(identity.title_names_subject("", "IVE"))

    def test_chapters_count_as_clip_evidence(self):
        show = "0:00 intro 0:25 ZEROBASEONE 18:03 aespa 53:00 IVE (아이브) 1:14:20 SHINee"
        self.assertTrue(identity.chapter_names_subject(show, "IVE"))
        self.assertFalse(identity.chapter_names_subject("IVE is the best group, watch us", "IVE"))
        self.assertFalse(identity.chapter_names_subject("0:30 CORTIS\n15:05 아일릿(ILLIT)", "IVE"))
        self.assertTrue(identity.chapter_names_subject("15:05 KiiiKiii (키키)\n28:41 ILLIT", "KiiiKiii"))

    def test_subject_evidence_accepts_either(self):
        self.assertTrue(identity.subject_evidence("IVE - I AM", "", "IVE"))
        self.assertTrue(identity.subject_evidence("[MMA2026] DAY2 Part 2", "0:30 CORTIS\n1:12:11 IVE (아이브)", "IVE"))
        self.assertFalse(identity.subject_evidence("[MMA2026] DAY2 Part 2", "0:30 CORTIS\n15:05 ILLIT", "IVE"))

    def test_studios_and_platforms_need_the_title(self):
        self.assertTrue(channel_registry.title_evidence_required("UCweOkPb1wVVH0Q0Tlj4a5Pw"))  # 1theK
        self.assertTrue(channel_registry.title_evidence_required("UCpBlDSUyOpP1WqWVJxZpGLg"))  # Melon
        self.assertTrue(channel_registry.title_evidence_required("UCnvajgaZO1bjqLpQ6l77lcg"))  # Spotify Korea

    def test_catalog_names_the_music_platforms_and_studios(self):
        roles = {channel_registry.role_of(cid) for cid in channel_registry.EXTERNAL_CATALOG}
        self.assertIn("music-platform", roles)
        self.assertIn("studio", roles)

    def test_only_multi_artist_roles_need_the_title(self):
        self.assertTrue(channel_registry.title_evidence_required("UCAqlxq4Bs9PjI86M9lM18TA"))  # KOCOWA
        self.assertTrue(channel_registry.title_evidence_required("UChDyxL-ofcSqvBAStmAnNgQ"))  # PICKCON
        self.assertFalse(channel_registry.title_evidence_required("UCBzYJbusdla_D-aLpM1j0Gw"))  # Thursday Island
        self.assertFalse(channel_registry.title_evidence_required("UC4LADtN8xwppFydHUB1s5uA"))  # Cosmopolitan
        self.assertFalse(channel_registry.title_evidence_required("UCS_hnpJLQTvBkqALgapi_4g"))  # official

    def test_api_record_keeps_ours_and_drops_the_lineup(self):
        def item(video_id, title, channel_id, channel, description):
            return {
                "id": video_id,
                "snippet": {
                    "title": title,
                    "description": description,
                    "channelId": channel_id,
                    "channelTitle": channel,
                    "publishedAt": "2026-12-25T10:00:00Z",
                },
                "contentDetails": {"duration": "PT3M20S"},
                "status": {"privacyStatus": "public"},
            }

        share = "2026 SBS Gayo Daejeon 30th line-up #IVE #AnYuJin #kpop"
        ours = api_records.build_api_record(item("fqIseZPzmjX", "IVE - Looks Can Kill", "UCAqlxq4Bs9PjI86M9lM18TA", "KOCOWA TV", share))
        theirs = api_records.build_api_record(item("fqIseZPzmjY", "SHINee - Replay", "UCAqlxq4Bs9PjI86M9lM18TA", "KOCOWA TV", share))
        brand = api_records.build_api_record(
            item("fqIseZPzmjZ", "Thursday Island 26 SUMMER CAMPAIGN", "UCBzYJbusdla_D-aLpM1j0Gw", "Thursday Island",
                 "키키와 써스데이 아일랜드가 함께한 26 SUMMER 캠페인")
        )
        self.assertIsNotNone(ours)
        self.assertIsNone(theirs)
        self.assertIsNotNone(brand)

    def test_no_off_topic_row_is_published(self):
        journal = load_script("audit_external_rows")
        self.assertEqual(journal.find_off_topic([{"video_id": "x" * 11, "title": "SHINee - Replay",
                                                  "channel_id": "UCAqlxq4Bs9PjI86M9lM18TA",
                                                  "group": "IVE", "channel": "KOCOWA TV"}])[0]["role"],
                         "global-media")
        contents = json.loads((ROOT / "contents.json").read_text(encoding="utf-8"))
        self.assertEqual(journal.find_off_topic(contents), [])


class SurveyQueryTest(unittest.TestCase):
    def setUp(self):
        self.families = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))["families"]

    def test_families_cover_the_expansion_areas(self):
        for family in ("ad", "magazine", "music_platform", "global_media", "studio", "multilingual", "event"):
            self.assertIn(family, self.families)
            self.assertGreaterEqual(len(self.families[family]), 5, family)

    def test_queries_name_a_group(self):
        seen = set()
        for family, queries in self.families.items():
            for query in queries:
                self.assertNotIn(query.lower(), seen, f"duplicate query in {family}: {query}")
                seen.add(query.lower())
                self.assertRegex(
                    query,
                    r"(IVE|아이브|KiiiKiii|키키|アイヴ|キキ|장원영|안유진|가을|레이|리즈|이서|이솔|지유|수이|하음|키야)",
                    query,
                )


class VerifierTest(unittest.TestCase):
    def setUp(self):
        self.module = load_script("verify_external_channels")

    def test_page_identity_reads_the_channel_page(self):
        html = (
            '<meta property="og:title" content="Billboard">'
            '"externalId":"UCsVcseUYbYjldc-XgcsiEbg"'
            '"canonicalBaseUrl":"/@Billboard"'
            "BADGE_STYLE_TYPE_VERIFIED"
        )
        page = self.module.page_identity(html)
        self.assertEqual(page["channel_id"], "UCsVcseUYbYjldc-XgcsiEbg")
        self.assertEqual(page["title"], "Billboard")
        self.assertEqual(page["handle"], "/@Billboard")
        self.assertTrue(page["verified_badge"])

    def test_moved_handle_is_corrected_not_failed(self):
        row = {"label": "Billboard", "role": "global-media", "handle": "@old", "evidence": []}
        pages = {
            "@old": {"channel_id": "UCsomebodyelse", "handle": "/@other", "title": "Other"},
            "UCsVcseUYbYjldc-XgcsiEbg": {"channel_id": "UCsVcseUYbYjldc-XgcsiEbg", "handle": "/@Billboard", "title": "Billboard"},
        }
        self.module.probe = pages.__getitem__
        self.module.channel_hits = lambda *_a, **_k: [{"video_id": "gEmsmXgnVjA", "title": "IVE ..."}]
        result = self.module.verify_row("UCsVcseUYbYjldc-XgcsiEbg", row)
        self.assertEqual(result["problems"], [])
        self.assertEqual(result["handle"], "@Billboard")
        self.assertEqual(result["corrected_from"], "@old")

    def test_dead_id_and_unknown_role_fail(self):
        row = {"label": "Ghost", "role": "podcast", "handle": "@ghost", "evidence": []}
        self.module.probe = lambda _target: {"channel_id": "", "handle": "", "title": ""}
        self.module.channel_hits = lambda *_a, **_k: []
        result = self.module.verify_row("UC" + "g" * 22, row)
        self.assertIn("channel id does not resolve", result["problems"])
        self.assertTrue(any("unknown role" in problem for problem in result["problems"]))
        self.assertIn("no upload naming the group", result["problems"])


class BackfillGuardTest(unittest.TestCase):
    def setUp(self):
        self.module = load_script("backfill_external_channels")

    def test_unreviewed_channel_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            self.module.REPORT_PATH = Path(folder) / "report.json"
            report = self.module.run(["UC" + "q" * 22], per_channel=1, apply=False)
        self.assertIn("error", report["channels"]["UC" + "q" * 22])
        self.assertEqual(report["added"], 0)

    def test_known_ids_are_never_readded(self):
        contents = json.loads((ROOT / "contents.json").read_text(encoding="utf-8"))
        known = collect_external.known_ids(contents)
        self.assertIn(contents[0]["video_id"], known)


class DictionaryTest(unittest.TestCase):
    def test_press_and_multilingual_families_are_in_the_net(self):
        payload = json.loads((ROOT / "data" / "keyword-dictionary.json").read_text(encoding="utf-8"))
        kinds = {row["kind"] for row in payload["queries"]}
        self.assertIn("press", kinds)
        self.assertIn("multilingual", kinds)
        queries = {row["query"] for row in payload["queries"]}
        self.assertTrue(any("Billboard" in query for query in queries))
        self.assertTrue(any("レイ" in query or "リズ" in query for query in queries))
        self.assertLessEqual(len(payload["queries"]), keyword_dictionary.EXTENDED_CAP)
        for row in payload["queries"]:
            self.assertLessEqual(len(row["query"]), keyword_dictionary.MAX_QUERY)


if __name__ == "__main__":
    unittest.main()

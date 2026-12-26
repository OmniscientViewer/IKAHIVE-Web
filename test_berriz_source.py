"""Berriz LIVE is archived from the operator channel only, everywhere in IKAHIVE.

The show is the operator's own program, so another channel's version - full,
subbed, edited, split, clipped or short - is refused in every table and under
every category. A Berriz row whose source is not established is refused as well,
and every non-Berriz row from another channel is kept untouched.
"""

import json
import tempfile
import unittest
from pathlib import Path

import berriz_source
import unified

ROOT = Path(__file__).resolve().parent
OPERATOR_ID = "UCrc2h8rVQ8reval5l8bYzcw"
OPERATOR_NAME = "전지적시청자의시점"

# A re-upload files itself under its own channel and often under its own
# category, which is how it used to reach the Variety tab.
KIIIKIIID_REUPLOAD = {
    "video_id": "aaaaaaaaaaa",
    "title": "241224 메리크리스마스❤️ || 가을 Berriz Live",
    "channel": "KiiiKiiiD",
    "category": "Variety",
}


def load(name: str) -> list[dict]:
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


class OperatorChannelTest(unittest.TestCase):
    def test_operator_id_is_accepted(self):
        self.assertTrue(berriz_source.is_operator_channel(OPERATOR_ID, None))
        self.assertTrue(berriz_source.is_operator_channel(None, OPERATOR_NAME))
        self.assertTrue(berriz_source.is_operator_channel(None, "@omniscient_viewpoint"))

    def test_a_foreign_id_is_refused_even_when_the_name_matches(self):
        self.assertFalse(berriz_source.is_operator_channel("UCaHwGJXFb28TekZMf7iFg5Q", OPERATOR_NAME))

    def test_an_unknown_channel_is_refused(self):
        for channel in ("KiiiKiiiD", "키키디", "some fan channel", "", None):
            self.assertFalse(berriz_source.is_operator_channel(None, channel), channel)


class ForeignBerrizRowTest(unittest.TestCase):
    def test_every_operator_title_shape_is_recognised(self):
        for title in (
            "261224 메리크리스마스❤️ || 가을 Berriz Live",
            "261224 이브 || 수이 Berriz Live",
            "베리즈 라이브 다시보기",
            "BERRIZ LIVE full",
        ):
            self.assertTrue(berriz_source.is_berriz_title(title), title)

    def test_an_ordinary_upload_is_not_a_berriz_title(self):
        for title in ("IVE 아이브 'Looks Can Kill' MV", "241224 음악중심 무대", ""):
            self.assertFalse(berriz_source.is_berriz_title(title), title)

    def test_kiiikiiid_reupload_is_rejected_under_any_category(self):
        self.assertTrue(berriz_source.foreign_berriz_record(KIIIKIIID_REUPLOAD))
        self.assertTrue(berriz_source.foreign_berriz_record({**KIIIKIIID_REUPLOAD, "category": "IVE SPECIAL CLIP"}))
        self.assertTrue(berriz_source.foreign_berriz_record({**KIIIKIIID_REUPLOAD, "category": None}))
        self.assertTrue(berriz_source.foreign_berriz_record({**KIIIKIIID_REUPLOAD, "type": "contents"}))
        self.assertTrue(berriz_source.foreign_berriz_record({**KIIIKIIID_REUPLOAD, "type": "shorts"}))

    def test_an_unattributed_row_is_left_to_the_collector(self):
        # A Berriz row reaches videos.json only through the operator's own feed, so
        # a row missing its channel is not proof of a re-upload.
        self.assertFalse(berriz_source.foreign_berriz_record({"title": "261224 이브 || 수이 Berriz Live"}))

    def test_operator_rows_survive_with_or_without_an_id(self):
        row = {"video_id": "D4asTEZuNI8", "title": "261224 메리크리스마스❤️ || 가을 Berriz Live",
               "channel": OPERATOR_NAME}
        self.assertFalse(berriz_source.foreign_berriz_record(row))
        self.assertFalse(berriz_source.foreign_berriz_record({**row, "channel_id": OPERATOR_ID}))

    def test_a_foreign_row_cannot_hide_behind_the_operator_name(self):
        row = {**KIIIKIIID_REUPLOAD, "channel": OPERATOR_NAME, "channel_id": "UCaHwGJXFb28TekZMf7iFg5Q"}
        self.assertTrue(berriz_source.foreign_berriz_record(row))

    def test_normal_videos_and_shorts_are_untouched(self):
        for row in (
            {"video_id": "x", "title": "IVE 아이브 'ATTITUDE' MV", "channel": "starshipTV"},
            {"video_id": "y", "title": "가을 직캠 #Shorts", "channel": "MBCkpop"},
            {"video_id": "z", "title": "IVE 아이브 'REBEL HEART' MV", "channel": "starshipTV"},
        ):
            self.assertFalse(berriz_source.foreign_berriz_record(row), row)


class ArchiveSweepTest(unittest.TestCase):
    def test_the_archive_holds_no_foreign_berriz_rows(self):
        found = berriz_source.scan(ROOT)
        for rows in found.values():
            for row in rows:
                self.assertIn(row.get("video_id"), berriz_source.BLOCKED_COMMUNITY_LIVE_IDS)

    def test_every_stored_berriz_row_names_the_operator_channel(self):
        rows = load("videos.json")
        self.assertGreater(len(rows), 0)
        for row in rows:
            self.assertTrue(
                berriz_source.is_operator_channel(row.get("channel_id"), row.get("channel")),
                f"{row.get('video_id')} {row.get('channel')}",
            )

    def test_the_sweep_covers_every_content_table(self):
        self.assertEqual(set(berriz_source.DATASET_FILES),
                         {"contents.json", "videos.json", "youtube_lives.json"})

    def test_no_berriz_row_from_another_channel_survives_anywhere(self):
        for name in ("contents.json", "videos.json", "youtube_lives.json", "catalog.json"):
            for row in load(name):
                if berriz_source.blocked_bubble_live_record(row):
                    self.assertIn(row.get("video_id") or row.get("id"), berriz_source.BLOCKED_COMMUNITY_LIVE_IDS)
                    continue
                self.assertFalse(
                    berriz_source.blocked_berriz_record(row),
                    f"{name}: {row.get('video_id') or row.get('id')} "
                    f"{row.get('channel')} {row.get('title')}",
                )

    def test_the_kiiikiiid_subbed_cuts_are_gone(self):
        ids = {"B0_sIno_Iig", "qLgNYJrqLzA", "j9eAF6hLxCs", "X3uLh-vsATg", "_eOH35riFJ4",
               "ZFoF079GEQ8", "SlMYMrk-S-A", "_jLxfPRXmeA", "IK92bvhvl8I", "o_EBGeh2KxI",
               "6bgBLvrVoGU", "kDNrH_xqweg"}
        for name in ("contents.json", "catalog.json"):
            stored = {row.get("video_id") or row.get("id") for row in load(name)}
            self.assertEqual(ids & stored, set(), name)

    def test_another_channels_normal_content_is_kept(self):
        kept = [row for row in load("contents.json") if row.get("channel") == "KiiiKiiiD"]
        self.assertTrue(kept, "KiiiKiiiD's non-Berriz uploads stay in the archive")
        self.assertTrue(any(not berriz_source.blocked_berriz_record(row) for row in kept))
        for row in kept:
            if row.get("video_id") not in berriz_source.BLOCKED_COMMUNITY_LIVE_IDS:
                self.assertFalse(berriz_source.blocked_berriz_record(row))


class CatalogBuildTest(unittest.TestCase):
    """The catalog builder, on rows a collector could really have written."""

    def build(self, videos: list[dict], contents: list[dict]) -> list[dict]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name, rows in (("videos.json", videos), ("contents.json", contents),
                               ("youtube_lives.json", []), ("notices.json", [])):
                (root / name).write_text(json.dumps(rows), encoding="utf-8")
            (root / "identity-excluded.json").write_text(json.dumps({"items": []}), encoding="utf-8")
            originals = {name: getattr(unified, name) for name in
                         ("CONTENTS_PATH", "VIDEOS_PATH", "YOUTUBE_LIVES_PATH", "NOTICES_PATH", "EXCLUDED_PATH")}
            unified.CONTENTS_PATH = root / "contents.json"
            unified.VIDEOS_PATH = root / "videos.json"
            unified.YOUTUBE_LIVES_PATH = root / "youtube_lives.json"
            unified.NOTICES_PATH = root / "notices.json"
            unified.EXCLUDED_PATH = root / "identity-excluded.json"
            try:
                return unified.build_catalog()
            finally:
                for name, path in originals.items():
                    setattr(unified, name, path)

    def test_a_reupload_is_dropped_and_the_operator_episode_stays(self):
        operator_row = {"video_id": "D4asTEZuNI8", "title": "261224 메리크리스마스❤️ || 가을 Berriz Live",
                        "channel": OPERATOR_NAME, "date": "2026-12-24"}
        items = self.build([operator_row, KIIIKIIID_REUPLOAD], [])
        self.assertEqual([item["id"] for item in items], ["D4asTEZuNI8"])
        self.assertEqual(items[0]["type"], "berriz_live")

    def test_the_same_reupload_is_refused_under_every_category(self):
        """The category is never the question; the channel is."""
        for category, video_id in (("KiiiKiiiD", "yyyyyyyyyyy"), ("Variety", "vvvvvvvvvvv"),
                                   ("Shorts", "sssssssssss"), (None, "nnnnnnnnnnn")):
            clip = {**KIIIKIIID_REUPLOAD, "video_id": video_id, "date": "2026-12-24",
                    "category": category}
            self.assertEqual(self.build([], [clip]), [], category)
            self.assertEqual(self.build([clip], []), [], category)

    def test_a_berriz_row_without_a_source_is_not_archived(self):
        unverified = {"video_id": "uuuuuuuuuuu", "title": "240101 무제 || 가을 Berriz Live",
                      "date": "2026-01-01"}
        self.assertEqual(self.build([], [unverified]), [])
        self.assertEqual(self.build([unverified], []), [])

    def test_a_short_from_another_channel_is_refused(self):
        short = {"video_id": "kkkkkkkkkkk", "title": "Berriz LIVE 가을 직캠 #shorts",
                 "channel": "KiiiKiiiD", "category": "KiiiKiiiD", "date": "2026-12-24",
                 "shorts": True}
        self.assertEqual(self.build([], [short]), [])

    def test_a_variety_labelled_reupload_never_becomes_an_episode(self):
        bypass = {**KIIIKIIID_REUPLOAD, "category": "Variety", "video_id": "bbbbbbbbbbb"}
        items = self.build([bypass], [])
        self.assertEqual(items, [])

    def test_ordinary_contents_are_untouched(self):
        ordinary = [{"video_id": "ccccccccccc", "title": "IVE 아이브 'ATTITUDE' MV", "channel": "starshipTV",
                     "category": "MV", "date": "2026-12-01"},
                    {"video_id": "ddddddddddd", "title": "가을 직캠", "channel": "MBCkpop",
                     "category": "IVE STAGE", "date": "2026-12-02"}]
        items = self.build([], ordinary)
        self.assertEqual({item["id"] for item in items}, {"ccccccccccc", "ddddddddddd"})


class PruneTest(unittest.TestCase):
    def test_prune_removes_only_the_foreign_row(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            operator_row = {"video_id": "D4asTEZuNI8", "title": "261224 이브 || 수이 Berriz Live",
                            "channel": OPERATOR_NAME}
            (root / "videos.json").write_text(json.dumps([operator_row, KIIIKIIID_REUPLOAD]), encoding="utf-8")
            removed = berriz_source.prune(root)
            self.assertEqual(removed, {"videos.json": 1})
            kept = json.loads((root / "videos.json").read_text(encoding="utf-8"))
            self.assertEqual([row["video_id"] for row in kept], ["D4asTEZuNI8"])

    def test_prune_also_clears_the_contents_table(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            clip = {**KIIIKIIID_REUPLOAD, "video_id": "yyyyyyyyyyy", "category": "KiiiKiiiD"}
            ordinary = {"video_id": "ccccccccccc", "title": "IVE 아이브 'ATTITUDE' MV",
                        "channel": "starshipTV", "category": "MV"}
            (root / "contents.json").write_text(json.dumps([clip, ordinary]), encoding="utf-8")
            (root / "videos.json").write_text(json.dumps([]), encoding="utf-8")
            self.assertEqual(berriz_source.prune(root), {"contents.json": 1})
            kept = json.loads((root / "contents.json").read_text(encoding="utf-8"))
            self.assertEqual([row["video_id"] for row in kept], ["ccccccccccc"])


class BubbleLiveGateTest(unittest.TestCase):
    def test_external_bubble_live_cannot_bypass_variety_or_renaming(self):
        for title in ("[SUB] 260724 KiiiKiii Bubble LIVE, HAUM", "키키 버블 라이브", "Bubble-Live"):
            self.assertTrue(berriz_source.blocked_berriz_record({"title": title, "channel": "KiiiKiiiD", "category": "Variety"}))
            self.assertTrue(berriz_source.blocked_berriz_record({"title": title}))
        self.assertFalse(berriz_source.blocked_berriz_record({"title": "Bubble song dance challenge", "channel": "KiiiKiiiD"}))
        self.assertFalse(berriz_source.blocked_berriz_record({"title": "Bubble LIVE", "channel_id": OPERATOR_ID}))
        for video_id in ("oDgSSqnkiFY", "Y1Nbpj_eWV8"):
            self.assertTrue(berriz_source.blocked_berriz_record({"video_id": video_id, "title": "renamed"}))


if __name__ == "__main__":
    unittest.main()

"""The five representative categories, and the cases the audit had to get right."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from classify_contents import (
    BUCKETS,
    HIDDEN_BUCKETS,
    REVIEW,
    apply_bucket,
    classify_bucket,
    resolved_bucket,
)

ROOT = Path(__file__).resolve().parent


def bucket(title: str, channel: str = "", category: str = "", description: str = "") -> str:
    return classify_bucket(title, description, category, "IVE", channel)


class CategoryListTest(unittest.TestCase):
    def test_public_order_is_the_one_every_platform_shows(self):
        self.assertEqual(list(BUCKETS), ["Stage", "Original Contents", "Variety", "MV", "Cover"])

    def test_retired_categories_are_not_public(self):
        for retired in ("Concert", "Official", "Music Show", "Performance", "All"):
            self.assertNotIn(retired, BUCKETS)
        self.assertEqual(HIDDEN_BUCKETS, (REVIEW,))


class RepresentativeCaseTest(unittest.TestCase):
    """The audit table from the release instructions."""

    def test_music_show_interview_is_a_stage(self):
        self.assertEqual(
            bucket("(ENG)[MusicBank Interview Cam] 아이브 (IVE Interview) l @MusicBank", "KBS Kpop"), "Stage"
        )

    def test_radio_live_performance_is_a_stage(self):
        self.assertEqual(
            bucket(
                "[ALLIVE] IVE(아이브) - ELEVEN | #MBCRADIO #아이브 #IVE #라이브",
                "Mhz 므흐즈: MBC RADIO",
            ),
            "Stage",
        )
        self.assertEqual(bucket("가광 초대석 with 키키 full ver. [이은지의 가요광장]", "KBS CoolFM"), "Variety")

    def test_comeback_interview_is_a_stage(self):
        self.assertEqual(bucket("'컴백 인터뷰' KiiiKiii (키키) #엠카운트다운 EP.914 | Mnet 260129 방송", "Mnet K-POP"), "Stage")

    def test_encore_and_number_one_are_stages(self):
        self.assertEqual(
            bucket("[앵콜캠4K] 아이브 'BANG BANG' 인기가요 1위 앵콜 직캠 (IVE Encore Fancam)", "SBSKPOP X INKIGAYO"),
            "Stage",
        )
        self.assertEqual(bucket("(Interview) Winner's Ceremony - IVE🏆 [Music Bank]", "KBS Kpop"), "Stage")

    def test_stage_compilation_is_a_stage(self):
        self.assertEqual(
            bucket("[K-ALL Playlist] IVE (아이브) KBS 출연 모든 무대 모음 👍 All Stages", "KBS Kpop"), "Stage"
        )

    def test_concert_and_festival_join_stage(self):
        self.assertEqual(bucket("IVE THE 1ST WORLD TOUR ＜SHOW WHAT I HAVE – ENCORE＞", "IVE"), "Stage")
        self.assertEqual(bucket("KiiiKiii - 404 (New Era) @2026 SBS GayoDaejeon", "SBSKPOP X INKIGAYO"), "Stage")

    def test_variety_programme_stays_variety(self):
        self.assertEqual(bucket("[EN/JP] 한국 1티어 락페에서 첫 알바하기 | 워크돌 | 아이브 이서", "워크맨-Workman"), "Variety")
        self.assertEqual(bucket("아는형님 하이라이트 아이브 무대 모음", "아는형님 Knowingbros"), "Variety")
        self.assertEqual(bucket("(40분) 예능에 적응한 아이브(IVE) 어떻게 버틸 건데?｜아는형님", "JTBC Voyage"), "Variety")

    def test_own_series_is_original_contents(self):
        self.assertEqual(bucket("ღ꒰승리의 여신 아이브꒱ღ｜[IVE ON] 'Renegade' Recording BEHIND", "IVE"), "Original Contents")
        self.assertEqual(bucket("IVE ON EP.10", "IVE"), "Original Contents")

    def test_music_show_behind_is_original_contents(self):
        self.assertEqual(bucket("뮤직뱅크 원영 은행장♡ 취임식 비하인드", "STARSHIP"), "Original Contents")

    def test_music_video_stays_a_music_video(self):
        self.assertEqual(bucket("IVE 아이브 'Accendio' MV", "STARSHIP"), "MV")
        self.assertEqual(bucket("IZ*ONE ‘Panorama’ MV Performance Ver.", "official IZ*ONE"), "MV")

    def test_independent_cover_is_a_cover(self):
        self.assertEqual(bucket("금요일에 만나요 Covered by IVE LIZ", "IVE"), "Cover")
        self.assertEqual(bucket("'Snowman' Cover by KiiiKiii KYA", "KiiiKiii"), "Cover")

    def test_cover_on_a_broadcast_stage_is_a_stage(self):
        self.assertEqual(bucket("[리무진 서비스 클립] Boat | 아이브 레이", "KBS Kpop"), "Stage")

    def test_dance_practice_is_self_produced(self):
        self.assertEqual(bucket("KiiiKiii 키키 'I DO ME' Dance Practice", "KiiiKiii"), "Original Contents")

    def test_teaser_by_the_artist_is_self_produced(self):
        self.assertEqual(bucket("IVE 아이브 '해야 (HEYA)' TEASER", "IVE"), "Original Contents")

    def test_unknown_audio_release_is_held_for_review(self):
        self.assertEqual(bucket("[21세기 대군부인] OST PART 2 : 키키(KiiiKiii) ＜Go On＞", "MBCdrama"), REVIEW)


class StoredDataTest(unittest.TestCase):
    def test_every_stored_category_is_known(self):
        rows = json.loads((ROOT / "contents.json").read_text(encoding="utf-8"))
        known = set(BUCKETS) | set(HIDDEN_BUCKETS)
        unknown = {row.get("bucket") for row in rows} - known
        self.assertEqual(unknown, set())
        catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
        unknown_catalog = {
            item.get("bucket") for item in catalog if item.get("type") in {"contents", "shorts"}
        } - known
        self.assertEqual(unknown_catalog, set())

    def test_stored_rows_are_one_category_each(self):
        rows = json.loads((ROOT / "contents.json").read_text(encoding="utf-8"))
        for row in rows:
            self.assertIsInstance(row.get("bucket"), str)
            self.assertNotIn(",", row["bucket"])
            self.assertNotIn("/", row["bucket"])

    def test_a_row_without_a_decision_is_not_pushed_into_a_category(self):
        record = {"video_id": "x", "title": "something nobody has described yet", "channel": ""}
        self.assertEqual(resolved_bucket(record), REVIEW)
        self.assertEqual(apply_bucket(record), REVIEW)


if __name__ == "__main__":
    unittest.main()

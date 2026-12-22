import unittest

from video_dates import normalize_video_date


class VideoDateTests(unittest.TestCase):
    def test_supported_title_formats(self):
        samples = (
            ("260726 생일 라이브", "2026-07-26"),
            ("26.07.26 라이브", "2026-07-26"),
            ("2026.07.26 라이브", "2026-07-26"),
            ("2026-07-26 영상", "2026-07-26"),
        )
        for title, expected in samples:
            with self.subTest(title=title):
                self.assertEqual(normalize_video_date(title), expected)

    def test_title_date_precedes_published_date(self):
        self.assertEqual(
            normalize_video_date("260726 라이브", "2025-02-03T13:00:00Z"),
            "2026-07-26",
        )

    def test_invalid_or_missing_title_date_falls_back_safely(self):
        self.assertEqual(
            normalize_video_date("260230 잘못된 날짜", "2025-02-03T13:00:00Z"),
            "2025-02-03",
        )
        self.assertEqual(normalize_video_date("날짜 없는 영상"), "날짜 미상")

    def test_compact_published_date_and_timestamp(self):
        self.assertEqual(normalize_video_date("", "20250203"), "2025-02-03")
        self.assertEqual(normalize_video_date("", 1738540800), "2025-02-03")


if __name__ == "__main__":
    unittest.main()

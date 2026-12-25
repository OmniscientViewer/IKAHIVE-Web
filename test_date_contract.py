import unittest

import api_records
import collect_external
import date_contract


class DateContractTest(unittest.TestCase):
    def test_seoul_day_for_utc_evening(self):
        # 00:30 KST on the 25th is still the 24th in UTC.
        self.assertEqual(date_contract.kst_date("2026-12-24T15:30:00Z"), "2026-12-25")

    def test_offset_stamp_keeps_its_own_instant(self):
        self.assertEqual(date_contract.kst_date("2026-12-24T16:00:00-08:00"), "2026-12-25")

    def test_bare_and_compact_dates(self):
        self.assertEqual(date_contract.kst_date("2026-12-25"), "2026-12-25")
        self.assertEqual(date_contract.kst_date("20261224"), "2026-12-24")

    def test_invalid_values_are_none(self):
        self.assertIsNone(date_contract.kst_date(""))
        self.assertIsNone(date_contract.kst_date("not-a-date"))
        self.assertIsNone(date_contract.kst_date(None))

    def test_instant_keeps_the_real_upload_time(self):
        self.assertEqual(date_contract.iso_instant("2026-12-24T15:30:00Z"), "2026-12-24T15:30:00Z")
        self.assertEqual(date_contract.iso_instant("2026-12-25T00:30:00+09:00"), "2026-12-24T15:30:00Z")
        self.assertEqual(date_contract.iso_instant("2026-12-25"), "2026-12-25")

    def test_collectors_share_the_same_rule(self):
        for stamp in ("2026-12-24T15:30:00Z", "2026-12-25T01:00:00+09:00", "20261224", "2026-12-25"):
            self.assertEqual(collect_external.iso_date(stamp), date_contract.kst_date(stamp))
            self.assertEqual(api_records.published_date(stamp), date_contract.kst_date(stamp))

    def test_api_record_carries_kst_day_and_exact_instant(self):
        item = {
            "id": "aaaaaaaaaaa",
            "snippet": {"title": "IVE 아이브 'REBEL HEART'", "channelTitle": "IVE",
                        "channelId": "UC-Fnix71vRP64WXeo0ikd0Q",
                        "description": "#IVE", "publishedAt": "2026-12-24T15:30:00Z"},
            "contentDetails": {"duration": "PT3M12S"},
            "status": {"privacyStatus": "public"},
        }
        record = api_records.build_api_record(item)
        self.assertIsNotNone(record)
        self.assertEqual(record["date"], "2026-12-25")
        self.assertEqual(record["published_at"], "2026-12-24T15:30:00Z")
        self.assertEqual(record["description_hashtags"], ["#IVE"])


if __name__ == "__main__":
    unittest.main()

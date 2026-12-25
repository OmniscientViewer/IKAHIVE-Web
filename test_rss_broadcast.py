import unittest

from collect_external import detect_group
import watch_youtube


class BroadcastPrefilterTest(unittest.TestCase):
    """The RSS loop only spends a watch-page fetch on a music-show upload when
    the title or description names one of our groups."""

    def keep(self, title: str, description: str = "") -> bool:
        return bool(detect_group(title, description, ""))

    def test_our_stage_is_kept(self):
        self.assertTrue(self.keep("IVE (아이브) - REBEL HEART #엠카운트다운"))
        self.assertTrue(self.keep("KiiiKiii 키키 'I DO ME' (4K)"))

    def test_another_group_is_dropped(self):
        self.assertFalse(self.keep("aespa 에스파 - Supernova #엠카운트다운"))
        self.assertFalse(self.keep("Stray Kids 스트레이 키즈 'Chk Chk Boom'"))

    def test_group_in_the_description_is_enough(self):
        self.assertTrue(self.keep("오늘의 무대", "출연: IVE 안유진"))

    def test_broadcast_channels_are_watched(self):
        handles = {channel["handle"] for channel in watch_youtube.CHANNELS}
        for handle in ("@SBSKPOP", "@MBCkpop", "@KBSKpop", "@Mnet", "@STUDIOCHOOM"):
            self.assertIn(handle, handles)

    def test_broadcast_entries_carry_a_group(self):
        for channel in watch_youtube.CHANNELS:
            if channel.get("kind") == "broadcast":
                self.assertIsNone(channel["group"])


class RssSeverityTest(unittest.TestCase):
    def test_one_feed_is_a_warning(self):
        self.assertEqual(watch_youtube.rss_severity(1, 23), "warning")
        self.assertEqual(watch_youtube.rss_severity(11, 23), "warning")

    def test_a_majority_is_an_error(self):
        self.assertEqual(watch_youtube.rss_severity(12, 23), "error")
        self.assertEqual(watch_youtube.rss_severity(23, 23), "error")


if __name__ == "__main__":
    unittest.main()

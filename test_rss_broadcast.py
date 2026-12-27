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


class RssStatusTest(unittest.TestCase):
    """Partial and down are different states: one keeps the collection going,
    the other means the feed list told us nothing at all."""

    def test_a_clean_tick_is_ok(self):
        self.assertEqual(watch_youtube.rss_status(23, 0, 0), "ok")

    def test_a_minority_of_failures_is_partial(self):
        self.assertEqual(watch_youtube.rss_status(4, 19, 0), "partial")
        self.assertEqual(watch_youtube.rss_status(22, 1, 0), "partial")

    def test_deferred_channels_count_as_unmeasured(self):
        self.assertEqual(watch_youtube.rss_status(20, 0, 3), "partial")

    def test_nothing_measured_is_down(self):
        self.assertEqual(watch_youtube.rss_status(0, 3, 20), "down")
        self.assertEqual(watch_youtube.rss_status(0, 23, 0), "down")


class FeedBreakerTest(unittest.TestCase):
    """A throttled runner must not walk all 23 feeds three times each."""

    def channel(self, index: int) -> dict:
        return {"handle": f"@c{index}", "channel_id": f"UC{index}"}

    def test_breaker_defers_the_rest_of_the_list(self):
        calls: list[str] = []

        def broken(channel):
            calls.append(channel["handle"])
            raise OSError("HTTP Error 503: Service Unavailable")

        feeds, failed, deferred = watch_youtube.collect_feeds(
            [self.channel(i) for i in range(10)], fetch=broken, workers=2, breaker=4
        )
        self.assertEqual(feeds, [])
        self.assertEqual(len(failed), 4)
        self.assertEqual(len(deferred), 6)
        self.assertLess(len(calls), 10 * 3)

    def test_one_broken_feed_does_not_trip_the_breaker(self):
        def mixed(channel):
            if channel["handle"] == "@c1":
                raise OSError("HTTP Error 503")
            return channel, [{"video_id": channel["handle"]}]

        feeds, failed, deferred = watch_youtube.collect_feeds(
            [self.channel(i) for i in range(4)], fetch=mixed, workers=1, breaker=2
        )
        self.assertEqual(len(feeds), 3)
        self.assertEqual([item["handle"] for item in failed], ["@c1"])
        self.assertEqual(deferred, [])

    def test_the_failures_file_lists_the_unmeasured_channels(self, tmp=None):
        import tempfile
        from pathlib import Path

        feeds = [(self.channel(0), [{"video_id": "a"}])]
        failed = [{"handle": "@c1", "channel_id": "UC1", "error": "503"}]
        deferred = [{"handle": "@c2", "channel_id": "UC2"}]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "rss-failures.json"
            payload = watch_youtube.write_rss_failures(path, feeds, failed, deferred)
            written = __import__("json").loads(path.read_text(encoding="utf-8"))
        self.assertEqual(written["ok"], 1)
        self.assertEqual(written["failed"], 1)
        self.assertEqual(written["deferred"], 1)
        self.assertEqual(written["status"], "partial")
        self.assertEqual([item["handle"] for item in written["channels"]], ["@c1", "@c2"])
        self.assertEqual(payload["total"], 3)


if __name__ == "__main__":
    unittest.main()

class PublishedInstantTest(unittest.TestCase):
    """The calendar day groups the site; the instant is what measures arrival."""

    def build(self, publish_date, kind="broadcast"):
        entry = {
            "video_id": "Eb7LfphXmgc",
            "title": "IVE(아이브) - Looks Can Kill",
            "channel": {"kind": kind, "handle": "@SBSKPOP_INKIGAYO", "group": None, "channel_id": "UCS_hnpJLQTvBkqALgapi_4g"},
            "description": "IVE 아이브",
            "published": publish_date,
            "thumbnail_url": "https://i.ytimg.com/vi/Eb7LfphXmgc/hqdefault.jpg",
        }
        player = {
            "details": {"channelId": "UCS_hnpJLQTvBkqALgapi_4g", "title": "IVE(아이브) - Looks Can Kill", "shortDescription": "IVE 아이브",
                        "author": "SBSKPOP X INKIGAYO"},
            "micro": {"publishDate": publish_date},
        }
        return watch_youtube.build_record(entry, player)

    def test_record_keeps_the_instant_next_to_the_kst_day(self):
        built = self.build("2026-12-24T17:13:36Z")
        self.assertIsNotNone(built)
        destination, record = built
        self.assertEqual(destination, "contents")
        self.assertEqual(record["date"], "2026-12-25")
        self.assertEqual(record["published_at"], "2026-12-24T17:13:36Z")

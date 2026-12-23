import json
import unittest
from sync_charts import group_for, parse_ranker, parse_youtube_music, parse_bugs, verified_chart_entry


class ChartIdentity(unittest.TestCase):
    def test_exact_artist_and_alias(self):
        for name in ("LIVE", "OLIVE", "CHANGMO", "방탄소년단", "봄날 키키", "BTS"):
            self.assertIsNone(group_for(name))
        for name in ("IVE", "IVE 아이브", "IVE (아이브)", "IVE, David Guetta"):
            self.assertEqual(group_for(name), "IVE")
        self.assertEqual(group_for("KiiiKiii (키키)"), "KiiiKiii")

    def test_structured_rows_new_songs_and_mislabelled_canonical(self):
        rows = [
            dict(rank=74, title="봄날", artist="방탄소년단", canonicalArtist="BTS"),
            dict(rank=75, title="Another song", artistDisplay="CHANGMO", canonicalArtist="IVE"),
            dict(rank=76, title="New song", artistDisplay="IVE (아이브)"),
            dict(rank=77, title="Album", artist="IVE", isAlbum=True),
        ]
        html = '<script id="__NEXT_DATA__" type="application/json">' + json.dumps({"props":{"pageProps":{"entries":rows}}}) + "</script>"
        entries = parse_ranker(html)
        self.assertEqual([x["title"] for x in entries], ["New song"])
        self.assertTrue(verified_chart_entry(entries[0]))

    def test_youtube_same_row_only(self):
        def row(n,title,artist):
            return f'<li class="rk-row"><span class="rk-n">{n}</span><span class="rk-d same"><span class="sr">변동 없음</span></span><a class="rk-song"><span class="rk-tx"><b>{title}</b><span>{artist}</span></span></a></li>'
        html = row(84,"BAND (with Sung Siyoung) (LIVE)","CHANGMO")+row(85,"Looks Can Kill","IVE 아이브")
        self.assertEqual([(x["title"],x["rank"]) for x in parse_youtube_music(html)],[("Looks Can Kill",85)])

    def test_ranker_same_row_only(self):
        def row(n,title,artist):
            return f'<li class="charts_row__a"><span class="charts_rk__b">{n}</span><span class="charts_mv__c">▼4</span><p class="charts_t__d"><a>{title}</a></p><p class="charts_ar__e"><a>{artist}</a></p></li>'
        html = row(74,"봄날","방탄소년단")+row(75,"404 (New Era)","KiiiKiii")
        self.assertEqual([x["title"] for x in parse_ranker(html)],["404 (New Era)"])

    def test_bugs_same_row_only(self):
        def row(n,title,artist):
            return f'<tr><div class="ranking"><strong>{n}</strong><p class="change up"><em>1</em></p></div><p class="title"><a>{title}</a></p><p class="artist"><a artist_disp_nm="{artist}">{artist}</a></p></tr>'
        html = row(1,"봄날","BTS")+row(2,"I AM","IVE")
        self.assertEqual([x["title"] for x in parse_bugs(html)],["I AM"])

    def test_legacy_pollution_filtered(self):
        for group,title in [("KiiiKiii","봄날"),("IVE","BAND (with Sung Siyoung) (LIVE)")]:
            self.assertFalse(verified_chart_entry({"group":group,"title":title}))
        self.assertTrue(verified_chart_entry({"group":"IVE","title":"Looks Can Kill"}))
        self.assertTrue(verified_chart_entry({"group":"KiiiKiii","title":"404 (New Era)"}))


if __name__ == "__main__":
    unittest.main()

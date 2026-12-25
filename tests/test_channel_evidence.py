import unittest

import identity


class ChannelEvidenceTests(unittest.TestCase):
    """The agency and a generic channel name identify nobody."""

    def test_agency_channel_is_not_evidence(self):
        self.assertEqual(identity.channel_identity("STARSHIP"), (None, None))
        self.assertEqual(identity.channel_identity("starship entertainment"), (None, None))
        for title in (
            "KIHYUN 기현 'Youth' MV",
            "[Special Clip] 몬스타엑스 (MONSTAX) - 히어로 (HERO) Rooftop Ver.",
            "[몬채널][S] 몬스타엑스 (MONSTA X) - 하얀소녀 (White Love) Special Clip",
        ):
            verdict = identity.verify(title, channel="STARSHIP")
            self.assertFalse(verdict.ok, title)
            self.assertEqual(verdict.status, identity.REJECTED, title)

    def test_generic_keyword_channel_is_not_the_group(self):
        self.assertEqual(identity.channel_identity("키키"), (None, None))
        verdict = identity.verify("[엔하이픈] 니키의 덤머…사실 넘 보고싶었어요", channel="키키")
        self.assertEqual(verdict.status, identity.REJECTED)
        self.assertIsNone(verdict.group)

    def test_artist_channels_still_verify(self):
        self.assertEqual(identity.channel_identity("KiiiKiii"), ("KiiiKiii", None))
        self.assertEqual(identity.channel_identity("IVE"), ("IVE", None))
        self.assertTrue(identity.verify("260727 베리즈 라이브", channel="IVE").ok)
        self.assertTrue(identity.verify("이광수가 버블에서 추천한 책", channel="가을의 온도").ok)

    def test_agency_upload_of_our_artist_still_verifies(self):
        self.assertTrue(identity.verify("KiiiKiii - 404 (New Era) COMEBACK SHOWCASE", channel="STARSHIP").ok)
        self.assertTrue(identity.verify("IVE - After LIKE MV", channel="STARSHIP").ok)


if __name__ == "__main__":
    unittest.main()

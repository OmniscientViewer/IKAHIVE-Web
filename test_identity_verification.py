"""The identification rule, against the mistakes it exists to stop."""

import json
import tempfile
import unittest
from pathlib import Path

import audit_identity
import identity
from member_detect import extract_members, member_mentions

ROOT = Path(__file__).resolve().parent

# The 2026-12-25 SBS batch: 이서진 and 리사, no IVE or KiiiKiii anywhere in the
# title, description, hashtags, or channel.
SBS_LEE_SEOJIN = (
    "리사, 한 번에 지압 스팟 찾아 근육 풀어주는 이서진 마사지에 만족★",
    "예　능 | 무엇이든 해줄지니 - 비서진 최종회\n본방송 | 12월 25일 금요일 밤 11시 10분\n\n"
    "#비서진 #리사 #이서진\n\nCopyright ⓒ SBS. All rights reserved.",
    "SBS Entertainment",
)
SBS_KIM_GWANGKYU = (
    "“잉글리쉬...잘해여?” 김광규, 본인 알아봐 준 리사 어머니와 초밀착 팬미팅!",
    "예　능 | 무엇이든 해줄지니 - 비서진 최종회\n\n#비서진 #김광규 #이서진",
    "SBS Entertainment",
)
JINNYS_KITCHEN = (
    "[sub]🧳 EP.2ㅣ막내에겐 인간미, 사장에겐 빙구미를 선사한 악랄한(?) 인물퀴즈ㅣ🧳출장십오야2 X 서진이네",
    "#이서진 #정유미 #박서준 #최우식 #김태형  #서진이네 #출장십오야2",
    "채널십오야",
)


class MemberBoundaryTest(unittest.TestCase):
    def test_another_person_named_lee_seojin_is_not_leeseo(self):
        for text in (
            "이서진 마사지에 만족★",
            "이서진×김광규",
            "#이서진 #김광규",
        ):
            self.assertEqual(extract_members(text), [], text)
        # A separate appearance of the member next to the other person's name is
        # still a mention; only the 이서진 reading is dropped.
        self.assertEqual(extract_members("이서진과 이서가 함께"), ["이서"])

    def test_a_hyphenated_english_name_is_not_a_member(self):
        # Lee Seo-jin (배우 이서진) is not LEESEO: the hyphen continues a name.
        for text in ("Lee Seo-jin Han Ji-min", "Lee Seo-jin", "LEE SEO-JIN"):
            self.assertEqual(extract_members(text), [], text)
        self.assertEqual(extract_members("LEE SEO x 이서"), ["이서"])

    def test_everyday_words_are_not_members(self):
        for text in ("가을비 오는 날", "레이저 포인터", "플레이리스트", "리즈시절", "이서연의 노래"):
            self.assertEqual(extract_members(text), [], text)

    def test_real_mentions_keep_their_particles(self):
        self.assertEqual(extract_members("이서가 무대에 올랐다"), ["이서"])
        self.assertEqual(extract_members("이서의 무대"), ["이서"])
        self.assertEqual(extract_members("키야대군이 부르는 노래"), ["키야"])
        self.assertEqual(extract_members("장원영이면 생기는 일"), ["장원영"])
        self.assertEqual(extract_members("유진이는 강철 받쓰"), ["안유진"])

    def test_decomposed_hangul_is_matched(self):
        import unicodedata

        decomposed = unicodedata.normalize("NFD", "장원영 PICK")
        self.assertEqual(extract_members(decomposed), ["장원영"])

    def test_mentions_carry_the_surface(self):
        forms = {mention.surface for mention in member_mentions("LEESEO x 이서")}
        self.assertIn("LEESEO", forms)
        self.assertIn("이서", forms)


HOMONYMS = {
    "안유진": ("프로미스나인 유진 무대", "유진스 컴퍼니", "유진상사"),
    "가을": ("가을비 오는 날", "가을밤 감성", "가을옷"),
    "레이": ("레이저 포인터", "플레이리스트", "디스플레이", "레이싱 게임"),
    "장원영": ("원영스튜디오",),
    "리즈": ("리즈시절 사진", "리즈번", "리즈너블"),
    "이서": ("이서진", "이서현 배우", "이서연 노래", "이서윤"),
    "지유": ("김지유 X 임우일", "지유석", "지유하다"),
    "이솔": ("이솔로몬", "이솔희", "솔로 데뷔"),
    "수이": ("수입 통관", "수이사이드 스쿼드"),
    "키야": ("키야호", "야키야", "야키야키"),
    "하음": ("하음소리", "하음마을"),
}

REAL_MENTIONS = {
    "안유진": "유진이는 강철 받쓰",
    "가을": "가을이 웃었다",
    "레이": "레이가 웃었다",
    "장원영": "장원영이면 생기는 일",
    "리즈": "리즈가 웃었다",
    "이서": "이서가 무대에 올랐다",
    "지유": "지유야 웃어",
    "이솔": "이솔이 웃었다",
    "수이": "수이가 웃었다",
    "키야": "키야대군이 부른다",
    "하음": "하음이가 웃었다",
}


class EveryMemberBoundaryTest(unittest.TestCase):
    """The 이서진 mistake, checked against every name in both rosters."""

    def test_no_member_is_read_out_of_a_longer_word(self):
        for member, texts in HOMONYMS.items():
            for text in texts:
                self.assertEqual(extract_members(text), [], f"{member} matched {text!r}")

    def test_every_member_is_still_found_with_a_particle(self):
        for member, text in REAL_MENTIONS.items():
            self.assertEqual(extract_members(text), [member], text)

    def test_a_shared_given_name_needs_a_name_keeping_suffix(self):
        self.assertEqual(extract_members("프로미스나인 유진 무대"), [])
        self.assertEqual(extract_members("원영 PICK"), [])
        self.assertEqual(extract_members("유진이는 강철 받쓰"), ["안유진"])
        self.assertEqual(extract_members("장원영이면 생기는 일"), ["장원영"])

    def test_an_other_artist_row_is_rejected_for_every_member(self):
        for member, texts in HOMONYMS.items():
            for text in texts:
                verdict = identity.verify(text, "#" + text.replace(" ", ""), "MBCkpop")
                self.assertEqual(verdict.status, identity.REJECTED, f"{member}: {text}")


class VerdictTest(unittest.TestCase):
    def test_reported_sbs_batch_is_rejected(self):
        for title, description, channel in (SBS_LEE_SEOJIN, SBS_KIM_GWANGKYU, JINNYS_KITCHEN):
            verdict = identity.verify(title, description, channel)
            self.assertEqual(verdict.status, identity.REJECTED, title)

    def test_same_programme_with_ive_member_is_kept(self):
        verdict = identity.verify(
            "이서진×김광규, ‘my 스타’ 안유진 최애 과실탄산주 마시며 감탄★ | SBS 260109 방송",
            "예　능 | 내겐 너무 까칠한 매니저 - 비서진 14회\n\n#비서진 #이서진 #김광규",
            "SBS Entertainment",
        )
        self.assertEqual(verdict.status, identity.VERIFIED)
        self.assertEqual(verdict.group, "IVE")
        self.assertEqual(verdict.members, ("안유진",))

    def test_group_spelling_is_evidence(self):
        verdict = identity.verify("IVE 이서 - LOVE DIVE", "", "MBCkpop")
        self.assertEqual(verdict.status, identity.VERIFIED)
        self.assertEqual(verdict.members, ("이서",))

    def test_live_give_drive_are_not_ive(self):
        for word in ("LIVE", "GIVE", "DRIVE", "FIVE", "LIVESTREAM"):
            self.assertEqual(identity.group_evidence(word), (), word)
        self.assertEqual(identity.group_evidence("IVE 아이브"), ("IVE",))

    def test_broadcaster_channel_is_not_evidence(self):
        verdict = identity.verify("오늘의 날씨", "", "SBS Entertainment")
        self.assertEqual(verdict.status, identity.REJECTED)
        self.assertTrue(verdict.signals["broadcaster"])

    def test_official_group_channel_is_evidence(self):
        for channel in ("IVE", "IVEstarship", "KiiiKiii", "official IZ*ONE"):
            verdict = identity.verify("EP.5", "", channel)
            self.assertTrue(verdict.ok, channel)

    def test_fan_channel_with_a_group_word_is_not_official(self):
        for channel in ("Just another Dive for IVE", "IVE PHILIPPINES", "DIVE INTO IVE",
                        "아이브 큐 [IVE Q]", "키키보드 KiiiKiiiBoard", "KiiiKiiiTV"):
            verdict = identity.verify("daily vlog", "", channel)
            self.assertNotIn("공식 채널", verdict.reasons, channel)

    def test_member_channel_is_evidence(self):
        verdict = identity.verify("겨울 산책", "", "가을의 온도")
        self.assertEqual(verdict.status, identity.VERIFIED)
        self.assertEqual(verdict.members, ("가을",))

    def test_distinct_name_alone_is_enough(self):
        verdict = identity.verify("딸이 장원영이면 생기는 일", "", "살롱드립")
        self.assertEqual(verdict.status, identity.VERIFIED)

    def test_short_name_alone_is_pending(self):
        verdict = identity.verify("아기 호랑이 키야가 부르는 노래", "", "디글 :Diggle")
        self.assertEqual(verdict.status, identity.PENDING)

    def test_dual_script_and_pair_are_corroboration(self):
        dual = identity.verify("[최애직캠] LIZ (리즈) – 어른", "#LIZ", "MBCkpop")
        self.assertEqual(dual.status, identity.VERIFIED)
        pair = identity.verify("수이X키야의 커버", "", "tvN D ENT")
        self.assertEqual(pair.status, identity.VERIFIED)

    def test_agency_name_is_not_group_evidence(self):
        for text in ("스타쉽", "STARSHIP", "https://twitter.com/CRAVITYstarship"):
            self.assertEqual(identity.group_evidence(text), (), text)
        verdict = identity.verify("출장십오야 X 스타쉽 전국체전 EP 1-1", "", "채널십오야")
        self.assertFalse(verdict.ok)

    def test_other_artist_mv_from_shared_agency_is_not_ours(self):
        title = "CRAVITY 크래비티 'LOUDER' MV"
        desc = "CRAVITY Official X: https://twitter.com/CRAVITYstarship\n#CRAVITY #크래비티 #LOUDER"
        verdict = identity.verify(title, desc, "STARSHIP")
        self.assertEqual(verdict.status, identity.REJECTED)
        self.assertIsNone(verdict.group)
        from collect_external import passes_filter, detect_group
        self.assertFalse(passes_filter(title, desc, "STARSHIP", "UCYDmx2Sfpnaxg488yBpZIGg"))
        self.assertIsNone(detect_group(title, desc, "STARSHIP"))

    def test_real_group_and_collaboration_survive_agency_name(self):
        desc = "STARSHIP SQUARE: https://www.starship-square.com"
        self.assertEqual(identity.verify("IVE 아이브 MV", desc, "STARSHIP").group, "IVE")
        self.assertEqual(identity.verify("KiiiKiii 키키 MV", desc, "STARSHIP").group, "KiiiKiii")
        self.assertEqual(identity.verify("IVE & KiiiKiii 합동 무대", desc, "STARSHIP").group, "IVE, KiiiKiii")
        self.assertEqual(identity.verify("EP.5", desc, "IVE").group, "IVE")

    def test_hashtags_count(self):
        verdict = identity.verify("#비서진 #이서진", "#IVE #이서", "SBS Entertainment")
        self.assertEqual(verdict.status, identity.VERIFIED)
        self.assertEqual(verdict.members, ("이서",))


class ReviewTrailTest(unittest.TestCase):
    def test_a_verified_row_is_dropped_from_the_review_queue(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "identity-review.json"
            path.write_text(json.dumps({"items": [
                {"video_id": "AAAAAAAAAAA"}, {"video_id": "BBBBBBBBBBB"},
            ]}), encoding="utf-8")
            audit_identity.merge_trail(path, [], "note", drop={"AAAAAAAAAAA"})
            items = json.loads(path.read_text(encoding="utf-8"))["items"]
            self.assertEqual([item["video_id"] for item in items], ["BBBBBBBBBBB"])


class AuditDataTest(unittest.TestCase):
    """The stored archive must not carry the mistakes the rule refuses."""

    def setUp(self):
        self.catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
        self.by_id = {item["id"]: item for item in self.catalog}

    def test_excluded_rows_are_gone_from_the_catalog(self):
        excluded = json.loads((ROOT / "data" / "identity-excluded.json").read_text(encoding="utf-8"))
        for item in excluded["items"]:
            self.assertNotIn(item["video_id"], self.by_id, item["video_id"])
            self.assertTrue(item.get("reason"))

    def test_shared_agency_false_positives_stay_out_of_public_data(self):
        blocked = {"f_aCSvutjwA", "OU8LqKk5S5w", "uEzvMdqsjcs"}
        excluded = json.loads((ROOT / "data" / "identity-excluded.json").read_text(encoding="utf-8"))
        self.assertTrue(blocked <= {item["video_id"] for item in excluded["items"]})
        raw = json.loads((ROOT / "contents.json").read_text(encoding="utf-8"))
        self.assertFalse(blocked & {item["video_id"] for item in raw})
        self.assertFalse(blocked & self.by_id.keys())

    def test_single_group_rows_remain_in_the_right_group(self):
        for video_id in ("4jNiUvFo_6k", "kxGZ6ncd_10", "9-jGz8eWooQ", "WC3KwNbB3uE",
                         "hAAyUPIlBzg", "mL4k8UTCVGs", "kmxWELStX0g"):
            self.assertEqual(self.by_id[video_id]["group"], "IVE", video_id)
        self.assertEqual(self.by_id["52XC0azbqv4"]["group"], "KiiiKiii")

    def test_review_rows_are_not_published(self):
        review = json.loads((ROOT / "data" / "identity-review.json").read_text(encoding="utf-8"))
        for item in review["items"]:
            self.assertNotIn(item["video_id"], self.by_id, item["video_id"])

    def test_no_row_is_identified_only_by_a_longer_word(self):
        for item in self.catalog:
            blob = f"{item.get('title') or ''}\n{item.get('content') or ''}"
            readings = identity.blocked_readings(blob)
            if "이서진" in readings:
                self.assertNotEqual(
                    item.get("members"),
                    ["이서"],
                    f"{item['id']} is tagged 이서 but only says 이서진",
                )

    def test_members_are_real_members(self):
        roster = set(identity.MEMBER_GROUPS)
        for item in self.catalog:
            for member in item.get("members") or []:
                self.assertIn(member, roster, item["id"])

    def test_members_belong_to_the_rows_group(self):
        for item in self.catalog:
            group = str(item.get("group") or "")
            allowed = identity.GROUP_ROSTER.get(group)
            if not allowed:
                continue
            for member in item.get("members") or []:
                self.assertIn(member, allowed, f"{item['id']}: {member} is not in {group}")

    def test_a_lone_short_name_is_never_published(self):
        for item in self.catalog:
            verdict = identity.verify(
                str(item.get("title") or ""),
                str(item.get("content") or ""),
                str(item.get("channel") or ""),
            )
            if verdict.reasons == ("이름 단독 언급, 그룹 근거 없음",):
                self.assertIn(
                    (item.get("members") or [None])[0],
                    ("장원영", "안유진"),
                    f"{item['id']} is published on a short stage name alone",
                )


if __name__ == "__main__":
    unittest.main()

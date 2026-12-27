from __future__ import annotations

import json
import unittest
from pathlib import Path

from scripts.moments import adapters
from scripts.moments.collect import grant_for
from scripts.moments.model import validate_post
from scripts.moments.permissions import Registry, check_permission, load_registry
from scripts.moments.verify import DATA

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def instagram_payload() -> dict:
    return json.loads((FIXTURES / "instagram_ive.json").read_text(encoding="utf-8"))


class CollectorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.registry = load_registry(DATA / "permission-registry.json")
        cls.grant = grant_for("instagram", "IVE")

    def test_grant_lookup_is_required(self) -> None:
        self.assertIn(self.grant, [grant["id"] for grant in self.registry.grants])
        with self.assertRaises(adapters.AdapterError):
            grant_for("instagram", "IVE", "not-an-official-account")

    def test_instagram_adapter_normalises_without_downloading(self) -> None:
        rows = adapters.parse_instagram(instagram_payload(), "IVE", self.grant)
        self.assertEqual(len(rows), 2)
        first = rows[0]
        self.assertEqual(first["source"], "instagram")
        self.assertEqual(first["group"], "IVE")
        self.assertEqual(first["account"], "ivestarship")
        self.assertEqual(first["permission_ref"], self.grant)
        self.assertEqual(first["date"], "2026-12-24")
        self.assertEqual(first["posted_at"], "2026-12-24T18:10:00+09:00")
        self.assertEqual(first["members"], ["장원영", "이서"])
        self.assertEqual(first["post_url"], "https://www.instagram.com/p/CpreviewIVE1/")
        self.assertEqual(len(first["media"]), 2)
        self.assertTrue(all(image["original"]["source_url"].startswith("https://scontent.") for image in first["media"]))
        self.assertTrue(all(image["original"]["path"] == "" for image in first["media"]))
        problems = validate_post(first, "live")
        self.assertTrue(any("path must live under /moments-media/" in problem for problem in problems))

    def test_resized_derivative_is_refused_before_download(self) -> None:
        payload = instagram_payload()
        payload["posts"][0]["media"][0]["url"] = "https://scontent.cdninstagram.com/v/t51/original-01.jpg?w=640&h=800"
        with self.assertRaises(adapters.AdapterError):
            adapters.parse_instagram(payload, "IVE", self.grant)

    def test_pending_official_grant_blocks_live_rows(self) -> None:
        rows = adapters.parse_instagram(instagram_payload(), "IVE", grant_for("instagram", "IVE"))
        for row in rows:
            verdict = check_permission(row, self.registry, "live")
            self.assertEqual(verdict.status, "rejected", row["id"])
            self.assertIn("pending", " ".join(verdict.reasons))

    def test_active_grant_admits_the_same_rows(self) -> None:
        rows = adapters.parse_instagram(instagram_payload(), "IVE", self.grant)
        grant = dict(self.registry.by_id(self.grant))
        grant.update({"basis": "official-account", "status": "active", "account_verified": True, "reviewer": "owner", "expires_at": "2027-06-30"})
        registry = Registry(schema=1, grants=[grant])
        verdicts = [check_permission(row, registry, "live") for row in rows]
        self.assertEqual({verdict.status for verdict in verdicts}, {"verified"}, verdicts)

    def test_unknown_group_member_is_dropped_or_refused(self) -> None:
        payload = instagram_payload()
        payload["posts"][0]["caption"] = "키야, 봄의 기록 #KiiiKiii #KIYA"
        payload["posts"][0]["media"] = payload["posts"][0]["media"][:1]
        grouped = adapters.parse_instagram(payload, "KiiiKiii", grant_for("instagram", "KiiiKiii", "kiii_kiii"))
        self.assertEqual(grouped[0]["members"], ["키야"])
        self.assertTrue(all(member in ("지유", "이솔", "수이", "하음", "키야") for member in grouped[0]["members"]))


if __name__ == "__main__":
    unittest.main()

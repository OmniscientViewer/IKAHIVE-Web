from __future__ import annotations

import copy
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from scripts.moments.permissions import Registry, check_permission, load_registry, registry_summary, requires_review
from scripts.moments.verify import DATA, load_dataset

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = datetime(2026, 12, 27, 3, 0, tzinfo=timezone.utc)


def case(name: str) -> dict:
    payload = json.loads((FIXTURES / "contract-cases.json").read_text(encoding="utf-8"))
    return next(item for item in payload["cases"] if item["name"] == name)


def registry_for(grants: list[dict]) -> Registry:
    return Registry(schema=1, grants=copy.deepcopy(grants))


class StoredRowsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.dataset = load_dataset()
        cls.registry = load_registry(DATA / "permission-registry.json")

    def test_stored_verdict_matches_the_gate(self) -> None:
        for post in self.dataset["posts"]:
            verdict = check_permission(post, self.registry, "preview", NOW)
            self.assertEqual(verdict.status, post["verification"]["status"], post["id"])
            self.assertIn(verdict.status, ("preview", "verified"))

    def test_preview_grants_are_active_and_confirmed(self) -> None:
        preview = [grant for grant in registry_summary(self.registry) if grant["basis"] == "preview-placeholder"]
        self.assertEqual(len(preview), 6)
        for grant in preview:
            self.assertEqual(grant["status"], "active")
            self.assertEqual(grant["basis"], "preview-placeholder")

    def test_official_grants_wait_for_the_owner(self) -> None:
        official = [grant for grant in registry_summary(self.registry) if grant["basis"] == "official-account"]
        self.assertEqual(len(official), 6)
        for grant in official:
            self.assertFalse(grant["account_verified"])
            self.assertTrue(requires_review(self.registry.by_id(grant["id"]), NOW))


class GateTest(unittest.TestCase):
    def test_contract_cases_match_expected_verdicts(self) -> None:
        payload = json.loads((FIXTURES / "contract-cases.json").read_text(encoding="utf-8"))
        for entry in payload["cases"]:
            verdict = check_permission(entry["post"], registry_for(entry["grants"]), entry["mode"], NOW)
            self.assertEqual(verdict.status, entry["expected"]["permission"], entry["name"])

    def test_preview_placeholder_cannot_publish_live(self) -> None:
        entry = case("verified live row")
        entry["post"]["permission_ref"] = "grant-test-preview"
        entry["post"]["preview"] = True
        verdict = check_permission(entry["post"], registry_for(entry["grants"]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")

    def test_pending_and_expired_grants_stay_closed(self) -> None:
        verified = case("verified live row")
        pending = copy.deepcopy(verified["grants"][0])
        pending["status"] = "pending-review"
        expired = copy.deepcopy(verified["grants"][0])
        expired["expires_at"] = "2026-01-01"
        for grant in (pending, expired):
            verdict = check_permission(verified["post"], registry_for([grant]), "live", NOW)
            self.assertEqual(verdict.status, "rejected", grant)

    def test_unconfirmed_handle_stays_closed(self) -> None:
        verified = case("verified live row")
        grant = copy.deepcopy(verified["grants"][0])
        grant["account_verified"] = False
        verdict = check_permission(verified["post"], registry_for([grant]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")
        self.assertIn("not confirmed", " ".join(verdict.reasons))

    def test_member_scope_and_group_are_enforced(self) -> None:
        verified = case("verified live row")
        narrow = copy.deepcopy(verified["grants"][0])
        narrow["scope"]["members"] = ["가을"]
        verdict = check_permission(verified["post"], registry_for([narrow]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")
        wrong_group = copy.deepcopy(verified["grants"][0])
        wrong_group["scope"]["groups"] = ["KiiiKiii"]
        verdict = check_permission(verified["post"], registry_for([wrong_group]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")

    def test_tagged_member_needs_evidence_in_the_caption(self) -> None:
        verified = case("verified live row")
        post = copy.deepcopy(verified["post"])
        post["caption"] = "오늘의 무대 비하인드 #IVE"
        post["hashtags"] = ["#IVE"]
        verdict = check_permission(post, registry_for(verified["grants"]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")
        self.assertIn("member evidence missing", " ".join(verdict.reasons))

    def test_unknown_grant_is_refused(self) -> None:
        verified = case("verified live row")
        post = copy.deepcopy(verified["post"])
        post["permission_ref"] = "grant-does-not-exist"
        verdict = check_permission(post, registry_for(verified["grants"]), "live", NOW)
        self.assertEqual(verdict.status, "rejected")


if __name__ == "__main__":
    unittest.main()

from __future__ import annotations

import json
import unittest

from scripts.moments.permissions import load_registry
from scripts.moments.verify_accounts import run
from scripts.moments.verify import DATA


class AccountVerificationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.rows = run(False)
        cls.sources = json.loads((DATA / "sources.json").read_text(encoding="utf-8"))
        cls.registry = load_registry(DATA / "permission-registry.json")

    def test_every_registered_account_is_checked(self) -> None:
        self.assertEqual(len(self.rows), 6)
        for row in self.rows:
            self.assertIn(row["source"], ("instagram", "x", "berriz"))
            self.assertIn(row["group"], ("IVE", "KiiiKiii"))
            self.assertTrue(row["account"])
            self.assertTrue(row["url"].startswith("https://"))
            self.assertEqual(row["status"], "unknown", "offline verification must not claim confirmation")
            self.assertIsNotNone(self.registry.by_id(row["grant"]))

    def test_handle_state_is_not_silently_upgraded(self) -> None:
        official = [grant for grant in self.registry.grants if grant["basis"] == "official-account"]
        self.assertEqual(len(official), 6)
        self.assertTrue(all(grant["account_verified"] is False for grant in official))
        for source in self.sources["sources"]:
            for account in source["official_accounts"]:
                grant = self.registry.by_id(account["permission_grant"])
                self.assertEqual(account["handle_verified"], bool(grant and grant["account_verified"]))

    def test_sources_point_at_the_grant_awaiting_owner_confirmation(self) -> None:
        for row in self.rows:
            grant = self.registry.by_id(row["grant"])
            self.assertIsNotNone(grant)
            self.assertEqual(grant["basis"], "official-account")
            self.assertEqual(grant["status"], "pending-review")
            self.assertFalse(grant["account_verified"])
        preview = [grant for grant in self.registry.grants if grant["basis"] == "preview-placeholder"]
        self.assertEqual(len(preview), 6)
        for grant in preview:
            self.assertEqual(grant["status"], "active")
            self.assertTrue(grant["id"].startswith("grant-preview-"))


if __name__ == "__main__":
    unittest.main()

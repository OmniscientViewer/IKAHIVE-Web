import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { preferredLanguage, translations, isLanguage } from "../app/messages.ts";
import { IVE_MEMBERS, KIIIKIII_MEMBERS } from "../app/archive-types.ts";

test("choose the first supported locale and reject invalid saved values", () => {
  assert.equal(preferredLanguage(["fr-FR", "ja-JP", "ko-KR"]), "ja");
  assert.equal(preferredLanguage(["KO_kr"]), "ko");
  assert.equal(preferredLanguage(["de"]), "en");
  for (const value of [null, "", "toString", "zh", "ja-JP"]) assert.equal(isLanguage(value), false);
});

test("localized member labels preserve unique Korean filter keys", () => {
  const members = [...IVE_MEMBERS, ...KIIIKIII_MEMBERS];
  for (const ui of [translations.ja, translations.en]) {
    const labels = members.map(member => ui(member));
    assert.equal(new Set(labels).size, members.length);
    assert.ok(labels.every(label => !members.includes(label)));
    assert.equal(ui("새 안내"), "새 안내");
    assert.equal(ui("toString"), "toString");
    assert.ok(ui("{n} 필터 해제", "$&").includes("$&"));
  }
  assert.equal(translations.ko("총 {n}개", 3), "총 3개");
  assert.equal(translations.en("총 {n}개", 3), "Total 3");
  assert.equal(translations.ja("총 {n}개", 3), "全3件");
});

test("the eight launch notes have localized titles and web items", () => {
  const { releases } = JSON.parse(readFileSync(new URL("../data/release-notes.json", import.meta.url)));
  const launch = releases.filter(r => !r.internal && /^2026\.12\.(19|2[0-6]) /.test(r.title));
  assert.equal(launch.length, 8);
  for (const ui of [translations.en, translations.ja]) {
    for (const release of launch) {
      assert.notEqual(ui(release.title), release.title);
      for (const section of release.sections.filter(s => s.platform !== "android")) {
        for (const item of section.items) assert.notEqual(ui(item.text), item.text);
      }
    }
  }
});

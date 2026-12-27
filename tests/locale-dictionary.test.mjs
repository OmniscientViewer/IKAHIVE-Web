import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localeDictionary } from "../scripts/build_locale_dictionary.mjs";

const published = JSON.parse(readFileSync(new URL("../public/app-language-v1.json", import.meta.url)));
const source = localeDictionary();

test("the app dictionary is generated from the same UI and content tables", () => {
  assert.equal(published.schema, 1);
  assert.ok(Number.isSafeInteger(published.revision) && published.revision > 0);
  assert.deepEqual(published.messages, source.messages);
  assert.deepEqual(published.terms, source.terms);
  assert.deepEqual(published.livePhrases, source.livePhrases);
  assert.deepEqual(published.titlePhrases, source.titlePhrases);
});

test("every dictionary entry is a Korean/English/Japanese triple", () => {
  // English and Japanese render numeric year/month suffixes as numbers.
  const emptySuffix = new Set(["년", "월"]);
  for (const [key, pair] of Object.entries(published.messages)) {
    assert.ok(key.trim(), "empty message key");
    assert.ok(Array.isArray(pair) && pair.length === 2, key);
    assert.ok(pair.every(value => typeof value === "string" && (value.trim() || emptySuffix.has(key))), key);
  }
  for (const table of [published.terms, published.livePhrases, published.titlePhrases]) {
    for (const row of table) {
      assert.ok(Array.isArray(row) && row.length >= 3, JSON.stringify(row));
      assert.ok(row.every(value => typeof value === "string" && value.trim()), JSON.stringify(row));
    }
  }
  assert.equal(published.messages["댓글"][0], "Comments");
  assert.equal(published.messages["댓글"][1], "コメント");
});

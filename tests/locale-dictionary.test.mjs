import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localeDictionary } from "../scripts/build_locale_dictionary.mjs";

const published = JSON.parse(readFileSync(new URL("../public/app-language-v1.json", import.meta.url)));
const source = localeDictionary();
const japanese = /[\u3040-\u30ff\u31f0-\u31ff]/u;

test("the app dictionary is generated from the same UI and content tables", () => {
  assert.equal(published.schema, 1);
  assert.ok(Number.isSafeInteger(published.revision) && published.revision > 0);
  assert.deepEqual(published.messages, source.messages);
  assert.deepEqual(published.terms, source.terms);
  assert.deepEqual(published.livePhrases, source.livePhrases);
  assert.deepEqual(published.titlePhrases, source.titlePhrases);
});

test("the dictionary contains Korean/English only and no Japanese renderings", () => {
  for (const [key, value] of Object.entries(published.messages)) {
    assert.ok(key.trim(), "empty message key");
    assert.equal(typeof value, "string", key);
  }
  for (const table of [published.terms, published.livePhrases, published.titlePhrases]) {
    for (const row of table) {
      assert.ok(Array.isArray(row) && row.length >= 2, JSON.stringify(row));
      assert.ok(row.every(value => typeof value === "string" && value.trim()), JSON.stringify(row));
      assert.ok(row.slice(2).every(value => !japanese.test(value)), JSON.stringify(row));
    }
  }
  assert.equal(published.messages["댓글"], "Comments");
  assert.ok(!japanese.test(JSON.stringify(published)));
});

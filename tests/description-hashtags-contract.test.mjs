import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { originalHashtags } from "../app/description.ts";

const root = path.resolve(import.meta.dirname, "..");
const fixture = JSON.parse(readFileSync(path.join(root, "tests/fixtures/description-hashtags.json"), "utf8"));

test("the web and the archive agree on every hashtag fixture", () => {
  for (const row of fixture) {
    assert.deepEqual(
      originalHashtags({ title: row.input.title, description: row.input.description }),
      row.expected,
      `mismatch for ${JSON.stringify(row.input)}`,
    );
  }
});

test("the catalog stores the same field the app reads", () => {
  const catalog = JSON.parse(readFileSync(path.join(root, "catalog.json"), "utf8"));
  const videos = catalog.filter(item => item.type === "contents" || item.type === "shorts");
  assert.ok(videos.length > 1000, "catalog should hold the archive");
  for (const item of videos.slice(0, 400)) {
    assert.ok(Array.isArray(item.description_hashtags), `${item.id} has no description_hashtags`);
    assert.deepEqual(
      item.description_hashtags,
      originalHashtags({ title: item.title, description: item.description }),
      `${item.id} stored a different hashtag list than the renderer computes`,
    );
  }
});

test("hashtags are never invented", () => {
  const sample = { title: "plain title", description: "no tags at all" };
  assert.deepEqual(originalHashtags(sample), []);
});

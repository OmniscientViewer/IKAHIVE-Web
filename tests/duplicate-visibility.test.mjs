import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { withoutTopicAudioDuplicates } from "../app/duplicate-visibility.ts";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { loadCatalog } = await import("../app/catalog.ts");
hook.deregister();

const item = (overrides) => ({
  id: overrides.id ?? "row",
  type: "contents",
  group: "KiiiKiii",
  title: "Dizzy",
  duration: 153,
  channel: "KiiiKiii",
  source_kind: "official",
  ...overrides,
});

test("Topic audio is hidden only when an official row has the same title, group and duration", () => {
  const official = item({ id: "official", channel: "KiiiKiii" });
  const topic = item({ id: "topic", channel: "KiiiKiii - Topic" });
  assert.deepEqual(withoutTopicAudioDuplicates([official, topic]).map((row) => row.id), ["official"]);
});

test("a different title, group or duration keeps the Topic row", () => {
  const official = item({ id: "official", channel: "KiiiKiii" });
  const different = [
    item({ id: "title", channel: "KiiiKiii - Topic", title: "Dizzy (Instrumental)" }),
    item({ id: "group", channel: "KiiiKiii - Topic", group: "IVE" }),
    item({ id: "duration", channel: "KiiiKiii - Topic", duration: 154 }),
  ];
  assert.deepEqual(withoutTopicAudioDuplicates([official, ...different]).map((row) => row.id), ["official", "title", "group", "duration"]);
});

test("non-Topic rows are never removed", () => {
  const official = item({ id: "official", channel: "KiiiKiii" });
  const fan = item({ id: "fan", channel: "fan channel", source_kind: "fan" });
  assert.deepEqual(withoutTopicAudioDuplicates([official, fan]).map((row) => row.id), ["official", "fan"]);
});

test("current catalog hides the three verified Topic duplicates and keeps the official rows", () => {
  const catalog = loadCatalog();
  const ids = new Set(catalog.map((row) => row.id));
  for (const id of ["WZCDOYTMIag", "t5EsOq3E6bI", "5DIKePHgp34"]) assert.equal(ids.has(id), false, id);
  for (const id of ["SQuE2yGUI3g", "mMzpqqCBon0", "2toVl9RIaFE"]) assert.equal(ids.has(id), true, id);
});

test("the 358 duplicate_of candidates are not used as a blanket hide list", () => {
  const contents = JSON.parse(readFileSync(new URL("../contents.json", import.meta.url), "utf8"));
  const review = JSON.parse(readFileSync(new URL("../data/identity-review.json", import.meta.url), "utf8"));
  const reviewIds = new Set((review.items || []).map((row) => row.video_id));
  const candidates = contents.filter((row) => row.duplicate_of);
  const catalog = new Set(loadCatalog().map((row) => row.id));
  const hidden = contents.filter((row) => !catalog.has(row.video_id));
  assert.equal(candidates.length, 358);
  assert.equal(candidates.filter((row) => !catalog.has(row.video_id)).length, 1);
  assert.equal(hidden.filter((row) => !reviewIds.has(row.video_id)).length, 3);
});

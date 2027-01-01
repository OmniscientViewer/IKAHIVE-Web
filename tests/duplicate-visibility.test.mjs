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

function isTopicChannel(channel) {
  return /(?:^|\s)-\s*Topic$/i.test(channel ?? "");
}

function titleKey(title) {
  return title.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function groupKey(group) {
  return (group ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .sort()
    .join(",");
}

function contentKey(row) {
  return [groupKey(row.group), titleKey(row.title), row.duration ?? ""].join("\u0000");
}

test("duplicate references are valid and visibility follows the Topic policy, not a fixed count", () => {
  const contents = JSON.parse(readFileSync(new URL("../contents.json", import.meta.url), "utf8"));
  const review = JSON.parse(readFileSync(new URL("../data/identity-review.json", import.meta.url), "utf8"));
  const reviewIds = new Set((review.items || []).map((row) => row.video_id));
  const byId = new Map(contents.map((row) => [row.video_id, row]));
  const candidates = contents.filter((row) => row.duplicate_of);
  const catalog = new Set(loadCatalog().map((row) => row.id));

  assert.ok(candidates.length > 0, "the catalog must contain duplicate candidates");

  for (const row of candidates) {
    assert.equal(typeof row.duplicate_of, "string", row.video_id);
    assert.ok(row.duplicate_of, row.video_id);
    assert.notEqual(row.duplicate_of, row.video_id, `self-reference: ${row.video_id}`);
    const target = byId.get(row.duplicate_of);
    assert.ok(target, `${row.video_id} points to missing ${row.duplicate_of}`);
    assert.equal(target.duplicate_of, undefined, `chained duplicate_of: ${row.video_id}`);
  }

  const officialKeys = new Set(
    contents
      .filter((row) => row.source_kind === "official" && !isTopicChannel(row.channel))
      .map(contentKey),
  );
  const topicRows = contents.filter((row) => isTopicChannel(row.channel));
  const expectedHidden = new Set(
    topicRows.filter((row) => officialKeys.has(contentKey(row))).map((row) => row.video_id),
  );

  assert.ok(topicRows.length > 0, "the catalog must contain Topic rows");
  assert.ok(expectedHidden.size > 0, "the policy must have at least one real Topic duplicate");

  for (const row of topicRows) {
    assert.equal(
      catalog.has(row.video_id),
      !expectedHidden.has(row.video_id),
      `Topic visibility mismatch: ${row.video_id}`,
    );
  }

  for (const row of candidates) {
    if (!isTopicChannel(row.channel) || !officialKeys.has(contentKey(row))) {
      assert.ok(catalog.has(row.video_id), `duplicate candidate was blanket-hidden: ${row.video_id}`);
    }
  }

  const hidden = contents.filter((row) => !catalog.has(row.video_id));
  const unexplained = hidden.filter(
    (row) => !reviewIds.has(row.video_id) && !expectedHidden.has(row.video_id),
  );
  assert.deepEqual(unexplained.map((row) => row.video_id), [], "normal content was hidden without review or policy");
});

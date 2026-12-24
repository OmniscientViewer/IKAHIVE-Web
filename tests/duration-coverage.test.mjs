import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const load = (name) => JSON.parse(readFileSync(path.join(root, name), "utf8"));

const contents = load("contents.json");
const lives = load("youtube_lives.json");
const stored = load("videos.json");
const catalog = load("catalog.json");

// Community posts share the Ugkx id shape with uploaded media but are not
// playable videos, so they are the only entries allowed to have no duration.
const isPost = (id) => String(id ?? "").startsWith("Ugkx");

const authoritative = new Map();
for (const record of [...contents, ...lives, ...stored]) {
  if (record?.video_id) authoritative.set(record.video_id, record);
}

test("every collected video record carries a verified integer duration", () => {
  const offenders = [];
  for (const [source, records] of [["contents.json", contents], ["youtube_lives.json", lives], ["videos.json", stored]]) {
    for (const record of records) {
      if (!record?.video_id) continue;
      const seconds = record.duration;
      if (!Number.isInteger(seconds) || seconds <= 0) offenders.push(`${source}:${record.video_id}=${seconds}`);
      else if (record.duration_state !== "verified") offenders.push(`${source}:${record.video_id} state=${record.duration_state}`);
    }
  }
  assert.deepEqual(offenders.slice(0, 20), [], `${offenders.length} records lost their verified duration`);
});

test("catalog badges never disagree with the authoritative dataset", () => {
  const offenders = [];
  for (const item of catalog) {
    if (item.type === "notice" || isPost(item.id)) continue;
    const source = authoritative.get(item.video_id ?? item.id);
    if (!source) continue;
    if (source.duration !== item.duration) offenders.push(`${item.id}: catalog=${item.duration} source=${source.duration}`);
  }
  assert.deepEqual(offenders.slice(0, 20), [], `${offenders.length} catalog badges drifted from the dataset`);
});

test("the only catalog entries without a duration are community posts or hidden badges", () => {
  const hidden = new Set(["live", "upcoming", "unavailable"]);
  const offenders = catalog
    .filter((item) => item.duration == null)
    .filter((item) => item.type !== "notice" && !isPost(item.id))
    .filter((item) => !hidden.has(authoritative.get(item.video_id ?? item.id)?.duration_state))
    .map((item) => `${item.id}:${item.type}`);
  assert.deepEqual(offenders, []);
});

test("the two reported Berriz sessions keep their final upload durations", () => {
  const byId = new Map(catalog.map((item) => [item.id, item]));
  assert.equal(byId.get("D4asTEZuNI8")?.duration, 1070); // 261224 메리크리스마스 ❤️ || 가을 Berriz Live -> 17:50
  assert.equal(byId.get("9HgurYP0rNw")?.duration, 3288); // 261224 이브 || 수이 Berriz Live -> 54:48
});

test("one-second and two-second videos keep their badge", () => {
  const tiny = [...contents, ...lives, ...stored].filter((record) => record.duration > 0 && record.duration <= 2);
  for (const record of tiny) {
    assert.ok(Number.isInteger(record.duration) && record.duration > 0, `${record.video_id} lost a tiny duration`);
  }
});

test("the daily collector still verifies durations after it collects", () => {
  const workflow = readFileSync(path.join(root, ".github/workflows/update-videos.yml"), "utf8");
  const collect = workflow.indexOf("fetch_videos.py");
  const verify = workflow.indexOf("youtube_duration.py --apply");
  assert.ok(collect > -1, "collector step missing");
  assert.ok(verify > -1, "duration verification step missing");
  assert.ok(verify > collect, "duration verification must run after collection");
});

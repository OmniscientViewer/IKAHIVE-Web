import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const { build, validate, versionOf, write, SOURCES } = await import("../scripts/build_app_snapshot.mjs");

const snapshot = build(root);

test("the snapshot carries every archive file the app reads", () => {
  assert.equal(snapshot.schema, 1);
  assert.deepEqual(Object.keys(snapshot.files), SOURCES.map(([key]) => key));
  assert.ok(snapshot.files.contents.length > 5000);
  assert.ok(snapshot.files.youtube_lives.length > 0);
  assert.ok(snapshot.files.videos.length > 0);
  assert.ok(snapshot.files.charts.charts.length > 0);
  assert.ok(snapshot.files.awards.timeline.length > 0);
  assert.ok(snapshot.files.mv.tracks.length > 0);
});

test("the version is a stable 40 hex revision and changes with the data", () => {
  assert.match(snapshot.version, /^[a-f0-9]{40}$/);
  assert.equal(versionOf(snapshot.files, snapshot.excluded), snapshot.version);
  const changed = { ...snapshot.files, contents: snapshot.files.contents.slice(1) };
  assert.notEqual(versionOf(changed, snapshot.excluded), snapshot.version);
  assert.notEqual(versionOf(snapshot.files, [...snapshot.excluded, "aaaaaaaaaaa"]), snapshot.version);
});

test("the apps are told which rows the audit refused, so a kept row can be dropped", () => {
  assert.ok(Array.isArray(snapshot.excluded) && snapshot.excluded.length > 0);
  for (const id of ["0OliiOgXlJI", "FZ9lJ5ctd0s", "KA-ccrefICc", "LaoWJQxY0Pw"]) assert.ok(snapshot.excluded.includes(id), id);
});

test("the snapshot keeps the rows the apps already ship", () => {
  const ids = new Set(snapshot.files.contents.map(row => row.video_id));
  for (const id of ["rJWybOEaNgo", "ADd9Bmmz5Mg", "qu85wVglNC4"]) assert.ok(ids.has(id), id);
  // Berriz stays operator-only, exactly as the web archive is published.
  for (const row of snapshot.files.videos) {
    assert.ok(["IVE", "KiiiKiii"].includes(row.group), row.video_id);
    assert.equal(row.channel, "전지적시청자의시점", row.video_id);
  }
});

test("a row the identity audit excluded never reaches the apps", () => {
  const excluded = new Set(["0OliiOgXlJI", "FZ9lJ5ctd0s", "KA-ccrefICc", "LaoWJQxY0Pw"]);
  for (const rows of [snapshot.files.contents, snapshot.files.youtube_lives, snapshot.files.videos]) {
    for (const row of rows) assert.ok(!excluded.has(row.video_id), row.video_id);
  }
});

test("validation refuses what the web gate would have refused", () => {
  const files = structuredClone(snapshot.files);
  files.contents.push({ video_id: "bad", group: "IVE" });
  files.contents.push({ ...structuredClone(snapshot.files.contents[0]) });
  files.contents.push({ ...structuredClone(snapshot.files.contents[0]), video_id: "zzzzzzzzzzz", group: "aespa" });
  files.contents.push({ ...structuredClone(snapshot.files.contents[0]), video_id: "yyyyyyyyyyy", duration: 0 });
  files.charts = { charts: [] };
  const { problems } = validate(files, new Set(["0OliiOgXlJI"]));
  const text = problems.join("\n");
  assert.match(text, /bad video id/);
  assert.match(text, /duplicate id/);
  assert.match(text, /group "aespa"/);
  assert.match(text, /duration 0/);
  assert.match(text, /charts: no charts/);
});

test("an excluded id is reported even when the sources still contain it", () => {
  const files = structuredClone(snapshot.files);
  files.contents.push({ ...structuredClone(snapshot.files.contents[1]), video_id: "0OliiOgXlJI" });
  const { problems } = validate(files, new Set(["0OliiOgXlJI"]));
  assert.ok(problems.some(line => line.includes("0OliiOgXlJI") && line.includes("excluded")), problems.join("\n"));
});

test("shorts links only point at rows the snapshot contains", () => {
  const files = structuredClone(snapshot.files);
  files.shorts_originals = { links: { sssssssss01: { video_id: "eeeeeeeeee1", title: "x" } } };
  const { problems } = validate(files, new Set());
  assert.equal(problems.filter(line => line.startsWith("shorts_originals")).length, 2, problems.join("\n"));
});

test("the published files carry the archive and a version the app can poll", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ikahive-snapshot-"));
  try {
    const { snapshot } = write(root, dir);
    const version = JSON.parse(fs.readFileSync(path.join(dir, "app-version.json"), "utf8"));
    const archive = JSON.parse(fs.readFileSync(path.join(dir, "app-snapshot.json"), "utf8"));
    assert.equal(version.version, snapshot.version);
    assert.equal(archive.version, snapshot.version);
    assert.deepEqual(version.counts, snapshot.counts);
    assert.ok(fs.statSync(path.join(dir, "app-version.json")).size < 400, "the probe stays tiny");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the snapshot says which channel built it and what it hashes to", async () => {
  const { channelOf, commitOf, contentHashOf } = await import("../scripts/build_app_snapshot.mjs");
  assert.equal(channelOf({}), "production", "a plain build is production");
  assert.equal(channelOf({ VERCEL_ENV: "preview" }), "beta", "a preview deployment is the beta channel");
  assert.equal(channelOf({ VERCEL_ENV: "preview", IKAHIVE_CHANNEL: "production" }), "production");
  assert.equal(commitOf({ VERCEL_GIT_COMMIT_SHA: "A".repeat(40) }), "a".repeat(40));
  assert.equal(commitOf({ VERCEL_GIT_COMMIT_SHA: "main" }), "", "a ref name is not a revision");
  assert.match(contentHashOf({ a: [1] }), /^[a-f0-9]{64}$/);
  assert.notEqual(contentHashOf({ a: [1] }), contentHashOf({ a: [2] }));
  assert.match(snapshot.contentHash, /^[a-f0-9]{64}$/);
  assert.ok(["production", "beta"].includes(snapshot.channel));
});

test("the snapshot names every held row so a device cannot resurrect it", () => {
  const quarantined = JSON.parse(fs.readFileSync(path.join(root, "data/quarantine.json"), "utf8"));
  const expected = quarantined.items.map(item => item.video_id).sort();
  assert.deepEqual(snapshot.held, expected);
  const published = new Set(snapshot.files.contents.map(row => row.video_id));
  assert.deepEqual(snapshot.held.filter(id => published.has(id)), [], "a held row is never published");
});

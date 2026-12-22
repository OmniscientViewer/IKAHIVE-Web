import assert from "node:assert/strict";
import test from "node:test";
import { readArchive, auditArchive } from "../scripts/archive-status.mjs";

const snapshot = readArchive();

test("full archive snapshot validates all IDs, titles, catalog coverage and hub shapes", () => {
  const report = auditArchive(snapshot);
  assert.deepEqual(report.errors, []);
  assert.equal(report.ok, true);
  assert.equal(report.uniqueVideos, report.catalogUniqueVideos);
  assert.equal(report.metadata.workflowLastRun, "unverified (snapshot metadata only)");
});

test("duplicate entry, invalid title and missing catalog record are detected", () => {
  const original = snapshot["contents.json"];
  const bad = { ...snapshot, "contents.json": [...original, original[0], { ...original[0], video_id: "abcdefghijk", title: "" }] };
  const result = auditArchive(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes("duplicate " + original[0].video_id)));
  assert.ok(result.errors.some(e => e.includes("empty title")));
  assert.ok(result.errors.some(e => e === "catalog missing video abcdefghijk"));
});

test("orphan catalog record and duplicate catalog ID are detected", () => {
  const rows = snapshot["catalog.json"];
  const first = rows[0];
  const bad = { ...snapshot, "catalog.json": [...rows, first, { ...first, type: "contents", id: "abcdefghijk", video_id: "abcdefghijk" }] };
  const result = auditArchive(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes("duplicate id " + first.id)));
  assert.ok(result.errors.some(e => e === "catalog orphan video abcdefghijk"));
});

test("bad top-level shapes, notice coverage and invalid shorts IDs fail closed", () => {
  const bad = {
    ...snapshot,
    "notices.json": [],
    "data/music-archive.json": null,
    "shorts_ids.json": { channel: ["invalid"] },
  };
  const result = auditArchive(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.includes("catalog orphan notice")));
  assert.ok(result.errors.some(e => e.includes("data/music-archive.json: expected an object")));
  assert.ok(result.errors.some(e => e.includes("shorts_ids.json: invalid ids")));
});

test("fallback and count drift are warnings, not destructive repairs or proof of successful sync", () => {
  const notes = snapshot["data/release-notes.json"];
  const changed = {
    ...snapshot,
    "data/release-notes.json": { ...notes, status: { ...notes.status, archive_count: -1 } },
    "data/mv-views.json": { ...snapshot["data/mv-views.json"], fallback: true, updated_at: "bad date" },
  };
  const before = JSON.stringify(changed);
  const result = auditArchive(changed);
  assert.equal(result.ok, true);
  assert.ok(result.warnings.includes("MV views use fallback data"));
  assert.ok(result.warnings.includes("release-note archive_count differs from catalog"));
  assert.equal(result.metadata.mvUpdatedAt, null);
  assert.equal(JSON.stringify(changed), before);
});

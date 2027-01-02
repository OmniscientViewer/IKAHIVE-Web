import test from "node:test";
import assert from "node:assert/strict";
import { auditArchive, readArchive } from "../scripts/archive-status.mjs";

const video = (id) => ({ video_id: id, id, type: "contents", title: "t", date: "2027-01-01" });

function fixture({ quarantine = [], identity = [] } = {}) {
  const rows = [video("aaaaaaaaaaa"), video("bbbbbbbbbbb")];
  return {
    "contents.json": rows,
    "videos.json": [],
    "youtube_lives.json": [],
    "notices.json": [],
    "catalog.json": rows,
    "shorts_ids.json": {},
    "data/identity-review.json": { updated_at: "2027-01-01", items: identity, count: identity.length },
    "data/quarantine.json": { updated_at: "2027-01-01", items: quarantine, count: quarantine.length },
    "data/music-archive.json": { albums: [], photos: [] },
    "data/awards-archive.json": { timeline: [], shows: [], awards: [] },
    "data/chart-rankings.json": { charts: [] },
    "data/mv-views.json": { tracks: [] },
    "data/release-notes.json": { releases: [], status: { archive_count: 2, updated_at: "2027-01-01" } },
  };
}

test("the backlog separates the queue from the rows it actually hides", () => {
  const result = auditArchive(fixture({
    quarantine: [
      { video_id: "zzzzzzzzzzz", reason: "미등록 채널", source: "api" },
      { video_id: "yyyyyyyyyyy", reason: "미등록 채널", source: "api" },
      { video_id: "aaaaaaaaaaa", reason: "fan-title-unproven", source: "contents.json" },
    ],
  }));
  assert.equal(result.ok, true);
  const backlog = result.backlog["data/quarantine.json"];
  assert.equal(backlog.items, 3);
  assert.equal(backlog.queued, 2, "rejected uploads never entered the archive");
  assert.equal(backlog.excluded, 1, "only this one is being kept out of the site");
  assert.deepEqual(backlog.reasons, { "미등록 채널": 2, "fan-title-unproven": 1 });
  assert.equal(result.uniqueVideos, 1);
});

test("a count that disagrees with its items is reported", () => {
  const files = fixture({ quarantine: [{ video_id: "zzzzzzzzzzz", reason: "미등록 채널" }] });
  files["data/quarantine.json"].count = 5;
  const result = auditArchive(files);
  assert.match(result.warnings.join("\n"), /count field 5 differs from 1 items/);
});

test("duplicate holds are reported, not deleted", () => {
  const files = fixture({
    identity: [{ video_id: "bbbbbbbbbbb", reason: "판단 근거 부족" }, { video_id: "bbbbbbbbbbb", reason: "판단 근거 부족" }],
  });
  const result = auditArchive(files);
  assert.match(result.warnings.join("\n"), /1 duplicate ids/);
  assert.equal(result.backlog["data/identity-review.json"].items, 2);
  assert.equal(result.backlog["data/identity-review.json"].uniqueIds, 1);
});

test("the repository backlog is counted, never trimmed", () => {
  const files = readArchive();
  const result = auditArchive(files);
  const quarantine = result.backlog["data/quarantine.json"];
  const identity = result.backlog["data/identity-review.json"];
  assert.equal(quarantine.items, files["data/quarantine.json"].items.length);
  assert.equal(quarantine.declaredCount, quarantine.items);
  assert.equal(identity.declaredCount, identity.items);
  assert.ok(quarantine.items > 0 && identity.items > 0, "the queue is evidence; it must not be emptied");
  assert.equal(quarantine.queued + quarantine.excluded, quarantine.items);
  assert.equal(identity.queued + identity.excluded, identity.items);
});

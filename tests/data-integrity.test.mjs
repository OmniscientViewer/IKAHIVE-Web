import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

function loadJson(relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
}

function uniqueIds(items, key = "video_id") {
  const ids = new Set();
  let missing = 0;
  let duplicates = 0;
  for (const item of items) {
    const id = item?.[key];
    if (!id) missing += 1;
    else if (ids.has(id)) duplicates += 1;
    else ids.add(id);
  }
  return { ids, missing, duplicates };
}

test("videos.json keeps unique playable ids", () => {
  const videos = loadJson("videos.json");
  assert.ok(Array.isArray(videos) && videos.length > 0);
  const { missing, duplicates } = uniqueIds(videos);
  assert.equal(missing, 0);
  assert.equal(duplicates, 0);
});

test("video archive sources contain normalized dates or the explicit unknown-date label", () => {
  for (const file of ["videos.json", "contents.json", "youtube_lives.json", "catalog.json"]) {
    const items = loadJson(file).filter((item) => file !== "catalog.json" || item.type !== "notice");
    for (const [index, item] of items.entries()) {
      assert.match(item.date, /^(?:\d{4}-\d{2}-\d{2}|날짜 미상)$/, `${file}[${index}] has a missing or malformed date`);
      if (item.date !== "날짜 미상") {
        const [year, month, day] = item.date.split("-").map(Number);
        const actual = new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
        assert.equal(actual, item.date, `${file}[${index}] has an invalid calendar date`);
      }
    }
  }
});

test("contents.json keeps unique ids and required archive fields", () => {
  const contents = loadJson("contents.json");
  assert.ok(Array.isArray(contents) && contents.length >= 5000);
  const { missing, duplicates } = uniqueIds(contents);
  assert.equal(missing, 0);
  assert.equal(duplicates, 0);
  for (const item of contents.slice(0, 50)) {
    assert.equal(typeof item.title, "string");
    assert.equal(typeof item.video_id, "string");
    assert.ok(item.video_id.length >= 6);
  }
});

test("youtube_lives.json and catalog.json stay aligned with source archives", () => {
  const videos = loadJson("videos.json");
  const contents = loadJson("contents.json");
  const lives = loadJson("youtube_lives.json");
  const catalog = loadJson("catalog.json");
  assert.ok(Array.isArray(lives));
  assert.ok(Array.isArray(catalog) && catalog.length >= contents.length);
  const contentIds = uniqueIds(contents).ids;
  const liveIds = uniqueIds(lives).ids;
  const berrizIds = uniqueIds(videos).ids;
  let catalogVideos = 0;
  for (const item of catalog) {
    if (item.video_id) catalogVideos += 1;
  }
  assert.ok(catalogVideos >= contentIds.size);
  assert.ok(liveIds.size === lives.length);
  assert.ok(berrizIds.size === videos.length);
});

test("hub archives remain parseable objects", () => {
  const music = loadJson("data/music-archive.json");
  const awards = loadJson("data/awards-archive.json");
  const views = loadJson("data/mv-views.json");
  const charts = loadJson("data/chart-rankings.json");
  assert.equal(typeof music, "object");
  assert.equal(typeof awards, "object");
  assert.equal(typeof views, "object");
  const allowedGroups = new Set(["IVE", "KiiiKiii"]);
  for (const item of [...music.albums, ...awards.awards, ...awards.shows, ...charts.charts.flatMap((board) => board.entries)]) {
    assert.ok(allowedGroups.has(item.group), `Music and chart data must exclude unrelated groups: ${item.group}`);
  }
});

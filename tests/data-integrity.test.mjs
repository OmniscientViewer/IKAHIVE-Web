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
  assert.equal(typeof music, "object");
  assert.equal(typeof awards, "object");
  assert.equal(typeof views, "object");
});

test("KiiiKiii digital singles and remix have independent release records and official covers", () => {
  const { albums } = loadJson("data/music-archive.json");
  assert.equal(new Set(albums.map((album) => album.id)).size, albums.length);
  for (const [id, date, titles] of [
    ["kiii-idome-single", "2025-02-24", ["I DO ME"]],
    ["kiii-tomefromme", "2025-11-04", ["To Me From Me (Prod. TABLO)"]],
    ["kiii-dancing-remix", "2025-08-20", ["DANCING ALONE ('90s Ver.)", "DANCING ALONE ('00s Ver.)", "DANCING ALONE ('10s Ver.)", "DANCING ALONE ('20s Ver.)"]],
  ]) {
    const album = albums.find((item) => item.id === id);
    assert.ok(album, id);
    assert.equal(album.released, date);
    assert.equal(album.group, "KiiiKiii");
    assert.equal(album.lane, "group");
    assert.deepEqual(album.tracks.map((track) => track.title), titles);
    assert.equal(album.tracks.filter((track) => track.title_track).length, 1);
    assert.ok(album.tracks.every((track) => track.lyrics && track.composer && track.arranger));
    const cover = readFileSync(path.join(root, "public", album.cover));
    assert.deepEqual([...cover.subarray(0, 3)], [255, 216, 255]);
  }
  assert.ok(albums.find((album) => album.id === "kiii-uncut").tracks.some((track) => track.title === "I Do Me"));
  assert.ok(albums.find((album) => album.id === "kiii-delulu").tracks.some((track) => track.title === "To Me From Me"));
});

test("full-group OST and collaborations are not hidden in individual member tabs", () => {
  const { albums } = loadJson("data/music-archive.json");
  for (const [id, group, memberCount] of [["kiii-goon", "KiiiKiii", 5], ["ive-allnight", "IVE", 6]]) {
    const album = albums.find((item) => item.id === id);
    assert.ok(album, id);
    assert.equal(album.group, group);
    assert.equal(album.lane, "group");
    assert.equal(album.members.length, memberCount);
    assert.ok(album.participation);
  }
});

test("trend controls have a real separate scrubber and explicit mobile selection", () => {
  const trend = readFileSync(path.join(root, "app/Trend.tsx"), "utf8");
  const css = readFileSync(path.join(root, "app/trend.css"), "utf8");
  const mobile = readFileSync(path.join(root, "app/MobileView.tsx"), "utf8");
  assert.match(trend, /className="ikh-scrubber"/);
  assert.match(trend, /cursor===null/);
  assert.match(css, /\.ikh-plot svg\{[^}]*pointer-events:none/);
  assert.doesNotMatch(css, /\.ikh-plot input\{opacity:0/);
  assert.match(mobile, /backdropPress\.current&&event\.target===event\.currentTarget/);
  assert.match(mobile, /sheet && !filterOpen/);
});

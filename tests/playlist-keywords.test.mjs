import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { PLAYLIST_PALETTE, playlistColor, playlistPaletteIndex, playlistTags, matchesPlaylist } =
  await import("../app/playlists.ts");
hook.deregister();

const root = path.resolve(import.meta.dirname, "..");
const datasetPath = path.join(root, "data", "youtube-playlists.json");
const dataset = existsSync(datasetPath) ? JSON.parse(readFileSync(datasetPath, "utf8")) : null;

test("the palette is the approved eight low-saturation colours", () => {
  assert.deepEqual([...PLAYLIST_PALETTE], [
    "#B8A7E8", "#9DBDE8", "#A3D5C4", "#D9A6BA", "#E4B49B", "#B4C6A1", "#DCCB91", "#A6AFE1",
  ]);
});

test("a playlist keeps the same colour across reloads and platforms", () => {
  const ids = ["PLabc123", "PLxyz789", "PL가을의온도", "PL_series_1"];
  for (const id of ids) {
    assert.equal(playlistColor(id), playlistColor(id));
    assert.equal(playlistPaletteIndex(id), playlistPaletteIndex(id));
    assert.ok(PLAYLIST_PALETTE.includes(playlistColor(id)));
  }
  // A different id is allowed to collide, but the mapping itself must not drift.
  assert.equal(playlistColor("PLabc123"), PLAYLIST_PALETTE[playlistPaletteIndex("PLabc123")]);
});

test("playlist keywords never appear on shorts", () => {
  const tags = [{ id: "PL1", title: "가을의 온도" }];
  assert.deepEqual(playlistTags({ yt_playlists: tags }), tags);
  assert.deepEqual(playlistTags({ yt_playlists: tags, shorts: true }), []);
});

test("duplicate or empty playlist entries collapse to one keyword", () => {
  const tags = playlistTags({
    yt_playlists: [
      { id: "PL1", title: "가을의 온도" },
      { id: "PL1", title: "가을의 온도" },
      { id: "", title: "broken" },
      { id: "PL2", title: "" },
    ],
  });
  assert.deepEqual(tags, [{ id: "PL1", title: "가을의 온도" }]);
});

test("a video can belong to several playlists and the filter matches each of them", () => {
  const video = { yt_playlists: [{ id: "PL1", title: "A" }, { id: "PL2", title: "B" }] };
  assert.equal(matchesPlaylist(video, "PL1"), true);
  assert.equal(matchesPlaylist(video, "PL2"), true);
  assert.equal(matchesPlaylist(video, "PL3"), false);
  assert.equal(matchesPlaylist(video, null), true, "no filter shows everything");
});

test("the published dataset only contains API-derived playlists with real membership", () => {
  if (!dataset) return;
  assert.equal(dataset.provider, "youtube-data-api");
  const ids = new Set();
  for (const playlist of dataset.playlists) {
    assert.match(playlist.id, /^[A-Za-z0-9_-]{10,}$/);
    assert.ok(playlist.title.trim().length > 0);
    assert.ok(!playlist.id.startsWith("UU"), "uploads lists are not a classification");
    assert.ok(!playlist.id.startsWith("LL"), "liked-video lists are not a classification");
    assert.ok(playlist.videos.length >= 2);
    assert.ok(!ids.has(playlist.id), `duplicate playlist ${playlist.id}`);
    ids.add(playlist.id);
  }
});

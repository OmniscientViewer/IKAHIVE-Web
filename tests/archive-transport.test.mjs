import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packArchiveContents, unpackArchiveContents } from "../app/archive-transport.ts";

const source = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
const contents = source.filter((item) => item.type === "contents" || item.type === "shorts").map((item) => ({
  date: item.date ?? item.published_at,
  title: item.title,
  member: item.member ?? (item.members.length > 0 ? item.members.join(", ") : null),
  group: item.group,
  video_id: item.video_id ?? item.id,
  duration: item.duration ?? null,
  thumbnail_url: item.thumbnail_url ?? item.thumbnail,
  category: item.category ?? (item.group === "KiiiKiii" ? "Kiiiword" : "IVE'S WEEK"),
  bucket: item.bucket ?? null,
  published_at: item.published_at,
  description: item.description ?? item.content ?? null,
  shorts: item.shorts ?? item.type === "shorts",
  shorts_bucket: item.shorts_bucket ?? null,
  url: item.url,
  channel: item.channel ?? null,
  era_tags: item.era_tags ?? null,
  playlists: item.playlists ?? null,
}));

function wireRoundTrip(value) {
  return unpackArchiveContents(JSON.parse(JSON.stringify(packArchiveContents(value))));
}

test("all current contents/shorts records survive transport, including descriptions and order", () => {
  const packed = packArchiveContents(contents);
  assert.equal(packed.kind, "table-v1");
  assert.ok(packed.dictionary.length > 0);
  assert.deepEqual(wireRoundTrip(contents), contents);
});

test("packed archive is smaller than the original object payload", () => {
  const packed = packArchiveContents(contents);
  assert.ok(Buffer.byteLength(JSON.stringify(packed)) < Buffer.byteLength(JSON.stringify(contents)));
});

test("dictionary numbers cannot change durations, nulls or playlist values", () => {
  const sample = {
    title: '$123 & </script>\n한글🎵 "quote"',
    group: "KiiiKiii", member: "키야", date: null,
    video_id: "duplicate_id", duration: 0, thumbnail_url: null,
    description: "반복 설명: 00:01 ~ 10:20",
    category: "Official", shorts: true, playlists: ["0", "$123", "IZ*ONE"], era_tags: [],
  };
  const rows = Array.from({length: 32}, (_, index) => ({...sample, duration: index % 2 === 0 ? null : index}));
  assert.equal(packArchiveContents(rows).kind, "table-v1");
  assert.deepEqual(wireRoundTrip(rows), rows);
});

test("small and empty payloads can use original objects", () => {
  assert.deepEqual(wireRoundTrip([]), []);
  assert.deepEqual(wireRoundTrip(contents.slice(0, 3)), contents.slice(0, 3));
});

test("mismatched record schemas or undefined fields fall back without dropping data", () => {
  const changed = contents.slice(0, 32).map((item) => ({...item}));
  delete changed[1].description;
  assert.equal(packArchiveContents(changed).kind, "raw");
  assert.deepEqual(unpackArchiveContents(packArchiveContents(changed)), changed);
  const omitted = contents.slice(0, 32).map((item) => ({...item, description: undefined}));
  assert.equal(packArchiveContents(omitted).kind, "raw");
  assert.deepEqual(unpackArchiveContents(packArchiveContents(omitted)), omitted);
});

test("a newly added field is preserved without a hard-coded whitelist", () => {
  const changed = contents.slice(0, 32).map((item, index) => ({...item, extra: {rank:index, label:"future"}}));
  assert.equal(packArchiveContents(changed).kind, "table-v1");
  assert.deepEqual(wireRoundTrip(changed), changed);
});

test("transport supports 10,000 records without pagination or dropped descriptions", () => {
  const bigger = Array.from({length: 10000}, (_, index) => ({
    ...contents[index % contents.length],
    video_id: "synthetic-" + index,
  }));
  assert.equal(packArchiveContents(bigger).kind, "table-v1");
  assert.deepEqual(wireRoundTrip(bigger), bigger);
});

test("URL templates restore matching, irregular and null values exactly", () => {
  const rows = Array.from({ length: 20 }, (_, n) => ({
    video_id: n % 2 ? `id-${n}` : "duplicate-id",
    url: `https://www.youtube.com/watch?v=${n % 2 ? `id-${n}` : "duplicate-id"}`,
  }));
  rows[3] = { video_id: "id-3", url: null };
  rows[5] = { video_id: "id-5", url: "https://example.com/other" };
  rows[7] = { video_id: "id-7", url: "" };
  const expected = structuredClone(rows);
  assert.equal(packArchiveContents(rows).templates.length, 1);
  assert.deepEqual(wireRoundTrip(expected), rows);
});

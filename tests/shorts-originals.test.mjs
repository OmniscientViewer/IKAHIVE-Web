import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

function loadJson(relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
}

const contents = loadJson("contents.json");
const links = loadJson("data/shorts-originals.json").links ?? {};
const byId = new Map(contents.filter((item) => item.video_id).map((item) => [item.video_id, item]));

function normalizeTitle(title) {
  return (title ?? "")
    .replace(/^\s*(?:\[[^\]]*\]|【[^】]*】)\s*/, "")
    .replace(/#shorts?\b|\[shorts?\]|\(shorts?\)|#쇼츠/gi, " ")
    .toLowerCase()
    .replace(/[^0-9a-z가-힣]+/g, " ")
    .trim();
}

test("every linked Short exists and is a Short", () => {
  for (const shortId of Object.keys(links)) {
    const short = byId.get(shortId);
    assert.ok(short, `unknown Short ${shortId}`);
    assert.equal(short.shorts, true, `${shortId} is not a Short`);
  }
});

test("every original exists, is a full video, and is not the Short itself", () => {
  for (const [shortId, link] of Object.entries(links)) {
    assert.ok(link.video_id, `${shortId} has no original id`);
    assert.notEqual(link.video_id, shortId, `${shortId} links to itself`);
    const original = byId.get(link.video_id);
    assert.ok(original, `${shortId} links to unknown video ${link.video_id}`);
    assert.notEqual(original.shorts, true, `${shortId} links to another Short`);
  }
});

test("the stored title is the original's own title", () => {
  for (const [shortId, link] of Object.entries(links)) {
    assert.equal(link.title, byId.get(link.video_id).title, `${shortId} title drifted`);
  }
});

test("a description link is really in the description", () => {
  for (const [shortId, link] of Object.entries(links)) {
    if (link.source !== "description") continue;
    assert.match(
      byId.get(shortId).description ?? "",
      new RegExp(`(watch\\?v=|youtu\\.be/|/shorts/|/embed/)${link.video_id}`),
      `${shortId} does not mention ${link.video_id}`
    );
  }
});

test("a title link matches the channel and the normalised title", () => {
  for (const [shortId, link] of Object.entries(links)) {
    if (link.source !== "title") continue;
    const short = byId.get(shortId);
    const original = byId.get(link.video_id);
    assert.equal(original.channel, short.channel, `${shortId} crossed channels`);
    assert.equal(normalizeTitle(original.title), normalizeTitle(short.title), `${shortId} title differs`);
    assert.ok((original.duration ?? 0) >= 60, `${shortId} original is too short to be the full video`);
  }
});

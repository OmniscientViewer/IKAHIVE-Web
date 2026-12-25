import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

function loadJson(relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
}

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { simplifiedDescription, originalHashtags } = await import("../app/description.ts");
hook.deregister();

const videos = loadJson("videos.json");
const catalog = loadJson("catalog.json");
const liveItems = catalog.filter((item) => item?.type === "berriz_live");
const byId = new Map(liveItems.map((item) => [item.id, item]));

test("every Berriz live record keeps a description field from the collector", () => {
  for (const video of videos) {
    assert.ok("description" in video, `${video.video_id} has no description field`);
    assert.equal(typeof video.description, "string", `${video.video_id} description is not text`);
  }
});

test("the catalog carries the stored Berriz description unchanged", () => {
  for (const video of videos) {
    const item = byId.get(video.video_id);
    assert.ok(item, `${video.video_id} missing from the catalog`);
    assert.equal(item.description, video.description, `${video.video_id} description was altered`);
    assert.equal(item.content, video.description, `${video.video_id} content was altered`);
  }
});

test("Berriz hashtags come from the stored text, in original spelling", () => {
  for (const video of videos) {
    const item = byId.get(video.video_id);
    assert.deepEqual(item.description_hashtags, video.description_hashtags ?? [], `${video.video_id} hashtags differ`);
    const expected = originalHashtags({ title: video.title, description: video.description });
    for (const tag of expected) {
      assert.ok(item.description_hashtags.includes(tag), `${video.video_id} lost ${tag}`);
    }
  }
});

test("a Berriz description with an original text is never blank in the client", () => {
  const written = videos.filter((video) => (video.description ?? "").trim() !== "");
  assert.ok(written.length > 0, "no Berriz description was recovered");
  for (const video of written) {
    assert.notEqual(simplifiedDescription(video.description), "", `${video.video_id} renders empty`);
  }
});

test("an official account mention survives the display cleanup", () => {
  const shown = simplifiedDescription("@IVEstarship");
  assert.equal(shown, "@IVEstarship");
});

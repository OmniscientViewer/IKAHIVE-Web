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
const { descriptionTagOnly, simplifiedDescription, originalHashtags } = await import("../app/description.ts");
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

test("the p8yXx2aNXMw Berriz row keeps its exact description and hashtags", () => {
  const video = videos.find((row) => row.video_id === "p8yXx2aNXMw");
  assert.ok(video, "the Berriz row that used to fail validation is missing");
  // YouTube reports this line as "#kya #키야 #berriz #live " (trailing space).
  const expected = "#kiiikiii #키키 #haum #하음\n#kya #키야 #berriz #live \n@KiiiKiii_starship";
  assert.equal(video.description, expected);
  assert.deepEqual(video.description_hashtags, ["#kiiikiii", "#키키", "#haum", "#하음", "#kya", "#키야", "#berriz", "#live"]);
  const item = byId.get("p8yXx2aNXMw");
  assert.ok(item, "the catalog lost the Berriz row");
  assert.equal(item.description, expected);
  assert.equal(item.content, expected);
  assert.deepEqual(item.description_hashtags, video.description_hashtags);
  const uploader = loadJson("data/uploader-map.json").videos["p8yXx2aNXMw"];
  assert.equal(uploader.channel_id, "UCrc2h8rVQ8reval5l8bYzcw");
  assert.equal(uploader.channel, "전지적시청자의시점");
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

test("every Berriz description still shows its handle and states the hashtag-only source", () => {
  for (const video of videos) {
    const tags = originalHashtags({ title: video.title, description: video.description });
    const shown = descriptionTagOnly(simplifiedDescription(video.description), tags);
    assert.equal(shown.note, true, `${video.video_id} should be reported as hashtag-only`);
    if (shown.body) {
      assert.match(shown.body, /@[A-Za-z0-9._-]+|#\S/, `${video.video_id} kept nothing at all`);
    }
    for (const tag of tags) {
      assert.ok(!shown.body.includes(tag), `${video.video_id} repeats the chip ${tag} in the body`);
    }
  }
});

test("a description with real text keeps every line and gets no hashtag note", () => {
  const text = "#아이브\nIVE THE 1ST WORLD TOUR 안내\n공연 시간 18:00";
  const shown = descriptionTagOnly(text, ["#아이브"]);
  assert.equal(shown.note, false);
  assert.equal(shown.body, "IVE THE 1ST WORLD TOUR 안내\n공연 시간 18:00");
});

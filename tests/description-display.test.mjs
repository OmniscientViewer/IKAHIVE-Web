import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { descriptionTagOnly, simplifiedDescription, originalHashtags } = await import("../app/description.ts");
hook.deregister();

const root = path.resolve(import.meta.dirname, "..");
const contents = JSON.parse(readFileSync(path.join(root, "contents.json"), "utf8"));

test("promo blocks, SNS link lines and duplicates are hidden from the description", () => {
  const text = [
    "IVE(아이브) - INTRO + Girls Girls Girls",
    "",
    "Cast : 박희순, 문소리",
    "Music : 김용",
    "",
    "구독과 좋아요 부탁드립니다!",
    "IVE Official Twitter : https://twitter.com/IVEstarship",
    "https://www.instagram.com/IVEstarship",
    "Cast : 박희순, 문소리",
    "#2026가요대전30th #아이브",
  ].join("\n");
  const shown = simplifiedDescription(text);
  assert.match(shown, /Cast : 박희순, 문소리/);
  assert.match(shown, /Music : 김용/);
  assert.match(shown, /#2026가요대전30th/);
  assert.doesNotMatch(shown, /구독과 좋아요/);
  assert.doesNotMatch(shown, /twitter\.com/);
  assert.doesNotMatch(shown, /instagram\.com/);
  assert.equal(shown.match(/Cast : 박희순/g).length, 1, "repeated lines collapse");
});

test("the original description is never modified by display cleanup", () => {
  const record = contents.find((item) => (item.description ?? "").includes("instagram.com"));
  if (!record) return;
  const before = record.description;
  simplifiedDescription(record.description);
  assert.equal(record.description, before);
});

test("only hashtags present in the original text are shown, deduplicated", () => {
  const tags = originalHashtags({
    title: "#IVE #아이브 아이브 컴백",
    description: "#아이브 #IVE #2026가요대전30th #1234 https://example.com/#anchor",
  });
  assert.deepEqual(tags, ["#IVE", "#아이브", "#2026가요대전30th"]);
});

test("a description without hashtags produces no hashtag row", () => {
  assert.deepEqual(originalHashtags({ title: "plain title", description: "no tags here" }), []);
});

test("cleanup never empties a description that carried real content", () => {
  const text = "안녕하세요. 이번 영상은 무대 비하인드입니다.\n\n구독 좋아요!";
  assert.equal(simplifiedDescription(text), "안녕하세요. 이번 영상은 무대 비하인드입니다.");
  assert.equal(simplifiedDescription(""), "");
  assert.equal(simplifiedDescription(null), "");
});

test("a hashtag-only description hands the tags to the chips and keeps the rest", () => {
  const text = "#ive #아이브 #gaeul #가을 #berriz #live\n@IVEstarship";
  const shown = descriptionTagOnly(text, originalHashtags({ description: text }));
  assert.deepEqual(shown, { body: "@IVEstarship", note: true });
});

test("a longer tag never hides behind a shorter one", () => {
  const text = "#christmas #christmaseve #크리스마스이브";
  const shown = descriptionTagOnly(text, originalHashtags({ description: text }));
  assert.equal(shown.body, "");
  assert.equal(shown.note, true);
});

test("text mixed with hashtags keeps its words and drops only the chips", () => {
  const text = "261224 메리크리스마스❤️\n#ive #아이브";
  const shown = descriptionTagOnly(text, originalHashtags({ description: text }));
  assert.equal(shown.body, "261224 메리크리스마스❤️");
  assert.equal(shown.note, false);
});

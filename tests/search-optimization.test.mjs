import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchHaystack, matchesHaystack, matchesVideoQuery, toChoseong, searchTokens } from "../app/search.ts";

function video(fields = {}) {
  return {
    video_id: "test-video", title: "기본 영상", date: "2024-01-05",
    member: null, group: null, description: null, category: "Official",
    era_tags: [], playlists: [], ...fields,
  };
}

test("one query keeps aliases, initials, Latin-key typo and all-token semantics", () => {
  const sample = video({ title: "LOVE DIVE 무대", member: "안유진", group: "IVE" });
  for (const query of ["안유진", "yujin", "ユジン", "ㅇㅇㅈ", "dksdbwls", "dkdlqm", "러브다이브", "love dive", "IVE 2024", "안유진 LOVE DIVE"]) {
    assert.equal(matchesVideoQuery(sample, query), true, query);
  }
  for (const query of ["IVE 없는단어xyz", "IVE 2025", "장원영"]) {
    assert.equal(matchesVideoQuery(sample, query), false, query);
  }
  assert.deepEqual(searchTokens(" 안유진 Love Dive 2024 "), ["안유진", "lovedive", "2024"]);
  assert.equal(toChoseong("안유진 🌙 2024"), "ㅇㅇㅈ 🌙 2024");
});

test("distinct records with the same ID do not borrow another record's search metadata", () => {
  const first = video({ description: "이전설명문자", group: "IVE", category: "Cover" });
  const second = video({ description: "최신설명문자", group: "KiiiKiii", category: "Concert" });
  assert.equal(matchesVideoQuery(first, "이전설명문자"), true);
  assert.equal(matchesVideoQuery(second, "이전설명문자"), false);
  assert.equal(matchesVideoQuery(second, "최신설명문자"), true);
  assert.equal(matchesVideoQuery(second, "키키 Concert"), true);
  assert.equal(matchesVideoQuery(second, "IVE Cover"), false);
});

test("same-record edits invalidate description, group, category, title, date and member caches", () => {
  const sample = video({ description: "이전설명문자", group: "IVE", member: "리즈", category: "Cover" });
  assert.equal(matchesVideoQuery(sample, "이전설명문자 IVE Cover 리즈 2024"), true);
  Object.assign(sample, { description: "최신설명문자", group: "KiiiKiii", category: "Concert", title: "변경제목문자", date: "2025-11-11", member: "키야" });
  assert.equal(matchesVideoQuery(sample, "최신설명문자 키키 Concert 변경제목문자 2025 키야"), true);
  for (const query of ["이전설명문자", "IVE", "Cover", "리즈", "2024", "기본 영상"]) {
    assert.equal(matchesVideoQuery(sample, query), false, query);
  }
});

test("in-place edits to era tags and playlists invalidate the searchable document", () => {
  const sample = video();
  assert.equal(matchesVideoQuery(sample, "아이즈원"), false);
  sample.era_tags.push("IZ*ONE");
  assert.equal(matchesVideoQuery(sample, "아이즈원"), true);
  sample.era_tags.length = 0;
  assert.equal(matchesVideoQuery(sample, "아이즈원"), false);
  sample.playlists.push("레이(데뷔 전)");
  assert.equal(matchesVideoQuery(sample, "데뷔전 레이"), true);
  sample.playlists[0] = "장원영(IZ*ONE)";
  assert.equal(matchesVideoQuery(sample, "아이즈원 장원영"), true);
  assert.equal(matchesVideoQuery(sample, "데뷔전 레이"), false);
});

test("extra labels are compared by element, not by comma-joined cache keys", () => {
  const sample = video();
  const extras = ["alpha,beta"];
  const previous = buildSearchHaystack(sample, extras);
  extras.splice(0, 1, "alpha", "beta");
  const changed = buildSearchHaystack(sample, extras);
  assert.notEqual(previous, changed);
  assert.ok(previous.includes("alpha,beta"));
  assert.ok(changed.includes("alpha | beta"));
  extras.splice(0, 2, "new-label");
  assert.equal(matchesVideoQuery(sample, "new-label", extras), true);
  assert.equal(matchesVideoQuery(sample, "alpha", extras), false);
});

test("year and short Latin/Korean boundaries do not introduce substring false positives", () => {
  assert.equal(matchesHaystack("2024 | live | unrelated", "2024"), true);
  assert.equal(matchesHaystack("12024 | live | unrelated", "2024"), false);
  assert.equal(matchesHaystack("live", "ive"), false);
  assert.equal(matchesHaystack("아이브가을날", "가을"), false);
  assert.equal(matchesHaystack("foo+bar", "foo+bar"), true);
  assert.equal(matchesHaystack("fooobar", "foo+bar"), false);
  assert.equal(matchesHaystack("anything", "   "), true);
});

test("many different queries and an overlong query do not change matching behavior", () => {
  const sample = video({ title: "specialword " + "z".repeat(520) });
  for (let i = 0; i < 80; i++) assert.equal(matchesVideoQuery(sample, "absentquery" + i), false);
  assert.equal(matchesVideoQuery(sample, "specialword"), true);
  assert.equal(matchesVideoQuery(sample, "z".repeat(520)), true);
  assert.equal(matchesVideoQuery(sample, "z".repeat(521)), false);
});

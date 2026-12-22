import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { matchesVideoQuery } from "../app/search.ts";

const root = path.resolve(import.meta.dirname, "..");
const contents = JSON.parse(readFileSync(path.join(root, "contents.json"), "utf8"));

test("contents pagination is 30 per page and shorts pagination is 24", () => {
  const pager = readFileSync(path.join(root, "app/list-pager.tsx"), "utf8");
  assert.match(pager, /VIDEO_PAGE_SIZE = 30/);
  assert.match(pager, /SHORTS_PAGE_SIZE = 24/);
  const official = contents.filter((item) => !item.shorts);
  const pages = Math.max(1, Math.ceil(official.length / 30));
  assert.equal(official.slice(0, 30).length, 30);
  assert.ok(official.slice((pages - 1) * 30).length > 0);
});

test("unified search matches Korean member names, aliases, and choseong", () => {
  const yujin = contents.find((item) => (item.member || "").includes("안유진") || item.title.includes("안유진"));
  assert.ok(yujin);
  assert.equal(matchesVideoQuery(yujin, "안유진"), true);
  assert.equal(matchesVideoQuery(yujin, "Yujin"), true);
  assert.equal(matchesVideoQuery({ ...yujin, member: "안유진" }, "ㅇㅇㅈ"), true);
  assert.equal(matchesVideoQuery(yujin, "아이브"), true);
  assert.equal(matchesVideoQuery(yujin, "존재하지않는검색어xyz"), false);
});

test("search tokens require every word to match", () => {
  const sample = contents.find((item) => item.group === "IVE" && item.title);
  assert.ok(sample);
  assert.equal(matchesVideoQuery(sample, "IVE"), true);
  assert.equal(matchesVideoQuery(sample, "IVE 존재하지않는단어xyz"), false);
});

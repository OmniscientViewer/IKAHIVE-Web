import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const notes = JSON.parse(readFileSync(path.join(root, "data/release-notes.json"), "utf8"));

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { sectionsForPlatform } = await import("../app/release-notes-model.ts");
hook.deregister();

const CATEGORIES = new Set([
  "신규 기능",
  "시청 환경",
  "화면 및 사용성",
  "콘텐츠 및 데이터",
  "자동 수집 및 동기화",
  "안정성 개선",
  "Android 앱",
]);
const PLATFORMS = new Set(["common", "pc", "mobile", "android"]);

test("every release is dated in KST order with no internals", () => {
  const periods = notes.releases.map((release) => release.period);
  assert.deepEqual([...periods].sort().reverse(), periods, "newest release comes first");
  for (const period of periods) assert.match(period, /^\d{4}\.\d{2}\.\d{2}$/);
  assert.match(notes.status.updated_at, /\+09:00$/);
});

test("items follow the published format: bold feature name plus one sentence", () => {
  for (const release of notes.releases) {
    for (const section of release.sections) {
      assert.ok(CATEGORIES.has(section.heading), `unknown category: ${section.heading}`);
      assert.ok(PLATFORMS.has(section.platform ?? "common"), `unknown platform: ${section.platform}`);
      assert.ok(section.items.length > 0, "empty section");
      for (const item of section.items) {
        assert.ok(item.label && item.label.trim(), "every item names a feature");
        assert.ok(item.text.trim().endsWith("."), `unfinished sentence: ${item.text}`);
        assert.ok(item.text.length <= 90, `too long for one line: ${item.text}`);
      }
    }
  }
});

function publishedText() {
  const lines = [];
  for (const release of notes.releases) {
    lines.push(release.title, release.version);
    for (const section of release.sections) {
      lines.push(section.heading);
      for (const item of section.items) lines.push(`${item.label} ${item.text}`);
    }
  }
  return lines.join("\n");
}

test("no build numbers, commits, quota or certificate details reach the public notes", () => {
  const text = publishedText();
  assert.doesNotMatch(text, /\b[0-9a-f]{7,40}\b/, "commit hash leaked");
  assert.doesNotMatch(text, /\b(?:QA|LAB|Beta)\b/);
  assert.doesNotMatch(text, /versionCode|빌드 번호|APK|인증서|서명|할당량|quota|PR #|Issue #|#\d+/);
  assert.doesNotMatch(text, /자동 수집 업데이트/, "daily collection logs are not public notes");
  assert.doesNotMatch(text, /개발자 노트/);
});

test("PC sees common and PC sections only", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.25");
  const scopes = sectionsForPlatform(release.sections, "pc").map((section) => section.platform ?? "common");
  assert.deepEqual(scopes, ["common", "common", "pc"]);
  assert.equal(scopes.includes("mobile"), false);
  assert.equal(scopes.includes("android"), false);
});

test("mobile web never claims a PC-only change and keeps its own", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.24");
  const shown = sectionsForPlatform(release.sections, "mobile");
  const headings = shown.flatMap((section) => section.items.map((item) => item.label));
  assert.ok(headings.includes("전체 화면"), "mobile-only items are listed");
  assert.equal(headings.includes("대형 화면"), false, "PC-only items stay on PC");
  const pcOnly = release.sections.filter((section) => section.platform === "pc").flatMap((section) => section.items.map((i) => i.label));
  for (const label of pcOnly) assert.equal(headings.includes(label), false);
});

test("Android shares the common history and its own sections", () => {
  const seen = new Set();
  for (const release of notes.releases) {
    for (const section of sectionsForPlatform(release.sections, "android")) {
      seen.add(section.platform ?? "common");
      assert.notEqual(section.platform, "pc");
      assert.notEqual(section.platform, "mobile");
    }
  }
  assert.deepEqual([...seen].sort(), ["android", "common"]);
});

test("merged and dropped work is not advertised", () => {
  const text = publishedText();
  assert.doesNotMatch(text, /개발자 노트|중간 빌드|테스트 \d+개/);
  assert.doesNotMatch(text, /정식 앱 출시|다운로드 지원/, "an unreleased app is not announced");
  assert.doesNotMatch(text, /댓글 (?:입력|등록|목록)/, "removed comment features stay removed");
});

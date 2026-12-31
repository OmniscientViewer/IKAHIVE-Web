import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";

const root = path.resolve(import.meta.dirname, "..");
const raw = JSON.parse(readFileSync(path.join(root, "data/release-notes.json"), "utf8"));
// The collector appends its own daily log to the same file; release_notes.py marks
// those entries internal so the public history stays curated.
const notes = { ...raw, releases: raw.releases.filter((release) => release.internal !== true) };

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
  assert.doesNotMatch(text, /versionCode|빌드 번호|APK|인증서|서명|할당량|quota|Issue #/);
  assert.doesNotMatch(text, /자동 수집 업데이트/, "daily collection logs are not public notes");
});

test("PC sees common and PC sections only", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.25");
  const scopes = sectionsForPlatform(release.sections, "pc").map((section) => section.platform ?? "common");
  assert.deepEqual(scopes, ["common", "common", "pc"]);
  assert.equal(scopes.includes("mobile"), false);
  assert.equal(scopes.includes("android"), false);
});

test("every shell that lost the entries claims the removal as common work", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.25");
  for (const platform of ["pc", "mobile", "android"]) {
    const labels = sectionsForPlatform(release.sections, platform).flatMap((section) => section.items.map((item) => item.label));
    assert.ok(labels.includes("YouTube 보기"), `${platform} lost the same button`);
    assert.ok(labels.includes("좋아요·공유"), `${platform} lost the same entries`);
  }
  const youtube = release.sections.flatMap((section) => section.items).find((item) => item.label === "YouTube 보기");
  assert.equal(release.sections.find((section) => section.items.includes(youtube)).platform, "common");
});

test("the Shorts original behaves differently on web and in the app", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.24");
  const item = (platform) =>
    sectionsForPlatform(release.sections, platform).flatMap((section) => section.items).find((entry) => entry.label === "쇼츠 원본");
  assert.equal(item("pc"), undefined, "the PC console opens the original inline, not through a note");
  assert.match(item("mobile").text, /YouTube에서 열립니다/);
  assert.match(item("android").text, /앱 안에서/);
});

test("playback recovery is a scope-corrected common feature", () => {
  const release = notes.releases.find((entry) => entry.period === "2026.12.24");
  const common = release.sections.find((section) => (section.platform ?? "common") === "common");
  assert.ok(common.items.some((item) => item.label === "재생 오류"), "PC, mobile web and Android all recover");
  const pcOnly = release.sections.filter((section) => section.platform === "pc").flatMap((section) => section.items.map((item) => item.label));
  assert.equal(pcOnly.includes("재생 오류"), false, "recovery is not a PC-only claim");
});

test("the latest approved Android release has the corresponding published notes", () => {
  const manifest = JSON.parse(readFileSync(path.join(root, "data/app-release.json"), "utf8"));
  assert.equal(manifest.status, "approved");
  // Web releases ship ahead of the APK, so the manifest entry is found, not assumed newest.
  const appRelease = notes.releases.find(
    (release) => release.version === manifest.version && release.period === manifest.released_at.replaceAll("-", ".")
  );
  assert.ok(appRelease, "the approved APK release keeps its notes");
  assert.equal(appRelease.pending, false);
  assert.ok(notes.releases.some((entry) => entry.period === "2026.12.26" && entry.version === "1.0.0" && entry.pending === false), "preserve the original public release");
  for (const release of notes.releases.filter((entry) => entry.period !== "2026.12.25")) assert.notEqual(release.pending, true);
});

test("no feature sentence is published twice", () => {
  const seen = new Map();
  for (const release of notes.releases) {
    for (const section of release.sections) {
      for (const item of section.items) {
        const key = `${item.label}::${item.text}`;
        assert.equal(seen.has(key), false, `duplicate note: ${key}`);
        seen.set(key, release.period);
      }
    }
  }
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
  assert.doesNotMatch(text, /중간 빌드|테스트 \d+개/);
  assert.doesNotMatch(text, /정식 앱 출시|다운로드 지원/, "an unreleased app is not announced");
  assert.doesNotMatch(text, /댓글 (?:입력|등록|목록)/, "removed comment features stay removed");
});

test("the roadmap names a known status and a reason for every task", () => {
  const STATUSES = new Set(["done", "in_progress", "verifying", "planned", "needs_user"]);
  assert.ok(Array.isArray(notes.roadmap) && notes.roadmap.length > 0, "the developer notes carry a roadmap");
  for (const task of notes.roadmap) {
    assert.ok(task.title && task.title.trim(), "every task has a title");
    assert.ok(STATUSES.has(task.status), `unknown roadmap status: ${task.status}`);
    assert.ok(task.items.length > 0, `${task.title} has no items`);
    for (const item of task.items) assert.ok(item.trim().endsWith("."), `unfinished roadmap line: ${item}`);
  }
  const loader = readFileSync(path.join(root, "app", "release-notes.ts"), "utf8");
  assert.match(loader, /ROADMAP_STATUSES\.includes/, "unknown statuses are dropped before rendering");
});

const downloadLabel = /aria-label=(?:\{ui\()?"앱 다운로드"\)?\}/;

test("the notes icon sits immediately left of the app-download button on every layout", () => {
  const gallery = readFileSync(path.join(root, "app", "gallery.tsx"), "utf8");
  const notesAt = gallery.search(/aria-label=\{ui\("개발자 노트"\)\}/);
  const downloadOffset = gallery.slice(notesAt).search(downloadLabel);
  const downloadAt = downloadOffset > 0 ? notesAt + downloadOffset : -1;
  assert.ok(notesAt > 0 && downloadAt > notesAt, "the desktop toolbar keeps the notes icon before the download link");
  const desktopButton = gallery.slice(notesAt, gallery.indexOf("</button>", notesAt));
  assert.match(desktopButton, /className=\{`[^`]*h-9 w-9/, "the desktop notes icon shares the 36px touch target");
  assert.match(desktopButton, /icon-tool utility-icon/, "the desktop notes icon reuses the shared tool class");
  assert.match(desktopButton, /<MegaphoneMark/, "the desktop notes icon draws the megaphone glyph");
  const afterNotes = gallery.indexOf("</button>", notesAt) + "</button>".length;
  assert.match(gallery.slice(afterNotes, downloadAt), /^\s*<Link\s+href="\/download"\s*$/, "only the download link follows the notes icon");

  const mobile = readFileSync(path.join(root, "app", "MobileView.tsx"), "utf8");
  const mobileNotesAt = mobile.indexOf('<UtilityTabButton active={false} label={ui("개발자 노트")} icon="notice" onClick={onOpenReleaseNotes} />');
  const mobileDownloadAt = mobileNotesAt + mobile.slice(mobileNotesAt).search(downloadLabel);
  assert.ok(mobileNotesAt > 0 && mobileDownloadAt > mobileNotesAt, "the mobile utility row keeps the notes icon before the download link");
  const between = mobile.slice(mobile.indexOf("/>", mobileNotesAt) + 2, mobileDownloadAt);
  assert.match(between, /^\s*<Link\s+href="\/download"\s*$/, "only the download link follows the mobile notes icon");
  const downloadClass = /className="([^"]*)"/.exec(mobile.slice(mobileDownloadAt, mobile.indexOf("</Link>", mobileDownloadAt)))[1];
  assert.match(downloadClass, /h-8 w-8/, "the mobile download link keeps its 32px box");
  const utility = mobile.slice(mobile.indexOf("function UtilityTabButton"), mobile.indexOf("function UtilityTabButton") + 1200);
  assert.match(utility, /h-8 w-8/, "the mobile utility buttons share the same 32px box");
});

test("the five top menus stay untouched", () => {
  const mobile = readFileSync(path.join(root, "app", "MobileView.tsx"), "utf8");
  const dock = readFileSync(path.join(root, "app", "OneUiDock.tsx"), "utf8");
  const menus = ["Contents", "Shorts", "Live", "Fan Contents", "Chart & Awards"];
  for (const label of menus) {
    assert.ok(mobile.includes(`label="${label}"`) || mobile.includes(`label={ui("${label}")}`), `${label} stays in the mobile menu`);
  }
  for (const label of menus.filter((label) => label !== "Chart & Awards")) {
    assert.ok(dock.includes(`"${label}"`), `${label} stays in the dock menu`);
  }
  assert.ok(dock.includes('"Chart & Awards"'), "Chart & Awards stays in the dock menu");
});

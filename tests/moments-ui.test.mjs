import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/app/")) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const members = await import("../app/moments/moments-members.ts");
const search = await import("../app/moments/moments-search.ts");
const slideshow = await import("../app/moments/moments-slideshow.ts");
const theme = await import("../app/moments/moments-theme.ts");
const i18n = await import("../app/moments/moments-i18n.ts");
const catalogModule = await import("../app/moments/moments-catalog.ts");
hook.deregister();

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const dataset = read("data/moments/photos.json");
const registry = read("data/moments/permission-registry.json");
const catalog = catalogModule.buildCatalog(dataset, registry, new Date("2026-12-27T03:00:00Z"));

test("the member roster stays aligned with IVE and KiiiKiii", () => {
  assert.deepEqual(members.GROUP_ORDER, ["IVE", "KiiiKiii"]);
  assert.equal(members.membersOf("IVE").length, 6);
  assert.equal(members.membersOf("KiiiKiii").length, 5);
  for (const member of members.MOMENTS_MEMBERS) {
    assert.match(member.color, /^#[0-9a-f]{6}$/i);
    assert.ok(member.english);
    assert.equal(members.canonicalMember(member.name), member.name);
    assert.equal(members.canonicalMember(member.english), member.name);
    assert.equal(members.memberName(member.name, "en"), member.english);
    assert.equal(members.memberName(member.name, "ko"), member.name);
  }
});

test("group detection needs a real word boundary", () => {
  assert.equal(members.detectGroup("LIVE 무대"), null);
  assert.equal(members.detectGroup("GIVE AWAY"), null);
  assert.equal(members.detectGroup("IVE 컴백"), "IVE");
  assert.equal(members.detectGroup("아이브 컴백"), "IVE");
  assert.equal(members.detectGroup("KiiiKiii 데뷔"), "KiiiKiii");
  assert.equal(members.detectGroup("키키 데뷔"), "KiiiKiii");
  assert.equal(members.detectGroup("KIIIKIII"), "KiiiKiii");
});

test("Korean and English member search resolve to tagged posts", () => {
  for (const [query, member] of [["키야", "키야"], ["Kiya", "키야"], ["Wonyoung", "장원영"], ["장원영", "장원영"]]) {
    const hits = search.searchPosts(catalog.posts, query);
    assert.ok(hits.length > 0, query);
    assert.ok(hits.every((post) => post.members.includes(member)), query);
  }
});

test("search operators filter group, source, member and dates", () => {
  const parsed = search.parseQuery("group:IVE source:instagram member:가을 after:2026-12-01 before:2026-12-31");
  assert.equal(parsed.group, "IVE");
  assert.equal(parsed.source, "instagram");
  assert.equal(parsed.member, "가을");
  assert.equal(parsed.after, "2026-12-01");
  assert.equal(parsed.before, "2026-12-31");
  assert.equal(parsed.text, "");
  assert.deepEqual(search.activeQueryChips(parsed).map((chip) => chip.field), ["group", "member", "source", "after", "before"]);

  assert.equal(search.searchPosts(catalog.posts, "source:x").length, 8);
  assert.equal(search.searchPosts(catalog.posts, "group:IVE").length, 13);
  const ranged = search.searchPosts(catalog.posts, "member:가을 after:2026-12-01");
  assert.ok(ranged.every((post) => post.members.includes("가을") && post.date >= "2026-12-01"));
  assert.equal(search.searchPosts(catalog.posts, "LIVE").length, 0);
  assert.equal(search.searchPosts(catalog.posts, "#JIYU").length, catalog.posts.filter((post) => post.hashtags.includes("#JIYU")).length);
  assert.equal(search.searchPosts(catalog.posts, "@kiii_kiii").length, catalog.posts.filter((post) => post.account === "kiii_kiii").length);
});

test("haystack keeps group, members, hashtags and account searchable", () => {
  const post = catalog.posts.find((row) => row.account === "kiii_kiii");
  const haystack = search.searchHaystack(post);
  assert.ok(haystack.includes("KiiiKiii"));
  assert.ok(haystack.includes(post.caption));
  assert.ok(haystack.includes(post.account));
  assert.ok(haystack.includes(members.memberEnglish(post.members[0])));
});

test("filter state accepts an empty query and returns the newest row first", () => {
  const parsed = search.parseQuery("");
  assert.equal(parsed.group, null);
  assert.equal(search.matchesQuery(catalog.posts[0], parsed), true);
  assert.equal(search.scorePost(catalog.posts[0], parsed), 0);
  assert.equal(search.searchPosts(catalog.posts, "").length, catalog.posts.length);
  assert.ok(catalog.posts[0].posted_at >= catalog.posts.at(-1).posted_at);
});

test("slideshow navigation wraps, clamps and preloads neighbours", () => {
  assert.equal(slideshow.clampIndex(-3, 5), 0);
  assert.equal(slideshow.clampIndex(99, 5), 4);
  assert.equal(slideshow.clampIndex(1, 0), 0);
  assert.equal(slideshow.stepIndex(0, 5, -1), 4);
  assert.equal(slideshow.stepIndex(4, 5, 1), 0);
  assert.equal(slideshow.stepIndex(0, 1, 1), 0);
  assert.equal(slideshow.navigationForKey(2, 5, "ArrowRight"), 3);
  assert.equal(slideshow.navigationForKey(2, 5, "ArrowLeft"), 1);
  assert.equal(slideshow.navigationForKey(2, 5, "Home"), 0);
  assert.equal(slideshow.navigationForKey(2, 5, "End"), 4);
  assert.equal(slideshow.navigationForKey(2, 5, "a"), null);
  assert.deepEqual(slideshow.preloadIndices(0, 5), [0, 1, 4]);
  assert.deepEqual(slideshow.slideState(4, 5), { index: 4, count: 5, hasPrev: true, hasNext: true, label: "5 / 5" });
  assert.equal(slideshow.slideState(0, 0).label, "0 / 0");
});

test("zoom and swipe stay inside the viewer limits", () => {
  assert.equal(slideshow.clampZoom(0.2), 1);
  assert.equal(slideshow.clampZoom(9), 3);
  assert.equal(slideshow.zoomBy(1, 1), 1.5);
  assert.equal(slideshow.zoomBy(3, 1), 3);
  assert.equal(slideshow.zoomBy(1, -1), 1);
  assert.equal(slideshow.swipeDirection(10), null);
  assert.equal(slideshow.swipeDirection(-80), 1);
  assert.equal(slideshow.swipeDirection(80), -1);
});

test("theme and locale persistence resolve stored values before system ones", () => {
  assert.equal(theme.resolveTheme("light", true), "light");
  assert.equal(theme.resolveTheme("dark", false), "dark");
  assert.equal(theme.resolveTheme(null, true), "dark");
  assert.equal(theme.resolveTheme("junk", false), "light");
  assert.equal(theme.nextTheme("dark"), "light");
  assert.equal(theme.nextTheme("light"), "dark");
  assert.equal(theme.resolveLocale("en"), "en");
  assert.equal(theme.resolveLocale("ko"), "ko");
  assert.equal(theme.resolveLocale(null), "ko");
  assert.equal(theme.resolveLocale("junk"), "ko");
  assert.equal(theme.nextLocale("ko"), "en");
  assert.equal(theme.THEME_ATTR, "data-moments-theme");
  assert.equal(theme.LOCALE_ATTR, "data-moments-locale");
});

test("both dictionaries expose the same complete key set", () => {
  const ko = i18n.dictionaryKeys("ko").sort();
  const en = i18n.dictionaryKeys("en").sort();
  assert.deepEqual(en, ko);
  for (const key of ko) {
    if (key === "search.placeholder") continue;
    assert.ok(i18n.t("ko", key).length > 0, key);
    assert.ok(i18n.t("en", key).length > 0, key);
  }
  assert.match(i18n.t("ko", "footer.note"), /0\.1\.2 Preview/);
  assert.match(i18n.t("en", "footer.note"), /not for production/);
  assert.equal(i18n.t("ko", "search.placeholder"), "");
});

test("formatters use the Seoul day and locale-aware numbers", () => {
  assert.match(i18n.formatDate("2026-12-24", "ko"), /2026/);
  assert.match(i18n.formatDate("2026-12-24", "en"), /Dec/);
  assert.equal(i18n.formatDate("not-a-date", "ko"), "not-a-date");
  assert.equal(i18n.formatBytes(0, "ko"), "—");
  assert.equal(i18n.formatBytes(1536, "en"), "1.5 KB");
  assert.equal(i18n.formatNumber(1234, "en"), "1,234");
});

test("the moments stylesheet stays scoped to its own root", () => {
  const css = readFileSync(new URL("../app/moments/moments.css", import.meta.url), "utf8");
  assert.ok(css.includes(".moments-root"));
  assert.doesNotMatch(css, /(^|\n)\s*:root\s*\{/);
  assert.doesNotMatch(css, /(^|\n)\s*body\s*\{/);
  assert.doesNotMatch(css, /(^|\n)\s*html\s*\{/);
  assert.doesNotMatch(css, /--bg-primary\s*:/);
  assert.doesNotMatch(css, /--text-primary\s*:/);
  assert.match(css, /html\[data-moments-theme="light"\] \.moments-root/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /column-count: 2/);
  assert.match(css, /column-count: 4/);
});

test("moment modules never import the video archive data path", () => {
  const files = [
    "app/moments/moments-types.ts",
    "app/moments/moments-contract.ts",
    "app/moments/moments-catalog.ts",
    "app/moments/moments-search.ts",
    "app/moments/moments-members.ts",
    "app/moments/moments-i18n.ts",
    "app/moments/moments-slideshow.ts",
    "app/moments/moments-theme.ts",
    "app/moments/moments-permissions.ts",
  ];
  for (const file of files) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /from ["']\.\.\/(contents|archive-types|catalog)["']/, file);
    assert.doesNotMatch(source, /node:/, `${file} must stay browser-safe`);
  }
  const serverOnly = ["app/moments/moments-data.ts", "app/moments/moments-snapshot.ts"];
  for (const file of serverOnly) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(source, /from "node:/, `${file} is server-only`);
  }
});

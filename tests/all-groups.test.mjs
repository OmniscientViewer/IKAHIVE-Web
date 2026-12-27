import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { loadCatalog, catalogContents } = await import("../app/catalog.ts");
hook.deregister();


const source = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function functionBody(text, name) {
  const start = text.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const end = text.indexOf("\n  }\n", start);
  return text.slice(start, end === -1 ? start + 1200 : end);
}

test("ALL clears the group and member filters only", () => {
  const body = functionBody(source("app/gallery.tsx"), "selectAllGroups");
  assert.match(body, /setContentGroup\("all"\)/);
  assert.match(body, /setContentMembers\(\[\]\)/);
  assert.match(body, /setGroup\("all"\)/);
  assert.match(body, /setMembers\(\[\]\)/);
  for (const filter of ["setFavoritesOnly", "setWatchLaterOnly", "setRecentOnly", "setQuery", "setYear", "setContentBucket", "setPlaylistFilter", "setYtPlaylistFilter"]) {
    assert.doesNotMatch(body, new RegExp(filter), `ALL must keep ${filter} untouched`);
  }
});

test("the combined ALL view counts every archive video once", () => {
  const videos = catalogContents(loadCatalog());
  const ids = videos.map((video) => video.video_id);
  assert.equal(new Set(ids).size, ids.length, "the archive itself has no duplicate videos");
  const ive = videos.filter((video) => (video.group ?? "").includes("IVE"));
  const kiki = videos.filter((video) => (video.group ?? "").includes("KiiiKiii"));
  const both = videos.filter((video) => (video.group ?? "").includes("IVE") && (video.group ?? "").includes("KiiiKiii"));
  assert.ok(ive.length > 0 && kiki.length > 0 && both.length > 0);
  // ALL shows every video once, so the two group counts must add up to it only after
  // removing the videos that name both groups.
  assert.equal(ive.length + kiki.length - both.length, videos.length);
});

test("the ALL control is present for both layouts and keeps its state contract", () => {
  const gallery = source("app/gallery.tsx");
  assert.match(gallery, /className=\{`group-all-pill\$\{allActive \? " is-active" : ""\}`\}/);
  assert.match(gallery, /className=\{`mobile-group-all\$\{allActive \? " is-active" : ""\}`\}/);
  assert.match(gallery, /const allActive = group === "all" && selected\.length === 0;/);
  assert.match(gallery, /aria-pressed=\{allActive\}/);
  assert.match(gallery, /mobile-group-all-rule/);
  assert.match(gallery, /md:grid-cols-\[1fr_auto_1fr\]/);
  const mobile = source("app/MobileView.tsx");
  assert.match(mobile, /onAll=\{onAll\}/);
  // The ALL control only toggles the group filter; the row count is shown once,
  // in the list header, so it is never duplicated inside the ALL label.
  assert.doesNotMatch(mobile, /allCount/);
  assert.doesNotMatch(gallery, /allCount/);
  assert.match(gallery, /aria-label=\{ui\("그룹\ 전체"\)\}/);
});

test("the ALL styling uses the approved muted amber palette", () => {
  const css = source("app/globals.css");
  const pill = css.slice(css.indexOf(".group-all-pill {"), css.indexOf(".mobile-group-all-row {"));
  assert.match(pill, /width: 76px;/);
  assert.match(pill, /height: 30px;/);
  assert.match(pill, /color: #d5b58b;/);
  assert.match(pill, /background: #493d30;/);
  assert.match(pill, /border-color: #aa8e69;/);
  assert.doesNotMatch(pill, /background-image|box-shadow/);
  const mobile = css.slice(css.indexOf(".mobile-group-all {"));
  assert.match(mobile, /font-size: 12\.5px;/);
  assert.match(mobile, /min-height: 48px;/);
  assert.match(mobile, /line-height: 1\.75rem;/);
  assert.match(mobile, /color: #d5b58b;/);
  const mobileButton = mobile.slice(0, mobile.indexOf(".mobile-group-all-count"));
  assert.match(mobileButton, /background: transparent;/);
});

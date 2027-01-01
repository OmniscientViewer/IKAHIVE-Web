import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const hook = registerHooks({resolve(s,c,n) {
  if(s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s+".ts",c);
  return n(s,c);
}});
const { quickPlaylists, quickPlaylistOwner, matchesQuickPlaylist } = await import("../app/personal-playlists.ts");
const { loadCatalog, catalogContents } = await import("../app/catalog.ts");
const { withoutTopicAudioDuplicates } = await import("../app/duplicate-visibility.ts");
const { isBlockedBerrizRow, BLOCKED_COMMUNITY_LIVE_IDS } = await import("../app/berriz-source.ts");
hook.deregister();
const { matchesVideoQuery } = await import("../app/search.ts");
const rows = JSON.parse(readFileSync(new URL("../data/personal-contents.json", import.meta.url)));

test("member playlists appear only alongside the corresponding existing member controls",()=>{
  assert.ok(quickPlaylists(["가을"]).includes("가을의 온도"));
  assert.ok(!quickPlaylists(["가을"]).includes("따라해볼레이"));
  assert.ok(quickPlaylists(["레이"]).includes("따라해볼레이"));
  assert.ok(!quickPlaylists([]).includes("따라해볼레이"));
  assert.ok(quickPlaylists([]).includes("레이(데뷔 전)"));
  assert.equal(quickPlaylistOwner("따라해볼레이"),"레이");
});
test("verified records match by series and owner channel, not arbitrary title mentions",()=>{
  for (const row of rows) {
    assert.ok(matchesQuickPlaylist(row,row.category));
    assert.ok(!matchesQuickPlaylist({...row,channel:"fan repost"},row.category));
    assert.ok(!matchesQuickPlaylist(row,"레이(데뷔 전)"));
    assert.ok(matchesVideoQuery(row,row.member==="레이"?"따볼레":"GAEULMOOD"));
    assert.match(row.video_id,/^[A-Za-z0-9_-]{11}$/);
    assert.match(row.date,/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(row.thumbnail_url,`https://i.ytimg.com/vi/${row.video_id}/hqdefault.jpg`);
  }
  assert.equal(new Set(rows.map(r=>r.video_id)).size,rows.length);
  assert.ok(matchesQuickPlaylist({group:"IVE, KiiiKiii",category:"따라해볼레이",channel:"따라해볼레이",playlists:[]},"따라해볼레이"));
});
test("both web views expose five main tabs and chart service is retained",()=>{
  const source = p => readFileSync(new URL("../"+p,import.meta.url),"utf8");
  // One Live menu replaces the two platform tabs, so the row fits one line on
  // both shells.
  assert.deepEqual([...source("app/OneUiDock.tsx").matchAll(/\{ id: "(\w+)", label:/g)].map(m=>m[1]),["contents","shorts","live","fan","awards"]);
  assert.match(source("app/MobileView.tsx"),/grid-cols-5/);
  assert.doesNotMatch(source("app/MobileView.tsx"),/<MusicArchiveView/);
  assert.doesNotMatch(source("app/gallery.tsx"),/<MusicArchiveView/);
  // The rank chart is no longer rendered in Chart & Awards, but the chart service
  // and its data stay in the repository.
  assert.match(source("app/Trend.tsx"),/export function Trend\(/);
  assert.match(source("app/ArchiveHub.tsx"),/<Trend key=\{group\} group=\{group\} music mvRows=\{mvRows\}/);
  assert.doesNotMatch(source("app/ArchiveHub.tsx"),/context=\{chartContext\} representativeViews=\{mvViews\} \/>/);
});

test("catalog merges the verified snapshot by video ID and retains legacy guest appearances",()=>{
  const base=JSON.parse(readFileSync(new URL("../catalog.json",import.meta.url)));
  const combined=loadCatalog();
  const ids=new Set(combined.map(item=>item.id));
  const visibleIds=new Set(withoutTopicAudioDuplicates(base).map(item=>item.id));
  assert.equal(ids.size,combined.length);
  for (const item of base) {
    if (!visibleIds.has(item.id)) {
      assert.match(item.channel, / - Topic$/, `Only verified Topic audio may be hidden: ${item.id}`);
      assert.ok(!ids.has(item.id), `Topic audio duplicate retained: ${item.id}`);
    } else if (item.type !== "notice" && isBlockedBerrizRow(item)) {
      assert.ok(!ids.has(item.id), `Blocked community live retained: ${item.id}`);
    } else {
      assert.ok(ids.has(item.id), `Allowed archive item lost: ${item.id}`);
    }
  }
  for (const id of BLOCKED_COMMUNITY_LIVE_IDS) assert.ok(!ids.has(id), `Confirmed external reupload retained: ${id}`);
  const content=catalogContents(combined);
  for (const row of rows) {
    const video=content.find(v=>v.video_id===row.video_id);
    assert.ok(video && matchesQuickPlaylist(video,row.category));
    assert.equal(video.date,row.date);
  }
  const guest=content.find(v=>v.video_id==="anHTENI5YSE");
  if(guest) {
    assert.ok(matchesQuickPlaylist(guest,"따라해볼레이"));
    assert.ok(guest.group.includes("KiiiKiii"));
    assert.ok(guest.member.includes("하음"));
  }
});

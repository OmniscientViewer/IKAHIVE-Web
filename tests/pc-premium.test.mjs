import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const hook = registerHooks({resolve(specifier, context, nextResolve) {
  if (specifier === "./search" && context.parentURL?.endsWith("/pc-premium.ts")) return nextResolve("./search.ts", context);
  return nextResolve(specifier, context);
}});
const { mergePcMusic, scopedAlbums, musicTypes, matchesDate, safePage, scopedAwards } = await import("../app/pc-premium.ts");
hook.deregister();
const base = JSON.parse(readFileSync(new URL("../data/music-archive.json", import.meta.url)));
const scope = {group:"IVE",members:[],year:"all",month:"all",query:""};
test("PC music additions are additive, idempotent, sourced and leave the input untouched",()=>{
  const before=JSON.stringify(base), merged=mergePcMusic(base);
  assert.equal(merged.albums.length,48);
  assert.equal(JSON.stringify(base),before);
  assert.equal(mergePcMusic(merged).albums.length,merged.albums.length);
  assert.equal(new Set(merged.albums.map(a=>a.id)).size,merged.albums.length);
  for(const a of merged.albums.slice(base.albums.length)) {
    assert.ok(a.metadata.source_urls.every(url=>url.startsWith("https://")));
    assert.ok(a.tracks.length>0);
    assert.equal(a.cover,"");
  }
  assert.ok(merged.albums.find(a=>a.id==="kiii-goon").tracks.some(t=>t.title==="Go On (Inst.)"));
});
test("group OST and collaborations appear in group scope; solo track is projected without new release",()=>{
  const archive=mergePcMusic(base);
  assert.ok(scopedAlbums(archive,scope).some(a=>a.id==="ive-allnight"));
  const liz=scopedAlbums(archive,{...scope,members:["리즈"]});
  assert.ok(liz.some(a=>a.id==="liz-nobody"));
  assert.ok(!liz.some(a=>a.id==="ive-allnight"));
  assert.deepEqual(liz.find(a=>a.id==="ive-revive").tracks.map(t=>t.title),["Unreal"]);
  assert.equal(archive.albums.find(a=>a.id==="ive-revive").tracks.length,12);
  assert.ok(scopedAlbums(archive,{...scope,group:"KiiiKiii"},"OST").some(a=>a.id==="kiii-tomefromme"));
  assert.ok(scopedAlbums(archive,{...scope,group:"KiiiKiii"},"Remixes").some(a=>a.id==="kiii-dancing-remix"));
});
test("date scope and page jump validate input",()=>{
  assert.equal(matchesDate("2025-11-04","2025","11"),true);
  assert.equal(matchesDate("2025-11-04","2025","12"),false);
  assert.equal(matchesDate(null,"all","all"),true);
  for(const v of ["0","-1","3.5","Infinity","101",""]) assert.equal(safePage(v,100),null);
  assert.equal(safePage("42",100),42);
  const archive=mergePcMusic(base);
  const list=scopedAlbums(archive,{...scope,group:"KiiiKiii",year:"2025",month:"11",query:"To Me From Me"});
  assert.deepEqual(list.map(a=>a.id),["kiii-tomefromme"]);
});

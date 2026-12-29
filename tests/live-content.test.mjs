import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFeed, validVersion, versionAddress, snapshotAddress, CONTENT_CHECK_MS } from '../app/live-content.ts';
const row = id => ({video_id:id,title:'fixture',duration:60,group:'IVE'});
const probe = {schema:1,channel:'production',version:'a'.repeat(40),contentHash:'b'.repeat(64),sourceCommit:'c'.repeat(40),generated_at:'2026-12-26T10:00:00Z'};
const current = {videos:[row('AAAAAAAAAAA')],youtubeLives:[row('BBBBBBBBBBB')],contents:[{...row('CCCCCCCCCCC'),summary:'retained'},row('DDDDDDDDDDD')],shortsOriginals:{}};
const payload = {...probe,excluded:['DDDDDDDDDDD'],files:{videos:current.videos,youtube_lives:current.youtubeLives,contents:[row('CCCCCCCCCCC'),{...row('Ax9e4D-BMUM'),shorts:true}],shorts_originals:{links:{}}}};
test('changed version adds Short, retains enrichment, removes explicit refusal',()=>{
  assert.ok(validVersion(probe));const next=applyFeed(current,probe,payload);
  assert.equal(next.contents[0].summary,'retained');assert.equal(next.contents[1].video_id,'Ax9e4D-BMUM');assert.equal(next.contents[1].shorts,true);assert.equal(next.contents.length,2);
});
test('mismatched channel/version/hash or duplicate never replaces good archive',()=>{
  for(const change of [{channel:'beta'},{version:'d'.repeat(40)},{contentHash:'d'.repeat(64)},{files:{...payload.files,contents:[row('AAAAAAAAAAA')]}}]) assert.throws(()=>applyFeed(current,probe,{...payload,...change}));
  assert.equal(current.contents.length,2);
});
test('cache keys rotate independently of deployment, with snapshot version',()=>{assert.equal(CONTENT_CHECK_MS,15_000);assert.notEqual(versionAddress(0),versionAddress(10000));assert.match(snapshotAddress(probe.version,0),new RegExp(probe.version));});

test('live deep link reads its own query param, and the legacy tabs still resolve', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /liveFromParams\(params\.live\)/);
  assert.doesNotMatch(page, /liveFromParams\(params\.tab\)/);
  const dock = readFileSync(new URL('../app/OneUiDock.tsx', import.meta.url), 'utf8');
  assert.match(dock, /id: "live"/);
  const gallery = readFileSync(new URL('../app/gallery.tsx', import.meta.url), 'utf8');
  assert.match(gallery, /initialLive \?\? \(initialTab === "berriz" \? "berriz" : initialTab === "youtube" \? "youtube" : "all"\)/);
});

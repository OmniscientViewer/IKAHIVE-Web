import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankMvViews, officialMvSeries, mvTimeLabel } from "../app/mv-chart.ts";
const read = p => readFileSync(new URL("../"+p, import.meta.url),"utf8");
const snapshot = JSON.parse(read("data/mv-views.json"));
const time = Date.parse(snapshot.updated_at);
const first = snapshot.tracks[0];
const pulse = (points, overrides={}) => ({source:"mv",group:first.group,title:first.title,points,...overrides});
test("registered MV chart ranks each group by actual archived cumulative counts",()=>{
  // The collector can switch between a current API snapshot and a saved fallback.
  for(const fallback of [true,false]) for(const [group,length] of [["IVE",14],["KiiiKiii",5]]) {
    const rows = rankMvViews({...snapshot,fallback},[],group);
    assert.equal(rows.length,length);
    assert.ok(rows.every(row=>row.track.group===group && row.count===row.track.view_count && row.source==="snapshot" && row.fallback===fallback));
    assert.ok(rows.every((row,i)=>!i || row.count<=rows[i-1].count));
    assert.equal(rows[0].rank,1);
    assert.equal(new Set(rows.map(r=>r.track.video_id)).size,length);
    assert.ok(rows.every(r=>r.updatedAt===time));
  }
  assert.equal(rankMvViews(snapshot,[],"unknown").length,0);
});
test("only newer valid MV observations override an archived count",()=>{
  const series = [pulse([[time-60000,1],[time,9],[time+120000,first.view_count+700],[time+60000,first.view_count+300],[time+180000,-1],[Infinity,999],[9e15,999]]),
    pulse([[time+240000,999999999]],{source:"melon"}),pulse([[time+240000,999999999]],{group:"KiiiKiii"}),pulse([[time+240000,999999999]],{title:"unregistered"})];
  const rows = rankMvViews(snapshot,series,first.group);
  const row = rows.find(r=>r.track.video_id===first.video_id);
  assert.equal(row.count,first.view_count+700);
  assert.equal(row.delta,400);
  assert.equal(row.updatedAt,time+120000);
  assert.equal(row.fallback,false);
  assert.equal(row.source,"pulse");
  const chart = officialMvSeries(snapshot,[row],series);
  assert.deepEqual(chart,[pulse([[time-60000,1],[time,first.view_count],[time+60000,first.view_count+300],[time+120000,first.view_count+700]])]);
  for(const fallback of [true,false]) {
    const views = {...snapshot,fallback};
    const old = rankMvViews(views,[pulse([[time-60000,999999999]])],first.group).find(r=>r.track.video_id===first.video_id);
    assert.equal(old.count,first.view_count);
    assert.equal(old.source,"snapshot");
    assert.equal(old.fallback,fallback);
    const fresh = rankMvViews(views,series,first.group).find(r=>r.track.video_id===first.video_id);
    assert.equal(fresh.source,"pulse");
    assert.equal(fresh.fallback,false);
  }
});
test("ties share a rank; invalid or duplicate video IDs never add entries",()=>{
  const tracks = snapshot.tracks.filter(r=>r.group===first.group).slice(0,3);
  const views = {...snapshot,tracks:[{...tracks[0],view_count:100},{...tracks[1],view_count:100},{...tracks[2],view_count:50},{...tracks[0],view_count:1000},{...tracks[2],video_id:"invalid",view_count:1000}]};
  assert.deepEqual(rankMvViews(views,[],first.group).map(r=>r.rank),[1,1,3]);
});
test("record timestamps display KST without claiming real-time collection",()=>{
  assert.equal(mvTimeLabel(Date.parse("2026-12-20T16:46:12Z")),"2026-12-21 01:46 KST");
  assert.equal(mvTimeLabel(null),"수집 시각 미기록");
  assert.equal(mvTimeLabel(9e15),"수집 시각 미기록");
});
test("MV board is in Chart & Awards on both web layouts; no Music menu is restored",()=>{
  const source = read("app/ArchiveHub.tsx");
  // Chart & Awards shows the M/V board and the award archive only: the rank chart
  // stays in the code base but is not rendered there (owner spec 2026-12-30).
  assert.doesNotMatch(source,/<Trend key=\{hubGroup\} group=\{hubGroup\} context=\{chartContext\}/);
  assert.match(source,/hub-award-split/);
  assert.match(source,/<OfficialMvChart views=\{mvViews\} group=\{hubGroup\} context=\{chartContext\}/);
  assert.match(source,/<Trend key=\{group\} group=\{group\} music mvRows=\{mvRows\}/);
  assert.match(read("app/Trend.tsx"),/저장 기록/);
  assert.match(source,/videoById.get\(row.videoId\)/);
  assert.match(read("app/page.tsx"),/mvViews=\{loadMvViews\(\)\}/);
  for(const path of ["app/gallery.tsx","app/MobileView.tsx"]) {
    const code=read(path);
    assert.match(code,/<AwardsArchiveView\s+[\s\S]*?mvViews=\{mvViews\}/);
    assert.doesNotMatch(code,/<MusicArchiveView/);
  }
});

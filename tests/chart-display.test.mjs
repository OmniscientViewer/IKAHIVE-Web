import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {audioTracks,chartArt,representativeMvs,displayMvs,axisTicks,sortedPoints} from "../app/chart-display.ts";
import {rankMvViews,officialMvSeries} from "../app/mv-chart.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const context={art:chartArt(JSON.parse(read("data/music-archive.json")).albums),rankings:JSON.parse(read("data/chart-rankings.json"))};
const mv=JSON.parse(read("data/mv-views.json"));
test("Melon snapshot is ranked by actual platform rank plus exact album jackets",()=>{
 const rows=audioTracks(context,[],"IVE","melon");
 assert.deepEqual(rows.map(r=>[r.title,r.rank]),[["Looks Can Kill",18],["BANG BANG",65]]);
 assert.ok(rows.every(r=>r.cover&&existsSync(new URL("../public"+r.cover,import.meta.url))));
 assert.ok(audioTracks(context,[],"KiiiKiii","melon").every(r=>r.group==="KiiiKiii"));
});
test("latest valid per-platform pulse updates rank with no fictitious points",()=>{
 const board=context.rankings.charts.find(x=>x.id==="melon"),time=Date.parse(board.updated_at);
 const rows=audioTracks(context,[{source:"melon",group:"IVE",title:"Looks Can Kill",points:[[time+60000,17],[time+120000,0],[time-60000,19]]},{source:"melon",group:"IVE",title:"old",points:[[time-60000,1]]},{source:"bugs",group:"IVE",title:"Looks Can Kill",points:[[time+60000,1]]}],"IVE","melon");
 assert.equal(rows[0].rank,17);assert.equal(rows[0].delta,1);assert.equal(rows.length,2);
 assert.deepEqual(rows[0].points.map(p=>p[1]),[19,18,17]);
});
test("representative official MVs are capped per group, one per album and Melon hits prioritized",()=>{
 for(const [group,length] of [["IVE",8],["KiiiKiii",4]]){
  const raw=rankMvViews(mv,[],group), melon=audioTracks(context,[],group,"melon"), selected=representativeMvs(raw,melon);
  assert.equal(selected.length,length);assert.equal(new Set(selected.map(r=>r.track.album)).size,length);
  assert.ok(melon.every(t=>selected.some(r=>r.track.title===t.title)));
  assert.ok(selected.every((r,i)=>!i||r.count<=selected[i-1].count));
  const rows=displayMvs(selected,officialMvSeries(mv,selected,[]),context.art);
  assert.ok(rows.every(r=>r.videoId&&r.cover&&existsSync(new URL("../public"+r.cover,import.meta.url))));
  assert.ok(rows.every((r,i)=>r.rank===i+1));
 }
 assert.equal(mv.tracks.length,19);
});
test("graph axis puts best number at top, handles single recorded point and refuses invalid values",()=>{
 for(const [values,music] of [[[18,19],false],[[1],false],[[12345678,12345678],true],[[0],true],[[10,12,20],true]]){
  const ticks=axisTicks(values,music), lo=Math.min(...ticks),hi=Math.max(...ticks);
  assert.ok(ticks.length>=2&&ticks.length<=6);assert.ok(lo<=Math.min(...values)&&hi>=Math.max(...values));assert.equal(ticks[0],music?hi:lo);
 }
 assert.deepEqual(sortedPoints([[3,9],[1,4],[2,0],[4,NaN],[3,8]],false),[[1,4],[3,8]]);
});
test("both graphs share interactive row UI without native dropdowns; brand icon metadata is square",()=>{
 const ui=read("app/Trend.tsx");
 assert.doesNotMatch(ui,/<select/);
 assert.match(ui,/className="ikh-song-row"/);assert.match(ui,/className="ikh-cover"/);
 assert.match(ui,/useState\("melon"\)/);assert.match(ui,/미수집 구간은 선을 연결하지 않음/);
 assert.match(read("app/layout.tsx"),/brand-icon\?size=64/);
 assert.match(read("app/manifest.ts"),/\[192, 512\]/);
});

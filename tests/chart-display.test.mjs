import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {audioTracks,chartArt,representativeMvs,representativeAudioRows,displayMvs,axisTicks,sortedPoints,trendGeometry,preferredAudioPlatform,platformNames,clockLabel} from "../app/chart-display.ts";
import {rankMvViews,officialMvSeries} from "../app/mv-chart.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const context={art:chartArt(JSON.parse(read("data/music-archive.json")).albums),rankings:JSON.parse(read("data/chart-rankings.json"))};
const mv=JSON.parse(read("data/mv-views.json"));
// Stable unit-test fixture: production chart snapshots are refreshed automatically.
const fixedContext={art:context.art,rankings:{charts:[{id:"melon",updated_at:"2026-12-23T09:54:45Z",entries:[{title:"Looks Can Kill",artist:"IVE",group:"IVE",rank:18,previous_rank:19,delta:1,change:"up"},{title:"BANG BANG",artist:"IVE",group:"IVE",rank:65,previous_rank:66,delta:1,change:"up"},{title:"404 (New Era)",artist:"KiiiKiii",group:"KiiiKiii",rank:61,previous_rank:62,delta:1,change:"up"}]}]}};

test("Melon snapshot is ranked by actual platform rank plus exact album jackets",()=>{
 const rows=audioTracks(fixedContext,[],"IVE","melon");
 assert.deepEqual(rows.map(r=>[r.title,r.rank]),[["Looks Can Kill",18],["BANG BANG",65]]);
 assert.ok(rows.every(r=>r.cover&&existsSync(new URL("../public"+r.cover,import.meta.url))));
 assert.ok(audioTracks(fixedContext,[],"KiiiKiii","melon").every(r=>r.group==="KiiiKiii"));
});
test("latest valid per-platform pulse updates rank with no fictitious points",()=>{
 const board=fixedContext.rankings.charts.find(x=>x.id==="melon"),time=Date.parse(board.updated_at);
 const rows=audioTracks(fixedContext,[{source:"melon",group:"IVE",title:"Looks Can Kill",points:[[time+60000,17],[time+120000,0],[time-60000,19]]},{source:"melon",group:"IVE",title:"old",points:[[time-60000,1]]},{source:"bugs",group:"IVE",title:"Looks Can Kill",points:[[time+60000,1]]}],"IVE","melon");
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
 assert.match(ui,/preferredAudioPlatform\(audio,platformChoice\)/);assert.match(ui,/긴 수집 간격/);
 assert.match(read("app/layout.tsx"),/brand-icon\?size=64/);
 assert.match(read("app/manifest.ts"),/\[192, 512\]/);
});

test("chart displays exactly Melon, YouTube Music and Spotify in priority order",()=>{
 assert.deepEqual(Object.keys(platformNames),["melon","youtube","spotify"]);
 const boards=Object.keys(platformNames).map(id=>({id,rows:[]}));
 assert.equal(preferredAudioPlatform(boards,null),"melon");
 boards[2].rows.push(1);assert.equal(preferredAudioPlatform(boards,null),"spotify");
 boards[1].rows.push(2);assert.equal(preferredAudioPlatform(boards,null),"youtube");
 boards[0].rows.push(3);assert.equal(preferredAudioPlatform(boards,null),"melon");
 assert.equal(preferredAudioPlatform(boards,"spotify"),"spotify");
 assert.equal(preferredAudioPlatform(boards,"bugs"),"melon");
 assert.ok(context.rankings.charts.some(c=>c.id==="flo"));
 assert.ok(context.rankings.charts.some(c=>c.id==="bugs"));
 assert.match(read("app/Trend.tsx"),/<PlatformBrandMark id=\{p.id\}\/>/);
});
test("irregular observations form continuous trend with dashed collection gaps and no synthetic samples",()=>{
 const start=Date.parse("2026-12-22T19:45:00Z");
 const points=[[start,416998223],[start+60000,416998400],[start+6*3600000,417024512],[start+6*3600000+60000,417024740],[start+9*3600000+16*60000,417042289]];
 const graph=trendGeometry(points,true);
 assert.equal(graph.xy.length,points.length);
 assert.equal(graph.gaps,2);
 assert.equal((graph.solid.match(/ L /g)||[]).length,2);
 assert.equal((graph.dashed.match(/ L /g)||[]).length,2);
 assert.equal(graph.xy[0][0],0);assert.equal(graph.xy.at(-1)[0],100);
 assert.ok(graph.xy[0][1]>graph.xy.at(-1)[1]);
 assert.equal(graph.timeTicks[0].time,points[0][0]);assert.equal(graph.timeTicks.at(-1).time,points.at(-1)[0]);
 assert.ok(graph.timeTicks.length>=3&&graph.timeTicks.length<=6);
 assert.ok(graph.timeTicks.every(t=>Number.isFinite(t.x)&&t.x>=0&&t.x<=100));
 assert.equal(graph.timeTicks.filter(t=>t.mobile).length,3);
 const rank=trendGeometry([[start,20],[start+60000,10]],false);
 assert.ok(rank.xy[0][1]>rank.xy[1][1]);
 const single=trendGeometry([[start,15]],false);
 assert.equal(single.xy[0][0],50);assert.equal(single.solid,"");assert.equal(single.dashed,"");
 assert.equal(trendGeometry([],true),null);
 assert.equal(clockLabel(start,true,true),"12-23 04:45:00");
});

test("constant and sparse series use compact modes with only the measured value axis",()=>{
 const start=Date.parse("2026-12-23T11:28:15Z");
 for(const mv of [false,true]){
  const value=mv?417042289:24;
  const flat=trendGeometry([[start,value],[start+60000,value],[start+120000,value]],mv);
  assert.equal(flat.mode,"flat");
  assert.deepEqual(flat.ticks,[value]);
  assert.deepEqual(flat.xy,[[0,50],[50,50],[100,50]]);
  assert.equal(flat.gaps,0);
  assert.equal((flat.solid.match(/ L /g)||[]).length,2);
  const single=trendGeometry([[start,value]],mv);
  assert.equal(single.mode,"single");
  assert.deepEqual(single.ticks,[value]);
  assert.deepEqual(single.xy,[[50,50]]);
  assert.equal(single.solid,"");
  const fluctuating=trendGeometry([[start,value],[start+60000,value+1],[start+120000,value]],mv);
  assert.equal(fluctuating.mode,"changing");
  assert.ok(fluctuating.ticks.length>1);
 }
 const ui=read("app/Trend.tsx"), css=read("app/trend.css");
 assert.match(ui,/data-trend=\{mode\}/);
 assert.match(ui,/순위 변동 없음/);
 assert.match(css,/data-trend="flat"\] .ikh-graph-grid/);
});

test("mobile Chart & Awards is English and web announcement is in the header",()=>{
 const mobile=read("app/MobileView.tsx"),desktop=read("app/gallery.tsx");
 assert.match(mobile,/label="Chart & Awards" lines=\{\["Chart &", "Awards"\]\}/);
 assert.doesNotMatch(mobile,/label="차트·수상"/);
 const bottom=mobile.slice(mobile.indexOf('className="mobile-bottom-bar'),mobile.indexOf('</nav>',mobile.indexOf('className="mobile-bottom-bar')));
 // One shared utility row holds all five icons on every mobile surface; the
 // bottom tab bar no longer repeats three of them for the Android profile.
 assert.doesNotMatch(bottom,/mobile-bottom-utilities/);
 const row=mobile.slice(mobile.indexOf('className="mobile-utility-row'),mobile.indexOf('</div>',mobile.indexOf('mobile-download-utility')));
 assert.doesNotMatch(row,/label="좋아요"/);
 assert.match(row,/label=\{ui\("나중에\ 볼\ 동영상"\)\} icon="bookmark"/);
 assert.match(row,/label=\{ui\("최근\ 시청\ 기록"\)\} icon="clock"/);
 assert.match(row,/label=\{ui\("업데이트\ 내역"\)\} icon="notice"/);
 assert.match(row,/href="\/download"[\s\S]*?aria-label=\{ui\("앱\ 다운로드"\)\}/);
 assert.equal(row.match(/<UtilityTabButton/g)?.length,3);
 assert.equal(row.match(/<Link/g)?.length,1);
 assert.match(mobile,/onToggle=\{!androidApp \|\| shortsOpen \|\| cinema/);
 // The list total lives in the list header, never inside the icon bar.
 assert.doesNotMatch(desktop,/className="console-count/);
 assert.match(desktop,/meta=\{ui\("총 \{n\}개", formatCount\(listTotal\)\)\}/);
 assert.match(mobile,/meta=\{ui\("총 \{n\}개", formatCount\(totalCount\)\)\}/);
 assert.match(desktop,/aria-label=\{ui\("앱\ 다운로드"\)\}[\s\S]{0,120}?href="\/download"|href="\/download"[\s\S]{0,120}?aria-label=\{ui\("앱\ 다운로드"\)\}/);
});

test("audio watchlist adds representative songs across all three platforms without inventing ranks",()=>{
 for(const [group,length] of [["IVE",8],["KiiiKiii",4]]){
  const representatives=representativeMvs(rankMvViews(mv,[],group),audioTracks(context,[],group,"melon"));
  for(const source of Object.keys(platformNames)){
   const actual=audioTracks(context,[],group,source,8);
   const rows=representativeAudioRows(actual,representatives,[],context.art,group,source);
   assert.equal(rows.length,length);
   assert.deepEqual(rows.slice(0,actual.length),actual);
   assert.equal(new Set(rows.map(r=>r.title.toLowerCase())).size,length);
   assert.ok(rows.every(r=>r.group===group&&r.cover&&existsSync(new URL("../public"+r.cover,import.meta.url))));
   assert.ok(rows.slice(actual.length).every(r=>r.rank===null&&r.value===null&&r.delta===null&&r.updatedAt===null&&r.points.length===0));
  }
 }
});
test("historical platform observations remain selectable but do not become current ranks",()=>{
 const board=context.rankings.charts.find(c=>c.id==="melon"),time=Date.parse(board.updated_at);
 const series=[{source:"melon",group:"IVE",title:"I AM",points:[[time-120000,95],[time-60000,91]]},{source:"youtube",group:"IVE",title:"I AM",points:[[time-60000,40]]},{source:"melon",group:"KiiiKiii",title:"I AM",points:[[time-60000,10]]}];
 const actual=audioTracks(context,series,"IVE","melon",8);
 const reps=representativeMvs(rankMvViews(mv,[], "IVE"),actual);
 const rows=representativeAudioRows(actual,reps,series,context.art,"IVE","melon");
 const historical=rows.find(r=>r.title==="I AM");
 assert.equal(historical.value,null);
 assert.equal(historical.rank,null);
 assert.equal(historical.updatedAt,time-60000);
 assert.deepEqual(historical.points,[[time-120000,95],[time-60000,91]]);
 assert.match(read("app/Trend.tsx"),/과거 기록/);
 assert.match(read("app/Trend.tsx"),/현재 순위 기록 없음/);
 const newPulse=[{source:"melon",group:"IVE",title:"I AM",points:[[time+60000,90]]}];
 const withNewRank=audioTracks(context,newPulse,"IVE","melon",8);
 const updated=representativeAudioRows(withNewRank,reps,newPulse,context.art,"IVE","melon");
 assert.equal(updated.filter(r=>r.title==="I AM").length,1);
 assert.equal(updated.find(r=>r.title==="I AM").rank,90);
});

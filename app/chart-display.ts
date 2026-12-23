import type { ChartRankings, HubAlbum } from "./archive-hub";
import type { MvPulseSeries, RankedMvTrack } from "./mv-chart";

export type ChartArt = {group:string;title:string;album:string;cover:string;released:string};
export type ChartContext = { art:ChartArt[]; rankings:ChartRankings };
export type ChartPoint = [number,number];
export type DisplayTrack = {title:string;group:string;album:string;cover:string;value:number;rank:number;delta:number|null;updatedAt:number|null;fallback:boolean;points:ChartPoint[];videoId?:string};
export type UnrankedAudioTrack=Omit<DisplayTrack,"value"|"rank">&{value:null;rank:null};
export type AudioChartRow=DisplayTrack|UnrankedAudioTrack;
export const AUDIO_LIMIT=5;
export const AUDIO_REPRESENTATIVE_LIMIT=8;
export const MV_LIMIT=8;
export const platformNames:Record<string,string>={melon:"Melon",youtube:"YouTube Music",spotify:"Spotify"};
export function preferredAudioPlatform<T>(platforms:{id:string;rows:T[]}[],selected:string|null):string {
  return selected&&platforms.some(p=>p.id===selected)?selected:platforms.find(p=>p.rows.length>0)?.id??"melon";
}
export const titleKey=(t:string)=>t.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
export function chartArt(albums:HubAlbum[]):ChartArt[] {
  return albums.filter(a=>a.lane==="group").flatMap(a=>a.tracks.map(t=>({group:a.group,title:t.title,album:a.title,cover:a.cover,released:a.released})));
}
export function artworkFor(art:ChartArt[],group:string,title:string,album?:string) {
  return art.find(a=>a.group===group&&titleKey(a.title)===titleKey(title)&&(!album||titleKey(a.album)===titleKey(album))) ??
    (album?art.find(a=>a.group===group&&titleKey(a.album)===titleKey(album)):undefined);
}
const validTime=(t:number)=>Number.isFinite(t)&&t>0&&t<8.64e15-32400000;
const validValue=(v:number,mv:boolean)=>Number.isSafeInteger(v)&&v>=(mv?0:1);
export function sortedPoints(points:ChartPoint[],mv:boolean):ChartPoint[] {
  const values=new Map<number,number>();
  for(const [time,value] of points) if(validTime(time)&&validValue(value,mv)) values.set(time,value);
  return [...values].sort((a,b)=>a[0]-b[0]);
}
export function audioTracks(context:ChartContext|undefined,series:MvPulseSeries[],group:string,source:string,limit=AUDIO_LIMIT):DisplayTrack[] {
  const board=context?.rankings.charts.find(c=>c.id===source);
  const time=Date.parse(board?.updated_at??"");
  const records=new Map<string,{title:string; points:ChartPoint[]; previous?:number; fallback:boolean}>();
  for(const e of board?.entries??[]) {
    if(e.group!==group||!validValue(e.rank,false)) continue;
    records.set(titleKey(e.title),{title:e.title,points:validTime(time)?[[time,e.rank]]:[],previous:e.previous_rank,fallback:!!context?.rankings.fallback});
  }
  for(const row of series) {
    if(row.group!==group||row.source!==source) continue;
    const points=sortedPoints(row.points,false);
    if(!points.length) continue;
    const key=titleKey(row.title), prev=records.get(key);
    if(!prev&&validTime(time)&&points.at(-1)![0]<time) continue;
    const merged=sortedPoints([...points,...(prev?.points??[])],false);
    records.set(key,{title:prev?.title??row.title,points:merged,previous:prev?.previous,fallback:prev?.fallback===true&&merged.at(-1)![0]<=time});
  }
  return [...records.values()].flatMap(r=>{
    const last=r.points.at(-1); if(!last) return [];
    const previous=r.points.at(-2)?.[1]??r.previous;
    const art=artworkFor(context?.art??[],group,r.title);
    return [{title:r.title,group,album:art?.album??"",cover:art?.cover??"",rank:last[1],value:last[1],delta:previous!==undefined&&validValue(previous,false)?previous-last[1]:null,updatedAt:last[0],fallback:r.fallback,points:r.points}];
  }).sort((a,b)=>a.rank-b.rank||a.title.localeCompare(b.title)).slice(0,limit);
}

// Prioritize songs actually ranked on Melon, one representative per album.
// Fill remaining slots by cumulative official views; never discard raw records.
export function representativeMvs(rows:RankedMvTrack[],melon:DisplayTrack[],limit=MV_LIMIT):RankedMvTrack[] {
  const melonRanks=new Map(melon.map(row=>[titleKey(row.title),row.rank]));
  const candidates=[...rows].sort((a,b)=>(melonRanks.get(titleKey(a.track.title))??Infinity)-(melonRanks.get(titleKey(b.track.title))??Infinity)||b.count-a.count||a.track.title.localeCompare(b.track.title));
  const seen=new Set<string>(), chosen:RankedMvTrack[]=[];
  for(const row of candidates) {
    const key=titleKey(row.track.album)||titleKey(row.track.title);
    if(seen.has(key))continue;
    seen.add(key);chosen.push(row);
    if(chosen.length>=limit)break;
  }
  chosen.sort((a,b)=>b.count-a.count||a.track.title.localeCompare(b.track.title));
  return chosen.map((row,i)=>({...row,rank:i>0&&row.count===chosen[i-1].count?chosen.findIndex(r=>r.count===row.count)+1:i+1}));
}
// Fill the visible audio watchlist with the same curated official representative
// songs. Missing current chart observations are not assigned a numeric rank.
// Older pulse samples remain accessible as explicitly historical records.
export function representativeAudioRows(
  ranked:DisplayTrack[],
  representatives:RankedMvTrack[],
  series:MvPulseSeries[],
  art:ChartArt[],
  group:string,
  source:string,
  limit=AUDIO_REPRESENTATIVE_LIMIT
):AudioChartRow[] {
  const rows:AudioChartRow[]=ranked.filter(row=>row.group===group).slice(0,limit);
  const seen=new Set(rows.map(row=>titleKey(row.title)));
  for(const {track} of representatives){
    if(rows.length>=limit)break;
    const key=titleKey(track.title);
    if(track.group!==group||seen.has(key))continue;
    seen.add(key);
    const cover=artworkFor(art,group,track.title,track.album);
    const points=sortedPoints(series.filter(row=>row.group===group&&row.source===source&&titleKey(row.title)===key).flatMap(row=>row.points),false);
    rows.push({title:track.title,group,album:track.album,cover:cover?.cover??"",value:null,rank:null,delta:null,updatedAt:points.at(-1)?.[0]??null,fallback:false,points});
  }
  return rows;
}
export function displayMvs(rows:RankedMvTrack[],series:MvPulseSeries[],art:ChartArt[]):DisplayTrack[] {
  return rows.map(row=>{
    const t=row.track, cover=artworkFor(art,t.group,t.title,t.album);
    return {title:t.title,group:t.group,album:t.album,cover:cover?.cover??"",rank:row.rank,value:row.count,delta:row.delta,updatedAt:row.updatedAt,fallback:row.fallback,videoId:t.video_id,points:series.find(s=>s.group===t.group&&s.title===t.title)?.points??[]};
  });
}
export function axisTicks(values:number[],mv:boolean):number[] {
  const lo=Math.min(...values), hi=Math.max(...values);
  const span=Math.max(hi-lo,mv?1:2), raw=span/3;
  const base=Math.pow(10,Math.floor(Math.log10(raw)));
  const step=Math.max(1,([1,2,5,10].find(x=>x*base>=raw)??10)*base);
  let low=Math.max(mv?0:1,Math.floor(lo/step)*step), high=Math.ceil(hi/step)*step;
  if(low===high){low=Math.max(mv?0:1,low-step);high+=step;}
  if(low===hi&&hi!==0)low=Math.max(mv?0:1,low-step);
  const ticks:number[]=[low];
  for(let x=Math.ceil((low+1)/step)*step;x<high;x+=step)ticks.push(x);
  if(high>low)ticks.push(high);
  return mv?ticks.reverse():ticks;
}
export function clockLabel(time:number,day=false,seconds=false) {
  const s=new Date(time+32400000).toISOString();return (day?s.slice(5,10)+" ":"")+s.slice(11,seconds?19:16);
}

// Always connect consecutive actual observations. A dashed edge denotes a
// longer collection interval, not sampled or estimated values in between.
export const COLLECTION_GAP_MS=150_000;
export function trendGeometry(points:ChartPoint[],mv:boolean) {
  if(!points.length)return null;
  // A flat or one-point series has no observed vertical movement.
  // Show only the actual value and a compact centered trace, not an invented scale.
  const mode=points.length===1?"single":points.every(p=>p[1]===points[0][1])?"flat":"changing";
  const ticks=mode==="changing"?axisTicks(points.map(p=>p[1]),mv):[points[0][1]];
  const first=points[0][0],last=points.at(-1)![0];
  const top=ticks[0],bottom=ticks.at(-1)!;
  const x=(t:number)=>first===last?50:100*(t-first)/(last-first);
  const y=(v:number)=>mode==="changing"?100*(v-top)/(bottom-top):50;
  const xy=points.map(([t,v])=>[x(t),y(v)] as const);
  let solid="",dashed="",gaps=0;
  for(let i=1;i<xy.length;i++){
    const edge=`M ${xy[i-1].join(" ")} L ${xy[i].join(" ")} `;
    if(points[i][0]-points[i-1][0]>COLLECTION_GAP_MS){dashed+=edge;gaps++;}
    else solid+=edge;
  }
  // Clock ticks are axis labels, not additional data observations.
  const timeTicks:{time:number;x:number;mobile:boolean}[]=[];
  if(first===last)timeTicks.push({time:first,x:50,mobile:true});
  else{
    timeTicks.push({time:first,x:0,mobile:true});
    const steps=[1,2,5,10,15,30,60,120,180,240,360,480,720,1440].map(m=>m*60_000);
    const span=last-first;
    const step=steps.find(ms=>ms>=span/4)??Math.ceil(span/4/86_400_000)*86_400_000;
    const shift=32_400_000; // Align labels to rounded KST clock times.
    const start=Math.ceil((first+shift)/step)*step-shift;
    for(let time=start;time<last;time+=step){
      const pos=x(time);
      if(pos>=14&&pos<=86)timeTicks.push({time,x:pos,mobile:false});
    }
    if(!timeTicks.some(t=>t.x>0)){
      const middle=first+span/2;
      timeTicks.push({time:middle,x:50,mobile:false});
    }
    const middle=timeTicks.slice(1).reduce((best,t)=>Math.abs(t.x-50)<Math.abs(best.x-50)?t:best);
    middle.mobile=true;
    timeTicks.push({time:last,x:100,mobile:true});
  }
  return {mode,ticks,xy,solid,dashed,gaps,timeTicks,y};
}

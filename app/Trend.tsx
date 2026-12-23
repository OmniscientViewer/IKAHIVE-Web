"use client";
import {useId,useState} from "react";
import {usePulse} from "./sync-refresh";
import "./trend.css";
import type { MvPulseSeries } from "./mv-chart";

const labels:Record<string,string>={mv:"뮤비 조회수",melon:"Melon",flo:"FLO",bugs:"Bugs",spotify:"Spotify",youtube:"YouTube Music"};
function clock(ms:number,day=false){
  const d=new Date(ms+32400000).toISOString();
  return (day?d.slice(5,10)+" ":"")+d.slice(11,16);
}
export function Trend({group,music=false,seriesOverride}:{group:string;music?:boolean;seriesOverride?:MvPulseSeries[]}){
  const {series,error,now}=usePulse();
  const [platform,setPlatform]=useState(music?"mv":"melon");
  const [song,setSong]=useState("");
  const [range,setRange]=useState(60);
  const [cursor,setCursor]=useState<number|null>(null);
  const id=useId().replace(/:/g,"");
  const rows=(seriesOverride ?? series).filter(x=>x.group===group && (x.source==="mv")===music);
  const sources=Object.keys(labels).filter(k=>rows.some(x=>x.source===k));
  const source=sources.includes(platform)?platform:sources[0];
  const tracks=rows.filter(x=>x.source===source);
  const row=tracks.find(x=>x.title===song)??tracks[0];
  if(!row) return <section className="ikh-trend">{error?"연결 지연 · 1분 후 다시 확인":now||seriesOverride?"표시할 기록이 없어요":"기록 불러오는 중…"}</section>;
  const last=row.points[row.points.length-1];
  const points=row.points.filter(p=>p[0]>=last[0]-range*60000);
  const index=cursor===null?points.length-1:Math.min(points.length-1,cursor);
  const point=points[index];
  const values=points.map(p=>p[1]);
  const low=Math.min(...values), high=Math.max(...values);
  const diff=(point[1]-values[0])*(music?1:-1);
  const format=(n:number)=>n.toLocaleString("ko-KR")+(music?"회":"위");
  const xy=points.map(([t,v])=>[points.length===1?160:5+310*(t-points[0][0])/Math.max(1,last[0]-points[0][0]),
    high===low?54:10+88*(music?high-v:v-low)/(high-low)]);
  const segments:string[][]=[];
  xy.forEach(([x,y],i)=>{
    if(!i||points[i][0]-points[i-1][0]>150000) segments.push([]);
    segments[segments.length-1].push(x+","+y);
  });
  const reset=()=>setCursor(null);
  return <section className="ikh-trend" data-mode={music?"mv":"rank"} aria-label={music?"뮤비 조회수 추이":"음원 순위 추이"}>
    <header><strong>{music?"뮤비 조회수":"음원 순위"}</strong>
      <small>{error?"연결 지연":(!now||now-last[0]>150000)?"마지막 기록":"1분마다 확인"} · {clock(last[0],true)} KST</small></header>
    <div className="ikh-picks">
      {!music&&<select aria-label="음원 플랫폼" value={source} onChange={e=>{setPlatform(e.target.value);reset()}}>{sources.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select>}
      <select aria-label="곡 선택" value={row.title} onChange={e=>{setSong(e.target.value);reset()}}>{tracks.map(t=><option key={t.title}>{t.title}</option>)}</select>
    </div>
    <div className="ikh-value"><b>{format(point[1])}</b>
      {points.length>1&&<span style={{color:diff<0?"#ffa8bb":undefined}}>{diff===0?"변동 없음":(diff>0?"▲ ":"▼ ")+format(Math.abs(diff))}</span>}
    </div>
    <small>{clock(point[0],true)} 기준{points.length>1?" · "+clock(points[0][0])+" 대비":""}</small>
    <div className="ikh-plot">
      <svg viewBox="0 0 320 108" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
        {[10,54,98].map(y=><path key={y} d={"M0 "+y+"H320"} stroke="#ffffff21" strokeDasharray="3 4"/>)}
        {segments.map((seg,i)=>seg.length===1?<circle key={i} cx={seg[0].split(",")[0]} cy={seg[0].split(",")[1]} r="2" fill="currentColor"/>:
          <g key={i}><polygon points={seg[0].split(",")[0]+",108 "+seg.join(" ")+" "+seg[seg.length-1].split(",")[0]+",108"} fill={"url(#"+id+")"}/>
          <polyline points={seg.join(" ")} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/></g>)}
      </svg>
      <i style={{left:xy[index][0]/3.2+"%",top:xy[index][1]/1.08+"%"}}/>
      {points.length>1?<input type="range" min="0" max="1000" value={Math.round((xy[index][0]-5)/310*1000)} aria-label="시각별 기록 탐색" aria-valuetext={clock(point[0])+" "+format(point[1])} onChange={e=>{
        const x=5+Number(e.target.value)*.31;
        const next=xy.reduce((best,p,i)=>Math.abs(p[0]-x)<Math.abs(xy[best][0]-x)?i:best,0);
        setCursor(next===points.length-1?null:next);
      }} onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();setCursor(Math.max(0,Math.min(points.length-1,index+(e.key==="ArrowLeft"?-1:1))))}}}/>:<small>다음 기록부터 추이가 표시돼요</small>}
    </div>
    {points.length>1&&<footer><small>{clock(points[0][0])}</small><small>{high===low?format(low):format(low)+" – "+format(high)}</small><small>{clock(last[0])}</small></footer>}
    <nav aria-label="그래프 기간">{[15,60,360,1440].map(m=><button type="button" key={m} aria-pressed={range===m} onClick={()=>{setRange(m);reset()}}>{m<60?"15분":m/60+"시간"}</button>)}</nav>
  </section>;
}

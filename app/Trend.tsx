"use client";

import {useId,useState} from "react";
import {usePulse} from "./sync-refresh";
import "./trend.css";

const labels:Record<string,string>={mv:"뮤비 조회수",melon:"Melon",flo:"FLO",bugs:"Bugs",spotify:"Spotify",youtube:"YouTube Music"};
function clock(ms:number,day=false){
  const d=new Date(ms+32400000).toISOString();
  return (day?d.slice(5,10)+" ":"")+d.slice(11,16);
}
const periods=[15,60,360,1440];
export function Trend({group,music=false}:{group:string;music?:boolean}){
  const {series,error,now}=usePulse();
  const [platform,setPlatform]=useState(music?"mv":"melon");
  const [song,setSong]=useState("");
  const [range,setRange]=useState(60);
  const [cursor,setCursor]=useState<number|null>(null);
  const id=useId().replace(/:/g,"");
  const rows=series.filter(x=>x.group===group && (x.source==="mv")===music && x.points.length>0);
  const sources=Object.keys(labels).filter(k=>rows.some(x=>x.source===k));
  const source=sources.includes(platform)?platform:sources[0];
  const tracks=rows.filter(x=>x.source===source);
  const row=tracks.find(x=>x.title===song)??tracks[0];
  const heading=music?"뮤비 조회수 추이":"음원 순위 추이";
  if(!row) return <section className="ikh-trend" aria-label={heading}><strong>{heading}</strong><p role="status">{error?"연결 지연 · 다음 확인까지 기다려 주세요":now?"표시할 기록이 없어요":"기록 불러오는 중…"}</p></section>;
  const last=row.points[row.points.length-1];
  const points=row.points.filter(p=>p[0]>=last[0]-range*60000);
  const index=cursor===null?points.length-1:points.reduce((best,p,i)=>Math.abs(p[0]-cursor)<Math.abs(points[best][0]-cursor)?i:best,0);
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
  const top=music?high:low, bottom=music?low:high;
  return <section className="ikh-trend" data-mode={music?"mv":"rank"} aria-label={heading}>
    <header className="ikh-trend-head"><strong>{heading}</strong>
      <small>{error?"연결 지연":now-last[0]>150000?"마지막 기록":"최근 수집"} · {clock(last[0],true)} KST</small></header>
    <div className="ikh-picks">
      {!music&&<label><span>플랫폼</span><select aria-label="음원 플랫폼" value={source} onChange={e=>{setPlatform(e.target.value);reset()}}>{sources.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>}
      <label><span>곡 선택</span><select aria-label="곡 선택" value={row.title} onChange={e=>{setSong(e.target.value);reset()}}>{tracks.map(t=><option key={t.title}>{t.title}</option>)}</select></label>
    </div>
    <nav aria-label="그래프 기간">{periods.map(m=><button type="button" key={m} aria-pressed={range===m} onClick={()=>{setRange(m);reset()}}>{m<60?"15분":m/60+"시간"}</button>)}</nav>
    <div className="ikh-summary">
      <div><small>{cursor===null?"최근 기록":"선택한 시각"} · {clock(point[0],true)}</small><div className="ikh-value"><b>{format(point[1])}</b></div></div>
      <div className="ikh-delta"><small>{clock(points[0][0],true)} 대비</small><strong data-down={diff<0}>{points.length===1?"기록 1건":diff===0?"변동 없음":(diff>0?"▲ ":"▼ ")+format(Math.abs(diff))}</strong></div>
    </div>
    <div className="ikh-chart-layout">
      <div className="ikh-y-axis" aria-hidden="true"><span>{format(top)}</span><span>{format(Math.round((top+bottom)/2))}</span><span>{format(bottom)}</span></div>
      <div className="ikh-plot">
        <svg viewBox="0 0 320 108" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".25"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
          {[10,54,98].map(y=><path key={y} d={"M0 "+y+"H320"} stroke="#ffffff21" strokeDasharray="3 4"/>)}
          {segments.map((seg,i)=>seg.length===1?<circle key={i} cx={seg[0].split(",")[0]} cy={seg[0].split(",")[1]} r="2" fill="currentColor"/>:
            <g key={i}><polygon points={seg[0].split(",")[0]+",108 "+seg.join(" ")+" "+seg[seg.length-1].split(",")[0]+",108"} fill={"url(#"+id+")"}/>
            <polyline points={seg.join(" ")} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/></g>)}
          <path d={"M"+xy[index][0]+" 0V108"} stroke="currentColor" opacity=".45" strokeDasharray="3 4"/>
        </svg>
        <i aria-hidden="true" style={{left:xy[index][0]/3.2+"%",top:xy[index][1]/1.08+"%"}}/>
      </div>
      <div className="ikh-axis-time"><span>{clock(points[0][0],range===1440)}</span><span>{clock(last[0],range===1440)}</span></div>
    </div>
    {points.length>1?<div className="ikh-scrubber"><label htmlFor={id+"-range"}>시각별 기록 탐색</label><button type="button" onClick={reset} disabled={cursor===null}>최신으로</button><input id={id+"-range"} type="range" min="0" max={points.length-1} value={index} aria-valuetext={clock(point[0],true)+" "+format(point[1])} onChange={e=>{const i=Number(e.target.value);setCursor(i===points.length-1?null:points[i][0])}}/></div>:<small>다음 실제 기록이 수집되면 추이가 표시돼요.</small>}
    <p className="ikh-chart-note">{points.length}개 실제 기록 · 기록이 없는 구간은 연결하지 않아요.</p>
  </section>;
}

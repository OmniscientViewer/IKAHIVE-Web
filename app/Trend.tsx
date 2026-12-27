"use client";

import { useText, useLanguage } from "./language";
import {useMemo,useState,type ReactNode,type PointerEvent} from "react";
import {usePulse} from "./sync-refresh";
import {PlatformBrandMark} from "./PlatformMarks";
import {audioTracks,clockLabel,platformNames,preferredAudioPlatform,sortedPoints,trendGeometry,representativeMvs,representativeAudioRows,AUDIO_REPRESENTATIVE_LIMIT,type ChartContext,type DisplayTrack,type AudioChartRow} from "./chart-display";
import {rankMvViews,type MvPulseSeries} from "./mv-chart";
import type {MvViews} from "./archive-hub";
import "./trend.css";

const ranges=[[15,"15분"],[60,"1시간"],[360,"6시간"],[1440,"24시간"]] as const;
const number=(n:number)=>n.toLocaleString("ko-KR");
const koreanFormat=(n:number,mv:boolean)=>number(n)+(mv?"회":"위");
const koreanShort=(n:number,mv:boolean)=>mv?n>=1e8?(n/1e8).toLocaleString("ko-KR",{maximumFractionDigits:3})+"억":n>=1e4?(n/1e4).toLocaleString("ko-KR",{maximumFractionDigits:2})+"만":number(n):number(n)+"위";
function Cover({row}:{row:Pick<DisplayTrack,"cover">}) {
  const [failed,setFailed]=useState(false);
  return <span className="ikh-cover">{row.cover&&!failed?<img src={row.cover} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<span aria-hidden="true">♫</span>}</span>;
}
function Change({delta,music}:{delta:number|null;music:boolean}){
  const ui = useText();
  return <span className={"ikh-change "+(delta===null||delta===0?"is-flat":delta>0?"is-up":"is-down")}>{delta===null?"—":delta===0?"—":(delta>0?"▲ ":"▼ ")+number(Math.abs(delta))+(music?ui("회"):"")}</span>;
}
function ChartGraph({row,music,range,cursor,setCursor}:{row:Pick<DisplayTrack,"points">;music:boolean;range:number;cursor:number|null;setCursor:(value:number|null)=>void}){
  const ui = useText();
  const language = useLanguage();
  const format = language === "ko" ? koreanFormat : (n: number, mv: boolean) => mv ? number(n) + ui("회") : language === "ja" ? number(n) + "位" : "#" + number(n);
  const all=sortedPoints(row.points,music);
  const last=all.at(-1);
  if(!last)return <p className="ikh-empty">{ui("추이 수집 시각이 기록되지 않았습니다.")}</p>;
  const points=all.filter(p=>p[0]>=last[0]-range*60000);
  const first=points[0];
  const index=cursor===null?points.length-1:Math.max(0,Math.min(cursor,points.length-1));
  const graph=trendGeometry(points,music)!;
  const {mode,ticks,xy,solid,dashed,gaps,timeTicks,y}=graph;
  const chosen=points[index], active=xy[index];
  const change=(chosen[1]-first[1])*(music?1:-1);
  const across=clockLabel(first[0],true).slice(0,5)!==clockLabel(last[0],true).slice(0,5);
  const short = language === "ko" ? koreanShort : (n: number, mv: boolean) => mv ? new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 2 }).format(n) : format(n, false);
  const exactAxis=music&&(Math.abs(ticks[0]-ticks.at(-1)!)<100000||new Set(ticks.map(t=>short(t,music))).size!==ticks.length);
  const choose=(i:number)=>setCursor(i===points.length-1?null:i);
  const nearest=(e:PointerEvent<HTMLInputElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    const pos=100*(e.clientX-rect.left)/Math.max(1,rect.width);
    choose(xy.reduce((best,v,i)=>Math.abs(v[0]-pos)<Math.abs(xy[best][0]-pos)?i:best,0));
  };
  const movement=mode==="single"?ui("수집 기록 1건"):mode==="flat"?(music?ui("조회수 변동 없음"):ui("순위 변동 없음")):(music?ui("기간 내 조회수 변화"):ui("기간 내 순위 변화"));
  const deltaLabel=change===0?ui("순변동 없음"):(change>0?"▲ ":"▼ ")+format(Math.abs(change),music);
  return <div className="ikh-graph" data-trend={mode}>
    <div className="ikh-graph-head">
      <span className="ikh-trend-summary">
        {cursor===null?<><strong>{movement}</strong>{mode==="changing"&&<span className={"ikh-change "+(change===0?"is-flat":change>0?"is-up":"is-down")}>{deltaLabel}</span>}</>:<>{ui("선택 기록")} <strong>{format(chosen[1],music)}</strong>{mode==="changing"&&<span className={"ikh-change "+(change===0?"is-flat":change>0?"is-up":"is-down")}>{deltaLabel}</span>}</>}
      </span>
      <small>{clockLabel(chosen[0],true)} KST</small>
    </div>
    <div className="ikh-graph-grid">
      <div className={"ikh-y-axis"+(exactAxis?" is-exact":"")} aria-hidden="true">{ticks.map(t=><span key={t} style={{top:y(t)+"%"}}>{exactAxis?number(t):short(t,music)}</span>)}</div>
      <div className="ikh-plot" aria-label={music?ui("조회수 꺾은선 그래프"):ui("순위 꺾은선 그래프")}>
        {mode==="changing"&&ticks.map(t=><span key={t} className="ikh-gridline" style={{top:y(t)+"%"}}/>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {dashed&&<path className="ikh-line-gap" d={dashed} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeLinecap="round"/>}
          {solid&&<path className="ikh-line-solid" d={solid} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/>}
        </svg>
        {xy.map(([px,py],i)=><span className="ikh-dot" key={points[i][0]} style={{left:px+"%",top:py+"%"}}/>)}
        {cursor!==null&&<span className="ikh-crosshair" style={{left:active[0]+"%"}}/>}<span className="ikh-marker" style={{left:active[0]+"%",top:active[1]+"%"}}/>
        {points.length>1&&<input type="range" min="0" max={points.length-1} step="1" value={index} aria-label={ui("시각별 기록 탐색")} aria-valuetext={clockLabel(chosen[0],true)+" "+format(chosen[1],music)} onChange={e=>choose(Number(e.target.value))}
          onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);nearest(e)}}
          onPointerMove={e=>{if(e.pointerType==="mouse"||e.currentTarget.hasPointerCapture(e.pointerId))nearest(e)}}
          onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}
          onPointerCancel={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}
          onPointerLeave={e=>{if(e.pointerType==="mouse"&&!e.buttons)setCursor(null)}}/>}
      </div>
      <div className={"ikh-x-axis"+(across?" is-cross-day":"")} aria-hidden="true">
        {timeTicks.map(t=><span key={t.time} className={t.mobile?"is-mobile-tick":""} style={{left:t.x+"%",transform:t.x===0?"none":t.x===100?"translateX(-100%)":"translateX(-50%)"}}>{clockLabel(t.time,across,last[0]-first[0]<180_000)}</span>)}
      </div>
    </div>
    <div className="ikh-graph-note">
      <span>{points.length}{ui("건 수집")}{mode==="flat"?" " + ui("· 수집값 기준") : ""}</span>
      {mode==="single"?<span>{ui("다음 기록부터 추이 표시")}</span>:gaps>0&&<span className="ikh-line-legend"><span><i className="ikh-legend-solid"/>{ui("연속 수집")}</span><span><i className="ikh-legend-gap"/>{ui("긴 수집 간격 · 중간값 미수집")}</span></span>}
    </div>
  </div>;
}
export function Trend({group,music=false,context,representativeViews,mvRows,seriesOverride,renderPlay}:{group:string;music?:boolean;context?:ChartContext;representativeViews?:MvViews;mvRows?:DisplayTrack[];seriesOverride?:MvPulseSeries[];renderPlay?:(row:DisplayTrack)=>ReactNode}){
  const ui = useText();
  const language = useLanguage();
  const format = language === "ko" ? koreanFormat : (n: number, mv: boolean) => mv ? number(n) + ui("회") : language === "ja" ? number(n) + "位" : "#" + number(n);
  const {series,error,now}=usePulse();
  const [platformChoice,setPlatform]=useState<string|null>(null);
  const [song,setSong]=useState("");
  const [range,setRange]=useState(60);
  const [cursor,setCursor]=useState<number|null>(null);
  const audio=useMemo(()=>Object.entries(platformNames).map(([id,label])=>({id,label,rows:audioTracks(context,series,group,id,AUDIO_REPRESENTATIVE_LIMIT)})),[context,series,group]);
  const platform=preferredAudioPlatform(audio,platformChoice);
  const representatives=useMemo(()=>representativeViews
    ?representativeMvs(rankMvViews(representativeViews,series,group),audioTracks(context,series,group,"melon"))
    :[],[representativeViews,context,series,group]);
  const rankedAudio=audio.find(s=>s.id===platform)?.rows??[];
  const rows:AudioChartRow[]=music?(mvRows??(seriesOverride??series).filter(s=>s.group===group&&s.source==="mv").flatMap(s=>{const points=sortedPoints(s.points,true);const last=points.at(-1);return last?[{title:s.title,group,album:"",cover:"",value:last[1],rank:0,delta:null,updatedAt:last[0],fallback:false,points}]:[]})):representativeAudioRows(rankedAudio,representatives,series,context?.art??[],group,platform);
  const row=rows.find(t=>t.title===song)??rows[0];
  const reset=()=>setCursor(null);
  const latest=row?.updatedAt;
  const unranked=row?.value===null;
  const recorded=unranked?(latest?ui("과거 수집 기록"):ui("현재 순위 미확인")):latest?(row.fallback?ui("저장 기록"):error?ui("연결 지연"):!now||now-latest>150000?ui("마지막 기록"):ui("최근 수집")):ui("기록 없음");
  return <section className="ikh-trend" data-mode={music?"mv":"rank"} aria-label={music?ui("뮤비 조회수 추이"):ui("음원 순위 추이")}>
    <header className="ikh-heading"><div><h3>{music?ui("공식 M/V 조회수"):ui("음원 차트")}</h3><small>{music?ui("YouTube · 앨범별 대표곡"):ui("Melon 우선 · 대표곡 순위 추적")}</small></div><span className="ikh-status"><i/>{recorded}{latest?" · "+clockLabel(latest,true)+" KST":""}</span></header>
    {!music&&<nav className="ikh-platforms" aria-label={ui("음원 플랫폼")}>{audio.map(p=><button key={p.id} type="button" aria-pressed={p.id===platform} aria-label={p.label} onClick={()=>{setPlatform(p.id);setSong("");reset()}}><PlatformBrandMark id={p.id}/><span>{p.label}</span></button>)}</nav>}
    {!row?<p className="ikh-empty" role="status">{error?ui("연결 지연 · 수집 기록 없음"):!now&&!context&&!mvRows?ui("기록 불러오는 중…"):ui("해당 조건의 순위 기록이 없습니다.")}</p>:<>
      <div className="ikh-selected">
        <Cover key={row.group+row.title} row={row}/>
        <div className="ikh-selected-copy"><strong>{row.title}</strong><small>{group}{row.album?" · "+row.album:""}</small></div>
        <div className="ikh-selected-value"><b className={row.value===null?"ikh-unranked-value":undefined}>{row.value===null?ui("미확인"):format(row.value,music)}</b><small>{row.value===null?(row.points.length?ui("과거 기록") + " "+format(row.points.at(-1)![1],false):ui("현재 순위 기록 없음")):<><Change delta={row.delta} music={music}/> {ui("직전 기록 대비")}</>}</small></div>
      </div>
      {row.points.length>0?<><nav className="ikh-periods" aria-label={ui("그래프 기간")}>{ranges.map(([m,label])=><button key={m} type="button" aria-pressed={range===m} onClick={()=>{setRange(m);reset()}}>{ui(label)}</button>)}</nav>
      <ChartGraph key={row.title+platform} row={row} music={music} range={range} cursor={cursor} setCursor={setCursor}/></>:<p className="ikh-empty ikh-no-rank" role="status">{ui("이 플랫폼에서 확인된 순위 기록이 없습니다.")}</p>}
      {!music&&<div className="ikh-audio-list-summary"><strong>{ui("대표 음원")} {rows.length}{ui("곡")}</strong><small>{ui("순위 기록")} {rows.filter(t=>t.value!==null).length}{ui("곡")}</small></div>}
      <div className="ikh-list-heading"><span>{music?ui("대표곡 내 순위"):ui("차트 순위")} {ui("· 곡명")}</span><span>{music?ui("누적 조회수"):ui("현재 순위")}</span><span>{ui("증감")}</span>{music&&renderPlay&&<span/>}</div>
      <ol className="ikh-track-list" aria-label={music?ui("대표 M/V 순위"):ui("대표 음원 순위")}>
        {rows.map(t=><li key={t.videoId??t.title} className={row.title===t.title?"is-selected":""} data-unranked={t.value===null?"true":undefined}>
          <button type="button" className="ikh-song-row" aria-pressed={row.title===t.title} onClick={()=>{setSong(t.title);reset()}}>
            <span className="ikh-rank-number">{t.rank||"—"}</span><Cover key={t.title} row={t}/><span className="ikh-song-name"><strong>{t.title}</strong><small>{t.album||t.group}</small></span>
            <span className="ikh-song-value"><strong>{t.value===null?ui("미확인"):format(t.value,music)}</strong><small>{t.value===null?(t.points.length?ui("과거") + " "+format(t.points.at(-1)![1],false):ui("순위 기록 없음")):(t.updatedAt?clockLabel(t.updatedAt,true):ui("시각 미기록"))}{t.fallback?" " + ui("· 저장") : ""}</small></span><Change delta={t.delta} music={music}/>
          </button>
          {music&&renderPlay&&t.value!==null&&<span className="ikh-song-play">{renderPlay(t)}</span>}
        </li>)}
      </ol>
    </>}
  </section>;
}

"use client";

import { useEffect, useState } from "react";
import type { AirItem } from "./on-air";

const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone:"Asia/Seoul", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit",
});

export function OnAir({group}: {group:string}) {
  const [rows,setRows] = useState<AirItem[]>([]);
  const [selected,setSelected] = useState("");
  useEffect(() => {
    let stopped = false, busy = false, validUntil = 0;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden || busy || stopped) return;
      busy = true;
      try {
        const response = await fetch("/api/on-air", {
          cache:"no-store", signal:AbortSignal.any([controller.signal,AbortSignal.timeout(14000)]),
        });
        if (response.status === 204) {
          stopped = true;
          setRows([]);
          return;
        }
        if (!response.ok) throw Error();
        const {items,checked}: {items:AirItem[]; checked:number} = await response.json();
        if (stopped) return;
        validUntil = checked + 150000;
        setRows(items);
        setSelected(id => items.some(r => r.id === id && r.state === "live" && r.embed) ? id : "");
      } catch {
        if (!stopped && Date.now() >= validUntil) {
          setRows([]);
          setSelected("");
        }
      } finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh,30000);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[]);
  const visible = rows.filter(r => group === "all" || r.group === group);
  if (!visible.length) return null;
  return (
    <section aria-label="YouTube 실시간 방송" className="mb-4 grid min-w-0 gap-2">
      {visible.map(r => {
        const live = r.state === "live";
        const open = live && r.embed && selected === r.id;
        const href = "https://www.youtube.com/watch?v=" + r.id;
        return (
          <article key={r.id} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--header)]">
            <div className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1 basis-48">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <strong className={live ? "rounded-full bg-red-700 px-2 py-1 text-white" : ""}>
                    {live ? "● LIVE NOW" : r.state === "scheduled" ? "방송 예정" : "다시보기 처리 중"}
                  </strong>
                  <span>{r.group}</span>
                  <time dateTime={r.at}>{kst.format(new Date(r.at))}{live && " 시작"}</time>
                  {r.viewers !== undefined && <span>{r.viewers.toLocaleString("ko-KR")}명 시청 중</span>}
                </div>
                <h2 className="mt-1 break-words text-base font-semibold">{r.title}</h2>
              </div>
              {live && r.embed && (
                <button type="button" className="min-h-11 rounded-full bg-red-700 px-4 text-sm font-semibold text-white"
                  aria-expanded={open} onClick={()=>setSelected(open ? "" : r.id)}>
                  {open ? "시청 종료" : "▶ 실시간 시청"}
                </button>
              )}
              {(!r.embed || open || !live) && <a href={href} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm underline">YouTube에서 열기 ↗</a>}
            </div>
            {open && <iframe title={r.title} className="aspect-video w-full border-0"
              src={"https://www.youtube.com/embed/"+r.id+"?autoplay=1&playsinline=1"}
              referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />}
          </article>
        );
      })}
    </section>
  );
}

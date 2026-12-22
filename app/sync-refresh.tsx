"use client";

import {useEffect, useSyncExternalStore} from "react";
import {useRouter} from "next/navigation";

type Series = {source:string; group:string; title:string; points:[number,number][]};
const initial = {series:[] as Series[], error:false, now:0};
let snapshot = initial;
const listeners = new Set<()=>void>();
function subscribe(fn:()=>void) {
  listeners.add(fn);
  return ()=>{listeners.delete(fn)};
}
export function usePulse() {
  return useSyncExternalStore(subscribe,()=>snapshot,()=>initial);
}
export function SyncRefresh({version}:{version:string}) {
  const router = useRouter();
  useEffect(()=>{
    let busy=false, stopped=false;
    const controller=new AbortController();
    async function update() {
      if (document.hidden || busy) return;
      busy=true;
      try {
        const res=await fetch("/api/pulse",{cache:"no-store",signal:controller.signal});
        if(!res.ok) throw Error();
        const data=await res.json();
        if(stopped) return;
        if(!Array.isArray(data.series)) throw Error();
        snapshot={series:data.series,error:false,now:Date.now()};
        if(data.version!==version) router.refresh();
      } catch {
        if(stopped) return;
        snapshot={...snapshot,error:true,now:Date.now()};
      } finally { busy=false; }
      listeners.forEach(fn=>fn());
    }
    void update();
    const id=setInterval(update,60000);
    document.addEventListener("visibilitychange",update);
    window.addEventListener("online",update);
    return ()=>{stopped=true;controller.abort();clearInterval(id);document.removeEventListener("visibilitychange",update);window.removeEventListener("online",update)};
  },[router,version]);
  return null;
}

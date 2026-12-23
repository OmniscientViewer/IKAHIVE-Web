"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";

const FOCUS_KEY = "ikahive-shorts-hide-menu";
const HIDE_DELAY = 3000;

export function useShortsFocus(active: boolean) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    try { setEnabled(localStorage.getItem(FOCUS_KEY) === "1"); } catch { /* storage unavailable */ }
    setReady(true);
  }, []);

  const hideIfIdle = useCallback(() => {
    timer.current = null;
    // Do not hide a drawer while reading or writing a comment.
    if (!rootRef.current || rootRef.current.querySelector("[data-shorts-keep-open]")) return;
    setHidden(true);
  }, []);

  const restartTimer = useCallback(() => {
    if (!active || !enabled) return;
    clearTimer();
    timer.current = setTimeout(hideIfIdle, HIDE_DELAY);
  }, [active, enabled, clearTimer, hideIfIdle]);

  const reveal = useCallback(() => {
    if (!active || !enabled) return;
    setHidden(false);
    restartTimer();
  }, [active, enabled, restartTimer]);

  const handleClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (!active || !enabled) return;
    if (event.target instanceof Element && event.target.closest(".ikh-shorts-fullscreen")) return;
    // The dedicated shield inside the video handles cross-origin iframe taps.
    if (hidden) reveal();
    else restartTimer();
  }, [active, enabled, hidden, reveal, restartTimer]);

  const toggle = useCallback(() => {
    if (!active) return;
    clearTimer();
    const next = !enabled;
    setEnabled(next);
    setHidden(next);
    try { localStorage.setItem(FOCUS_KEY, next ? "1" : "0"); } catch { /* storage unavailable */ }
  }, [active, enabled, clearTimer]);

  useEffect(() => {
    clearTimer();
    setHidden(active && ready && enabled);
    setFullscreenError(false);
    return clearTimer;
  }, [active, ready, enabled, clearTimer]);

  useEffect(() => {
    if (!active) return;
    const sync = () => setFullscreen(document.fullscreenElement === rootRef.current);
    sync();
    document.addEventListener("fullscreenchange", sync);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) reveal();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", onKey);
    };
  }, [active, reveal]);

  const toggleFullscreen = useCallback(async () => {
    const root = rootRef.current;
    if (!root) return;
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === root) await document.exitFullscreen();
      else if (root.requestFullscreen) await root.requestFullscreen();
      else setFullscreenError(true);
    } catch { setFullscreenError(true); }
  }, []);

  return {
    rootRef, enabled: active && enabled, hidden: active && enabled && hidden,
    fullscreen: active && fullscreen, fullscreenError: active && fullscreenError,
    toggle, reveal, restartTimer, handleClick, toggleFullscreen,
  };
}

export type ShortsFocus = ReturnType<typeof useShortsFocus>;

export function ShortsHideMenuButton({ focus, onBeforeToggle }: { focus: ShortsFocus; onBeforeToggle?: () => void }) {
  const label = focus.enabled ? "메뉴 항상 표시" : "메뉴 숨기기";
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={focus.enabled}
      className={`player-fav-btn ${focus.enabled ? "is-active" : ""}`}
      onClick={() => { onBeforeToggle?.(); focus.toggle(); }}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
        <circle cx="12" cy="12" r="2.5" />
        {!focus.enabled && <path d="m4 4 16 16" />}
      </svg>
      <span className="fav-star-tip">{label}</span>
    </button>
  );
}

export function ShortsFullscreenButton({ focus }: { focus: ShortsFocus }) {
  const label = focus.fullscreen ? "전체화면 해제" : "전체화면";
  return (
    <div className="ikh-shorts-fullscreen">
      {focus.fullscreenError && <span role="status">브라우저에서 전체화면을 지원하지 않습니다.</span>}
      <button type="button" className="ikh-player-btn" aria-label={label} title={label} onClick={focus.toggleFullscreen}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {focus.fullscreen ? <path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5" /> : <path d="M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5" />}
        </svg>
      </button>
    </div>
  );
}

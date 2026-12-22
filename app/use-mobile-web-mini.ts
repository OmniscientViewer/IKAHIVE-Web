"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { isStoredRecord, readStoredJson, writeStoredJson } from "./browser-storage";
import { PIP_DOCK, PIP_MARGIN, PIP_TALL, PIP_WIDE, pipHeight, pipVideoHeight, snapPip, validAspect, type PipRect, type PipBounds } from "./mobile-pip-layout";
import { canFitWebMini, fitWebMini, miniPreference, rememberWebMini, restoreWebMini, resizeWebMini, pinchWebMini, type MiniPoint, type MiniPreference } from "./mobile-pip-layout";

const STORAGE_KEY = "ikahive.mobile-web-mini.v1";
const aspectCache = new Map<string, number>();
type Pointer = MiniPoint & { id: number };
type Gesture = { rect: PipRect; start: Pointer[]; drag: boolean };

function bounds(): PipBounds {
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  return {
    left: left + PIP_MARGIN, top: top + PIP_MARGIN,
    right: Math.max(left + PIP_MARGIN, left + (viewport?.width ?? window.innerWidth) - PIP_MARGIN),
    bottom: Math.max(top + PIP_MARGIN, top + (viewport?.height ?? window.innerHeight) - PIP_DOCK),
  };
}

function preferenceKey(b: PipBounds, ratio: number) {
  return (b.right - b.left > b.bottom - b.top ? "landscape" : "portrait") + (ratio > 1 ? "-tall" : "-wide");
}

function storedPreferences(): Record<string, MiniPreference> {
  const result = readStoredJson("localStorage", STORAGE_KEY);
  if (!result.ok || !isStoredRecord(result.value)) return {};
  const preferences: Record<string, MiniPreference> = {};
  for (const key of ["landscape-wide", "landscape-tall", "portrait-wide", "portrait-tall"]) {
    const value = miniPreference(result.value[key]);
    if (value) preferences[key] = value;
  }
  return preferences;
}

function rectStyle(rect: PipRect, ratio: number): CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.width, height: pipHeight(rect.width, ratio),
    right: "auto", bottom: "auto", "--mini-video-height": `${pipVideoHeight(rect.width, ratio)}px` } as CSSProperties;
}

export function useMobileWebMini(enabled: boolean, videoId: string | undefined, shorts: boolean) {
  const [active, setActive] = useState(false);
  const [rect, setRect] = useState<PipRect | null>(null);
  const [canMinimize, setCanMinimize] = useState(false);
  const [aspect, setAspect] = useState<{ id: string; ratio: number } | null>(null);
  const ratio = shorts ? PIP_TALL : aspect && aspect.id === videoId ? aspect.ratio : PIP_WIDE;
  const miniPlayer = enabled && Boolean(videoId) && active && rect !== null;
  const shellRef = useRef<HTMLDivElement>(null);
  const current = useRef<PipRect | null>(null);
  const preferences = useRef<Record<string, MiniPreference> | null>(null);
  const pointers = useRef(new Map<number, Pointer>());
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);

  function prefs() {
    return preferences.current ??= storedPreferences();
  }

  function stopGesture() {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    pointers.current.clear();
    gesture.current = null;
  }

  function paintRect(value: PipRect) {
    const el = shellRef.current;
    if (!el || !el.hasAttribute("data-ikahive-mini")) return;
    el.style.left = `${value.x}px`; el.style.top = `${value.y}px`;
    el.style.width = `${value.width}px`; el.style.height = `${pipHeight(value.width, ratio)}px`;
    el.style.setProperty("--mini-video-height", `${pipVideoHeight(value.width, ratio)}px`);
  }

  function applyRect(next: PipRect, save = false) {
    current.current = next;
    paintRect(next);
    setRect(next);
    if (save) {
      const b = bounds();
      prefs()[preferenceKey(b, ratio)] = rememberWebMini(next, b, ratio);
      writeStoredJson("localStorage", STORAGE_KEY, prefs());
    }
  }

  function restore() {
    stopGesture();
    setActive(false);
    setRect(null);
    current.current = null;
  }

  function minimize() {
    if (!enabled || !videoId) return;
    const b = bounds();
    if (!canFitWebMini(b, ratio)) return;
    applyRect(restoreWebMini(prefs()[preferenceKey(b, ratio)] ?? null, b, ratio));
    setActive(true);
  }

  function resize(delta: number) {
    if (!current.current) return;
    applyRect(resizeWebMini(current.current, current.current.width + delta, bounds(), ratio), true);
  }

  // One bounded metadata lookup per regular video when the mini window is used.
  // The existing aspect endpoint is best effort; no polling or thumbnail guessing.
  useEffect(() => {
    if (!miniPlayer || !videoId || shorts) return;
    const cached = aspectCache.get(videoId);
    if (cached !== undefined) {
      setAspect({ id: videoId, ratio: cached });
      return;
    }
    const controller = new AbortController();
    fetch(`/api/mobile-aspect?v=${encodeURIComponent(videoId)}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((value) => {
        if (controller.signal.aborted) return;
        const next = validAspect(value?.width, value?.height) ?? PIP_WIDE;
        if (aspectCache.size >= 48) aspectCache.delete(aspectCache.keys().next().value!);
        aspectCache.set(videoId, next);
        setAspect({ id: videoId, ratio: next });
      })
      .catch(() => { /* continue with safe 16:9 fallback */ });
    return () => controller.abort();
  }, [miniPlayer, videoId, shorts]);

  useEffect(() => {
    if (!enabled || !videoId) {
      if (active) restore();
      setCanMinimize(false);
      return;
    }
    const fit = () => {
      const b = bounds();
      const fits = canFitWebMini(b, ratio);
      setCanMinimize(fits);
      if (!active) return;
      if (!fits) { restore(); return; }
      stopGesture();
      applyRect(restoreWebMini(prefs()[preferenceKey(b, ratio)] ?? null, b, ratio));
    };
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("orientationchange", fit);
      window.visualViewport?.removeEventListener("resize", fit);
      stopGesture();
    };
  }, [enabled, videoId, active, ratio]);

  // Only the independent toolbar owns drag/pinch input; the YouTube iframe
  // remains unobstructed. Pointer moves paint the shell at most once per frame
  // without rerendering the archive list. Commit and save on release.
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!current.current || event.button !== 0 || pointers.current.size >= 2) return;
    if (pointers.current.size === 0) suppressClick.current = false;
    const point = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pointers.current.set(point.id, point);
    const start = [...pointers.current.values()];
    const drag = start.length === 1 && (event.target as HTMLElement).closest("[data-mini-drag]") !== null;
    if (drag || start.length === 2) {
      event.preventDefault();
      suppressClick.current = start.length === 2;
      for (const p of start) {
        try { event.currentTarget.setPointerCapture(p.id); } catch { /* optional pointer support */ }
      }
      gesture.current = { rect: current.current, start, drag };
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (!g) return;
    const end = g.start.map((p) => pointers.current.get(p.id));
    if (end.some((p) => !p)) return;
    const b = bounds();
    if (!canFitWebMini(b, ratio)) return;
    let next: PipRect;
    if (g.start.length === 2) {
      next = pinchWebMini(g.rect, [g.start[0], g.start[1]], [end[0]!, end[1]!], b, ratio);
      suppressClick.current = true;
    } else if (g.drag) {
      const dx = end[0]!.x - g.start[0].x, dy = end[0]!.y - g.start[0].y;
      if (Math.hypot(dx, dy) > 3) suppressClick.current = true;
      next = fitWebMini({ ...g.rect, x: g.rect.x + dx, y: g.rect.y + dy }, b, ratio);
    } else return;
    current.current = next;
    if (!frame.current) frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (current.current) paintRect(current.current);
    });
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (gesture.current && current.current) {
      const next = snapPip(current.current, bounds(), ratio);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
      applyRect(next, suppressClick.current);
      // Allow one-finger movement to continue after a pinch.
      const remaining = [...pointers.current.values()];
      gesture.current = remaining.length === 1 ? { rect: next, start: remaining, drag: true } : null;
    }
  }

  function clickCapture(event: MouseEvent<HTMLDivElement>) {
    if (suppressClick.current && event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return { miniPlayer, canMinimize, minimize, restore, resize, shellRef,
    style: miniPlayer && rect ? rectStyle(rect, ratio) : undefined,
    toolbar: { onPointerDown: pointerDown, onPointerMove: pointerMove, onPointerUp: pointerEnd, onPointerCancel: pointerEnd,
      onLostPointerCapture: pointerEnd, onClickCapture: clickCapture } };
}

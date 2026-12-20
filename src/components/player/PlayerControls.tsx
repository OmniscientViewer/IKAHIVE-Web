"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

const RATES = [
  { value: 0.5, label: "0.5x" },
  { value: 0.75, label: "0.75x" },
  { value: 1, label: "1.0x (보통)" },
  { value: 1.25, label: "1.25x" },
  { value: 1.5, label: "1.5x" },
  { value: 2, label: "2.0x" },
];

const CAPTIONS = [
  { id: "off", label: "자막 끄기 (Off)" },
  { id: "ko", label: "한국어" },
  { id: "en", label: "English" },
  { id: "ja", label: "日本語" },
  { id: "zh", label: "中文" },
  { id: "fr", label: "Français" },
] as const;

export type CaptionLang = (typeof CAPTIONS)[number]["id"];

export function formatPlayerClock(seconds: number, padMinutes = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return padMinutes ? "00:00" : "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  }
  return `${padMinutes ? String(minutes).padStart(2, "0") : minutes}:${String(rest).padStart(2, "0")}`;
}

export function PlayerControls({
  shorts,
  playing,
  currentTime,
  duration,
  muted,
  volume,
  rate,
  fullscreen,
  caption,
  onTogglePlay,
  onSeek,
  onSkip,
  onToggleMute,
  onVolume,
  onRate,
  onCaption,
  onToggleFullscreen,
  onMenuOpenChange,
}: {
  shorts: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  volume: number;
  rate: number;
  fullscreen: boolean;
  caption: CaptionLang;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSkip: (delta: number) => void;
  onToggleMute: () => void;
  onVolume: (volume: number) => void;
  onRate: (rate: number) => void;
  onCaption: (caption: CaptionLang) => void;
  onToggleFullscreen: () => void;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const [preview, setPreview] = useState<{ time: number; x: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<"rate" | "cc" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const max = duration > 0 ? duration : 0;
  const ratio = max > 0 ? Math.min(Math.max(currentTime / max, 0), 1) : 0;
  const thumbRatio = preview && max > 0 ? preview.time / max : ratio;

  useEffect(() => {
    onMenuOpenChange(menu !== null);
  }, [menu, onMenuOpenChange]);

  useEffect(() => {
    if (!menu) return;
    function onPointerDown(event: globalThis.PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setMenu(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [menu]);

  function timeFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const nextRatio = rect.width > 0 ? Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1) : 0;
    return { time: nextRatio * max, x: nextRatio * rect.width };
  }

  function seekFromPointer(event: PointerEvent<HTMLDivElement>) {
    if (max <= 0) return;
    const next = timeFromPointer(event);
    setPreview(next);
    onSeek(next.time);
  }

  return (
    <div ref={rootRef} className={`ikahive-player-controls${shorts ? " is-shorts" : ""}`}>
      <div
        className={`ikahive-player-timeline${dragging ? " is-dragging" : ""}`}
        role="slider"
        aria-label="재생 위치"
        aria-valuemin={0}
        aria-valuemax={Math.floor(max)}
        aria-valuenow={Math.floor(currentTime)}
        onPointerMove={(event) => {
          if (max <= 0) return;
          const next = timeFromPointer(event);
          setPreview(next);
          if (dragging) onSeek(next.time);
        }}
        onPointerLeave={() => {
          if (!dragging) setPreview(null);
        }}
        onPointerDown={(event) => {
          if (max <= 0) return;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* pointer capture is unavailable for some synthetic events */
          }
          setDragging(true);
          seekFromPointer(event);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          setDragging(false);
        }}
      >
        <div className="ikahive-player-timeline-track">
          <div className="ikahive-player-timeline-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
        <div className="ikahive-player-timeline-thumb" style={{ left: `${thumbRatio * 100}%` }} />
        {preview ? (
          <div className="ikahive-player-time-tip" style={{ left: preview.x }}>
            {formatPlayerClock(preview.time, true)}
          </div>
        ) : null}
      </div>
      <div className="ikahive-player-row">
        <div className="ikahive-player-left">
          {shorts ? null : (
            <>
              <button type="button" className="ikahive-player-btn" aria-label={playing ? "일시정지" : "재생"} onClick={onTogglePlay}>
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button type="button" className="ikahive-player-btn" aria-label="5초 뒤로" onClick={() => onSkip(-5)}>
                <SkipIcon back />
              </button>
              <button type="button" className="ikahive-player-btn" aria-label="5초 앞으로" onClick={() => onSkip(5)}>
                <SkipIcon />
              </button>
            </>
          )}
          <div className="ikahive-player-volume">
            <button type="button" className="ikahive-player-btn" aria-label={muted ? "음소거 해제" : "음소거"} onClick={onToggleMute}>
              {muted || volume === 0 ? <MuteIcon /> : <VolumeIcon />}
            </button>
            <input
              className="ikahive-player-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="볼륨"
              onChange={(event) => onVolume(Number(event.target.value))}
            />
          </div>
          <span className="ikahive-player-time">
            {formatPlayerClock(currentTime)} / {formatPlayerClock(duration)}
          </span>
        </div>
        <div className="ikahive-player-right">
          <div className="ikahive-player-menu-wrap">
            <button
              type="button"
              className="ikahive-player-rate"
              aria-label="배속"
              aria-expanded={menu === "rate"}
              onClick={() => setMenu((current) => (current === "rate" ? null : "rate"))}
            >
              {rate.toFixed(rate % 1 === 0 ? 1 : 2)}x
            </button>
            {menu === "rate" ? (
              <div className="ikahive-player-menu" role="menu" aria-label="배속 메뉴">
                {RATES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="menuitem"
                    className="ikahive-player-menu-item"
                    onClick={() => {
                      onRate(item.value);
                      setMenu(null);
                    }}
                  >
                    <span>{item.label}</span>
                    {rate === item.value ? <span aria-hidden="true">✓</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="ikahive-player-menu-wrap">
            <button
              type="button"
              className={`ikahive-player-btn ikahive-player-cc${caption !== "off" ? " is-on" : ""}`}
              aria-label="자막"
              aria-pressed={caption !== "off"}
              aria-expanded={menu === "cc"}
              onClick={() => setMenu((current) => (current === "cc" ? null : "cc"))}
            >
              CC
            </button>
            {menu === "cc" ? (
              <div className="ikahive-player-menu" role="menu" aria-label="자막 메뉴">
                {CAPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className="ikahive-player-menu-item"
                    onClick={() => {
                      onCaption(item.id);
                      setMenu(null);
                    }}
                  >
                    <span>{item.label}</span>
                    {caption === item.id ? <span aria-hidden="true">✓</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button type="button" className="ikahive-player-btn" aria-label={fullscreen ? "전체화면 종료" : "전체화면"} onClick={onToggleFullscreen}>
            <FullscreenIcon />
          </button>
        </div>
      </div>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function SkipIcon({ back = false }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {back ? (
        <path d="M7.2 8.2A6.2 6.2 0 1 0 12 5.8" strokeLinecap="round" />
      ) : (
        <path d="M16.8 8.2A6.2 6.2 0 1 1 12 5.8" strokeLinecap="round" />
      )}
      {back ? <path d="M7.4 5.2v3.4H4" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M16.6 5.2v3.4H20" strokeLinecap="round" strokeLinejoin="round" />}
      <text x="12" y="14.2" textAnchor="middle" fill="currentColor" stroke="none" fontSize="7.5" fontWeight="700">
        5
      </text>
    </svg>
  );
}

function VolumeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 10v4h3l4 3V7L7 10H4z" strokeLinejoin="round" />
      <path d="M16 9.2a4 4 0 0 1 0 5.6" strokeLinecap="round" />
    </svg>
  );
}

function MuteIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 10v4h3l4 3V7L7 10H4z" strokeLinejoin="round" />
      <path d="m16 10 4 4m0-4-4 4" strokeLinecap="round" />
    </svg>
  );
}

function FullscreenIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

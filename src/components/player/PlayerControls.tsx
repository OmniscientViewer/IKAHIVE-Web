"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

const RATES = [
  { value: 0.5, label: "0.5x" },
  { value: 1, label: "1.0x" },
  { value: 1.25, label: "1.25x" },
  { value: 1.5, label: "1.5x" },
  { value: 2, label: "2.0x" },
];

export type CaptionLang = "off" | "ko";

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

function formatRate(rate: number) {
  return `${Number.isInteger(rate) ? rate.toFixed(1) : String(rate)}x`;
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
  buffered = 0,
  onTogglePlay,
  onSeek,
  onSkip,
  onToggleMute,
  onVolume,
  onRate,
  onToggleCaption,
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
  buffered?: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSkip: (delta: number) => void;
  onToggleMute: () => void;
  onVolume: (volume: number) => void;
  onRate: (rate: number) => void;
  onToggleCaption: () => void;
  onToggleFullscreen: () => void;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const [preview, setPreview] = useState<{ time: number; x: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<"rate" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const max = duration > 0 ? duration : 0;
  const ratio = max > 0 ? Math.min(Math.max(currentTime / max, 0), 1) : 0;
  const bufferedRatio = max > 0 ? Math.min(Math.max(buffered / max, 0), 1) : 0;
  const thumbRatio = preview && max > 0 ? preview.time / max : ratio;
  const iconClass = fullscreen ? "ikahive-player-icon is-fs" : "ikahive-player-icon";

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
    <div ref={rootRef} className={`ikahive-player-controls${shorts ? " is-shorts" : ""}${fullscreen ? " is-fullscreen" : ""}`}>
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
          <div className="ikahive-player-timeline-buffered" style={{ width: `${bufferedRatio * 100}%` }} />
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
                {playing ? <PauseIcon className={iconClass} /> : <PlayIcon className={iconClass} />}
              </button>
              <button type="button" className="ikahive-player-btn" aria-label="5초 뒤로" onClick={() => onSkip(-5)}>
                <SkipIcon className={iconClass} back />
              </button>
              <button type="button" className="ikahive-player-btn" aria-label="5초 앞으로" onClick={() => onSkip(5)}>
                <SkipIcon className={iconClass} />
              </button>
            </>
          )}
          <div className="ikahive-player-volume">
            <button type="button" className="ikahive-player-btn" aria-label={muted ? "음소거 해제" : "음소거"} onClick={onToggleMute}>
              {muted || volume === 0 ? <MuteIcon className={iconClass} /> : <VolumeIcon className={iconClass} />}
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
              className={`ikahive-player-btn ikahive-player-cc${caption !== "off" ? " is-on" : ""}`}
              aria-label="자막"
              aria-pressed={caption !== "off"}
              onClick={onToggleCaption}
            >
              <CcIcon className={iconClass} on={caption !== "off"} />
              {caption !== "off" ? <span className="ikahive-player-cc-bar" aria-hidden="true" /> : null}
            </button>
          </div>
          <div className="ikahive-player-menu-wrap">
            <button
              type="button"
              className="ikahive-player-rate"
              aria-label="배속"
              aria-expanded={menu === "rate"}
              onClick={() => setMenu((current) => (current === "rate" ? null : "rate"))}
            >
              {formatRate(rate)}
            </button>
            {menu === "rate" ? (
              <div className="ikahive-player-menu is-rate" role="menu" aria-label="배속 메뉴">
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
                    <span className="ikahive-player-menu-check" aria-hidden="true">
                      {rate === item.value ? (
                        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M3.5 8.2 6.4 11l6.1-6.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : null}
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button type="button" className="ikahive-player-btn" aria-label={fullscreen ? "전체화면 종료" : "전체화면"} onClick={onToggleFullscreen}>
            <FullscreenIcon className={iconClass} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShortsPlayerChrome({
  playing,
  currentTime,
  duration,
  buffered = 0,
  muted,
  volume,
  caption,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onVolume,
  onToggleCaption,
}: {
  playing: boolean;
  currentTime: number;
  duration: number;
  buffered?: number;
  muted: boolean;
  volume: number;
  caption: CaptionLang;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onVolume: (volume: number) => void;
  onToggleCaption: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const max = duration > 0 ? duration : 0;
  const ratio = max > 0 ? Math.min(Math.max(currentTime / max, 0), 1) : 0;
  const bufferedRatio = max > 0 ? Math.min(Math.max(buffered / max, 0), 1) : 0;

  function timeFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const nextRatio = rect.width > 0 ? Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1) : 0;
    return nextRatio * max;
  }

  return (
    <>
      <div className="ikahive-shorts-top-left">
        <button type="button" className="ikahive-shorts-round" aria-label={playing ? "일시정지" : "재생"} onClick={onTogglePlay}>
          {playing ? <PauseIcon className="ikahive-shorts-icon" /> : <PlayIcon className="ikahive-shorts-icon" />}
        </button>
        <div className="ikahive-shorts-volume">
          <button type="button" className="ikahive-shorts-round" aria-label={muted ? "음소거 해제" : "음소거"} onClick={onToggleMute}>
            {muted || volume === 0 ? <MuteIcon className="ikahive-shorts-icon" /> : <VolumeIcon className="ikahive-shorts-icon" />}
          </button>
          <input
            className="ikahive-shorts-volume-slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="볼륨"
            onChange={(event) => onVolume(Number(event.target.value))}
          />
        </div>
      </div>
      <div className="ikahive-shorts-top-right">
        <button
          type="button"
          className={`ikahive-shorts-round ikahive-shorts-cc${caption !== "off" ? " is-on" : ""}`}
          aria-label="자막"
          aria-pressed={caption !== "off"}
          onClick={onToggleCaption}
        >
          <CcIcon className="ikahive-shorts-icon" on={caption !== "off"} />
          {caption !== "off" ? <span className="ikahive-player-cc-bar" aria-hidden="true" /> : null}
        </button>
      </div>
      <div
        className={`ikahive-shorts-progress${dragging ? " is-dragging" : ""}`}
        role="slider"
        aria-label="재생 위치"
        aria-valuemin={0}
        aria-valuemax={Math.floor(max)}
        aria-valuenow={Math.floor(currentTime)}
        onPointerMove={(event) => {
          if (!dragging || max <= 0) return;
          onSeek(timeFromPointer(event));
        }}
        onPointerDown={(event) => {
          if (max <= 0) return;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* pointer capture is unavailable for some synthetic events */
          }
          setDragging(true);
          onSeek(timeFromPointer(event));
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          setDragging(false);
        }}
      >
        <div className="ikahive-shorts-progress-track">
          <div className="ikahive-player-timeline-buffered" style={{ width: `${bufferedRatio * 100}%` }} />
          <div className="ikahive-player-timeline-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
      </div>
    </>
  );
}

function PlayIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5z" />
    </svg>
  );
}

function PauseIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function SkipIcon({ className, back = false }: { className: string; back?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {back ? (
        <path d="M7.2 8.2A6.2 6.2 0 1 0 12 5.8" strokeLinecap="round" />
      ) : (
        <path d="M16.8 8.2A6.2 6.2 0 1 1 12 5.8" strokeLinecap="round" />
      )}
      {back ? <path d="M7.4 5.2v3.4H4" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M16.6 5.2v3.4H20" strokeLinecap="round" strokeLinejoin="round" />}
      <text x="12" y="15.1" textAnchor="middle" fill="currentColor" stroke="none" fontSize="9.5" fontWeight="800">
        5
      </text>
    </svg>
  );
}

function VolumeIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 10v4h3l4 3V7L7 10H4z" strokeLinejoin="round" />
      <path d="M16 9.2a4 4 0 0 1 0 5.6" strokeLinecap="round" />
    </svg>
  );
}

function MuteIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 10v4h3l4 3V7L7 10H4z" strokeLinejoin="round" />
      <path d="m16 10 4 4m0-4-4 4" strokeLinecap="round" />
    </svg>
  );
}

function CcIcon({ className, on = false }: { className: string; on?: boolean }) {
  if (on) {
    return (
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="6" width="17" height="12" rx="2.2" fill="#fff" />
        <path d="M10.2 10.2a2.1 2.1 0 1 0 0 3.6M16.4 10.2a2.1 2.1 0 1 0 0 3.6" fill="none" stroke="#090B10" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3.5" y="6" width="17" height="12" rx="2.2" />
      <path d="M10.2 10.2a2.1 2.1 0 1 0 0 3.6M16.4 10.2a2.1 2.1 0 1 0 0 3.6" strokeLinecap="round" />
    </svg>
  );
}

function FullscreenIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

"use client";

import { useState, type PointerEvent } from "react";

const RATES = [1, 1.25, 1.5, 1.75, 2];

export function formatPlayerClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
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
  onTogglePlay,
  onSeek,
  onSkip,
  onToggleMute,
  onVolume,
  onRate,
  onToggleFullscreen,
}: {
  shorts: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  volume: number;
  rate: number;
  fullscreen: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSkip: (delta: number) => void;
  onToggleMute: () => void;
  onVolume: (volume: number) => void;
  onRate: (rate: number) => void;
  onToggleFullscreen: () => void;
}) {
  const [preview, setPreview] = useState<{ time: number; x: number } | null>(null);
  const max = duration > 0 ? duration : 0;
  const ratio = max > 0 ? Math.min(Math.max(currentTime / max, 0), 1) : 0;

  function timeFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const nextRatio = rect.width > 0 ? Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1) : 0;
    return { time: nextRatio * max, x: nextRatio * rect.width };
  }

  return (
    <div className={`ikahive-player-controls${shorts ? " is-shorts" : ""}`}>
      <div
        className="ikahive-player-timeline"
        role="slider"
        aria-label="재생 위치"
        aria-valuemin={0}
        aria-valuemax={Math.floor(max)}
        aria-valuenow={Math.floor(currentTime)}
        onPointerMove={(event) => {
          if (max <= 0) return;
          setPreview(timeFromPointer(event));
        }}
        onPointerLeave={() => setPreview(null)}
        onPointerDown={(event) => {
          if (max <= 0) return;
          const next = timeFromPointer(event);
          setPreview(next);
          onSeek(next.time);
        }}
      >
        <div className="ikahive-player-timeline-track">
          <div className="ikahive-player-timeline-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
        {preview ? (
          <div className="ikahive-player-time-tip" style={{ left: preview.x }}>
            {formatPlayerClock(preview.time)}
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
            {shorts ? null : (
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
            )}
          </div>
          <span className="ikahive-player-time">
            {formatPlayerClock(currentTime)} / {formatPlayerClock(duration)}
          </span>
        </div>
        <div className="ikahive-player-right">
          {shorts ? null : (
            <button
              type="button"
              className="ikahive-player-rate"
              aria-label="배속"
              onClick={() => {
                const index = RATES.findIndex((value) => value === rate);
                onRate(RATES[(index + 1) % RATES.length] ?? 1);
              }}
            >
              {Number.isInteger(rate) ? `${rate.toFixed(1)}x` : `${rate}x`}
            </button>
          )}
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
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      {back ? <path d="M11 7 6 12l5 5M18 7l-5 5 5 5" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M13 7l5 5-5 5M6 7l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />}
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

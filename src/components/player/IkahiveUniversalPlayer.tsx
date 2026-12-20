"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import {
  MediaPlayer,
  MediaProvider,
  isYouTubeProvider,
  type MediaPlayerInstance,
} from "@vidstack/react";
import "@vidstack/react/player/styles/base.css";
import { PlayerControls } from "./PlayerControls";
import "./player.css";

export type IkahivePlayerHandle = {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  isPaused: () => boolean;
};

export function isShortsPlayback(video: { shorts?: boolean; url?: string | null }): boolean {
  return video.shorts === true || Boolean(video.url && video.url.includes("/shorts/"));
}

function requestHdAudio(root: HTMLElement | null) {
  const frame = root?.querySelector("iframe");
  if (!frame?.contentWindow) return;
  const send = (func: string, args: unknown[] = []) => {
    frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  };
  send("setVolume", [100]);
  send("setPlaybackQuality", ["hd1080"]);
}

export const IkahiveUniversalPlayer = forwardRef<
  IkahivePlayerHandle,
  {
    videoId: string;
    title: string;
    group?: string | null;
    shorts?: boolean;
    startAt?: number;
    onTimeUpdate?: (time: number, duration: number) => void;
    onPlay?: () => void;
    onPause?: () => void;
    onEnded?: () => void;
  }
>(function IkahiveUniversalPlayer(
  { videoId, title, group, shorts = false, startAt = 0, onTimeUpdate, onPlay, onPause, onEnded },
  ref,
) {
  const playerRef = useRef<MediaPlayerInstance>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number>(0);
  const clickTimer = useRef<number>(0);
  const startedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(true);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  const clearHide = () => window.clearTimeout(hideTimer.current);

  const hideChromeSoon = useCallback((delay: number) => {
    clearHide();
    hideTimer.current = window.setTimeout(() => setChromeVisible(false), delay);
  }, []);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    if (playerRef.current?.state.playing) hideChromeSoon(1800);
  }, [hideChromeSoon]);

  useImperativeHandle(ref, () => ({
    play: () => {
      void playerRef.current?.play();
    },
    pause: () => {
      void playerRef.current?.pause();
    },
    seek: (time: number) => {
      if (playerRef.current) playerRef.current.currentTime = time;
    },
    getCurrentTime: () => playerRef.current?.currentTime ?? 0,
    getDuration: () => playerRef.current?.duration ?? 0,
    isPaused: () => playerRef.current?.paused ?? true,
  }));

  useEffect(() => {
    startedRef.current = false;
    setPlaying(false);
    setPaused(true);
    setChromeVisible(true);
    setCurrentTime(0);
    setDuration(0);
    return () => {
      clearHide();
      window.clearTimeout(clickTimer.current);
      const frame = rootRef.current?.querySelector("iframe");
      if (frame) frame.src = "about:blank";
    };
  }, [videoId]);

  useEffect(() => {
    function onFullscreenChange() {
      setFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || isTypingTarget(document.activeElement)) return;
      const player = playerRef.current;
      if (!player) return;
      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        if (player.paused) void player.play();
        else void player.pause();
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const delta = event.key === "ArrowLeft" ? -5 : 5;
        const next = Math.max(0, Math.min(player.duration || 0, player.currentTime + delta));
        player.currentTime = next;
        return;
      }
      if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        player.muted = !player.muted;
        setMuted(player.muted);
        return;
      }
      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        if (document.fullscreenElement) void player.exitFullscreen();
        else void player.enterFullscreen();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function togglePlay() {
    const player = playerRef.current;
    if (!player) return;
    if (player.paused) void player.play();
    else void player.pause();
  }

  function toggleFullscreen() {
    const player = playerRef.current;
    if (!player) return;
    if (document.fullscreenElement) void player.exitFullscreen();
    else void player.enterFullscreen();
  }

  function onSurfaceClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, input, .ikahive-player-timeline")) return;
    window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => togglePlay(), 220);
  }

  function onSurfaceDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, input, .ikahive-player-timeline")) return;
    window.clearTimeout(clickTimer.current);
    toggleFullscreen();
  }

  const watermark = group === "KiiiKiii" || group === "IVE" ? group : "";

  return (
    <div
      ref={rootRef}
      className={`ikahive-universal-player ${shorts ? "is-shorts" : "is-landscape"}`}
      data-shorts={shorts ? "true" : "false"}
      onMouseMove={revealChrome}
      onClick={onSurfaceClick}
      onDoubleClick={onSurfaceDoubleClick}
    >
      <MediaPlayer
        ref={playerRef}
        title={title}
        src={`https://www.youtube-nocookie.com/watch?v=${videoId}`}
        autoPlay
        playsInline
        loop={shorts}
        controls={false}
        load="eager"
        volume={1}
        playbackRate={rate}
        onProviderChange={(provider) => {
          if (isYouTubeProvider(provider)) provider.cookies = false;
        }}
        onPlay={() => {
          setPlaying(true);
          setPaused(false);
          setChromeVisible(true);
          hideChromeSoon(100);
          requestHdAudio(rootRef.current);
          onPlay?.();
        }}
        onPause={() => {
          setPlaying(false);
          setPaused(true);
          setChromeVisible(true);
          clearHide();
          onPause?.();
        }}
        onEnded={() => {
          if (shorts) return;
          setPlaying(false);
          setPaused(true);
          setChromeVisible(true);
          onEnded?.();
        }}
        onTimeUpdate={(detail) => {
          const nextTime = detail.currentTime;
          const nextDuration = playerRef.current?.duration ?? 0;
          setCurrentTime(nextTime);
          if (nextDuration > 0) setDuration(nextDuration);
          onTimeUpdate?.(nextTime, nextDuration);
        }}
        onVolumeChange={() => {
          const player = playerRef.current;
          if (!player) return;
          setMuted(player.muted);
          setVolume(player.volume);
        }}
        onCanPlay={() => {
          const player = playerRef.current;
          if (!player) return;
          player.volume = 1;
          requestHdAudio(rootRef.current);
          if (!startedRef.current && startAt > 0) {
            player.currentTime = startAt;
            startedRef.current = true;
          }
          void player.play();
        }}
      >
        <MediaProvider iframeProps={{ allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" }} />
      </MediaPlayer>

      <div className="ikahive-player-hit" aria-hidden="true" />

      {paused ? <div className="ikahive-player-pause-tint" /> : null}
      {paused ? (
        <button
          type="button"
          className="ikahive-player-center-play"
          aria-label="재생"
          onClick={(event) => {
            event.stopPropagation();
            togglePlay();
          }}
        >
          <svg viewBox="0 0 24 24" width="54" height="54" fill="currentColor" aria-hidden="true">
            <path d="M8 5.2v13.6L19.2 12 8 5.2z" />
          </svg>
        </button>
      ) : null}

      <div className={`ikahive-player-top${chromeVisible ? "" : " ikahive-player-chrome-hidden"}`}>
        <div className="flex min-w-0 items-center gap-2">
          <span className="ikahive-player-badge">IKAHIVE PLAYER</span>
          <span className="ikahive-player-title">{title}</span>
        </div>
        {watermark ? <span className="ikahive-player-watermark">{watermark}</span> : null}
      </div>

      <div className={`ikahive-player-bottom${chromeVisible ? "" : " ikahive-player-chrome-hidden"}`}>
        <PlayerControls
          shorts={shorts}
          playing={playing}
          currentTime={currentTime}
          duration={duration}
          muted={muted}
          volume={volume}
          rate={rate}
          fullscreen={fullscreen}
          onTogglePlay={togglePlay}
          onSeek={(time) => {
            if (playerRef.current) playerRef.current.currentTime = time;
          }}
          onSkip={(delta) => {
            const player = playerRef.current;
            if (!player) return;
            player.currentTime = Math.max(0, Math.min(player.duration || 0, player.currentTime + delta));
          }}
          onToggleMute={() => {
            const player = playerRef.current;
            if (!player) return;
            player.muted = !player.muted;
            setMuted(player.muted);
            if (!player.muted) {
              player.volume = 1;
              setVolume(1);
            }
          }}
          onVolume={(next) => {
            const player = playerRef.current;
            if (!player) return;
            player.volume = next;
            player.muted = next === 0;
            setVolume(next);
            setMuted(next === 0);
          }}
          onRate={(next) => {
            setRate(next);
            if (playerRef.current) playerRef.current.playbackRate = next;
          }}
          onToggleFullscreen={toggleFullscreen}
        />
      </div>
    </div>
  );
});

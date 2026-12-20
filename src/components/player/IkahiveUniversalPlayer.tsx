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
import { PlayerControls, type CaptionLang } from "./PlayerControls";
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

function postYoutubeCommand(root: HTMLElement | null, func: string, args: unknown[] = []) {
  const frame = root?.querySelector("iframe");
  if (!frame?.contentWindow) return;
  frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
  frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

function setYoutubeCaptions(root: HTMLElement | null, lang: CaptionLang) {
  if (lang === "off") {
    postYoutubeCommand(root, "unloadModule", ["captions"]);
    postYoutubeCommand(root, "unloadModule", ["cc"]);
    postYoutubeCommand(root, "setOption", ["captions", "track", {}]);
    return;
  }
  postYoutubeCommand(root, "loadModule", ["captions"]);
  postYoutubeCommand(root, "loadModule", ["cc"]);
  postYoutubeCommand(root, "setOption", ["captions", "track", { languageCode: "ko" }]);
  postYoutubeCommand(root, "setOption", ["cc", "track", { languageCode: "ko" }]);
  postYoutubeCommand(root, "setOption", ["captions", "reload", true]);
}

function readYoutubeMessage(data: unknown): { playbackRate?: number; availablePlaybackRates?: number[] } | null {
  let payload = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;
  const message = payload as { event?: string; info?: { playbackRate?: number; availablePlaybackRates?: number[] } };
  if (message.event !== "infoDelivery" || !message.info) return null;
  return message.info;
}

function waitForYoutubeRates(timeoutMs = 400): Promise<number[]> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      resolve([]);
    }, timeoutMs);
    function onMessage(event: MessageEvent) {
      const info = readYoutubeMessage(event.data);
      if (!info?.availablePlaybackRates?.length) return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(info.availablePlaybackRates.filter((rate) => Number.isFinite(rate)));
    }
    window.addEventListener("message", onMessage);
  });
}

async function applyYoutubePlaybackRate(root: HTMLElement | null, player: MediaPlayerInstance, requested: number) {
  const ratesPromise = waitForYoutubeRates();
  postYoutubeCommand(root, "getAvailablePlaybackRates");
  const available = await ratesPromise;
  let applied = requested;
  if (available.length > 0) {
    const supported = available.some((rate) => Math.abs(rate - requested) < 0.01);
    if (!supported) {
      const candidates = available.filter((rate) => rate <= requested);
      applied = candidates.length > 0 ? Math.max(...candidates) : Math.max(...available);
    }
  } else if (requested > 2) {
    applied = 2;
  }
  player.playbackRate = applied;
  postYoutubeCommand(root, "setPlaybackRate", [applied]);
  return applied;
}

function splitTitle(title: string) {
  const index = title.indexOf("||");
  if (index < 0) return { head: title, tail: "" };
  return {
    head: title.slice(0, index).trim(),
    tail: title.slice(index + 2).trim(),
  };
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
  const skipTimer = useRef<number>(0);
  const startedRef = useRef(false);
  const menuOpenRef = useRef(false);
  const captionRef = useRef<CaptionLang>("off");
  const rateRef = useRef(1);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(true);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [caption, setCaption] = useState<CaptionLang>("off");
  const [fullscreen, setFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [skipFlash, setSkipFlash] = useState<"back" | "forward" | null>(null);

  const clearHide = () => window.clearTimeout(hideTimer.current);

  const hideChromeSoon = useCallback((delay: number) => {
    clearHide();
    hideTimer.current = window.setTimeout(() => {
      if (!menuOpenRef.current) setChromeVisible(false);
    }, delay);
  }, []);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    if (playerRef.current?.state.playing && !menuOpenRef.current) hideChromeSoon(1800);
  }, [hideChromeSoon]);

  const seekBy = useCallback((delta: number) => {
    const player = playerRef.current;
    if (!player) return;
    const next = Math.max(0, Math.min(player.duration || 0, player.currentTime + delta));
    player.currentTime = next;
    setSkipFlash(delta < 0 ? "back" : "forward");
    window.clearTimeout(skipTimer.current);
    skipTimer.current = window.setTimeout(() => setSkipFlash(null), 600);
  }, []);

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
    captionRef.current = "off";
    setCaption("off");
    rateRef.current = 1;
    setRate(1);
    setSkipFlash(null);
    return () => {
      clearHide();
      window.clearTimeout(clickTimer.current);
      window.clearTimeout(skipTimer.current);
      const frame = rootRef.current?.querySelector("iframe");
      if (frame) frame.src = "about:blank";
    };
  }, [videoId]);

  useEffect(() => {
    function syncFullscreen() {
      const active = document.fullscreenElement === rootRef.current || fallbackFullscreen;
      setFullscreen(active);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    syncFullscreen();
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, [fallbackFullscreen]);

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
        seekBy(event.key === "ArrowLeft" ? -5 : 5);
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
        void toggleFullscreen();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [seekBy, fallbackFullscreen]);

  function togglePlay() {
    const player = playerRef.current;
    if (!player) return;
    if (player.paused) void player.play();
    else void player.pause();
  }

  async function toggleFullscreen() {
    const root = rootRef.current;
    if (!root) return;
    const nativeActive = document.fullscreenElement === root;
    if (nativeActive || fallbackFullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen();
      setFallbackFullscreen(false);
      setFullscreen(false);
      return;
    }
    const request = root.requestFullscreen?.bind(root);
    if (request && document.fullscreenEnabled !== false) {
      try {
        await request();
        setFullscreen(true);
        return;
      } catch {
        /* fall through to viewport fallback */
      }
    }
    setFallbackFullscreen(true);
    setFullscreen(true);
  }

  function onSurfaceClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, input, .ikahive-player-timeline, .ikahive-player-menu")) return;
    window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => togglePlay(), 220);
  }

  function onSurfaceDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, input, .ikahive-player-timeline, .ikahive-player-menu")) return;
    window.clearTimeout(clickTimer.current);
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = event.clientX < rect.left + rect.width / 2;
    seekBy(left ? -5 : 5);
  }

  const handleMenuOpenChange = useCallback(
    (open: boolean) => {
      menuOpenRef.current = open;
      if (open) {
        setChromeVisible(true);
        clearHide();
      } else if (playerRef.current?.state.playing) {
        hideChromeSoon(1800);
      }
    },
    [hideChromeSoon],
  );

  const watermark = !shorts && (group === "KiiiKiii" || group === "IVE") ? group : "";
  const parts = splitTitle(title);

  return (
    <div
      ref={rootRef}
      className={`ikahive-universal-player ${shorts ? "is-shorts" : "is-landscape"}${fallbackFullscreen ? " is-fallback-fullscreen" : ""}${caption !== "off" ? " has-captions" : ""}`}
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
          if (isYouTubeProvider(provider)) {
            provider.cookies = false;
            provider.language = "ko";
          }
        }}
        onRateChange={(next) => {
          if (Number.isFinite(next) && next > 0) setRate(next);
        }}
        onPlay={() => {
          setPlaying(true);
          setPaused(false);
          setChromeVisible(true);
          hideChromeSoon(100);
          requestHdAudio(rootRef.current);
          setYoutubeCaptions(rootRef.current, captionRef.current);
          if (playerRef.current) {
            void applyYoutubePlaybackRate(rootRef.current, playerRef.current, rateRef.current).then((applied) => {
              rateRef.current = applied;
              setRate(applied);
            });
          }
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
          if (captionRef.current === "off") setYoutubeCaptions(rootRef.current, "off");
          else setYoutubeCaptions(rootRef.current, captionRef.current);
          void applyYoutubePlaybackRate(rootRef.current, player, rateRef.current).then((applied) => {
            rateRef.current = applied;
            setRate(applied);
          });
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

      {skipFlash ? (
        <div className={`ikahive-player-skip-flash ${skipFlash === "back" ? "is-back" : "is-forward"}`}>
          {skipFlash === "back" ? "« 5초" : "5초 »"}
        </div>
      ) : null}

      <div className={`ikahive-player-top${chromeVisible ? "" : " ikahive-player-chrome-hidden"}`}>
        <div className="flex min-w-0 items-center gap-2">
          <span className="ikahive-player-badge">IKAHIVE PLAYER</span>
          <span className="ikahive-player-title">
            <span className="ikahive-player-title-head">{parts.head}</span>
            {parts.tail ? <span className="ikahive-player-title-tail"> || {parts.tail}</span> : null}
          </span>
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
          caption={caption}
          onTogglePlay={togglePlay}
          onSeek={(time) => {
            if (playerRef.current) playerRef.current.currentTime = time;
          }}
          onSkip={seekBy}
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
            const player = playerRef.current;
            if (!player) {
              rateRef.current = next;
              setRate(next);
              return;
            }
            void applyYoutubePlaybackRate(rootRef.current, player, next).then((applied) => {
              rateRef.current = applied;
              setRate(applied);
            });
          }}
          onCaption={(next) => {
            captionRef.current = next;
            setCaption(next);
            setYoutubeCaptions(rootRef.current, next);
          }}
          onToggleFullscreen={() => {
            void toggleFullscreen();
          }}
          onMenuOpenChange={handleMenuOpenChange}
        />
      </div>
    </div>
  );
});

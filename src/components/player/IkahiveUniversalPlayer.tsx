"use client";

import { useText } from "../../../app/language";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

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

type YoutubeMessage = {
  event?: string;
  info?: number | { currentTime?: number; duration?: number; playerState?: number };
};

function postYoutubeCommand(frame: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  if (!frame?.contentWindow) return;
  frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
  frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

// YouTube IFrame API error codes where the video still exists, so leaving for
// youtube.com is a real recovery: 2 bad parameter, 5 player error, 101/150 embed
// refused. 100 (removed or private) has nothing left to open.
const RECOVERABLE_PLAYBACK_ERRORS = new Set([2, 5, 101, 150]);

function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function parseYoutubeMessage(data: unknown): YoutubeMessage | null {
  if (!data) return null;
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as YoutubeMessage;
    } catch {
      return null;
    }
  }
  if (typeof data === "object") return data as YoutubeMessage;
  return null;
}

export const IkahiveUniversalPlayer = forwardRef<
  IkahivePlayerHandle,
  {
    videoId: string;
    title: string;
    group?: string | null;
    shorts?: boolean;
    legacyAndroidShortsControls?: boolean;
    nativePipAllowed?: boolean;
    mobileInlineSeek?: boolean;
    startAt?: number;
    onTimeUpdate?: (time: number, duration: number) => void;
    onPlay?: () => void;
    onPause?: () => void;
    onEnded?: () => void;
    onRestart?: () => void;
  }
>(function IkahiveUniversalPlayer(
  { videoId, title, shorts = false, legacyAndroidShortsControls = false, nativePipAllowed = true, mobileInlineSeek = false, startAt = 0, onTimeUpdate, onPlay, onPause, onEnded, onRestart },
  ref,
) {
  const ui = useText();
  // Web Shorts must have exactly one owner of playback chrome: YouTube itself.
  // Keep the existing Android WebView presentation isolated until native QA.
  const useLegacyShortsOverlay = shorts && legacyAndroidShortsControls;
  const webShortsNativeControls = shorts && !legacyAndroidShortsControls;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const timeRef = useRef(0);
  const durationRef = useRef(0);
  const pausedRef = useRef(true);
  const lastStateRef = useRef(-1);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlayRef = useRef(onPlay);
  const onPauseRef = useRef(onPause);
  const onEndedRef = useRef(onEnded);
  const onRestartRef = useRef(onRestart);

  onTimeUpdateRef.current = onTimeUpdate;
  onPlayRef.current = onPlay;
  onPauseRef.current = onPause;
  onEndedRef.current = onEnded;
  onRestartRef.current = onRestart;

  const startRef = useRef(Math.max(0, Math.floor(startAt || 0)));
  const startVideoRef = useRef(videoId);
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const [jump, setJump] = useState<{ videoId: string; start: number; nonce: number } | null>(null);
  const [playbackError, setPlaybackError] = useState<number | null>(null);
  const [shortsPaused, setShortsPaused] = useState(true);
  const [shortsTime, setShortsTime] = useState(0);
  const [shortsDuration, setShortsDuration] = useState(0);
  if (startVideoRef.current !== videoId) {
    startVideoRef.current = videoId;
    startRef.current = Math.max(0, Math.floor(startAt || 0));
  }
  const activeJump = jump?.videoId === videoId ? jump : null;
  const frameKey = `${videoId}-${activeJump?.nonce ?? 0}`;
  const start = activeJump ? activeJump.start : startRef.current;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const params = new URLSearchParams({
    autoplay: "1",
    playsinline: "1",
    rel: "0",
    loop: "0",
    modestbranding: "1",
    enablejsapi: "1",
    iv_load_policy: "3",
    cc_load_policy: "0",
    ...(shorts ? { controls: useLegacyShortsOverlay ? "0" : "1", ...(webShortsNativeControls ? { color: "white" } : {}) } : {}),
  });
  if (origin) params.set("origin", origin);
  if (start > 0) params.set("start", String(start));
  if (activeJump) params.set("autoplay", "1");
  const src = `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;

  useImperativeHandle(ref, () => ({
    play: () => postYoutubeCommand(frameRef.current, "playVideo"),
    pause: () => postYoutubeCommand(frameRef.current, "pauseVideo"),
    seek: (time: number) => {
      const next = Math.max(0, Math.floor(time));
      timeRef.current = next;
      // Web Shorts and mobile watch mode seek in the current iframe.
      // Recreating the player during a seek reintroduces its startup UI.
      if (mobileInlineSeek || webShortsNativeControls) {
        postYoutubeCommand(frameRef.current, "seekTo", [next, true]);
        if (pausedRef.current) postYoutubeCommand(frameRef.current, "pauseVideo");
        return;
      }
      setJump((prev) => ({ videoId: videoIdRef.current, start: next, nonce: (prev?.nonce ?? 0) + 1 }));
    },
    getCurrentTime: () => timeRef.current,
    getDuration: () => durationRef.current,
    isPaused: () => pausedRef.current,
  }));

  useEffect(() => {
    setJump(null);
    setPlaybackError(null);
    timeRef.current = startRef.current;
    durationRef.current = 0;
    pausedRef.current = true;
    lastStateRef.current = -1;
    setShortsPaused(true);
    setShortsTime(startRef.current);
    setShortsDuration(0);
  }, [videoId]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const keepInteractive = () => {
      if (frame.style.pointerEvents !== "auto") frame.style.pointerEvents = "auto";
    };
    keepInteractive();
    const observer = new MutationObserver(keepInteractive);
    observer.observe(frame, { attributes: true, attributeFilter: ["style"] });

    const listen = () => {
      postYoutubeCommand(frame, "addEventListener", ["onStateChange"]);
      postYoutubeCommand(frame, "addEventListener", ["onError"]);
      postYoutubeCommand(frame, "addEventListener", ["onApiChange"]);
      // The web Shorts iframe has autoplay=1 and its own accessible play control.
      // Do not issue a second play request on registration and load.
      if (!webShortsNativeControls) postYoutubeCommand(frame, "playVideo");
    };
    frame.addEventListener("load", listen);
    listen();

    let initialCaptionsReset = false;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const payload = parseYoutubeMessage(event.data);
      if (!payload) return;
      if (payload.event === "onError") {
        setPlaybackError(typeof payload.info === "number" ? payload.info : -1);
        return;
      }

      // Reset inherited YouTube caption preferences once per new iframe, not on resume.
      if (!initialCaptionsReset && (payload.event === "onReady" || payload.event === "onApiChange" || (payload.event === "onStateChange" && payload.info === 1) || (payload.event === "infoDelivery" && typeof payload.info === "object" && payload.info?.playerState === 1))) {
        initialCaptionsReset = true;
        postYoutubeCommand(frame, "setOption", ["captions", "track", {}]);
        postYoutubeCommand(frame, "unloadModule", ["captions"]);
      }

      let state = lastStateRef.current;
      if (payload.event === "onStateChange" && typeof payload.info === "number") {
        state = payload.info;
      }
      if (payload.event === "infoDelivery" && payload.info && typeof payload.info === "object") {
        if (typeof payload.info.currentTime === "number") {
          timeRef.current = payload.info.currentTime;
          if (useLegacyShortsOverlay) setShortsTime(payload.info.currentTime);
        }
        if (typeof payload.info.duration === "number") {
          durationRef.current = payload.info.duration;
          if (useLegacyShortsOverlay) setShortsDuration(payload.info.duration);
        }
        if (typeof payload.info.playerState === "number") state = payload.info.playerState;
        onTimeUpdateRef.current?.(timeRef.current, durationRef.current);
      }

      if (state !== lastStateRef.current) {
        const previous = lastStateRef.current;
        lastStateRef.current = state;
        if (state === 1) {
          setPlaybackError(null);
          pausedRef.current = false;
          if (useLegacyShortsOverlay) setShortsPaused(false);
          onPlayRef.current?.();
          if (previous === 0) onRestartRef.current?.();
        } else if (state === 2) {
          pausedRef.current = true;
          if (useLegacyShortsOverlay) setShortsPaused(true);
          onPauseRef.current?.();
        } else if (state === 0) {
          pausedRef.current = true;
          if (useLegacyShortsOverlay) setShortsPaused(true);
          onEndedRef.current?.();
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      observer.disconnect();
      frame.removeEventListener("load", listen);
      window.removeEventListener("message", onMessage);
    };
  // Retrying may create a new iframe with the same URL; follow its key as well.
  }, [videoId, src, frameKey, useLegacyShortsOverlay, webShortsNativeControls]);

  const shortsProgress = shortsDuration > 0 ? Math.min(100, (shortsTime / shortsDuration) * 100) : 0;
  const shortsOverlayVisible = shortsPaused;

  return (
    <div
      className={`ikahive-universal-player group relative overflow-hidden bg-black ${
        shorts
          ? "is-shorts flex h-full w-full items-center justify-center [container-type:size]"
          : "aspect-video h-full w-full"
      }`}
    >
      <div
        className={
          shorts
            ? "relative aspect-[9/16] h-[min(100cqh,calc(100cqw*16/9))] w-[min(100cqw,calc(100cqh*9/16))] overflow-hidden"
            : "h-full w-full"
        }
      >
        <iframe
          key={frameKey}
          ref={frameRef}
          className={useLegacyShortsOverlay ? "shorts-embed-frame" : "block h-full w-full"}
          src={src}
          title={title}
          allow={`accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; ${nativePipAllowed ? "picture-in-picture" : "picture-in-picture 'none'"}; web-share; fullscreen`}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
        {playbackError !== null ? (
          <div role="alert" className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/90 p-4 text-center text-sm text-white">
            <p>{ui(playbackError === 100 ? "영상을 찾을 수 없습니다." : "영상을 재생할 수 없습니다.")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="rounded-full border border-white/30 px-4 py-2" onClick={() => { setPlaybackError(null); lastStateRef.current = -1; setJump(prev => ({ videoId, start: Math.max(0, Math.floor(timeRef.current)), nonce: (prev?.nonce ?? 0) + 1 })); }}>{ui("다시 시도")}</button>
              {RECOVERABLE_PLAYBACK_ERRORS.has(playbackError) ? (
                <a className="rounded-full border border-white/30 px-4 py-2" href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`} target="_blank" rel="noopener noreferrer">{ui("YouTube에서 보기")}</a>
              ) : null}
            </div>
          </div>
        ) : null}
        {useLegacyShortsOverlay ? (
          <div
            className={`shorts-status-overlay absolute inset-0 z-10 transition-opacity duration-200 ${
              shortsOverlayVisible
                ? "pointer-events-auto opacity-100"
                : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100"
            }`}
            onClick={() => {
              if (shortsPaused) postYoutubeCommand(frameRef.current, "playVideo");
              else postYoutubeCommand(frameRef.current, "pauseVideo");
            }}
          >
            <button
              type="button"
              aria-label={shortsPaused ? ui("재생") : ui("일시정지")}
              title={shortsPaused ? ui("재생") : ui("일시정지")}
              onClick={(event) => {
                event.stopPropagation();
                if (shortsPaused) postYoutubeCommand(frameRef.current, "playVideo");
                else postYoutubeCommand(frameRef.current, "pauseVideo");
              }}
              className={`absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-lg text-white ${
                shortsOverlayVisible ? "pointer-events-auto" : "pointer-events-none group-hover:pointer-events-auto"
              }`}
            >
              {shortsPaused ? "▶" : "❚❚"}
            </button>
            <div
              className={`absolute right-3 bottom-2 left-3 ${
                shortsOverlayVisible ? "pointer-events-auto" : "pointer-events-none group-hover:pointer-events-auto"
              }`}
            >
              <span className="text-[11px] font-medium text-white/85">
                {formatClock(shortsTime)} / {formatClock(shortsDuration)}
              </span>
            </div>
            <button
              type="button"
              aria-label={ui("재생 위치")}
              className={`absolute inset-x-0 bottom-0 h-3 ${
                shortsOverlayVisible ? "pointer-events-auto" : "pointer-events-none group-hover:pointer-events-auto"
              }`}
              onClick={(event) => {
                event.stopPropagation();
                if (shortsDuration <= 0) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
                const next = ratio * shortsDuration;
                timeRef.current = next;
                setShortsTime(next);
                postYoutubeCommand(frameRef.current, "seekTo", [next, true]);
              }}
            >
              <span className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                <span className="block h-full bg-white" style={{ width: `${shortsProgress}%` }} />
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
});

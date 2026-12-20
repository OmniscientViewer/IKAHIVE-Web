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
import { formatPlayerClock, PlayerControls, ShortsPlayerChrome, type CaptionLang } from "./PlayerControls";
import "./player.css";

const PREFS_KEY = "ikahive-player-prefs";
const PROGRESS_KEY = "archive-progress";
const LONGFORM_SECONDS = 180;

type PlayerPrefs = { volume: number; muted: boolean; rate: number };
type ProgressMap = Record<string, { time: number; duration: number }>;

function readPlayerPrefs(): PlayerPrefs {
  if (typeof window === "undefined") return { volume: 1, muted: false, rate: 1 };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { volume: 1, muted: false, rate: 1 };
    const parsed = JSON.parse(raw) as Partial<PlayerPrefs>;
    const volume = Number(parsed.volume);
    const rate = Number(parsed.rate);
    return {
      volume: Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 1,
      muted: Boolean(parsed.muted),
      rate: Number.isFinite(rate) && rate > 0 ? rate : 1,
    };
  } catch {
    return { volume: 1, muted: false, rate: 1 };
  }
}

function writePlayerPrefs(next: PlayerPrefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

function readProgressMap(): ProgressMap {
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ProgressMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeProgressMap(next: ProgressMap) {
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

function isLongForm(duration: number, time: number) {
  return duration >= LONGFORM_SECONDS || (duration <= 0 && time >= LONGFORM_SECONDS);
}

function saveLongformProgress(videoId: string, time: number, duration: number) {
  const next = readProgressMap();
  if (!isLongForm(duration, time) || time < 5 || (duration > 0 && time / duration >= 0.95)) {
    delete next[videoId];
  } else {
    next[videoId] = { time, duration };
  }
  writeProgressMap(next);
}

function clearSavedProgress(videoId: string) {
  const next = readProgressMap();
  delete next[videoId];
  writeProgressMap(next);
}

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
  send("setPlaybackQuality", ["hd1080"]);
}

function postYoutubeCommand(root: HTMLElement | null, func: string, args: unknown[] = []) {
  const frame = root?.querySelector("iframe");
  if (!frame?.contentWindow) return;
  frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
  frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

type YoutubeCaptionTrack = {
  languageCode?: string;
  languageName?: string;
  displayName?: string;
  kind?: string;
  vssId?: string;
  vss_id?: string;
};

function parseYoutubePayload(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function readCaptionTracklist(value: unknown): YoutubeCaptionTrack[] | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    if (value.every((item) => item && typeof item === "object" && "languageCode" in item)) {
      return value as YoutubeCaptionTrack[];
    }
    for (const item of value) {
      const nested = readCaptionTracklist(item);
      if (nested) return nested;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.tracklist)) return readCaptionTracklist(record.tracklist) ?? [];
  for (const nested of Object.values(record)) {
    const found = readCaptionTracklist(nested);
    if (found) return found;
  }
  return null;
}

function captionTrackId(track: YoutubeCaptionTrack) {
  return `${track.vssId || track.vss_id || ""} ${track.languageCode || ""} ${track.kind || ""} ${track.languageName || ""} ${track.displayName || ""}`.toLowerCase();
}

function isKoreanCaptionTrack(track: YoutubeCaptionTrack) {
  const id = captionTrackId(track);
  return track.languageCode === "ko" || id.includes("a.ko") || id.includes("korean") || id.includes("한국");
}

function isAutoKoreanCaptionTrack(track: YoutubeCaptionTrack) {
  const id = captionTrackId(track);
  return id.includes("a.ko") || track.kind === "asr";
}

function pickKoreanCaptionTrack(tracks: YoutubeCaptionTrack[]) {
  const korean = tracks.filter(isKoreanCaptionTrack);
  return korean.find((track) => !isAutoKoreanCaptionTrack(track)) || korean.find(isAutoKoreanCaptionTrack) || null;
}

function waitForCaptionTracks(root: HTMLElement | null, timeoutMs = 800): Promise<YoutubeCaptionTrack[] | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      resolve(null);
    }, timeoutMs);
    function onMessage(event: MessageEvent) {
      const tracks = readCaptionTracklist(parseYoutubePayload(event.data));
      if (!tracks) return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(tracks);
    }
    window.addEventListener("message", onMessage);
    postYoutubeCommand(root, "loadModule", ["captions"]);
    postYoutubeCommand(root, "loadModule", ["cc"]);
    postYoutubeCommand(root, "getOption", ["captions", "tracklist"]);
    postYoutubeCommand(root, "getOption", ["cc", "tracklist"]);
  });
}

function setYoutubeCaptions(root: HTMLElement | null, lang: CaptionLang, track?: YoutubeCaptionTrack | null) {
  if (lang === "off") {
    postYoutubeCommand(root, "unloadModule", ["captions"]);
    postYoutubeCommand(root, "unloadModule", ["cc"]);
    postYoutubeCommand(root, "setOption", ["captions", "track", {}]);
    postYoutubeCommand(root, "setOption", ["cc", "track", {}]);
    return;
  }
  const nextTrack = {
    languageCode: track?.languageCode || "ko",
    ...(track?.kind ? { kind: track.kind } : {}),
  };
  postYoutubeCommand(root, "loadModule", ["captions"]);
  postYoutubeCommand(root, "loadModule", ["cc"]);
  postYoutubeCommand(root, "setOption", ["captions", "track", nextTrack]);
  postYoutubeCommand(root, "setOption", ["cc", "track", nextTrack]);
  postYoutubeCommand(root, "setOption", ["captions", "reload", true]);
}

async function fetchCaptionTracks(videoId: string): Promise<YoutubeCaptionTrack[] | null> {
  try {
    const response = await fetch(`/api/caption-tracks?v=${encodeURIComponent(videoId)}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { tracks?: YoutubeCaptionTrack[] };
    return Array.isArray(data.tracks) ? data.tracks : null;
  } catch {
    return null;
  }
}

async function enableKoreanCaptions(root: HTMLElement | null, videoId: string) {
  let tracks = await fetchCaptionTracks(videoId);
  if (!tracks) tracks = await waitForCaptionTracks(root);
  if (!tracks) tracks = await waitForCaptionTracks(root, 700);
  if (!tracks) {
    const fallback = { languageCode: "ko" };
    setYoutubeCaptions(root, "ko", fallback);
    window.setTimeout(() => setYoutubeCaptions(root, "ko", { languageCode: "ko", kind: "asr" }), 180);
    return fallback;
  }
  const track = pickKoreanCaptionTrack(tracks);
  if (!track) return null;
  setYoutubeCaptions(root, "ko", track);
  return track;
}

function parseYoutubeMessage(data: unknown): { event?: string; info?: unknown } | null {
  let payload = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;
  return payload as { event?: string; info?: unknown };
}

function readYoutubeMessage(data: unknown): { playbackRate?: number; availablePlaybackRates?: number[] } | null {
  const message = parseYoutubeMessage(data);
  if (!message || message.event !== "infoDelivery" || !message.info || typeof message.info !== "object") return null;
  return message.info as { playbackRate?: number; availablePlaybackRates?: number[] };
}

function readYoutubePlayerState(data: unknown): number | null {
  const message = parseYoutubeMessage(data);
  if (!message) return null;
  if (message.event === "onStateChange" && typeof message.info === "number") return message.info;
  if (message.event === "infoDelivery" && message.info && typeof message.info === "object") {
    const state = (message.info as { playerState?: number }).playerState;
    if (typeof state === "number") return state;
  }
  return null;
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
    onRestart?: () => void;
  }
>(function IkahiveUniversalPlayer(
  { videoId, title, shorts = false, startAt = 0, onTimeUpdate, onPlay, onPause, onEnded, onRestart },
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
  const [buffering, setBuffering] = useState(false);
  const [hasStartedPlaying, setHasStartedPlaying] = useState(false);
  const [ytPlayerState, setYtPlayerState] = useState(-1);
  const [startCover, setStartCover] = useState(true);
  const startCoverTimer = useRef<number>(0);
  const startCoverArmedRef = useRef(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const initialPrefs = readPlayerPrefs();
  const [muted, setMuted] = useState(initialPrefs.muted);
  const [volume, setVolume] = useState(initialPrefs.volume);
  const [rate, setRate] = useState(initialPrefs.rate);
  const [caption, setCaption] = useState<CaptionLang>("off");
  const [fullscreen, setFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [skipFlash, setSkipFlash] = useState<"back" | "forward" | null>(null);
  const [posterFallback, setPosterFallback] = useState(false);
  const [captionToast, setCaptionToast] = useState(false);
  const captionToastTimer = useRef<number>(0);
  const captionTrackRef = useRef<YoutubeCaptionTrack | null>(null);
  const volumeRef = useRef(1);
  const mutedRef = useRef(false);
  const lastVolumeRef = useRef(initialPrefs.volume > 0 ? initialPrefs.volume : 1);
  const prefsReadyRef = useRef(false);
  const lastProgressSaveRef = useRef(0);
  const resumeTimer = useRef<number>(0);
  const [buffered, setBuffered] = useState(0);
  const [resumeBadge, setResumeBadge] = useState(false);
  const [resumeAt, setResumeAt] = useState(0);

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
    const prefs = readPlayerPrefs();
    volumeRef.current = prefs.volume;
    mutedRef.current = prefs.muted;
    lastVolumeRef.current = prefs.volume > 0 ? prefs.volume : 1;
    rateRef.current = prefs.rate;
    prefsReadyRef.current = false;
    setVolume(prefs.volume);
    setMuted(prefs.muted);
    setRate(prefs.rate);
    startedRef.current = false;
    lastProgressSaveRef.current = 0;
    setPlaying(false);
    setPaused(true);
    setBuffering(false);
    setHasStartedPlaying(false);
    setYtPlayerState(-1);
    setStartCover(true);
    startCoverArmedRef.current = false;
    window.clearTimeout(startCoverTimer.current);
    setChromeVisible(true);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    captionRef.current = "off";
    setCaption("off");
    captionTrackRef.current = null;
    setPosterFallback(false);
    setCaptionToast(false);
    setSkipFlash(null);
    setResumeBadge(false);
    setResumeAt(0);
    return () => {
      clearHide();
      window.clearTimeout(clickTimer.current);
      window.clearTimeout(skipTimer.current);
      window.clearTimeout(captionToastTimer.current);
      window.clearTimeout(resumeTimer.current);
      window.clearTimeout(startCoverTimer.current);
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
    function onMessage(event: MessageEvent) {
      const state = readYoutubePlayerState(event.data);
      if (state === null) return;
      setYtPlayerState(state);
      if (state === 1) {
        setHasStartedPlaying(true);
        setBuffering(false);
        setPlaying(true);
        setPaused(false);
        if (!startCoverArmedRef.current) {
          startCoverArmedRef.current = true;
          const startedAt = playerRef.current?.currentTime ?? 0;
          window.clearTimeout(startCoverTimer.current);
          if (startedAt < 2) {
            setStartCover(true);
            startCoverTimer.current = window.setTimeout(() => setStartCover(false), 3000);
          } else {
            setStartCover(false);
          }
        }
      } else if (state === 3) {
        setBuffering(true);
      } else if (state === 2 || state === 0) {
        setBuffering(false);
        setPlaying(false);
        setPaused(true);
      }
    }
    window.addEventListener("message", onMessage);
    const ping = window.setInterval(() => {
      const frame = rootRef.current?.querySelector("iframe");
      frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    }, 300);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearInterval(ping);
    };
  }, [videoId]);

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
        mutedRef.current = player.muted;
        setMuted(player.muted);
        writePlayerPrefs({ volume: volumeRef.current, muted: player.muted, rate: rateRef.current });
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

  const parts = splitTitle(title);
  const posterSrc = posterFallback
    ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    : `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
  const youtubeReady = ytPlayerState !== -1;
  const showCurtain = startCover
    || (youtubeReady
      ? ytPlayerState !== 1 || buffering
      : !hasStartedPlaying || !playing || paused || buffering);
  const showCenterPlay = hasStartedPlaying && (paused || buffering || (youtubeReady && ytPlayerState !== 1) || !playing);

  function showCaptionToast() {
    setCaptionToast(true);
    window.clearTimeout(captionToastTimer.current);
    captionToastTimer.current = window.setTimeout(() => setCaptionToast(false), 2000);
  }

  function toggleCaptions() {
    if (captionRef.current !== "off") {
      captionRef.current = "off";
      captionTrackRef.current = null;
      setCaption("off");
      setYoutubeCaptions(rootRef.current, "off");
      return;
    }
    void enableKoreanCaptions(rootRef.current, videoId).then((track) => {
      if (!track) {
        showCaptionToast();
        return;
      }
      captionTrackRef.current = track;
      captionRef.current = "ko";
      setCaption("ko");
    });
  }

  return (
    <div
      ref={rootRef}
      className={`ikahive-universal-player ${shorts ? "is-shorts" : "is-landscape"}${fallbackFullscreen ? " is-fallback-fullscreen" : ""}${caption !== "off" ? " has-captions" : ""}${chromeVisible ? " chrome-visible" : ""}`}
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
        volume={volume}
        muted={muted}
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
        onWaiting={() => {
          setBuffering(true);
        }}
        onPlaying={() => {
          setBuffering(false);
          setHasStartedPlaying(true);
          setPlaying(true);
          setPaused(false);
          if (!startCoverArmedRef.current) {
            startCoverArmedRef.current = true;
            const startedAt = playerRef.current?.currentTime ?? 0;
            window.clearTimeout(startCoverTimer.current);
            if (startedAt < 2) {
              setStartCover(true);
              startCoverTimer.current = window.setTimeout(() => setStartCover(false), 3000);
            } else {
              setStartCover(false);
            }
          }
        }}
        onPlay={() => {
          setPlaying(true);
          setPaused(false);
          if (shorts) {
            setChromeVisible(true);
            clearHide();
          } else {
            setChromeVisible(true);
            hideChromeSoon(100);
          }
          requestHdAudio(rootRef.current);
          postYoutubeCommand(rootRef.current, "setVolume", [Math.round(volumeRef.current * 100)]);
          if (mutedRef.current) postYoutubeCommand(rootRef.current, "mute");
          else postYoutubeCommand(rootRef.current, "unMute");
          setYoutubeCaptions(rootRef.current, captionRef.current, captionTrackRef.current);
          if (playerRef.current) {
            void applyYoutubePlaybackRate(rootRef.current, playerRef.current, rateRef.current).then((applied) => {
              setRate(applied);
            });
          }
          onPlay?.();
        }}
        onPause={() => {
          setPlaying(false);
          setPaused(true);
          setBuffering(false);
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
          const nextBuffered = playerRef.current?.state.bufferedEnd ?? 0;
          if (Number.isFinite(nextBuffered)) setBuffered(nextBuffered);
          const now = Date.now();
          if (now - lastProgressSaveRef.current >= 5000) {
            lastProgressSaveRef.current = now;
            saveLongformProgress(videoId, nextTime, nextDuration);
          }
          onTimeUpdate?.(nextTime, nextDuration);
        }}
        onVolumeChange={() => {
          const player = playerRef.current;
          if (!player || !prefsReadyRef.current) return;
          mutedRef.current = player.muted;
          volumeRef.current = player.volume;
          if (player.volume > 0) lastVolumeRef.current = player.volume;
          setMuted(player.muted);
          setVolume(player.volume);
          writePlayerPrefs({ volume: player.volume, muted: player.muted, rate: rateRef.current });
        }}
        onCanPlay={() => {
          const player = playerRef.current;
          if (!player) return;
          player.volume = volumeRef.current;
          player.muted = mutedRef.current;
          prefsReadyRef.current = true;
          requestHdAudio(rootRef.current);
          postYoutubeCommand(rootRef.current, "setVolume", [Math.round(volumeRef.current * 100)]);
          if (mutedRef.current) postYoutubeCommand(rootRef.current, "mute");
          else postYoutubeCommand(rootRef.current, "unMute");
          if (captionRef.current === "off") setYoutubeCaptions(rootRef.current, "off");
          else setYoutubeCaptions(rootRef.current, captionRef.current, captionTrackRef.current);
          void applyYoutubePlaybackRate(rootRef.current, player, rateRef.current).then((applied) => {
            setRate(applied);
          });
          if (!startedRef.current && startAt > 0) {
            player.currentTime = startAt;
            startedRef.current = true;
            setResumeAt(startAt);
            setResumeBadge(true);
            window.clearTimeout(resumeTimer.current);
            resumeTimer.current = window.setTimeout(() => setResumeBadge(false), 3500);
          }
          void player.play();
        }}
      >
        <MediaProvider
          iframeProps={{
            allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
            className: "pointer-events-none select-none",
          }}
        />
      </MediaPlayer>

      <div className="ikahive-player-hit" aria-hidden="true" />

      {showCurtain ? (
        <div className={`ikahive-player-pause-curtain${!hasStartedPlaying || startCover ? " is-loading" : ""}`}>
          <img
            className="ikahive-player-pause-thumb"
            src={posterSrc}
            alt=""
            onError={() => setPosterFallback(true)}
            onLoad={(event) => {
              if (event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalWidth <= 120) setPosterFallback(true);
            }}
          />
          {showCenterPlay ? (
            <button
              type="button"
              className="ikahive-player-center-play"
              aria-label="재생"
              onClick={(event) => {
                event.stopPropagation();
                togglePlay();
              }}
            >
              <svg viewBox="0 0 24 24" width="54" height="54" fill="#fff" aria-hidden="true">
                <path d="M8 5.2v13.6L19.2 12 8 5.2z" />
              </svg>
            </button>
          ) : null}
        </div>
      ) : null}

      {captionToast ? <div className="ikahive-player-caption-toast">자막을 사용할 수 없습니다</div> : null}

      {resumeBadge ? (
        <div className="ikahive-player-resume-badge">
          <span>{formatPlayerClock(resumeAt)}부터 이어보기</span>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (playerRef.current) playerRef.current.currentTime = 0;
              setCurrentTime(0);
              setResumeBadge(false);
              clearSavedProgress(videoId);
              onRestart?.();
            }}
          >
            처음부터 ↺
          </button>
        </div>
      ) : null}

      {skipFlash ? (
        <div className={`ikahive-player-skip-flash ${skipFlash === "back" ? "is-back" : "is-forward"}`}>
          {skipFlash === "back" ? "« 5초" : "5초 »"}
        </div>
      ) : null}

      {shorts ? (
        <ShortsPlayerChrome
          playing={playing}
          currentTime={currentTime}
          duration={duration}
          buffered={buffered}
          muted={muted}
          volume={volume}
          caption={caption}
          onTogglePlay={togglePlay}
          onSeek={(time) => {
            if (playerRef.current) playerRef.current.currentTime = time;
          }}
          onToggleMute={() => {
            const player = playerRef.current;
            if (!player) return;
            player.muted = !player.muted;
            mutedRef.current = player.muted;
            setMuted(player.muted);
            if (!player.muted && player.volume === 0) {
              player.volume = lastVolumeRef.current;
              volumeRef.current = lastVolumeRef.current;
              setVolume(lastVolumeRef.current);
            }
            writePlayerPrefs({ volume: volumeRef.current, muted: player.muted, rate: rateRef.current });
          }}
          onVolume={(next) => {
            const player = playerRef.current;
            if (!player) return;
            player.volume = next;
            player.muted = next === 0;
            volumeRef.current = next;
            mutedRef.current = next === 0;
            if (next > 0) lastVolumeRef.current = next;
            setVolume(next);
            setMuted(next === 0);
            writePlayerPrefs({ volume: next, muted: next === 0, rate: rateRef.current });
          }}
          onToggleCaption={toggleCaptions}
        />
      ) : (
        <>
          <div className={`ikahive-player-top${chromeVisible ? "" : " ikahive-player-chrome-hidden"}`}>
            <div className="flex min-w-0 items-center gap-2">
              <span className="ikahive-player-badge">IKAHIVE PLAYER</span>
              <span className="ikahive-player-title">
                <span className="ikahive-player-title-head">{parts.head}</span>
                {parts.tail ? <span className="ikahive-player-title-tail"> || {parts.tail}</span> : null}
              </span>
            </div>
          </div>

          <div className={`ikahive-player-bottom${chromeVisible ? "" : " ikahive-player-chrome-hidden"}`}>
            <PlayerControls
              shorts={false}
              playing={playing}
              currentTime={currentTime}
              duration={duration}
              buffered={buffered}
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
                mutedRef.current = player.muted;
                setMuted(player.muted);
                if (!player.muted && player.volume === 0) {
                  player.volume = lastVolumeRef.current;
                  volumeRef.current = lastVolumeRef.current;
                  setVolume(lastVolumeRef.current);
                }
                writePlayerPrefs({ volume: volumeRef.current, muted: player.muted, rate: rateRef.current });
              }}
              onVolume={(next) => {
                const player = playerRef.current;
                if (!player) return;
                player.volume = next;
                player.muted = next === 0;
                volumeRef.current = next;
                mutedRef.current = next === 0;
                if (next > 0) lastVolumeRef.current = next;
                setVolume(next);
                setMuted(next === 0);
                writePlayerPrefs({ volume: next, muted: next === 0, rate: rateRef.current });
              }}
              onRate={(next) => {
                rateRef.current = next;
                setRate(next);
                writePlayerPrefs({ volume: volumeRef.current, muted: mutedRef.current, rate: next });
                const player = playerRef.current;
                if (!player) return;
                void applyYoutubePlaybackRate(rootRef.current, player, next).then((applied) => {
                  setRate(applied);
                });
              }}
              onToggleCaption={toggleCaptions}
              onToggleFullscreen={() => {
                void toggleFullscreen();
              }}
              onMenuOpenChange={handleMenuOpenChange}
            />
          </div>
        </>
      )}
    </div>
  );
});

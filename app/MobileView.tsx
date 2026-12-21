"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { useBodyScrollLock } from "./scroll-lock";
import {
  PIP_MARGIN, PIP_DOCK, PIP_WIDE, PIP_TALL, PIP_SQUARE, PIP_COMPACT_WIDTH, PIP_FULL_TITLE_WIDTH,
  pipSizeKey, validAspect, automaticPipRatio, viewingPipPreset, pipHeight, pipChromeHeight, pipVideoHeight, pipWidthFraction, preferredPipRect, regularWatchLayout,
  clampPipRect, resizePip, snapPip, type PipRect, type PipBounds, type PipSizeKey, type PipPreset,
} from "./mobile-pip-layout";
import {
  BookmarkMark,
  ClockMark,
  HeartMark,
  LikeHeart,
  MegaphoneMark,
  NewThumbBadge,
  playerHashtags,
  type PlayerHashtag,
  SearchMark,
  ShareMark,
  ThumbBadge,
  thumbKindFor,
  VideoMetaLine,
  YoutubeLogoMark,
  YoutubePlayMark,
  CategoryShelf,
  PlayerHomeLogo,
  type CategoryShelfData,
  type ContentBucket,
  type ContentVideo,
  type EraPlaylist,
  ERA_PLAYLISTS,
  eraPlaylistLabel,
  type ShortsBucket,
  type YoutubeLiveBucket,
  type BerrizLiveBucket,
  YOUTUBE_LIVE_BUCKETS,
  BERRIZ_LIVE_BUCKETS,
  type GroupFilter,
  type NoticePost,
  type SectionTab,
  sectionListTitle,
  type SortOrder,
  type Video,
} from "./gallery";
import { DescriptionParser } from "./DescriptionParser";
import { ArchiveSectionHead, AwardsArchiveView, MusicArchiveView } from "./ArchiveHub";
import { OneUiDock } from "./OneUiDock";
import type { AwardsArchive, MusicArchive, MvViews } from "./archive-hub";
import { ListPager } from "./list-pager";
import { SafeThumbnail } from "./SafeThumbnail";
import {
  MobileShortsCommentPanel,
  RegularCommentSection,
  ShortsCommentButton,
  useVideoComments,
} from "./comments";

const IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"] as const;
const KIIIKIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"] as const;
const MOBILE_BUCKETS: Array<{ id: Exclude<ContentBucket, "all">; label: string }> = [
  { id: "mv", label: "M/V" },
  { id: "stage", label: "Stage" },
  { id: "cover", label: "Cover" },
  { id: "concert", label: "Concert" },
  { id: "original", label: "Original Contents" },
  { id: "variety", label: "Variety" },
  { id: "official", label: "Official" },
];
const BUCKET_FROM_LABEL: Record<string, Exclude<ContentBucket, "all" | "notice" | "past">> = {
  Cover: "cover",
  MV: "mv",
  Stage: "stage",
  Concert: "concert",
  "Original Contents": "original",
  "Original contents": "original",
  Variety: "variety",
  Official: "official",
};
const SIGNATURE_COLORS: Record<string, string> = {
  IVE: "#38BDF8",
  KiiiKiii: "#F472B6",
  가을: "#3B82F6",
  안유진: "#10B981",
  장원영: "#EF4444",
  레이: "#C084FC",
  리즈: "#F97316",
  이서: "#FACC15",
  이솔: "#10B981",
  지유: "#EF4444",
  수이: "#FACC15",
  하음: "#F97316",
  키야: "#A855F7",
};

const MOBILE_SHORTS_BUCKETS: Array<{ id: ShortsBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "official", label: "Official / Challenge" },
  { id: "stage", label: "Stage" },
  { id: "variety", label: "Variety" },
  { id: "behind", label: "Behind / Teaser" },
];
const SHORTS_BUCKET_FROM_LABEL: Record<string, Exclude<ShortsBucket, "all">> = {
  "Official / Challenge": "official",
  "Official / challenge": "official",
  Stage: "stage",
  Variety: "variety",
  "Behind / Teaser": "behind",
  "Behind / teaser": "behind",
};
const SHORTS_BUCKET_COLORS: Record<Exclude<ShortsBucket, "all">, string> = {
  official: "#7e22ce",
  stage: "#1d4ed8",
  variety: "#0f766e",
  behind: "#047857",
};
const BUCKET_COLORS: Record<Exclude<ContentBucket, "all">, string> = {
  mv: "#be185d",
  stage: "#1d4ed8",
  cover: "#a21caf",
  concert: "#c2410c",
  original: "#047857",
  variety: "#0f766e",
  official: "#4338ca",
  notice: "#b45309",
  past: "#7c3aed",
};

// The controls and drag surface remain outside the YouTube iframe.
const PIP_ASPECT_CACHE = new Map<string, number>();
const PIP_PREF_KEY = "ikahive-mini-layout-v5";
// Do not carry over accidental manual selections from the previous cycle UI.
// Explicit choices made in the advanced settings persist per video.
const PIP_ASPECT_PREF_KEY = "ikahive-mini-aspects-v4";
type PipPoint = { x: number; y: number };
type PipGesture = {
  pointerId: number;
  kind: "move" | "resize" | "pinch";
  startX: number;
  startY: number;
  rect: PipRect;
  distance?: number;
  moved: boolean;
  resized?: boolean;
};

function getPipBounds(safe = { left: 0, top: 0, right: 0, bottom: 0 }): PipBounds {
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  return {
    left: left + PIP_MARGIN + safe.left,
    top: top + PIP_MARGIN + safe.top,
    right: left + width - PIP_MARGIN - safe.right,
    bottom: top + height - Math.max(PIP_DOCK, 56 + safe.bottom + PIP_MARGIN),
  };
}

function pinchMetrics(points: Map<number, PipPoint>) {
  const [a, b] = Array.from(points.values());
  if (!a || !b) return null;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

function HeadphoneMark() {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 13v-2a9 9 0 0 1 18 0v2" /><rect x="3" y="12" width="4" height="8" rx="2" /><rect x="17" y="12" width="4" height="8" rx="2" /></svg>;
}

type SheetTarget =
  | { kind: "video"; video: Video }
  | { kind: "notice"; notice: NoticePost }
  | null;

export function MobileView({
  section,
  query,
  sort,
  year,
  yearOptions,
  enabledContentBuckets,
  enabledShortsBuckets,
  group,
  members,
  contentBucket,
  bucketExclude,
  pastPlaylist,
  playlistFilter,
  shortsBucket,
  youtubeBucket,
  berrizBucket,
  contentCategoryFilter,
  channelFilter,
  contentCategories,
  categoryShelf,
  videos,
  notices,
  listPage,
  listPageCount,
  onListPage,
  playing,
  playlist,
  viewingNotice,
  favorites,
  favoritesOnly,
  recentOnly,
  watchLater,
  watchLaterOnly,
  today,
  lastUpdated,
  themeGlow,
  playerHostRef,
  playerFrameRef,
  liveReplay,
  liveReplayBar,
  modalPlayer,
  onSeekTimestamp,
  onQuery,
  onSort,
  onYear,
  onSection,
  onGroup,
  onMember,
  onBucket,
  onToggleCategoryExclude,
  onPastPlaylist,
  onPlaylist,
  onShortsBucket,
  onYoutubeBucket,
  onBerrizBucket,
  onCategory,
  onShelfSelect,
  onChannel,
  onHashtag,
  onClearChannel,
  onPlay,
  onClosePlayer,
  onPrevVideo,
  onNextVideo,
  canPlayPrev,
  canPlayNext,
  onToggleFavorite,
  onFavorites,
  onToggleWatchLater,
  onWatchLater,
  onRecent,
  onClearRecent,
  onRemoveRecent,
  onShareYoutube,
  onOpenNotice,
  onCloseNotice,
  onReset,
  onLogoHome,
  onOpenReleaseNotes,
  playerChromeVisible,
  playerHoverShield,
  musicArchive,
  mvViews,
  awardsArchive,
  hubVideos,
}: {
  section: SectionTab;
  query: string;
  sort: SortOrder;
  year: string;
  yearOptions: string[];
  enabledContentBuckets: ContentBucket[];
  enabledShortsBuckets: ShortsBucket[];
  group: GroupFilter;
  members: string[];
  contentBucket: ContentBucket;
  bucketExclude: boolean;
  pastPlaylist: EraPlaylist | null;
  playlistFilter: EraPlaylist | null;
  shortsBucket: ShortsBucket;
  youtubeBucket: YoutubeLiveBucket;
  berrizBucket: BerrizLiveBucket;
  contentCategoryFilter: string | null;
  channelFilter: string;
  contentCategories: string[];
  categoryShelf: CategoryShelfData | null;
  videos: Video[];
  notices: NoticePost[];
  listPage: number;
  listPageCount: number;
  onListPage: (page: number) => void;
  playing: Video | null;
  playlist: Video[];
  viewingNotice: NoticePost | null;
  favorites: string[];
  favoritesOnly: boolean;
  recentOnly: boolean;
  watchLater: string[];
  watchLaterOnly: boolean;
  today: string;
  lastUpdated: string | null;
  themeGlow: string;
  playerHostRef: RefObject<HTMLDivElement | null>;
  playerFrameRef: RefObject<HTMLDivElement | null>;
  liveReplay: boolean;
  liveReplayBar: ReactNode;
  modalPlayer: ReactNode;
  onSeekTimestamp?: (time: number) => void;
  onQuery: (value: string) => void;
  onSort: (value: SortOrder) => void;
  onYear: (value: string) => void;
  onSection: (section: SectionTab) => void;
  onGroup: (group: GroupFilter) => void;
  onMember: (name: string) => void;
  onBucket: (bucket: ContentBucket) => void;
  onToggleCategoryExclude: () => void;
  onPastPlaylist: (playlist: EraPlaylist | null) => void;
  onPlaylist: (playlist: EraPlaylist | null) => void;
  onShortsBucket: (bucket: ShortsBucket) => void;
  onYoutubeBucket: (bucket: YoutubeLiveBucket) => void;
  onBerrizBucket: (bucket: BerrizLiveBucket) => void;
  onCategory: (name: string) => void;
  onShelfSelect: (name: string) => void;
  onChannel: (channel: string) => void;
  onHashtag: (tag: PlayerHashtag) => void;
  onClearChannel: () => void;
  onPlay: (video: Video) => void;
  onClosePlayer: () => void;
  onPrevVideo: () => void;
  onNextVideo: () => void;
  canPlayPrev: boolean;
  canPlayNext: boolean;
  onToggleFavorite: (videoId: string) => void;
  onFavorites: () => void;
  onToggleWatchLater: (videoId: string) => void;
  onWatchLater: () => void;
  onRecent: () => void;
  onClearRecent: () => void;
  onRemoveRecent: (videoId: string) => void;
  onShareYoutube: () => void;
  onOpenNotice: (notice: NoticePost) => void;
  onCloseNotice: () => void;
  onReset: () => void;
  onLogoHome: () => void;
  onOpenReleaseNotes: () => void;
  playerChromeVisible: boolean;
  playerHoverShield: boolean;
  musicArchive: MusicArchive;
  mvViews: MvViews;
  awardsArchive: AwardsArchive;
  hubVideos: Video[];
}) {
  const [headerHidden, setHeaderHidden] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(query));
  const [homeRefreshKey, setHomeRefreshKey] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<SheetTarget>(null);
  const [copied, setCopied] = useState(false);
  const lastScrollY = useRef(0);
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(88);
  const [miniRequested, setMiniPlayer] = useState(false);
  const [shortsDetailsOpen, setShortsDetailsOpen] = useState(false);
  const [shortsCommentsOpen, setShortsCommentsOpen] = useState(false);
  const videoComments = useVideoComments(playing?.video_id ?? null);
  const [listeningMode, setListeningMode] = useState(false);
  const listeningCornerRef = useRef({ right: true, bottom: true });
  const [miniFits, setMiniFits] = useState(true);
  const pipSafeAreaRef = useRef<HTMLDivElement>(null);
  const pipBoundsRef = useRef<PipBounds | null>(null);
  const pipWindowRef = useRef<HTMLDivElement>(null);
  const pipRectRef = useRef<PipRect | null>(null);
  const pipGestureRef = useRef<PipGesture | null>(null);
  const pipPointsRef = useRef(new Map<number, PipPoint>());
  const [detectedPipAspect, setDetectedPipAspect] = useState<{ id: string; ratio: number } | null>(null);
  const [manualPipAspects, setManualPipAspects] = useState<Record<string, number>>({});
  const [pipPreset, setPipPreset] = useState<PipPreset>("standard");
  const pipAnimationRef = useRef<number | null>(null);
  const preferredPipWidth = useRef<Record<PipSizeKey, number | null>>({ wide: null, square: null, tall: null });
  const pipCornerRef = useRef({ right: true, bottom: false });
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const watchLaterSet = useMemo(() => new Set(watchLater), [watchLater]);
  const showingNotices = section === "contents" && contentBucket === "notice" && !bucketExclude && !favoritesOnly && !watchLaterOnly && !recentOnly;
  const shortsOpen = Boolean(playing && isShortVideo(playing));
  const stickyPlayer = Boolean(playing && !shortsOpen);
  // The mobile watch view and floating popup share one visible player.
  // Listening is a compact view preference, not background or audio-only playback.
  const miniPlayer = Boolean(stickyPlayer && miniRequested && miniFits);
  const pipVideoId = playing?.video_id ?? "";
  const knownPipRatio = detectedPipAspect?.id === pipVideoId ? detectedPipAspect.ratio : PIP_ASPECT_CACHE.get(pipVideoId);
  const autoPipRatio = automaticPipRatio(knownPipRatio, playing?.title ?? "");
  const manualPipRatio = manualPipAspects[pipVideoId];
  const pipRatio = manualPipRatio ?? autoPipRatio;
  const pipWidthKey = pipSizeKey(pipRatio);
  const matchingMv = playing ? mvViews.tracks.find((track) => track.video_id === playing.video_id) : undefined;
  const musicSearch = matchingMv ? encodeURIComponent(`${matchingMv.group} ${matchingMv.title}`) : null;
  const pipAspectLabel = manualPipRatio === undefined ? (knownPipRatio === undefined ? "자동 맞춤 · 추정" : "자동 맞춤") : "수동 맞춤";
  const regularChromeVisible = playerChromeVisible;
  const listVideos = videos;
  const listNotices = notices;
  const [showBackToTop, setShowBackToTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const groupMembers =
    section === "music" || section === "awards"
      ? group === "KiiiKiii"
        ? (["지유", "이솔", "수이", "하음", "키야"] as const)
        : (["안유진", "가을", "레이", "장원영", "리즈", "이서"] as const)
      : group === "IVE"
        ? IVE_MEMBERS
        : group === "KiiiKiii"
          ? KIIIKIII_MEMBERS
          : [];
  const pastScopeVisible = group === "IVE";
  const bucketLabel = contentBucket === "past" ? "과거" : MOBILE_BUCKETS.find((bucket) => bucket.id === contentBucket)?.label ?? null;
  const activeFilters = [
    section === "contents" && contentBucket !== "all" && bucketLabel
      ? { key: "bucket", label: bucketExclude ? `-${bucketLabel}` : bucketLabel, except: bucketExclude, clear: () => onBucket("all"), toggle: onToggleCategoryExclude }
      : null,
    (section === "contents" || section === "shorts") && playlistFilter
      ? { key: "playlist", label: `[${eraPlaylistLabel(playlistFilter)}]`, clear: () => onPlaylist(null) }
      : null,
    section === "contents" && pastPlaylist
      ? { key: "past-playlist", label: eraPlaylistLabel(pastPlaylist), clear: () => onPastPlaylist(null) }
      : null,
    section === "shorts" && shortsBucket !== "all"
      ? {
          key: "shorts-bucket",
          label: `${bucketExclude ? "-" : ""}${MOBILE_SHORTS_BUCKETS.find((bucket) => bucket.id === shortsBucket)?.label ?? shortsBucket}`,
          except: bucketExclude,
          clear: () => onShortsBucket("all"),
          toggle: onToggleCategoryExclude,
        }
      : null,
    section === "youtube" && youtubeBucket !== "all"
      ? {
          key: "youtube-bucket",
          label: `${bucketExclude ? "-" : ""}${YOUTUBE_LIVE_BUCKETS.find((bucket) => bucket.id === youtubeBucket)?.label ?? youtubeBucket}`,
          except: bucketExclude,
          clear: () => onYoutubeBucket("all"),
          toggle: onToggleCategoryExclude,
        }
      : null,
    section === "berriz" && berrizBucket !== "all"
      ? {
          key: "berriz-bucket",
          label: `${bucketExclude ? "-" : ""}${BERRIZ_LIVE_BUCKETS.find((bucket) => bucket.id === berrizBucket)?.label ?? berrizBucket}`,
          except: bucketExclude,
          clear: () => onBerrizBucket("all"),
          toggle: onToggleCategoryExclude,
        }
      : null,
    contentCategoryFilter
      ? { key: "series", label: contentCategoryFilter, clear: () => onCategory(contentCategoryFilter) }
      : null,
    channelFilter ? { key: "channel", label: `채널: ${channelFilter}`, clear: onClearChannel } : null,
    year !== "all" ? { key: "year", label: year, clear: () => onYear("all") } : null,
    sort === "oldest" ? { key: "sort", label: "날짜순", clear: () => onSort("newest") } : null,
  ].flatMap((item) => (item ? [item] : []));
  const filterCount = activeFilters.length;

  useEffect(() => {
    setShortsDetailsOpen(false);
    setShortsCommentsOpen(false);
  }, [playing?.video_id]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 24) setHeaderHidden(false);
      else if (y > lastScrollY.current + 8) setHeaderHidden(true);
      else if (y < lastScrollY.current - 8) setHeaderHidden(y >= 24);
      if (stickyPlayer && !miniPlayer && y > 180 && y > lastScrollY.current + 8) setMiniPlayer(true);
      lastScrollY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [stickyPlayer, miniPlayer]);

  useEffect(() => {
    if (!playing || shortsOpen) {
      setMiniPlayer(false);
      setMiniFits(true);
      setListeningMode(false);
    }
  }, [playing, shortsOpen]);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(PIP_ASPECT_PREF_KEY) ?? "{}");
      if (!stored || typeof stored !== "object") return;
      const entries = Object.entries(stored).filter(([id, ratio]) => /^[\w-]{11}$/.test(id) && (ratio === PIP_WIDE || ratio === PIP_TALL || ratio === PIP_SQUARE));
      setManualPipAspects(Object.fromEntries(entries.slice(-200)));
    } catch { /* storage may be unavailable */ }
  }, []);

  useLayoutEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(PIP_PREF_KEY) ?? "{}");
      for (const key of ["wide", "square", "tall"] as const) {
        const fraction = stored.width?.[key];
        if (typeof fraction === "number" && Number.isFinite(fraction) && fraction > 0 && fraction <= 1) preferredPipWidth.current[key] = fraction;
      }
      if (typeof stored.corner?.right === "boolean" && typeof stored.corner?.bottom === "boolean") pipCornerRef.current = stored.corner;
      if (stored.preset === "custom") {
        setPipPreset("custom");
      } else if (stored.preset === "standard" || stored.preset === "compact") {
        // Stage 3.2's persistent compact preference becomes standard;
        // temporary listening never changes the normal layout preference.
        setPipPreset("standard");
      } else if (Object.values(preferredPipWidth.current).some((fraction) => fraction !== null)) {
        setPipPreset("custom");
      }
    } catch { /* storage may be unavailable */ }
  }, []);

  function selectPipAspect(nextRatio: number | undefined) {
    if (!pipVideoId) return;
    const next = { ...manualPipAspects };
    if (nextRatio === undefined) delete next[pipVideoId];
    else next[pipVideoId] = nextRatio;
    const bounded = Object.fromEntries(Object.entries(next).slice(-200));
    setManualPipAspects(bounded);
    try { localStorage.setItem(PIP_ASPECT_PREF_KEY, JSON.stringify(bounded)); } catch { /* session still works */ }
  }

  function savePipPreferences(preset: PipPreset) {
    try { localStorage.setItem(PIP_PREF_KEY, JSON.stringify({ width: preferredPipWidth.current, corner: pipCornerRef.current, preset })); } catch { /* session still works */ }
  }

  function resetPipSize() {
    setListeningMode(false);
    setPipPreset("standard");
    savePipPreferences("standard");
  }

  function toggleListening() {
    if (listeningMode) {
      setListeningMode(false);
      return;
    }
    listeningCornerRef.current = { right: true, bottom: true };
    setListeningMode(true);
    setMiniPlayer(true);
  }

  function restoreWatch() {
    setListeningMode(false);
    setMiniPlayer(false);
  }

  // Query once per video, also while a manual choice is active. Never reload
  // the iframe or treat an unavailable response as a confirmed landscape video.
  useEffect(() => {
    if (!stickyPlayer || !pipVideoId) return;
    const cached = PIP_ASPECT_CACHE.get(pipVideoId);
    if (cached !== undefined) {
      setDetectedPipAspect({ id: pipVideoId, ratio: cached });
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6500);
    void fetch(`/api/mobile-aspect?v=${encodeURIComponent(pipVideoId)}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data: { width?: number; height?: number } | null) => {
        if (controller.signal.aborted) return;
        const ratio = validAspect(data?.width, data?.height);
        if (ratio === null) return;
        if (PIP_ASPECT_CACHE.size >= 200) {
          const oldest = PIP_ASPECT_CACHE.keys().next().value;
          if (oldest) PIP_ASPECT_CACHE.delete(oldest);
        }
        PIP_ASPECT_CACHE.set(pipVideoId, ratio);
        setDetectedPipAspect({ id: pipVideoId, ratio });
      })
      .catch(() => { /* use the safe title/default fallback; manual settings remain available */ })
      .finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [stickyPlayer, pipVideoId]);

  function currentPipBounds() {
    return pipBoundsRef.current ?? getPipBounds();
  }

  function readPipBounds() {
    const probe = pipSafeAreaRef.current;
    if (!probe) return getPipBounds();
    const style = window.getComputedStyle(probe);
    return getPipBounds({
      left: parseFloat(style.paddingLeft) || 0,
      top: parseFloat(style.paddingTop) || 0,
      right: parseFloat(style.paddingRight) || 0,
      bottom: parseFloat(style.paddingBottom) || 0,
    });
  }

  function paintPip(rect: PipRect) {
    pipRectRef.current = rect;
    const node = pipWindowRef.current;
    if (!node) return;
    node.style.left = `${rect.x}px`;
    node.style.top = `${rect.y}px`;
    node.style.width = `${rect.width}px`;
    node.style.height = `${pipHeight(rect.width, pipRatio, rect.layout)}px`;
    node.style.setProperty("--ikahive-mini-video-height", `${pipVideoHeight(rect.width, pipRatio, rect.layout)}px`);
    node.style.setProperty("--ikahive-mini-chrome-height", `${pipChromeHeight(rect.width, rect.layout)}px`);
    node.toggleAttribute("data-pip-side", rect.layout === "side");
    node.toggleAttribute("data-pip-compact", rect.layout !== "side" && rect.width < PIP_COMPACT_WIDTH);
    node.toggleAttribute("data-pip-tight", rect.layout !== "side" && rect.width >= PIP_COMPACT_WIDTH && rect.width < PIP_FULL_TITLE_WIDTH);
  }

  function schedulePip(rect: PipRect) {
    pipRectRef.current = rect;
    if (pipAnimationRef.current !== null) return;
    pipAnimationRef.current = window.requestAnimationFrame(() => {
      pipAnimationRef.current = null;
      if (pipRectRef.current) paintPip(pipRectRef.current);
    });
  }

  function stopPipAnimation() {
    if (pipAnimationRef.current !== null) window.cancelAnimationFrame(pipAnimationRef.current);
    pipAnimationRef.current = null;
  }

  function rememberPip(rect: PipRect, resized = false) {
    const bounds = currentPipBounds();
    const fraction = pipWidthFraction(rect, bounds, pipRatio);
    const corner = {
      right: rect.x + rect.width / 2 >= (bounds.left + bounds.right) / 2,
      bottom: rect.y + pipHeight(rect.width, pipRatio, rect.layout) / 2 >= (bounds.top + bounds.bottom) / 2,
    };
    if (listeningMode && !resized) {
      listeningCornerRef.current = corner;
      return;
    }
    if (resized && fraction !== null) {
      preferredPipWidth.current[pipWidthKey] = fraction;
      setPipPreset("custom");
      setListeningMode(false);
    }
    pipCornerRef.current = corner;
    savePipPreferences(resized ? "custom" : pipPreset);
  }

  function releasePipPointers() {
    const node = pipWindowRef.current;
    const ids = [...pipPointsRef.current.keys()];
    pipPointsRef.current.clear();
    pipGestureRef.current = null;
    for (const id of ids) {
      if (node?.hasPointerCapture(id)) node.releasePointerCapture(id);
    }
  }

  function finishPipGesture(event: PointerEvent<HTMLDivElement>) {
    if (!pipPointsRef.current.has(event.pointerId)) return;
    const gesture = pipGestureRef.current;
    pipPointsRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    stopPipAnimation();
    const rect = pipRectRef.current;
    if (!rect || !gesture) { releasePipPointers(); return; }
    paintPip(rect);
    if (event.type === "pointerup" && gesture.kind === "resize" && !gesture.moved && !gesture.resized && pipPointsRef.current.size === 0) {
      releasePipPointers();
      resetPipSize();
      return;
    }
    if (event.type === "pointerup" && pipPointsRef.current.size === 1) {
      const [[id, point]] = [...pipPointsRef.current.entries()];
      pipGestureRef.current = { pointerId: id, kind: "move", startX: point.x, startY: point.y, rect, moved: true, resized: gesture.resized };
      return;
    }
    releasePipPointers();
    const finalRect = gesture.moved ? snapPip(rect, currentPipBounds(), pipRatio) : rect;
    const node = pipWindowRef.current;
    if (node && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.style.transition = "left 150ms ease-out, top 150ms ease-out";
    }
    paintPip(finalRect);
    if (gesture.moved) rememberPip(finalRect, Boolean(gesture.resized));

  }

  useLayoutEffect(() => {
    if (!miniRequested || !stickyPlayer) return;
    let viewportFrame: number | null = null;
    const sync = () => {
      const bounds = readPipBounds();
      pipBoundsRef.current = bounds;
      const view = viewingPipPreset(pipPreset, preferredPipWidth.current[pipWidthKey], listeningMode);
      const rect = preferredPipRect(
        bounds, pipRatio, view.fraction,
        listeningMode ? listeningCornerRef.current : pipCornerRef.current,
        pipRectRef.current?.layout, view.preset,
      );
      setMiniFits(Boolean(rect));
      // Keep the requested mode when a split-screen/rotation temporarily makes
      // a 200px YouTube viewport impossible. Restore it once space returns.
      if (!rect || !miniPlayer) return;
      stopPipAnimation();
      releasePipPointers();
      const node = pipWindowRef.current;
      if (node) node.style.transition = "none";
      paintPip(rect);
    };
    const requestSync = () => {
      if (viewportFrame !== null) return;
      viewportFrame = window.requestAnimationFrame(() => { viewportFrame = null; sync(); });
    };
    sync();
    window.addEventListener("resize", requestSync);
    window.visualViewport?.addEventListener("resize", requestSync);
    window.visualViewport?.addEventListener("scroll", requestSync);
    return () => {
      window.removeEventListener("resize", requestSync);
      window.visualViewport?.removeEventListener("resize", requestSync);
      window.visualViewport?.removeEventListener("scroll", requestSync);
      if (viewportFrame !== null) window.cancelAnimationFrame(viewportFrame);
      stopPipAnimation();
      releasePipPointers();
      const node = pipWindowRef.current;
      if (node) {
        for (const property of ["left", "top", "width", "height", "transition", "--ikahive-mini-video-height", "--ikahive-mini-chrome-height"]) node.style.removeProperty(property);
        node.removeAttribute("data-pip-compact");
        node.removeAttribute("data-pip-tight");
        node.removeAttribute("data-pip-side");
      }
    };
  }, [miniRequested, miniPlayer, stickyPlayer, pipRatio, pipWidthKey, pipPreset, listeningMode]);

  useLayoutEffect(() => {
    if (!stickyPlayer || miniPlayer) return;
    const node = pipWindowRef.current;
    if (!node) return;
    let frame: number | null = null;
    const sync = () => {
      const bounds = readPipBounds();
      const layout = regularWatchLayout(bounds);
      node.toggleAttribute("data-watch-side", Boolean(layout));
      if (!layout) return;
      // Center within the usable safe-area rectangle, not across a notch.
      const center = (bounds.left + bounds.right) / 2 - node.getBoundingClientRect().left;
      node.style.setProperty("--watch-stage-width", `${layout.stageWidth}px`);
      node.style.setProperty("--watch-rail", `${layout.rail}px`);
      node.style.setProperty("--watch-center", `${center}px`);
      node.style.setProperty("--watch-shift", `${center - node.clientWidth / 2}px`);
      node.style.setProperty("--watch-top", `${Math.max(8, bounds.top - node.getBoundingClientRect().top)}px`);
    };
    const requestSync = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => { frame = null; sync(); });
    };
    sync();
    window.addEventListener("resize", requestSync);
    window.visualViewport?.addEventListener("resize", requestSync);
    window.visualViewport?.addEventListener("scroll", requestSync);
    return () => {
      window.removeEventListener("resize", requestSync);
      window.visualViewport?.removeEventListener("resize", requestSync);
      window.visualViewport?.removeEventListener("scroll", requestSync);
      if (frame !== null) window.cancelAnimationFrame(frame);
      node.removeAttribute("data-watch-side");
      for (const variable of ["--watch-stage-width", "--watch-rail", "--watch-center", "--watch-shift", "--watch-top"]) node.style.removeProperty(variable);
    };
  }, [stickyPlayer, miniPlayer]);

  function startPipGesture(event: PointerEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element) || event.button !== 0 || pipPointsRef.current.size >= 2) return;
    const active = pipGestureRef.current;
    const grip = target.closest("[data-pip-resize], [data-pip-drag]");
    const kind = target.closest("[data-pip-resize]") ? "resize" : "move";
    if (!grip || (!active && target.closest("button") && !target.closest("[data-pip-resize], [data-pip-grip]"))) return;
    const rect = pipRectRef.current;
    if (!rect) return;
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { return; }
    const node = pipWindowRef.current;
    if (node) {
      // If a snap animation is still running, start from its actual position.
      const visible = node.getBoundingClientRect();
      node.style.transition = "none";
      if (!active) paintPip({ ...rect, x: visible.left, y: visible.top });
    }
    pipPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = pipRectRef.current ?? rect;
    const metrics = pinchMetrics(pipPointsRef.current);
    if (metrics) {
      pipGestureRef.current = { pointerId: event.pointerId, kind: "pinch", startX: metrics.x, startY: metrics.y, distance: metrics.distance, rect: current, moved: true, resized: active?.resized };
    } else {
      pipGestureRef.current = { pointerId: event.pointerId, kind, startX: event.clientX, startY: event.clientY, rect: current, moved: false };
    }

  }

  function movePipGesture(event: PointerEvent<HTMLDivElement>) {
    const gesture = pipGestureRef.current;
    if (!gesture || !pipPointsRef.current.has(event.pointerId)) return;
    pipPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const bounds = currentPipBounds();
    if (gesture.kind === "pinch") {
      const metrics = pinchMetrics(pipPointsRef.current);
      if (!metrics || !gesture.distance) return;
      const width = gesture.rect.width * metrics.distance / gesture.distance;
      const fitted = clampPipRect({ ...gesture.rect, width }, bounds, pipRatio);
      if (Math.abs(fitted.width - gesture.rect.width) >= 1) gesture.resized = true;
      schedulePip(clampPipRect({
        ...fitted,
        x: metrics.x - (gesture.startX - gesture.rect.x) * fitted.width / gesture.rect.width,
        y: metrics.y - (gesture.startY - gesture.rect.y) * pipHeight(fitted.width, pipRatio, fitted.layout) / pipHeight(gesture.rect.width, pipRatio, gesture.rect.layout),
        width: fitted.width,
      }, bounds, pipRatio));
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
    gesture.moved = true;
    if (gesture.kind === "move") {
      schedulePip(clampPipRect({ ...gesture.rect, x: gesture.rect.x + dx, y: gesture.rect.y + dy }, bounds, pipRatio));
    } else {
      const delta = (dx + dy * pipRatio) / (1 + pipRatio * pipRatio);
      const next = resizePip(gesture.rect, gesture.rect.width - delta, bounds, pipRatio);
      if (Math.abs(next.width - gesture.rect.width) >= 1) gesture.resized = true;
      schedulePip(next);
    }
  }

  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const sync = () => {
      const height = node.getBoundingClientRect().height;
      setHeaderHeight(height);
      document.documentElement.style.scrollPaddingTop = `${height}px`;
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => {
      observer.disconnect();
      document.documentElement.style.scrollPaddingTop = "";
    };
  }, [section, stickyPlayer, searchOpen, query, activeFilters.length, contentBucket, categoryShelf]);

  useEffect(() => {
    if (query) setSearchOpen(true);
  }, [query]);

  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
  }, [searchOpen]);

  useBodyScrollLock(Boolean((stickyPlayer && !miniPlayer) || shortsOpen || filterOpen || sheet));

  function shareUrl(videoId: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("v", videoId);
    url.searchParams.set("tab", section);
    return url.toString();
  }

  async function copyLink(videoId: string) {
    const value = shareUrl(videoId);
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const field = document.createElement("textarea");
      field.value = value;
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  function handleTab(next: SectionTab | "favorites" | "watchLater" | "recent") {
    if (next === "favorites") {
      if (favoritesOnly) window.scrollTo({ top: 0, behavior: "smooth" });
      else onFavorites();
      return;
    }
    if (next === "watchLater") {
      if (watchLaterOnly) window.scrollTo({ top: 0, behavior: "smooth" });
      else onWatchLater();
      return;
    }
    if (next === "recent") {
      if (recentOnly) window.scrollTo({ top: 0, behavior: "smooth" });
      else onRecent();
      return;
    }
    if (next === "contents") {
      onReset();
      return;
    }
    if (!favoritesOnly && !watchLaterOnly && !recentOnly && section === next) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    onSection(next);
  }

  function openVideo(video: Video) {
    onPlay(video);
  }

  return (
    <div
      className="mobile-shell relative min-h-[100dvh] bg-[#11131F] text-[#f8fafc]"
      style={{ ["--theme-glow" as string]: themeGlow }}
    >
      <div ref={pipSafeAreaRef} aria-hidden="true" className="ikahive-pip-safe-area" />
      {stickyPlayer && playing ? (
        <div
          ref={pipWindowRef}
          data-ikahive-mini={miniPlayer ? "" : undefined}
          data-ikahive-watch={!miniPlayer ? "" : undefined}
          data-pip-listening={miniPlayer && listeningMode ? "" : undefined}
          data-pip-ratio={miniPlayer ? pipRatio : undefined}
          className={
            miniPlayer
              ? "fixed z-50 flex flex-col rounded-xl bg-[#11131F] px-1 pb-1 shadow-2xl ring-1 ring-white/20"
              : "fixed inset-x-0 top-0 z-40 w-full max-w-[100vw] overflow-x-hidden overflow-y-auto overscroll-contain bg-[#11131F]"
          }
          style={miniPlayer ? undefined : { bottom: "calc(3.5rem + env(safe-area-inset-bottom))" }}
          onPointerDown={miniPlayer ? startPipGesture : undefined}
          onPointerMove={miniPlayer ? movePipGesture : undefined}
          onPointerUp={miniPlayer ? finishPipGesture : undefined}
          onPointerCancel={miniPlayer ? finishPipGesture : undefined}
          onLostPointerCapture={miniPlayer ? finishPipGesture : undefined}
        >
          {miniPlayer ? (
            <div data-pip-drag="top" className="ikahive-pip-toolbar text-white" style={{ touchAction: "none" }}>
              <button
                type="button"
                data-pip-resize=""
                aria-label="팝업 크기 조절 · 누르면 표준 크기"
                title="끌어서 크기 조절 · 누르면 표준 크기"
                className="ikahive-pip-button cursor-nwse-resize select-none text-slate-200"
                style={{ touchAction: "none" }}
                onClick={(event) => { if (event.detail === 0) resetPipSize(); }}
                onKeyDown={(event) => {
                  const rect = pipRectRef.current;
                  if (!rect) return;
                  const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? 24 : event.key === "ArrowRight" || event.key === "ArrowDown" ? -24 : 0;
                  if (!delta) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const next = resizePip(rect, rect.width + delta, currentPipBounds(), pipRatio);
                  paintPip(next);
                  if (Math.abs(next.width - rect.width) >= 1) rememberPip(next, true);
                }}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M5 10V5h5M5 5l7 7m7 2v5h-5m5 0-7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                type="button"
                data-pip-grip=""
                aria-label={`미니 플레이어 이동 · ${playing.title}`}
                title="테두리 또는 손잡이를 잡고 이동 · 두 손가락으로 크기 조절"
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = pipRectRef.current;
                  if (!rect) return;
                  const bounds = currentPipBounds();
                  const corner = listeningMode ? listeningCornerRef.current : pipCornerRef.current;
                  if (event.key === "ArrowLeft") corner.right = false;
                  if (event.key === "ArrowRight") corner.right = true;
                  if (event.key === "ArrowUp") corner.bottom = false;
                  if (event.key === "ArrowDown") corner.bottom = true;
                  const next = clampPipRect({
                    ...rect,
                    x: corner.right ? bounds.right - rect.width : bounds.left,
                    y: corner.bottom ? bounds.bottom - pipHeight(rect.width, pipRatio, rect.layout) : bounds.top,
                  }, bounds, pipRatio);
                  paintPip(next);
                  rememberPip(next);

                }}
                className="ikahive-pip-grip cursor-grab select-none active:cursor-grabbing"
                style={{ touchAction: "none" }}
              >
                <span className="h-1 w-10 max-w-full rounded-full bg-slate-400 shadow-sm" />
                <span className="max-w-full truncate px-1 text-sm font-medium text-slate-100">{playing.title}</span>
              </button>
              <button type="button" aria-label={listeningMode ? "음악 감상 종료 · 이전 팝업 복원" : "음악 감상 · 작은 영상창"} title={listeningMode ? "음악 감상 종료" : "음악 감상 · 작은 영상창"} aria-pressed={listeningMode} onClick={toggleListening} className="ikahive-pip-button ikahive-listening-button">
                <HeadphoneMark />
              </button>
              <button type="button" aria-label="일반 플레이어로 돌아가기" title="일반 플레이어" onClick={restoreWatch} className="ikahive-pip-button text-white">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                  <path d="M9 15l6-6m-5 0h5v5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button type="button" aria-label="플레이어 닫기" onClick={onClosePlayer} className="ikahive-pip-button text-white">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          ) : (
            <MobilePlayerHeader
              className="ikahive-mobile-watch-width ikahive-mobile-watch-header mx-auto"
              onHome={() => {
                setSearchOpen(false);
                setFilterOpen(false);
                setSheet(null);
                onLogoHome();
              }}
              onClose={onClosePlayer}
            />
          )}
          <div
            className={
              miniPlayer
                ? "ikahive-pip-canvas min-h-0 w-full shrink-0 h-[var(--ikahive-mini-video-height)]"
                : "ikahive-mobile-watch-width mx-auto flex items-end"
            }
          >
          <div className={miniPlayer ? "contents" : "flex w-full min-w-0 flex-col"}>
          <div
            ref={liveReplay ? playerFrameRef : undefined}
            className={
              liveReplay
                ? `live-replay-stage${!miniPlayer ? " ikahive-watch-stage" : ""}${miniPlayer ? " h-full w-full" : ""}`
                : miniPlayer
                  ? "contents"
                  : "ikahive-watch-stage"
            }
          >
          <div className={miniPlayer ? "contents" : "ikahive-watch-video-row flex items-end"}>
          <div
            ref={liveReplay ? undefined : playerFrameRef}
            className={
              miniPlayer
                ? "relative h-full w-full overflow-hidden rounded-lg bg-black shadow-xl"
                : "relative aspect-video w-full shrink-0 overflow-hidden rounded-2xl bg-black"
            }
          >
            <div className="h-full w-full">
              <div
                ref={playerHostRef}
                title={playing.title}
                className="flex h-full w-full items-center justify-center"
                onPointerDown={() => {
                  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                }}
              >
                {modalPlayer}
              </div>
            </div>
          </div>
          </div>
          {!miniPlayer ? (
            <div className="ikahive-mobile-playback-actions" aria-label="플레이어 보기 옵션">
              <button
                type="button"
                aria-label={miniRequested && !miniFits ? "팝업 대기 취소 · 화면이 넓어지면 자동 복원" : "팝업 플레이어"}
                title={miniRequested && !miniFits ? "팝업 대기 · 누르면 취소" : "팝업 플레이어"}
                aria-pressed={miniRequested}
                data-popup-pending={miniRequested && !miniFits ? "" : undefined}
                onClick={() => {
                  setListeningMode(false);
                  if (miniRequested && !miniFits) setMiniPlayer(false);
                  else setMiniPlayer(true);
                }}
                className="ikahive-mobile-playback-button"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <rect x="3.5" y="5" width="17" height="14" rx="2" />
                  <rect x="11" y="11.5" width="7.5" height="5.5" rx="1" fill="currentColor" stroke="none" />
                </svg>
                {miniRequested && !miniFits ? <span className="ikahive-popup-pending-dot" aria-hidden="true" /> : null}
              </button>
              <button
                type="button"
                aria-label={listeningMode ? "음악 감상 종료" : "음악 감상 · 작은 영상창"}
                title={listeningMode ? "음악 감상 종료" : "음악 감상 · 작은 영상창"}
                aria-pressed={listeningMode}
                onClick={toggleListening}
                className="ikahive-mobile-playback-button ikahive-listening-button"
              >
                <HeadphoneMark />
              </button>
            </div>
          ) : null}
          </div>
          {!miniPlayer ? (
            <div className="ikahive-watch-details w-full pb-3">
              <div className="opacity-100">
              <MobilePlayerInfo
                video={playing}
                detailsOpen={false}
                watchLayout
                onGroup={onGroup}
                onMember={onMember}
                onChannel={onChannel}
                onHashtag={onHashtag}
                onSeek={onSeekTimestamp}
              />
              </div>
              <details key={pipVideoId} className="ikahive-pip-settings">
                <summary>
                  <span>팝업 설정</span>
                  <span className="ikahive-pip-settings-state">{pipAspectLabel}</span>
                </summary>
                <div className="ikahive-pip-settings-options" role="group" aria-label="이 영상의 팝업 비율">
                  {([
                    [undefined, "자동 맞춤"],
                    [PIP_WIDE, "가로 16:9"],
                    [PIP_TALL, "세로 9:16"],
                    [PIP_SQUARE, "정사각형 1:1"],
                  ] as const).map(([ratio, label]) => (
                    <button key={label} type="button" aria-pressed={manualPipRatio === ratio} onClick={() => selectPipAspect(ratio)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p>자동 맞춤을 권장합니다. 영상 비율이 맞지 않을 때만 변경하세요. 이 영상에만 적용됩니다.</p>
                <div className="ikahive-listening-settings">
                  <button type="button" className="ikahive-listening-start" onClick={toggleListening}>
                    <HeadphoneMark /> 음악 감상
                  </button>
                  <p>영상창을 작게 유지하며 음악을 감상합니다. 소리만 재생하거나 화면을 끈 상태에서의 재생은 지원하지 않습니다.</p>
                  {musicSearch ? (
                    <>
                      <p className="ikahive-listening-platform-label">음원 서비스에서 곡 찾기 · {matchingMv?.title}</p>
                      <div className="ikahive-listening-platforms">
                        <a href={`https://music.youtube.com/search?q=${musicSearch}`}>YouTube Music</a>
                        <a href={`https://open.spotify.com/search/${musicSearch}`}>Spotify</a>
                        <a href={`https://www.melon.com/search/total/index.htm?q=${musicSearch}`}>Melon</a>
                      </div>
                    </>
                  ) : null}
                </div>
              </details>
              <div
                className={`transition-opacity duration-200 ${
                  regularChromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                }`}
              >
              <RegularCommentSection
                comments={videoComments.comments}
                sessionId={videoComments.sessionId}
                onAdd={videoComments.addComment}
                onRemove={videoComments.removeComment}
              />
              <div className="mt-3">
                <p className="mb-2 text-[12px] font-semibold tracking-wide text-slate-400">연속 재생</p>
                <ul className="space-y-2">
                  {playlist.map((video) => (
                    <li key={video.video_id}>
                      <button
                        type="button"
                        onClick={() => onPlay(video)}
                        className={`flex w-full gap-3 rounded-xl p-1.5 text-left ${
                          video.video_id === playing.video_id ? "bg-white/8" : ""
                        }`}
                      >
                        <span className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[#191c2b]">
                          <SafeThumbnail
                            videoId={video.video_id}
                            src={video.thumbnail_url}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[13px] font-semibold text-white">
                            {splitTitleHashtags(video.title).title || video.title}
                          </span>
                          <VideoMetaLine video={video} section={section} className="mt-1 text-[11px] text-slate-400" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              </div>
            </div>
          ) : null}
          </div>
          </div>
          {miniPlayer ? (
            <>
              <div data-pip-drag="left" className="absolute top-[var(--ikahive-mini-chrome-height)] bottom-1 left-0 w-1 cursor-grab" style={{ touchAction: "none" }} />
              <div data-pip-drag="right" className="absolute top-[var(--ikahive-mini-chrome-height)] bottom-1 right-0 w-1 cursor-grab" style={{ touchAction: "none" }} />
              <div data-pip-drag="bottom" className="absolute right-0 bottom-0 left-0 h-1 cursor-grab" style={{ touchAction: "none" }} />
            </>
          ) : null}
        </div>
      ) : null}

      <div style={{ height: stickyPlayer && !miniPlayer ? 0 : headerHeight }} aria-hidden="true" />

      <header
        ref={headerRef}
        className={`fixed right-0 left-0 z-30 border-b border-white/5 bg-[#11131F] pt-[env(safe-area-inset-top)] ${
          stickyPlayer && !miniPlayer ? "hidden" : "top-0"
        } ${headerHidden && (!stickyPlayer || miniPlayer) ? "-translate-y-full" : "translate-y-0"}`}
      >
        <div className="flex flex-col gap-6 px-4 pt-3 pb-6">
        <div className="flex h-12 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setFilterOpen(false);
              setSheet(null);
              setHomeRefreshKey((key) => key + 1);
              onLogoHome();
            }}
            className="mobile-logo-wordmark shrink-0 cursor-pointer select-none text-[15px] font-bold tracking-[0.12em] shadow-none outline-none ring-0 focus:outline-none focus:ring-0 active:shadow-none [-webkit-tap-highlight-color:transparent] active:scale-95"
            style={{ fontFamily: '"Plus Jakarta Sans", sans-serif' }}
          >
            IKAHIVE
          </button>
          {searchOpen ? (
            <>
              <label className="sr-only" htmlFor="mobile-archive-search">
                제목, 멤버, 시리즈 검색
              </label>
              <div className="flex h-9 min-w-0 max-w-xs flex-1 items-center rounded-full border border-white/10 bg-white/5 px-2.5">
                <SearchMark className="mr-1.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  ref={searchInputRef}
                  id="mobile-archive-search"
                  type="search"
                  value={query}
                  placeholder=""
                  onChange={(event) => onQuery(event.target.value)}
                  className="h-full min-w-0 flex-1 bg-transparent text-base text-[#f8fafc] outline-none placeholder:text-slate-400"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="검색어 지우기"
                    onClick={() => onQuery("")}
                    className="ml-1 flex h-6 w-6 items-center justify-center rounded-full text-[11px] text-slate-300"
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="min-w-0 flex-1" />
          )}
          <button
            type="button"
            aria-label={searchOpen ? "검색 닫기" : "검색"}
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen && !query) {
                setSearchOpen(false);
                return;
              }
              if (searchOpen && query) {
                onQuery("");
                setSearchOpen(false);
                return;
              }
              setSearchOpen(true);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)] backdrop-saturate-150 transition-all duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-white/25 hover:bg-white/10"
          >
            <SearchMark className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="최근 시청 기록"
            aria-pressed={recentOnly}
            title="최근 기록"
            onClick={() => handleTab("recent")}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)] backdrop-saturate-150 transition-all duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
              recentOnly
                ? "border-white/25 bg-white/12 text-white"
                : "border-white/10 bg-white/5 text-slate-100 hover:border-white/25 hover:bg-white/10"
            }`}
          >
            <ClockMark />
          </button>
          <button
            type="button"
            aria-label="필터"
            onClick={() => setFilterOpen(true)}
            className="relative flex h-8 shrink-0 items-center rounded-full border border-white/10 bg-white/5 px-2.5 text-[12px] font-semibold text-slate-100 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)] backdrop-saturate-150 transition-all duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-white/25 hover:bg-white/10"
          >
            필터
            {filterCount > 0 ? (
              <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-300 px-1 text-[10px] font-bold text-[#11131F]">
                {filterCount}
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex justify-center overflow-x-auto pb-1">
          <OneUiDock section={section} onSection={onSection} compact />
        </div>

        <div className="mobile-chip-row flex h-10 items-center gap-1.5 overflow-x-auto">
          {section === "music" || section === "awards" ? null : (
            <FilterChip active={group === "all" && members.length === 0} onClick={() => onGroup("all")}>
              전체
            </FilterChip>
          )}
          <FilterChip
            active={group === "IVE" && members.length === 0}
            tone="ive"
            onClick={() => onGroup("IVE")}
          >
            IVE
          </FilterChip>
          <FilterChip
            active={group === "KiiiKiii" && members.length === 0}
            tone="kiki"
            onClick={() => onGroup("KiiiKiii")}
          >
            KiiiKiii
          </FilterChip>
          {section === "contents" && pastScopeVisible ? (
            <FilterChip
              active={contentBucket === "past"}
              disabled={!enabledContentBuckets.includes("past")}
              onClick={() => onBucket(contentBucket === "past" ? "all" : "past")}
            >
              과거
            </FilterChip>
          ) : null}
          {groupMembers.map((name) => (
            <FilterChip
              key={name}
              active={members.includes(name)}
              color={signatureColor(name)}
              onClick={() => onMember(name)}
            >
              {name}
            </FilterChip>
          ))}
        </div>

        {section === "contents" && pastScopeVisible && contentBucket === "past" ? (
          <div className="mobile-chip-row flex h-10 items-center gap-1.5 overflow-x-auto">
            {ERA_PLAYLISTS.map((item) => (
              <FilterChip key={item} active={pastPlaylist === item} onClick={() => onPastPlaylist(pastPlaylist === item ? null : item)}>
                {eraPlaylistLabel(item)}
              </FilterChip>
            ))}
          </div>
        ) : null}

        {activeFilters.length > 0 ? (
          <div className="mobile-chip-row flex h-8 items-center gap-1.5 overflow-x-auto">
            {activeFilters.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.toggle ?? item.clear}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-1.5 text-[11px] font-semibold ${
                  item.except
                    ? "border-red-400/70 bg-red-400/15 text-red-100 shadow-[0_0_12px_rgba(248,113,113,0.28)]"
                    : "border-sky-400/35 bg-sky-500/10 text-white shadow-[0_0_12px_rgba(56,189,248,0.18)]"
                }`}
              >
                <span className={item.except ? "text-red-300" : "text-sky-400"} aria-hidden="true">
                  ✦
                </span>
                {item.label.replaceAll("Original contents", "Original Contents")}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`${item.label} 필터 해제`}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/10 hover:bg-white/25"
                  onClick={(event) => {
                    event.stopPropagation();
                    item.clear();
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    event.stopPropagation();
                    item.clear();
                  }}
                >
                  ✕
                </span>
              </button>
            ))}
          </div>
        ) : null}
        {section === "contents" && categoryShelf ? (
          <CategoryShelf
            data={categoryShelf}
            active={
              contentBucket === "notice"
                ? group === "IVE" || group === "KiiiKiii"
                  ? group
                  : null
                : contentCategoryFilter
            }
            onSelect={onShelfSelect}
          />
        ) : null}
        </div>
      </header>

      <main
        key={homeRefreshKey}
        className={`px-4 pt-0 pb-[calc(4.75rem+env(safe-area-inset-bottom))] ${homeRefreshKey ? "home-refresh-in" : ""}`}
      >
        {section === "music" || section === "awards" ? (
          section === "music" ? (
            <MusicArchiveView
              archive={musicArchive}
              views={mvViews}
              videos={hubVideos}
              group={group}
              members={members}
              query={query}
              sort={sort}
              onPlay={onPlay}
              onGroup={(next) => onGroup(next)}
              onMember={(name) => {
                if (!name) onGroup(group === "KiiiKiii" ? "KiiiKiii" : "IVE");
                else onMember(name);
              }}
              onSort={onSort}
            />
          ) : (
            <AwardsArchiveView
              archive={awardsArchive}
              videos={hubVideos}
              group={group}
              members={members}
              query={query}
              sort={sort}
              onPlay={onPlay}
              onGroup={(next) => onGroup(next)}
              onMember={(name) => {
                if (!name) onGroup(group === "KiiiKiii" ? "KiiiKiii" : "IVE");
                else onMember(name);
              }}
            />
          )
        ) : (
          <>
        <div className="archive-video-panel">
          <ArchiveSectionHead
            tone="video"
            title={sectionListTitle(section)}
          />
        </div>
        {recentOnly ? (
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[12px] text-slate-400">최근 시청 기록</p>
            <button
              type="button"
              onClick={onClearRecent}
              className="text-[13px] font-medium text-slate-400"
            >
              기록 비우기
            </button>
          </div>
        ) : null}
        {listVideos.length === 0 ? (
          <p className="py-16 text-center text-[13px] text-slate-400">
            {favoritesOnly
              ? "좋아요한 영상이 없습니다."
              : watchLaterOnly
                ? "나중에 볼 동영상이 없습니다."
                : recentOnly
                  ? "최근 시청한 영상이 없습니다."
                  : "조건에 맞는 영상이 없습니다."}
          </p>
        ) : (
          <ul className={section === "shorts" ? "grid grid-cols-2 gap-3 md:grid-cols-4" : "grid grid-cols-1 gap-4 md:grid-cols-2"}>
            {listVideos.map((video) => (
              <li key={video.video_id}>
                <VideoCard
                  video={video}
                  section={section}
                  favorite={favoriteSet.has(video.video_id)}
                  watchLater={watchLaterSet.has(video.video_id)}
                  onPlay={() => openVideo(video)}
                  onMore={() => setSheet({ kind: "video", video })}
                  onToggleFavorite={() => onToggleFavorite(video.video_id)}
                  onToggleWatchLater={() => onToggleWatchLater(video.video_id)}
                  onRemoveRecent={recentOnly ? () => onRemoveRecent(video.video_id) : undefined}
                />
              </li>
            ))}
          </ul>
        )}
          </>
        )}
        {section === "music" || section === "awards" ? null : (
          <ListPager page={listPage} pageCount={listPageCount} onPage={onListPage} />
        )}
        <div className="pt-6 text-center">
          {lastUpdated ? (
            <p className="mb-1 text-[11px] text-slate-500">Last Updated {formatDate(lastUpdated)}</p>
          ) : null}
          <p className="text-[12px] text-slate-500">
            본 사이트는 비영리를 목적으로 운영하는 팬 페이지입니다. · © STARSHIP Entertainment. All rights reserved.
          </p>
        </div>
      </main>

      {showBackToTop ? (
        <button
          type="button"
          className="back-to-top mobile-back-to-top"
          aria-label="맨 위로"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <span aria-hidden="true">↑</span>
          <span className="back-to-top-tip">맨 위로</span>
        </button>
      ) : null}

      <nav
        className="fixed right-0 bottom-0 left-0 z-40 h-14 shrink-0 border-t border-white/10 bg-[#11131F] pb-[env(safe-area-inset-bottom)]"
        aria-label="모바일 하단 메뉴"
      >
        <div className="flex h-14 shrink-0 items-stretch">
          <div className="grid min-w-0 flex-1 grid-cols-6">
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "contents"} label="Contents" icon="contents" onClick={() => handleTab("contents")} />
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "shorts"} label="Shorts" icon="shorts" onClick={() => handleTab("shorts")} />
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "youtube"} label="Youtube Live" lines={["Youtube", "Live"]} icon="live" onClick={() => handleTab("youtube")} />
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "berriz"} label="Berriz Live" lines={["Berriz", "Live"]} icon="berriz" onClick={() => handleTab("berriz")} />
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "music"} label="Music" icon="music" onClick={() => handleTab("music")} />
            <TabButton active={!favoritesOnly && !watchLaterOnly && !recentOnly && section === "awards"} label="Awards" icon="awards" onClick={() => handleTab("awards")} />
          </div>
          <div className="flex shrink-0 items-center gap-0.5 pr-1.5">
            <UtilityTabButton active={favoritesOnly} label="좋아요" icon="heart" filled={favoritesOnly} onClick={() => handleTab("favorites")} />
            <UtilityTabButton active={watchLaterOnly} label="나중에 볼 동영상" icon="bookmark" filled={watchLaterOnly} onClick={() => handleTab("watchLater")} />
            <UtilityTabButton active={false} label="업데이트 내역" icon="notice" onClick={onOpenReleaseNotes} />
          </div>
        </div>
      </nav>

      {filterOpen ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="필터 닫기" className="absolute inset-0 bg-black/45" onClick={() => setFilterOpen(false)} />
          <div className="absolute right-0 bottom-0 left-0 max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-white/10 bg-[#191c2b] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[15px] font-semibold">필터</p>
              <button type="button" onClick={() => setFilterOpen(false)} className="text-[13px] text-slate-300">
                닫기
              </button>
            </div>

            {section === "shorts" ? (
              <FilterSection title="쇼츠 카테고리">
                {MOBILE_SHORTS_BUCKETS.map((bucket) => (
                  <FilterChip
                    key={bucket.id}
                    active={shortsBucket === bucket.id}
                    disabled={bucket.id !== "all" && !enabledShortsBuckets.includes(bucket.id)}
                    color={bucket.id === "all" ? undefined : SHORTS_BUCKET_COLORS[bucket.id]}
                    onClick={() => onShortsBucket(bucket.id)}
                  >
                    {bucket.label}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {section === "youtube" ? (
              <FilterSection title="Youtube Live">
                {YOUTUBE_LIVE_BUCKETS.map((bucket) => (
                  <FilterChip
                    key={bucket.id}
                    active={youtubeBucket === bucket.id}
                    onClick={() => onYoutubeBucket(bucket.id)}
                  >
                    {bucket.label}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {section === "berriz" ? (
              <FilterSection title="Berriz Live">
                {BERRIZ_LIVE_BUCKETS.map((bucket) => (
                  <FilterChip
                    key={bucket.id}
                    active={berrizBucket === bucket.id}
                    onClick={() => onBerrizBucket(bucket.id)}
                  >
                    {bucket.label}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {section === "contents" ? (
              <FilterSection title="8대 카테고리">
                <FilterChip active={contentBucket === "all"} onClick={() => onBucket("all")}>
                  All
                </FilterChip>
                {MOBILE_BUCKETS.map((bucket) => (
                  <FilterChip
                    key={bucket.id}
                    active={contentBucket === bucket.id}
                    disabled={!enabledContentBuckets.includes(bucket.id)}
                    color={BUCKET_COLORS[bucket.id]}
                    onClick={() => onBucket(bucket.id)}
                  >
                    {bucket.label}
                  </FilterChip>
                ))}
                {pastScopeVisible ? (
                  <FilterChip
                    active={contentBucket === "past"}
                    disabled={!enabledContentBuckets.includes("past")}
                    color={BUCKET_COLORS.past}
                    onClick={() => onBucket("past")}
                  >
                    과거
                  </FilterChip>
                ) : null}
              </FilterSection>
            ) : null}

            {section === "contents" && pastScopeVisible && contentBucket === "past" ? (
              <FilterSection title="과거 멤버">
                {ERA_PLAYLISTS.map((item) => (
                  <FilterChip key={item} active={pastPlaylist === item} onClick={() => onPastPlaylist(pastPlaylist === item ? null : item)}>
                    {eraPlaylistLabel(item)}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {(section === "contents" || section === "shorts") && pastScopeVisible ? (
              <FilterSection title="빠른 재생목록">
                <FilterChip active={playlistFilter === null} onClick={() => onPlaylist(null)}>
                  All
                </FilterChip>
                {ERA_PLAYLISTS.map((item) => (
                  <FilterChip key={item} active={playlistFilter === item} onClick={() => onPlaylist(item)}>
                    [{eraPlaylistLabel(item)}]
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {section === "contents" && contentCategories.length > 0 ? (
              <FilterSection title="자체 컨텐츠 시리즈">
                {contentCategories.map((name) => (
                  <FilterChip key={name} active={contentCategoryFilter === name} onClick={() => onCategory(name)}>
                    {name}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            <FilterSection title="연도">
              <FilterChip active={year === "all"} onClick={() => onYear("all")}>
                전체 연도
              </FilterChip>
              {yearOptions.map((item) => (
                <FilterChip key={item} active={year === item} onClick={() => onYear(item)}>
                  {item}
                </FilterChip>
              ))}
            </FilterSection>

            <FilterSection title="정렬">
              <FilterChip active={sort === "newest"} onClick={() => onSort("newest")}>
                최신순
              </FilterChip>
              <FilterChip active={sort === "oldest"} onClick={() => onSort("oldest")}>
                날짜순
              </FilterChip>
            </FilterSection>

            <button
              type="button"
              onClick={() => {
                onReset();
                setFilterOpen(false);
              }}
              className="mt-2 flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 text-[13px] font-semibold text-slate-100"
            >
              전체 초기화
            </button>
          </div>
        </div>
      ) : null}

      {sheet ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/45" onClick={() => setSheet(null)} />
          <div className="absolute right-0 bottom-0 left-0 rounded-t-2xl border border-white/10 bg-[#191c2b] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            {sheet.kind === "video" ? (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold">{splitTitleHashtags(sheet.video.title).title || sheet.video.title}</p>
                <SheetAction
                  label={favoriteSet.has(sheet.video.video_id) ? "좋아요 해제" : "좋아요"}
                  onClick={() => onToggleFavorite(sheet.video.video_id)}
                >
                  <HeartMark filled={favoriteSet.has(sheet.video.video_id)} className="h-4 w-4" />
                </SheetAction>
                <SheetAction
                  label={watchLaterSet.has(sheet.video.video_id) ? "나중에 볼 동영상 해제" : "나중에 볼 동영상"}
                  onClick={() => onToggleWatchLater(sheet.video.video_id)}
                >
                  <BookmarkMark filled={watchLaterSet.has(sheet.video.video_id)} className="h-4 w-4" />
                </SheetAction>
                <SheetAction
                  label="YouTube"
                  href={`https://www.youtube.com/watch?v=${sheet.video.video_id}`}
                >
                  <YoutubeLogoMark />
                </SheetAction>
                <SheetAction label={copied ? "복사됨" : "링크 복사"} onClick={() => copyLink(sheet.video.video_id)} />
              </>
            ) : (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold">{noticeTitle(sheet.notice)}</p>
                <SheetAction label="공지 열기" onClick={() => { onOpenNotice(sheet.notice); setSheet(null); }} />
                {sheet.notice.url ? (
                  <SheetAction label="YouTube" href={sheet.notice.url}>
                    <YoutubeLogoMark />
                  </SheetAction>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {shortsOpen && playing ? (
        <div className="fixed inset-0 z-50 flex w-full max-w-[100vw] flex-col overflow-x-hidden overflow-hidden bg-black">
          <div className="absolute top-3 left-4 z-50 pt-[env(safe-area-inset-top)]">
            <PlayerHomeLogo
              onClick={() => {
                setSearchOpen(false);
                setFilterOpen(false);
                setSheet(null);
                onLogoHome();
              }}
            />
          </div>
          <button
            type="button"
            aria-label="쇼츠 닫기"
            onClick={onClosePlayer}
            className="absolute top-4 right-4 z-[9998] flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/70 text-[18px] font-semibold leading-none text-white"
          >
            X
          </button>
          <div className="flex min-h-0 flex-1 flex-col">
          <section className="flex h-full w-full items-center justify-center gap-2 px-2 pt-14">
            <div
              ref={playerHostRef}
              title={playing.title}
              className={`flex shrink items-center justify-center overflow-hidden rounded-2xl bg-black max-md:aspect-auto md:h-[560px] md:w-[315px] ${shortsDetailsOpen ? "max-md:h-[min(340px,calc(min(190px,calc((100vw-3.75rem)*0.535))*340/190))] max-md:w-[min(190px,calc((100vw-3.75rem)*0.535))]" : "max-md:h-[470px] max-md:w-[265px]"}`}
              onPointerDown={() => {
                if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
              }}
            >
              {modalPlayer}
            </div>
            <div
              className="shorts-action-rail z-10 flex shrink-0 flex-col items-center gap-2.5"
            >
              <a
                href={`https://www.youtube.com/watch?v=${playing.video_id}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="유튜브에서 직접 보기"
                className="youtube-logo-btn player-fav-btn"
              >
                <YoutubeLogoMark />
                <span className="fav-star-tip">YouTube 보기</span>
              </a>
              <button
                type="button"
                aria-label="상세 설명"
                aria-pressed={shortsDetailsOpen}
                title="상세 설명"
                onClick={() =>
                  setShortsDetailsOpen((open) => {
                    const next = !open;
                    if (next) setShortsCommentsOpen(false);
                    return next;
                  })
                }
                className={`player-fav-btn ${shortsDetailsOpen ? "is-active" : ""}`}
              >
                ⋮
              </button>
              <button
                type="button"
                aria-label="좋아요"
                aria-pressed={favoriteSet.has(playing.video_id)}
                title="좋아요"
                onClick={() => onToggleFavorite(playing.video_id)}
                className={`fav-star-btn player-fav-btn ${
                  favoriteSet.has(playing.video_id) ? "is-active" : ""
                }`}
              >
                <LikeHeart filled={favoriteSet.has(playing.video_id)} className="h-[17px] w-[17px]" />
                <span className="fav-star-tip">좋아요</span>
              </button>
              <ShortsCommentButton
                count={videoComments.comments.length}
                open={shortsCommentsOpen}
                onClick={() =>
                  setShortsCommentsOpen((open) => {
                    const next = !open;
                    if (next) setShortsDetailsOpen(false);
                    return next;
                  })
                }
              />
              <button
                type="button"
                aria-label="링크 복사"
                title="공유"
                onClick={onShareYoutube}
                className="player-fav-btn"
              >
                <ShareMark className="h-4 w-4" />
                <span className="fav-star-tip">공유</span>
              </button>
              <button
                type="button"
                aria-label="나중에 볼 동영상"
                aria-pressed={watchLaterSet.has(playing.video_id)}
                title="나중에 볼 동영상"
                onClick={() => onToggleWatchLater(playing.video_id)}
                className={`watch-later-btn player-fav-btn ${
                  watchLaterSet.has(playing.video_id) ? "is-watch-later-active" : ""
                }`}
              >
                <BookmarkMark filled={watchLaterSet.has(playing.video_id)} className="h-[17px] w-[17px]" />
                <span className="fav-star-tip">나중에 볼 동영상</span>
              </button>
              <button
                type="button"
                aria-label="이전 영상"
                title="이전 영상"
                onClick={onPrevVideo}
                disabled={!canPlayPrev}
                className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
              >
                ↑
              </button>
              <button
                type="button"
                aria-label="다음 영상"
                title="다음 영상"
                onClick={onNextVideo}
                disabled={!canPlayNext}
                className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
              >
                ↓
              </button>
            </div>
          {shortsDetailsOpen ? (
            <div className="shorts-side-details h-[380px] w-[min(165px,calc((100vw-3.75rem)*0.465))] shrink overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#0E1218] p-2.5 text-xs md:h-[560px] md:w-[360px] md:rounded-none md:border-0 md:bg-transparent md:p-0 md:text-sm">
              <MobilePlayerInfo
                video={playing}
                detailsOpen
                opaque
                onGroup={onGroup}
                onMember={onMember}
                onChannel={onChannel}
                onHashtag={onHashtag}
                onSeek={onSeekTimestamp}
              />
            </div>
          ) : null}
          </section>
          {shortsCommentsOpen ? (
            <MobileShortsCommentPanel
              comments={videoComments.comments}
              sessionId={videoComments.sessionId}
              onAdd={videoComments.addComment}
              onRemove={videoComments.removeComment}
              onClose={() => setShortsCommentsOpen(false)}
            />
          ) : null}
          </div>
        </div>
      ) : null}

      <style>{`
        .mobile-chip-row { scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .mobile-chip-row::-webkit-scrollbar { display: none; }
        .mobile-shell .thumb-badge,
        .mobile-shell .thumb-badge-new,
        .mobile-shell .type-capsule,
        .copy-link-toast.is-mobile { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
        .mobile-shell .thumb-badge-new.is-compact {
          border: 1px solid #fff !important;
          background: #fb7185 !important;
          padding: 0.12rem 0.34rem !important;
          color: #fff !important;
          font-size: 9px !important;
          font-weight: 700 !important;
          letter-spacing: 0.14em !important;
          box-shadow: 0 1px 3px rgb(0 0 0 / 0.45) !important;
          filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.55));
          text-shadow: 0 1px 1px rgb(0 0 0 / 0.35);
        }
        .shorts-side-details .mobile-player-info > section { margin-top: 0; padding: 0; background: transparent; }
        .mobile-shell svg { pointer-events: none; }
        .mobile-shell input[type="search"]::-webkit-search-decoration,
        .mobile-shell input[type="search"]::-webkit-search-cancel-button { display: none; }
      `}</style>
    </div>
  );
}

function MobilePlayerInfo({
  video,
  detailsOpen,
  watchLayout = false,
  opaque = false,
  onGroup,
  onMember,
  onChannel,
  onHashtag,
  onSeek,
  actions,
}: {
  video: Video;
  detailsOpen: boolean;
  watchLayout?: boolean;
  opaque?: boolean;
  onGroup: (group: "IVE" | "KiiiKiii") => void;
  onMember: (name: string) => void;
  onChannel: (channel: string) => void;
  onHashtag: (tag: PlayerHashtag) => void;
  onSeek?: (time: number) => void;
  actions?: ReactNode;
}) {
  const title = splitTitleHashtags(video.title).title || video.title;
  const description = (video.description ?? "").trim();
  const tags = playerHashtags(video);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    const node = textRef.current;
    if (!node) return;
    setOpen(false);
    setOverflows(node.scrollHeight > node.clientHeight + 1);
  }, [description, video.video_id]);

  const tagButtons = tags.map((tag) => {
    const memberAccent = tag.kind === "member" ? signatureColor(tag.value) : null;
    return (
      <button
        key={`${tag.kind}-${tag.label}`}
        type="button"
        data-kind={tag.kind}
        onClick={() => {
          if (tag.kind === "group" && (tag.value === "IVE" || tag.value === "KiiiKiii")) {
            onGroup(tag.value);
            return;
          }
          if (tag.kind === "member") {
            onMember(tag.value);
            return;
          }
          if (tag.kind === "channel") {
            onChannel(tag.value);
            return;
          }
          onHashtag(tag);
        }}
        className="player-keyword-tag rounded-full px-2 py-0.5 text-[11px] font-medium"
        style={memberAccent ? { ["--tag-accent" as string]: memberAccent } : undefined}
      >
        <span className="player-keyword-tag-dot" aria-hidden="true" />
        {tag.label}
      </button>
    );
  });
  const youtubeLink = (
    <a
      href={`https://www.youtube.com/watch?v=${video.video_id}`}
      target="_blank"
      rel="noopener noreferrer"
      title="YouTube에서 보기"
      aria-label="YouTube에서 보기"
      className="inline-flex items-center"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <YoutubePlayMark />
    </a>
  );
  const descriptionBlock = (
    <>
      <p
        ref={textRef}
        className={`mt-2.5 border-t border-white/10 pt-2.5 text-xs leading-relaxed whitespace-pre-line text-white/80 md:text-sm ${open || detailsOpen ? "" : "line-clamp-3"}`}
      >
        {description ? <DescriptionParser text={description} onSeek={onSeek} /> : "등록된 상세 설명이 없습니다."}
      </p>
      {overflows ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setOpen((value) => !value);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className="mt-1.5 text-sm font-semibold text-white/90 transition hover:text-white"
        >
          {open ? "간략히" : "...더보기"}
        </button>
      ) : null}
    </>
  );

  if (watchLayout) {
    return (
      <div className="mobile-player-info relative w-full">
        <section
          className="mt-3 rounded-xl bg-white/[0.06] p-3.5 pb-3.5"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <h2 className="text-base font-bold leading-snug text-white md:text-lg">{title}</h2>
          <div className="mt-1 flex items-center gap-2">
            <time className="text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
              {formatDate(video.date)}
            </time>
            {youtubeLink}
          </div>
          {tagButtons.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">{tagButtons}</div>
          ) : null}
          {descriptionBlock}
        </section>
      </div>
    );
  }

  return (
    <div className="mobile-player-info relative w-full">
      <section
        className={`mt-3 rounded-xl p-3.5 pb-3.5 ${opaque ? "bg-[#0E1218]" : "bg-white/[0.06]"}`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 className="text-base font-bold leading-snug text-white md:text-lg">{title}</h2>
        <time className="mt-1 block text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
          {formatDate(video.date)}
        </time>
        {tagButtons.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">{tagButtons}</div>
        ) : null}
        {descriptionBlock}
        {actions ? <div className="mobile-player-actions mt-2.5">{actions}</div> : null}
      </section>
    </div>
  );
}

function VideoCard({
  video,
  section,
  favorite,
  watchLater,
  onPlay,
  onMore,
  onToggleFavorite,
  onToggleWatchLater,
  onRemoveRecent,
}: {
  video: Video;
  section: SectionTab;
  favorite: boolean;
  watchLater: boolean;
  onPlay: () => void;
  onMore: () => void;
  onToggleFavorite: () => void;
  onToggleWatchLater: () => void;
  onRemoveRecent?: () => void;
}) {
  const parsed = splitTitleHashtags(video.title);
  return (
    <article className="archive-list-card">
      <button type="button" onClick={onPlay} className="block w-full text-left">
        <span className={`relative block overflow-hidden rounded-lg bg-[#191c2b] ${section === "shorts" ? "aspect-[9/16]" : "aspect-video"}`}>
          <SafeThumbnail videoId={video.video_id} src={video.thumbnail_url} loading="lazy" className="h-full w-full object-cover" />
          {section === "shorts" || isShortVideo(video) ? (
            <span className="mobile-thumb-badge absolute top-2 left-2">
              <ThumbBadge kind={thumbKindFor(video, section)} />
            </span>
          ) : null}
          <NewThumbBadge video={video} compact className="absolute top-2 right-2" />
        </span>
        <span className="mt-2 line-clamp-2 text-[14px] font-bold leading-5 text-white">{parsed.title || video.title}</span>
      </button>
      <div className="mt-1 flex items-center text-[11px] text-[#94A3B8]">
        <VideoMetaLine video={video} section={section} className="min-w-0 flex-1 truncate text-[11px] text-[#94A3B8]" />
        <span className="ml-2 flex shrink-0 items-center">
          <button
            type="button"
            aria-label="좋아요"
            title="좋아요"
            onClick={onToggleFavorite}
            className={`fav-star-btn flex h-8 w-8 items-center justify-center ${favorite ? "is-active" : "text-slate-400"}`}
          >
            <LikeHeart filled={favorite} className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="나중에 볼 동영상"
            title="나중에 볼 동영상"
            onClick={onToggleWatchLater}
            className={`flex h-8 w-8 items-center justify-center ${watchLater ? "text-[#c4b5fd]" : "text-slate-400"}`}
          >
            <BookmarkMark filled={watchLater} className="h-4 w-4" />
          </button>
          <button type="button" aria-label="더보기" onClick={onMore} className="flex h-8 w-8 items-center justify-center">
            ⋮
          </button>
          {onRemoveRecent ? (
            <button
              type="button"
              aria-label="최근 기록에서 삭제"
              title="최근 기록에서 삭제"
              onClick={onRemoveRecent}
              className="flex h-8 w-8 items-center justify-center text-slate-400"
            >
              ✕
            </button>
          ) : null}
        </span>
      </div>
    </article>
  );
}

function signatureColor(name: string): string {
  return SIGNATURE_COLORS[name] ?? "#A1A1AA";
}

function memberNames(video: { member: string | null }): string[] {
  if (!video.member) return [];
  return video.member
    .split(/[,/&·、|]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function formatDate(date: string | null, noDate = "날짜 없음"): string {
  if (!date) return noDate;
  const [year, month, day] = date.split("-");
  return `${year}.${month}.${day}`;
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || Number.isNaN(seconds)) return null;
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(remain).padStart(2, "0")}`;
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

function MobilePlayerHeader({
  onHome,
  onClose,
  closeLabel = "플레이어 닫기",
  className = "",
}: {
  onHome: () => void;
  onClose: () => void;
  closeLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={`box-border flex max-w-full shrink-0 items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2.5 ${
        className || "w-full"
      }`}
    >
      <PlayerHomeLogo onClick={onHome} />
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[13px] text-white"
      >
        ✕
      </button>
    </div>
  );
}

function isShortVideo(video: Video): boolean {
  return video.shorts === true;
}

function noticeTitle(notice: NoticePost): string {
  const line = (notice.text || notice.title)
    .split(/\n+/)
    .map((item) => item.trim())
    .find((item) => item && !/^\[?📢\]?$/.test(item));
  return line ?? notice.title;
}

function splitTitleHashtags(raw: string): { title: string; tags: string[] } {
  return { title: raw.replace(/(^|\s)#[^\s#]+/g, " ").replace(/\s+/g, " ").trim(), tags: [] };
}

function classifyContent(video: ContentVideo): Exclude<ContentBucket, "all" | "past"> {
  const stored = video.bucket ? BUCKET_FROM_LABEL[video.bucket] : undefined;
  if (stored) return stored;
  if ((video.category ?? "").trim().toLowerCase() === "notice" || video.bucket === "Notice") return "official";
  const category = (video.category ?? "").toLowerCase();
  if (category.includes("mv") || category.includes("music video")) return "mv";
  if (category.includes("stage")) return "stage";
  if (category.includes("cover")) return "cover";
  if (category.includes("concert")) return "concert";
  if (category.includes("original")) return "original";
  if (category.includes("variety")) return "variety";
  return "official";
}

function categoryKind(video: Video, section: SectionTab): { label: string; color: string } {
  if (section === "youtube") return { label: "YT Live", color: "#dc2626" };
  if (section === "berriz") return { label: "Berriz", color: "#be123c" };
  if (section === "shorts" || isShortVideo(video)) {
    const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
    const label = MOBILE_SHORTS_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official / Challenge";
    return { label, color: SHORTS_BUCKET_COLORS[bucket] ?? "#7e22ce" };
  }
  if ("category" in video && typeof (video as ContentVideo).category === "string") {
    const bucket = classifyContent(video as ContentVideo);
    const label = MOBILE_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official";
    return { label, color: BUCKET_COLORS[bucket] };
  }
  return { label: "Official", color: BUCKET_COLORS.official };
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-4">
      <p className="mb-2 text-[12px] font-semibold tracking-wide text-slate-400">{title}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

function FilterChip({
  active,
  color,
  tone,
  disabled = false,
  onClick,
  children,
}: {
  active: boolean;
  color?: string;
  tone?: "ive" | "kiki";
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const toneClass = !active
    ? "border-white/10 bg-white/5 text-white/60 hover:text-white/90"
    : tone === "ive"
      ? "border-sky-400/85 bg-sky-400/10 text-sky-50 shadow-[0_0_18px_rgba(56,189,248,0.38)]"
      : tone === "kiki"
        ? "border-emerald-400/85 bg-emerald-400/10 text-emerald-50 shadow-[0_0_18px_rgba(52,211,153,0.38)]"
        : "border-white/75 bg-white/12 text-white shadow-[0_0_20px_rgba(255,255,255,0.32)]";
  return (
    <button
      type="button"
      aria-pressed={active}
      data-tone={tone}
      disabled={disabled}
      onClick={onClick}
      className={`mobile-glass-chip inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] whitespace-nowrap shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)] backdrop-saturate-150 transition-all duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${toneClass}`}
      style={
        active && color && !tone
          ? {
              borderColor: "rgba(255,255,255,0.75)",
              background: `color-mix(in srgb, ${color} 22%, transparent)`,
              color: "#FFFFFF",
              boxShadow: "inset 0 1px 0 0 rgba(255,255,255,0.16), 0 0 20px rgba(255,255,255,0.32)",
            }
          : undefined
      }
    >
      {color ? <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} /> : null}
      {children}
    </button>
  );
}

function TabButton({
  active,
  label,
  lines,
  icon,
  filled = false,
  onClick,
}: {
  active: boolean;
  label: string;
  lines?: [string, string];
  icon: "contents" | "shorts" | "live" | "berriz" | "music" | "awards" | "heart" | "bookmark";
  filled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={icon === "heart" ? "좋아요" : icon === "bookmark" ? "나중에 볼 동영상" : label}
      title={icon === "heart" ? "좋아요" : icon === "bookmark" ? "나중에 볼 동영상" : undefined}
      className={`relative flex h-full w-full min-w-0 shrink-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-semibold ${
        active ? "text-white" : "text-slate-400"
      }`}
    >
      {active ? <span className="absolute top-1 h-1 w-1 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)]" aria-hidden="true" /> : null}
      <TabIcon name={icon} filled={active || filled} />
      {lines ? (
        <span className="leading-tight text-center">
          {lines[0]}
          <br />
          {lines[1]}
        </span>
      ) : (
        label
      )}
    </button>
  );
}

function UtilityTabButton({
  active,
  label,
  icon,
  filled = false,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: "heart" | "bookmark" | "notice";
  filled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
        active ? (icon === "heart" ? "bg-[#f4a8b8]/15 text-[#f4a8b8]" : icon === "bookmark" ? "bg-[#c4b5fd]/15 text-[#c4b5fd]" : "bg-sky-300/15 text-sky-200") : "text-slate-400"
      }`}
    >
      {active ? <span className="absolute top-0.5 h-1 w-1 rounded-full bg-current" aria-hidden="true" /> : null}
      {icon === "notice" ? <MegaphoneMark className="h-4 w-4" /> : <TabIcon name={icon} filled={filled} />}
    </button>
  );
}

function TabIcon({
  name,
  filled = false,
}: {
  name: "contents" | "shorts" | "live" | "berriz" | "music" | "awards" | "heart" | "bookmark";
  filled?: boolean;
}) {
  const className = `h-[18px] w-[18px] ${filled ? "drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]" : ""}`;
  if (name === "heart") {
    return <HeartMark filled={filled} className={className} />;
  }
  if (name === "bookmark") {
    return <BookmarkMark filled={filled} className={className} />;
  }
  if (name === "shorts") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        {filled ? (
          <>
            <rect x="7" y="2.8" width="10" height="18.4" rx="2.4" fill="currentColor" />
            <path d="M10.3 8.4v7.2L16.1 12 10.3 8.4Z" fill="#11131F" />
          </>
        ) : (
          <>
            <rect x="7" y="2.8" width="10" height="18.4" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <path d="M10.3 8.4v7.2L16.1 12 10.3 8.4Z" fill="currentColor" />
          </>
        )}
      </svg>
    );
  }
  if (name === "live") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="12" cy="12" r={filled ? 2.6 : 2.2} fill={filled ? "currentColor" : "none"} />
        <path d="M7.1 7.1a6.9 6.9 0 0 0 0 9.8M16.9 7.1a6.9 6.9 0 0 1 0 9.8" strokeLinecap="round" />
        <path d="M4.4 4.4a10.6 10.6 0 0 0 0 15.2M19.6 4.4a10.6 10.6 0 0 1 0 15.2" strokeLinecap="round" opacity={filled ? 1 : 0.85} />
      </svg>
    );
  }
  if (name === "music") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M9 17.2a2.2 2.2 0 1 1-1.6-2.1V7.4l9-1.6v8.3a2.2 2.2 0 1 1-1.6-2.1V8.1L9 9.3v7.9Z" fill="currentColor" />
      </svg>
    );
  }
  if (name === "awards") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M8 5.5h8v2.2a4 4 0 0 1-3.1 3.9V14h2.2v1.6H8.9V14H11v-2.4A4 4 0 0 1 8 7.7V5.5Zm-2.4.8h1.6v1.4A2.6 2.6 0 0 1 5.6 6.3Zm12.8 0a2.6 2.6 0 0 1-1.6 1.4V6.3h1.6ZM9.2 18.2h5.6V20H9.2v-1.8Z" fill="currentColor" />
      </svg>
    );
  }
  if (name === "berriz") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        {filled ? (
          <rect x="3.4" y="6.2" width="13.4" height="11.2" rx="2.2" fill="currentColor" />
        ) : (
          <rect x="3.4" y="6.2" width="13.4" height="11.2" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        )}
        <path d="M8.1 9.3v5l4.4-2.5-4.4-2.5Z" fill={filled ? "#11131F" : "currentColor"} />
        <path
          d="M18.6 3.4 19.2 5l1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {filled ? (
        <>
          <rect x="3.2" y="5.6" width="17.6" height="12.8" rx="2.6" fill="currentColor" />
          <path d="M10.1 8.7v6.6L16 12l-5.9-3.3Z" fill="#11131F" />
        </>
      ) : (
        <>
          <rect x="3.2" y="5.6" width="17.6" height="12.8" rx="2.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <path d="M10.1 8.7v6.6L16 12l-5.9-3.3Z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

function SheetAction({
  label,
  onClick,
  href,
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  children?: React.ReactNode;
}) {
  const className = "flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left text-[14px] text-slate-100";
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {children}
      {label}
    </button>
  );
}

function YoutubeMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.54 3.5 12 3.5 12 3.5s-7.54 0-9.38.56A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14C4.46 20.5 12 20.5 12 20.5s7.54 0 9.38-.56a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8Z"
      />
      <path fill="#fff" d="M9.75 15.52V8.48L15.82 12 9.75 15.52Z" />
    </svg>
  );
}


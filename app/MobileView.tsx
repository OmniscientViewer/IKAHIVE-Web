"use client";

import { OnAir } from "./OnAir";

import { LocalizedTitle } from "./LocalizedTitle";
import { useText } from "./language";

import type { ChartContext } from "./chart-display";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useBodyScrollLock } from "./scroll-lock";
import type { ShortsOriginal, ShortsOriginals } from "./shorts-originals";
import { watchLandscape, watchElementSize } from "./platform";
import Link from "next/link";
import {
  BookmarkMark,
  DownloadMark,
  MegaphoneMark,
  NewThumbBadge,
  playerHashtags,
  type PlayerHashtag,
  SearchMark,
  ShortsOriginalLink,
  ShortsYoutubeLink,
  ThumbBadge,
  thumbKindFor,
  VideoMetaLine,
  YoutubeLogoMark,
  YoutubePlayMark,
  CategoryShelf,
  PlayerHomeLogo,
  GroupMemberPanel,
  PlayerDetails,
  TrashMark,
  recentDayKey,
  recentDayLabel,
  type CategoryShelfData,
  sectionListTitle,
  isContentsSection,
  formatCount,
} from "./gallery";
import { ERA_PLAYLISTS, IVE_MEMBERS, KIIIKIII_MEMBERS, type RecentAtMap, type ContentBucket, type FanKind, type ContentVideo, type EraPlaylist, type LivePlatform, type ShortsBucket, type YoutubeLiveBucket, type BerrizLiveBucket, type GroupFilter, type NoticePost, type SectionTab, type SortOrder, type Video } from "./archive-types";
import { eraPlaylistLabel } from "./search";
import { quickPlaylists, type QuickPlaylist } from "./personal-playlists";
import { playlistColor, playlistTags, type PlaylistTag } from "./playlists";
import { originalHashtags, simplifiedDescription } from "./description";
import { CONTENT_BUCKETS, FAN_KINDS, LIVE_PLATFORMS, MOBILE_BUCKETS, SHORTS_BUCKETS, SHORTS_BUCKET_FROM_LABEL, YOUTUBE_LIVE_BUCKETS, BERRIZ_LIVE_BUCKETS, BUCKET_FROM_LABEL } from "./archive-taxonomy";
import { memberNames, signatureColor, formatDate, formatDuration } from "./archive-format";
import { ArchiveSectionHead, AwardsArchiveView } from "./ArchiveHub";
import type { AwardsArchive, MvViews } from "./archive-hub";
import { ListPager } from "./list-pager";
import { SafeThumbnail } from "./SafeThumbnail";
import {
  MobileShortsCommentPanel,
  RegularCommentSection,
  ShortsCommentButton,
  useVideoComments,
} from "./comments";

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
  original: "#047857",
  variety: "#0f766e",
  review: "#64748b",
  notice: "#b45309",
};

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
  fanKind,
  enabledFanKinds,
  bucketExclude,
  playlistFilter,
  shortsBucket,
  youtubeBucket,
  berrizBucket,
  livePlatform,
  enabledYoutubeBuckets,
  enabledBerrizBuckets,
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
  viewingNotice,
  recentOnly,
  watchLater,
  watchLaterOnly,
  today,
  lastUpdated,
  themeGlow,
  playerHostRef,
  playerFrameRef,
  playerRef,
  canSeek,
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
  onAll,
  onBucket,
  onFanKind,
  onToggleCategoryExclude,
  onPlaylist,
  onShortsBucket,
  onYoutubeBucket,
  onBerrizBucket,
  onLivePlatform,
  onCategory,
  onShelfSelect,
  onChannel,
  onHashtag,
  onPlaylistKeyword,
  onClearChannel,
  onPlay,
  onClosePlayer,
  onPrevVideo,
  onNextVideo,
  canPlayPrev,
  canPlayNext,
  onToggleWatchLater,
  onWatchLater,
  onRecent,
  onClearRecent,
  onRemoveRecent,
  recentAt,
  onOpenNotice,
  onCloseNotice,
  onReset,
  onLogoHome,
  onOpenReleaseNotes,
  totalCount,
  playerChromeVisible,
  playerHoverShield,
  awardsArchive,
  mvViews,
  chartContext,
  hubVideos,
  shortsOriginals,
  onOpenOriginal,
  androidApp = false,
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
  fanKind: FanKind;
  enabledFanKinds: FanKind[];
  bucketExclude: boolean;
  playlistFilter: QuickPlaylist | null;
  shortsBucket: ShortsBucket;
  youtubeBucket: YoutubeLiveBucket;
  berrizBucket: BerrizLiveBucket;
  livePlatform: LivePlatform;
  enabledYoutubeBuckets: YoutubeLiveBucket[];
  enabledBerrizBuckets: BerrizLiveBucket[];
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
  viewingNotice: NoticePost | null;
  recentOnly: boolean;
  watchLater: string[];
  watchLaterOnly: boolean;
  today: string;
  lastUpdated: string | null;
  themeGlow: string;
  playerHostRef: RefObject<HTMLDivElement | null>;
  playerRef?: RefObject<{ seek: (time: number) => void; getCurrentTime: () => number; getDuration: () => number } | null>;
  canSeek?: boolean;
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
  onAll?: () => void;
  onBucket: (bucket: ContentBucket) => void;
  onFanKind: (kind: FanKind) => void;
  onToggleCategoryExclude: () => void;
  onPlaylist: (playlist: QuickPlaylist | null) => void;
  onShortsBucket: (bucket: ShortsBucket) => void;
  onYoutubeBucket: (bucket: YoutubeLiveBucket) => void;
  onBerrizBucket: (bucket: BerrizLiveBucket) => void;
  onLivePlatform: (platform: LivePlatform) => void;
  onCategory: (name: string) => void;
  onShelfSelect: (name: string) => void;
  onChannel: (channel: string) => void;
  onHashtag: (tag: PlayerHashtag) => void;
  onPlaylistKeyword?: (tag: PlaylistTag) => void;
  onClearChannel: () => void;
  onPlay: (video: Video) => void;
  onClosePlayer: () => void;
  onPrevVideo: () => void;
  onNextVideo: () => void;
  canPlayPrev: boolean;
  canPlayNext: boolean;
  onToggleWatchLater: (videoId: string) => void;
  onWatchLater: () => void;
  onRecent: () => void;
  onClearRecent: () => void;
  onRemoveRecent: (videoId: string) => void;
  recentAt: RecentAtMap;
  onOpenNotice: (notice: NoticePost) => void;
  onCloseNotice: () => void;
  onReset: () => void;
  onLogoHome: () => void;
  onOpenReleaseNotes: () => void;
  totalCount: number;
  playerChromeVisible: boolean;
  playerHoverShield: boolean;
  awardsArchive: AwardsArchive;
  mvViews: MvViews;
  chartContext: ChartContext;
  hubVideos: Video[];
  shortsOriginals?: ShortsOriginals;
  onOpenOriginal?: (videoId: string) => void;
  androidApp?: boolean;
}) {
  const ui = useText();
  const [headerHidden, setHeaderHidden] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(query));
  const [yearOpen, setYearOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [homeRefreshKey, setHomeRefreshKey] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<SheetTarget>(null);
  const lastScrollY = useRef(0);
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(88);
  const [shortsDetailsOpen, setShortsDetailsOpen] = useState(false);
  const [shortsCommentsOpen, setShortsCommentsOpen] = useState(false);
  const videoComments = useVideoComments(playing?.video_id ?? null);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const watchLaterSet = useMemo(() => new Set(watchLater), [watchLater]);
  const showingNotices = isContentsSection(section) && contentBucket === "notice" && !bucketExclude && !watchLaterOnly && !recentOnly;
  const shortsOpen = Boolean(playing && isShortVideo(playing));
  const [miniId,setMiniId]=useState<string|null>(null);
  const [corner,setCorner]=useState(0);
  const mini=Boolean(androidApp && playing && !shortsOpen && miniId===playing.video_id);
  const stickyPlayer = Boolean(playing && !mini);
  useEffect(()=>{setMiniId(null)},[playing?.video_id]);
  const cinema = Boolean(stickyPlayer && !shortsOpen && (cinemaMode || landscape));
  // ±10s seek stays inside the video: the target is clamped to [0, duration].
  const seekBy = (delta: number) => {
    const player = playerRef?.current;
    if (!player) return;
    const current = player.getCurrentTime() || 0;
    const duration = player.getDuration() || 0;
    const upper = duration > 0 ? Math.max(0, duration - 0.5) : Number.POSITIVE_INFINITY;
    player.seek(Math.min(upper, Math.max(0, current + delta)));
  };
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
    section === "awards"
      ? group === "KiiiKiii"
        ? (["지유", "이솔", "수이", "하음", "키야"] as const)
        : (["안유진", "가을", "레이", "장원영", "리즈", "이서"] as const)
      : group === "IVE"
        ? IVE_MEMBERS
        : group === "KiiiKiii"
          ? KIIIKIII_MEMBERS
          : [];
  const bucketLabel = MOBILE_BUCKETS.find((bucket) => bucket.id === contentBucket)?.label ?? null;
  const activeFilters = [
    isContentsSection(section) && contentBucket !== "all" && bucketLabel
      ? { key: "bucket", label: bucketExclude ? `-${bucketLabel}` : bucketLabel, except: bucketExclude, clear: () => onBucket("all"), toggle: onToggleCategoryExclude }
      : null,
    (isContentsSection(section) || section === "shorts") && playlistFilter
      ? { key: "playlist", label: `[${eraPlaylistLabel(playlistFilter)}]`, clear: () => onPlaylist(null) }
      : null,
    section === "shorts" && shortsBucket !== "all"
      ? {
          key: "shorts-bucket",
          label: `${bucketExclude ? "-" : ""}${SHORTS_BUCKETS.find((bucket) => bucket.id === shortsBucket)?.label ?? shortsBucket}`,
          except: bucketExclude,
          clear: () => onShortsBucket("all"),
          toggle: onToggleCategoryExclude,
        }
      : null,
    section === "youtube" && livePlatform === "youtube" && youtubeBucket !== "all"
      ? {
          key: "youtube-bucket",
          label: `${bucketExclude ? "-" : ""}${YOUTUBE_LIVE_BUCKETS.find((bucket) => bucket.id === youtubeBucket)?.label ?? youtubeBucket}`,
          except: bucketExclude,
          clear: () => onYoutubeBucket("all"),
          toggle: onToggleCategoryExclude,
        }
      : null,
    section === "berriz" && livePlatform === "berriz" && berrizBucket !== "all"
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
    channelFilter ? { key: "channel", label: ui("채널: {n}", channelFilter), clear: onClearChannel } : null,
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
      lastScrollY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!playing) {
      setCinemaMode(false);
    }
  }, [playing]);

  useEffect(() => {
    if (!androidApp) return;
    setHeaderHidden(false);
  }, [androidApp, members, group, contentBucket, query, year, sort, section]);

  useEffect(() => watchLandscape(setLandscape), []);

  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const sync = () => {
      const height = node.getBoundingClientRect().height;
      setHeaderHeight(height);
      document.documentElement.style.scrollPaddingTop = `${height}px`;
    };
    const stop = watchElementSize(node, sync);
    return () => {
      stop();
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

  useBodyScrollLock(Boolean((stickyPlayer) || filterOpen || sheet));

  function handleTab(next: SectionTab | "watchLater" | "recent") {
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
    if (!watchLaterOnly && !recentOnly && section === next) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    onSection(next);
  }

  function openVideo(video: Video) {
    setMiniId(null);
    onPlay(video);
  }

  return (
    <div
      className="mobile-shell relative min-h-[100dvh] bg-[#11131F] text-[#f8fafc]"
      data-android-app={androidApp ? "1" : undefined}
      style={{ ["--theme-glow" as string]: themeGlow }}
    >
      <div className="film-grain" aria-hidden="true" />
      <div className="ambient-glow" aria-hidden="true" />
      {playing ? (
        <div data-ikahive-mini={mini?["right","top-right","top-left","left"][corner]:undefined}
          className={
            cinema
              ? "fixed inset-0 z-50 flex h-[100dvh] w-full max-w-[100vw] flex-col overflow-x-hidden overscroll-contain bg-black"
                : shortsOpen ? `fixed inset-0 z-50 flex w-full max-w-[100vw] flex-col bg-black ${!androidApp && shortsDetailsOpen ? "overflow-x-hidden overflow-y-auto overscroll-contain" : "overflow-hidden"}`
                : "fixed inset-x-0 top-0 z-40 w-full max-w-[100vw] overflow-x-hidden overflow-y-auto overscroll-contain bg-[#11131F]"
          }
          style={cinema || shortsOpen ? undefined : { bottom: "calc(3.5rem + env(safe-area-inset-bottom))" }}
        >
            <MobilePlayerHeader
              className={
                cinema || shortsOpen
                  ? undefined
                  : "mobile-watch-copy mx-auto max-w-full"
              }
              onHome={() => {
                setSearchOpen(false);
                setFilterOpen(false);
                setSheet(null);
                onLogoHome();
              }}
              mini={mini}
              onMove={()=>setCorner(c=>(c+1)%4)}
              onToggle={!androidApp || shortsOpen || cinema ? undefined : ()=>setMiniId(mini?null:playing.video_id)}
              onClose={onClosePlayer}
            />
          <div
            className={
              cinema
                ? "relative flex min-h-0 w-full flex-1 flex-col"
                  : shortsOpen ? `flex min-h-0 w-full items-center justify-center gap-2 px-2 ${!androidApp && shortsDetailsOpen ? "shrink-0 py-2" : "flex-1"}` : "mx-auto flex w-fit max-w-full items-end"
            }
          >
          <div className={cinema || shortsOpen ? "contents" : "flex shrink-0 flex-col"}>
          <div
            ref={liveReplay ? playerFrameRef : undefined}
            className={
              liveReplay
                ? `live-replay-stage${cinema ? " flex min-h-0 w-full flex-1 flex-col" : ""}`
                : cinema || shortsOpen
                  ? "contents"
                  : undefined
            }
          >
          <div className={cinema || shortsOpen ? "contents" : "flex items-end"}>
          <div
            ref={liveReplay ? undefined : playerFrameRef}
            className={
              cinema
                ? "relative min-h-0 w-full flex-1 bg-black"
                  : shortsOpen ? `relative flex shrink items-center justify-center overflow-hidden rounded-2xl bg-black max-h-full aspect-[9/16] ${androidApp && shortsDetailsOpen ? "w-[min(190px,calc((100vw-3.75rem)*0.535))]" : "w-[min(265px,calc(100vw-4rem))] md:w-[315px]"}` : "mobile-watch-frame relative aspect-video shrink-0 overflow-hidden rounded-2xl bg-black"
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
            {!shortsOpen && androidApp ? (
              <button
                type="button"
                aria-label={ui("전체화면")}
                title={ui("전체화면")}
                onClick={() => setCinemaMode((value) => !value)}
                className={`absolute right-2 bottom-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white transition-opacity duration-200 ${
                  regularChromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
          </div>
          {shortsOpen ? (<>
            <div
              className="shorts-action-rail z-10 flex shrink-0 flex-col items-center gap-2.5"
            >
              <button
                type="button"
                aria-label={ui("상세 설명")}
                aria-pressed={shortsDetailsOpen}
                title={ui("상세 설명")}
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
                aria-label={ui("나중에 볼 동영상")}
                aria-pressed={watchLaterSet.has(playing.video_id)}
                title={ui("나중에 볼 동영상")}
                onClick={() => onToggleWatchLater(playing.video_id)}
                className={`watch-later-btn player-fav-btn ${
                  watchLaterSet.has(playing.video_id) ? "is-watch-later-active" : ""
                }`}
              >
                <BookmarkMark filled={watchLaterSet.has(playing.video_id)} className="h-[17px] w-[17px]" />
                <span className="fav-star-tip">{ui("나중에 볼 동영상")}</span>
              </button>
            </div>
          {androidApp && shortsDetailsOpen ? (
            <div className="shorts-side-details h-[380px] w-[min(165px,calc((100vw-3.75rem)*0.465))] shrink overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#0E1218] p-2.5 text-xs md:h-[560px] md:w-[360px] md:rounded-none md:border-0 md:bg-transparent md:p-0 md:text-sm">
              <MobilePlayerInfo
                section={section}
                video={playing}
                detailsOpen
                opaque
                showShortsYoutubeLink={!androidApp}
                original={shortsOriginals?.[playing.video_id] ?? null}
                onOpenOriginal={onOpenOriginal}
                onGroup={onGroup}
                onMember={onMember}
                onChannel={onChannel}
                onHashtag={onHashtag}
                onPlaylistKeyword={onPlaylistKeyword}
                onSeek={onSeekTimestamp}
              />
            </div>
          ) : null}

</>) : null}
          {!cinema && !shortsOpen ? (
            <div className="cinema-action-rail ml-2 flex shrink-0 flex-col items-center justify-end gap-1">
              {androidApp ? null : (
                <>
              <button
                type="button"
                aria-label={ui("나중에 볼 동영상")}
                title={ui("나중에 볼 동영상")}
                onClick={() => onToggleWatchLater(playing.video_id)}
                className={`watch-later-btn player-fav-btn ${
                  watchLaterSet.has(playing.video_id) ? "is-watch-later-active" : ""
                }`}
              >
                <BookmarkMark filled={watchLaterSet.has(playing.video_id)} className="h-4 w-4" />
                <span className="fav-star-tip">{ui("나중에 볼 동영상")}</span>
              </button>
              <button
                type="button"
                aria-label={ui("이전 영상")}
                title={ui("이전 영상")}
                onClick={onPrevVideo}
                disabled={!canPlayPrev}
                className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
              >
                {androidApp ? "‹" : "↑"}
                <span className="fav-star-tip">{ui("이전 영상")}</span>
              </button>
              <button
                type="button"
                aria-label={ui("다음 영상")}
                title={ui("다음 영상")}
                onClick={onNextVideo}
                disabled={!canPlayNext}
                className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
              >
                {androidApp ? "›" : "↓"}
                <span className="fav-star-tip">{ui("다음 영상")}</span>
              </button>
                </>
              )}
            </div>
          ) : null}
          </div>
          {null}
          </div>
          {!cinema && !shortsOpen && canSeek ? (
            <div className="mobile-seek-row mobile-watch-frame" role="group" aria-label={ui("10초 탐색")}>
              <button type="button" className="mobile-seek-btn" aria-label={ui("10초 뒤로")} title={ui("10초 뒤로")} onClick={() => seekBy(-10)}>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M11 5.5a6.5 6.5 0 1 1-6.4 7.7" strokeLinecap="round" />
                  <path d="M11 2.8 8.2 5.6 11 8.4" strokeLinecap="round" strokeLinejoin="round" />
                  <text x="11.6" y="16.4" fontSize="7.2" fill="currentColor" stroke="none" textAnchor="middle">10</text>
                </svg>
              </button>
              <button type="button" className="mobile-seek-btn" aria-label={ui("10초 앞으로")} title={ui("10초 앞으로")} onClick={() => seekBy(10)}>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M13 5.5a6.5 6.5 0 1 0 6.4 7.7" strokeLinecap="round" />
                  <path d="M13 2.8 15.8 5.6 13 8.4" strokeLinecap="round" strokeLinejoin="round" />
                  <text x="12.4" y="16.4" fontSize="7.2" fill="currentColor" stroke="none" textAnchor="middle">10</text>
                </svg>
              </button>
            </div>
          ) : null}
          {!cinema && !shortsOpen ? (
            <div className="mobile-watch-frame pt-2 pb-3">
              <div className="opacity-100">
              <MobilePlayerInfo
                section={section}
                video={playing}
                detailsOpen={false}
                watchLayout
                onGroup={onGroup}
                onMember={onMember}
                onChannel={onChannel}
                onHashtag={onHashtag}
                onPlaylistKeyword={onPlaylistKeyword}
                onSeek={onSeekTimestamp}
              />
              </div>
              <div className="opacity-100">
              <RegularCommentSection
                comments={videoComments.comments}
                sessionId={videoComments.sessionId}
                onAdd={videoComments.addComment}
                onRemove={videoComments.removeComment}
              />
              </div>
            </div>
          ) : null}
          </div>
          </div>
          {shortsOpen && shortsDetailsOpen && !androidApp ? (
            <div className="shorts-below-details mx-auto w-full max-w-[560px] shrink-0 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
              <MobilePlayerInfo
                section={section}
                video={playing}
                detailsOpen
                opaque
                showShortsYoutubeLink
                original={shortsOriginals?.[playing.video_id] ?? null}
                onOpenOriginal={onOpenOriginal}
                onGroup={onGroup}
                onMember={onMember}
                onChannel={onChannel}
                onHashtag={onHashtag}
                onSeek={onSeekTimestamp}
              />
            </div>
          ) : null}
          {shortsOpen && shortsCommentsOpen ? (
            <MobileShortsCommentPanel comments={videoComments.comments} sessionId={videoComments.sessionId} onAdd={videoComments.addComment} onRemove={videoComments.removeComment} onClose={() => setShortsCommentsOpen(false)} />
          ) : null}

        </div>
      ) : null}

      <div style={{ height: stickyPlayer ? 0 : headerHeight }} aria-hidden="true" />

      <header
        ref={headerRef}
        className={`fixed right-0 left-0 z-30 border-b border-white/5 bg-[#11131F] pt-[env(safe-area-inset-top)] ${
          stickyPlayer ? "hidden" : "top-0"
        } ${headerHidden && (!stickyPlayer) ? "-translate-y-full" : "translate-y-0"}`}
      >
        <div className="mobile-chrome flex flex-col gap-2 px-3 pt-1.5 pb-2">
        <div className="ikh-top-row flex min-h-11 items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setFilterOpen(false);
              setSheet(null);
              setHomeRefreshKey((key) => key + 1);
              onLogoHome();
            }}
            className="site-logo-stage mobile-logo-stage flex min-w-0 cursor-pointer select-none flex-col items-start overflow-visible shadow-none outline-none ring-0 focus:outline-none focus:ring-0 active:shadow-none [-webkit-tap-highlight-color:transparent] active:scale-95"
            aria-label="IKAHIVE - IVE · KiiiKiii Archiving"
          >
            <svg className="site-logo-orbit" viewBox="0 0 520 200" aria-hidden="true">
              <defs>
                <linearGradient id="mobile-logo-orbit-silver" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.08" />
                  <stop offset="28%" stopColor="#f8fafc" stopOpacity="0.72" />
                  <stop offset="72%" stopColor="#e2e8f0" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              <path d="M46 118 C22 86, 28 38, 78 22" fill="none" stroke="url(#mobile-logo-orbit-silver)" strokeWidth="1.15" strokeLinecap="round" />
              <path d="M92 176 C188 194, 332 192, 428 168" fill="none" stroke="url(#mobile-logo-orbit-silver)" strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
            </svg>
            <svg className="site-logo-starlight" viewBox="0 0 520 200" aria-hidden="true">
              <g className="site-logo-star site-logo-star-a" transform="translate(28 18)">
                <path d="M6 0 L7.15 4.85 L12 6 L7.15 7.15 L6 12 L4.85 7.15 L0 6 L4.85 4.85 Z" />
              </g>
              <g className="site-logo-star site-logo-star-b" transform="translate(478 16) scale(0.78)">
                <path d="M6 0 L7.15 4.85 L12 6 L7.15 7.15 L6 12 L4.85 7.15 L0 6 L4.85 4.85 Z" />
              </g>
              <g className="site-logo-star site-logo-star-c" transform="translate(496 78) scale(0.62)">
                <path d="M6 0 L7.15 4.85 L12 6 L7.15 7.15 L6 12 L4.85 7.15 L0 6 L4.85 4.85 Z" />
              </g>
            </svg>
            <span className="site-logo-copy relative z-[1] flex flex-col items-center">
              <span className="site-logo-wordmark mobile-logo-wordmark" style={{ fontFamily: '"Plus Jakarta Sans", sans-serif', fontWeight: 700, letterSpacing: "0.10em" }}>
                IKAHIVE
              </span>
              <span className="site-logo-sub mt-0.5 whitespace-nowrap" style={{ fontFamily: '"Plus Jakarta Sans", sans-serif', fontWeight: 500, letterSpacing: "0.08em" }}>
                IVE · KiiiKiii Archiving
              </span>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <div className="mobile-utility-row flex items-center gap-0.5" role="group" aria-label={ui("공통 기능")}>
              <UtilityTabButton active={watchLaterOnly} label={ui("나중에 볼 동영상")} icon="bookmark" filled={watchLaterOnly} onClick={() => handleTab("watchLater")} />
              <UtilityTabButton active={recentOnly} label={ui("최근 시청 기록")} icon="clock" onClick={() => handleTab("recent")} />
              <UtilityTabButton active={false} label={ui("업데이트 내역")} icon="notice" onClick={onOpenReleaseNotes} />
              <Link
                href="/download"
                aria-label={ui("앱 다운로드")}
                title={ui("앱 다운로드")}
                className="mobile-bottom-utility mobile-download-utility relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#D5B58B]"
              >
                <DownloadMark className="h-[18px] w-[18px]" strokeWidth={1.7} />
              </Link>
            </div>
            <button
              type="button"
              aria-label={searchOpen ? ui("검색 닫기") : ui("검색")}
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
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]"
            >
              <SearchMark className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={ui("필터")}
              onClick={() => setFilterOpen(true)}
              className="relative flex h-10 shrink-0 items-center rounded-full border border-white/10 bg-white/5 px-2.5 text-[12px] font-semibold text-slate-100"
            >
              {ui("필터")}
              {filterCount > 0 ? (
                <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-300 px-1 text-[10px] font-bold text-[#11131F]">
                  {filterCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>
        {searchOpen ? (
          <div className="flex h-10 items-center rounded-full border border-white/10 bg-white/5 px-2.5">
            <label className="sr-only" htmlFor="mobile-archive-search">
              {ui("제목, 멤버, 시리즈 검색")}
            </label>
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
              <button type="button" aria-label={ui("검색어 지우기")} onClick={() => onQuery("")} className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-[11px] text-slate-300">
                ✕
              </button>
            ) : null}
          </div>
        ) : null}

        <GroupMemberPanel
          layout="split"
          group={group}
          selected={members}
          playing={playing}
          onGroup={onGroup}
          onMember={onMember}
          onAll={onAll}
        />

        {section === "awards" ? null : (
          <div className="console-bar mobile-console">
            <div className={`console-category-row${section === "youtube" || section === "berriz" || isContentsSection(section) ? "" : " is-search-only"}`}>
              {section === "youtube" || section === "berriz" || isContentsSection(section) ? (
              <div className="console-category-pills">
                {section === "youtube" || section === "berriz" ? (
                  <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label={ui("라이브 플랫폼")}>
                    {LIVE_PLATFORMS.map((platform) => (
                      <button
                        key={platform.id}
                        type="button"
                        aria-pressed={livePlatform === platform.id}
                        onClick={() => onLivePlatform(platform.id)}
                        className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${livePlatform === platform.id ? "is-active theme-glow-active" : ""}`}
                      >
                        {ui(platform.label)}
                      </button>
                    ))}
                    {livePlatform !== "all" ? <span className="content-bucket-divider" aria-hidden="true" /> : null}
                    {livePlatform === "youtube"
                      ? YOUTUBE_LIVE_BUCKETS.filter((bucket) => bucket.id !== "all" && enabledYoutubeBuckets.includes(bucket.id)).map((bucket) => (
                          <button
                            key={`yt-${bucket.id}`}
                            type="button"
                            aria-pressed={youtubeBucket === bucket.id}
                            onClick={() => onYoutubeBucket(bucket.id)}
                            className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${youtubeBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                          >
                            {ui(bucket.label)}
                          </button>
                        ))
                      : null}
                    {livePlatform === "berriz"
                      ? BERRIZ_LIVE_BUCKETS.filter((bucket) => bucket.id !== "all" && enabledBerrizBuckets.includes(bucket.id)).map((bucket) => (
                          <button
                            key={`bz-${bucket.id}`}
                            type="button"
                            aria-pressed={berrizBucket === bucket.id}
                            onClick={() => onBerrizBucket(bucket.id)}
                            className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${berrizBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                          >
                            {ui(bucket.label)}
                          </button>
                        ))
                      : null}
                  </div>
                ) : section === "fan" ? (
                  <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label={ui("팬 콘텐츠 분류")}>
                    {FAN_KINDS.filter((kind) => kind.id === "all" || enabledFanKinds.includes(kind.id)).map((kind) => (
                      <button
                        key={kind.id}
                        type="button"
                        aria-pressed={fanKind === kind.id}
                        onClick={() => onFanKind(kind.id)}
                        className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${fanKind === kind.id ? "is-active theme-glow-active" : ""}`}
                      >
                        {ui(kind.label)}
                      </button>
                    ))}
                  </div>
                ) : isContentsSection(section) ? (
                  <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label={ui("컨텐츠 분류")}>
                    {CONTENT_BUCKETS.filter((bucket) => bucket.id === "all" || enabledContentBuckets.includes(bucket.id)).map((bucket) => (
                      <button
                        key={bucket.id}
                        type="button"
                        aria-pressed={contentBucket === bucket.id}
                        onClick={() => onBucket(bucket.id)}
                        className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${contentBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                      >
                        {ui(bucket.label)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              ) : null}
            </div>
            <div className="archive-toolbar relative flex w-full items-center justify-between gap-2">
              <div className="relative shrink-0">
                <button type="button" aria-expanded={yearOpen} onClick={() => setYearOpen((open) => !open)} className={`toolbar-text h-10 whitespace-nowrap text-xs ${year !== "all" ? "is-active" : ""}`}>
                  {year === "all" ? ui("연도") : year} ▾
                </button>
                {yearOpen ? (
                  <div className="absolute top-[calc(100%+0.35rem)] left-0 z-50 max-h-56 min-w-[8.5rem] overflow-y-auto rounded-xl border border-white/10 bg-[#181B2C] py-1 shadow-2xl" role="menu" aria-label={ui("연도 선택")}>
                    <button type="button" className="flex min-h-10 w-full items-center px-3 text-left text-[14px] text-slate-100" onClick={() => { onYear("all"); setYearOpen(false); }}>{ui("전체 연도")}</button>
                    {yearOptions.map((item) => (
                      <button key={item} type="button" className="flex min-h-10 w-full items-center px-3 text-left text-[14px] text-slate-100" onClick={() => { onYear(item); setYearOpen(false); }}>{item}</button>
                    ))}
                  </div>
                ) : null}
              </div>
              {(isContentsSection(section) || section === "shorts") && group === "IVE" ? (
                <div className="relative shrink-0">
                  <button type="button" aria-expanded={playlistOpen} onClick={() => setPlaylistOpen((open) => !open)} className={`toolbar-text h-10 whitespace-nowrap text-xs ${playlistFilter ? "is-active" : ""}`}>
                    {playlistFilter ? `[${eraPlaylistLabel(playlistFilter)}]` : ui("재생목록")} ▾
                  </button>
                  {playlistOpen ? (
                    <div className="absolute top-[calc(100%+0.35rem)] left-0 z-50 max-h-56 min-w-[11.5rem] overflow-y-auto rounded-xl border border-white/10 bg-[#181B2C] py-1 shadow-2xl" role="menu" aria-label={ui("빠른 재생목록")}>
                      <button type="button" className="flex min-h-10 w-full items-center px-3 text-left text-[14px] text-slate-100" onClick={() => { onPlaylist(null); setPlaylistOpen(false); }}>All</button>
                      {quickPlaylists(members).map((item) => (
                        <button key={item} type="button" className="flex min-h-10 w-full items-center px-3 text-left text-[14px] text-slate-100" onClick={() => { onPlaylist(item); setPlaylistOpen(false); }}>[{eraPlaylistLabel(item)}]</button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="sort-toggle shrink-0" role="group" aria-label={ui("정렬")}>
                <button type="button" aria-pressed={sort === "newest"} onClick={() => onSort("newest")} className={`h-10 rounded-full border border-white/10 bg-white/5 px-3 text-xs ${sort === "newest" ? "is-active" : ""}`}>{ui("최신순")}</button>
                <button type="button" aria-pressed={sort === "oldest"} onClick={() => onSort("oldest")} className={`h-10 rounded-full border border-white/10 bg-white/5 px-3 text-xs ${sort === "oldest" ? "is-active" : ""}`}>{ui("날짜순")}</button>
              </div>
            </div>
          </div>
        )}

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
                {item.key.includes("bucket") || item.key === "sort" ? ui(item.label.replaceAll("Original contents", "Original Contents")) : item.label}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={ui("{n} 필터 해제", ui(item.label))}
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
        {isContentsSection(section) && categoryShelf ? (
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
        {!playing && !viewingNotice && <OnAir group={group} />}
        {section === "awards" ? (
            <AwardsArchiveView
              archive={awardsArchive}
              mvViews={mvViews}
              chartContext={chartContext}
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
        ) : (
          <>
        {androidApp ? (
        <div className="mobile-filter-status mb-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
          <span>{ui(sectionListTitle(section))} · {sort === "oldest" ? ui("날짜순") : ui("최신순")}</span>
          {members.length > 0
            ? members.map((name) => (
                <button key={name} type="button" className="rounded-full border border-white/15 px-2 py-1" onClick={() => onMember(name)}>
                  {ui("현재 지정:")} {ui(name)} ×
                </button>
              ))
            : group === "IVE" || group === "KiiiKiii"
              ? (
                <button type="button" className="rounded-full border border-white/15 px-2 py-1" onClick={() => onGroup(group)}>
                  {ui("현재 지정:")} {group} {ui("전체 ×")}
                </button>
              )
              : null}
          {activeFilters.map((item) => (
            <button key={item.key} type="button" className="rounded-full border border-white/15 px-2 py-1" onClick={item.clear}>
              {item.key === "year" ? ui("적용 연도: {n}", item.label) : item.key === "bucket" || item.key.includes("bucket") ? ui("적용 분류: {n}", item.label) : item.label} ×
            </button>
          ))}
        </div>
        ) : null}
        <div className="archive-video-panel">
          <ArchiveSectionHead
            tone="video"
            title={ui(sectionListTitle(section))}
            meta={ui("총 {n}개", formatCount(totalCount))}
          />
        </div>
        {recentOnly ? (
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[12px] text-slate-400">{ui("최근 시청 기록")}</p>
            <button
              type="button"
              aria-label={ui("전체 기록 비우기")}
              title={ui("전체 기록 비우기")}
              onClick={onClearRecent}
              disabled={listVideos.length === 0}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-200 disabled:opacity-35"
            >
              <TrashMark />
            </button>
          </div>
        ) : null}
        {listVideos.length === 0 ? (
          <p className="py-16 text-center text-[13px] text-slate-400">
            {watchLaterOnly
                ? ui("나중에 볼 동영상이 없습니다.")
                : recentOnly
                  ? ui("최근 시청한 영상이 없습니다.")
                  : ui("조건에 맞는 영상이 없습니다.")}
          </p>
        ) : recentOnly ? (
          <div className="recent-history">
            {listVideos.reduce<Array<{ key: string; label: string; videos: Video[] }>>((groups, video, index) => {
              const key = recentDayKey(recentAt[video.video_id]);
              const previous = index > 0 ? recentDayKey(recentAt[listVideos[index - 1].video_id]) : "";
              if (key !== previous) groups.push({ key: `${key}-${video.video_id}`, label: recentDayLabel(key, today), videos: [video] });
              else groups[groups.length - 1]?.videos.push(video);
              return groups;
            }, []).map((group) => (
              <section key={group.key} className="recent-history-group">
                <h3 className="recent-history-day">{ui(group.label)}</h3>
                <ul className={section === "shorts" ? "mobile-video-grid is-shorts grid grid-cols-2 gap-3" : "mobile-video-grid grid grid-cols-1 gap-3"}>
                  {group.videos.map((video) => (
                    <li key={video.video_id}>
                      <VideoCard
                        video={video}
                        section={section}
                        watchLater={watchLaterSet.has(video.video_id)}
                        onPlay={() => openVideo(video)}
                        onMore={() => setSheet({ kind: "video", video })}
                        onToggleWatchLater={() => onToggleWatchLater(video.video_id)}
                        onRemoveRecent={() => onRemoveRecent(video.video_id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <ul className={section === "shorts" ? "mobile-video-grid is-shorts grid grid-cols-2 gap-3" : "mobile-video-grid grid grid-cols-1 gap-3"}>
            {listVideos.map((video) => (
              <li key={video.video_id}>
                <VideoCard
                  video={video}
                  section={section}
                  watchLater={watchLaterSet.has(video.video_id)}
                  onPlay={() => openVideo(video)}
                  onMore={() => setSheet({ kind: "video", video })}
                  onToggleWatchLater={() => onToggleWatchLater(video.video_id)}
                  onRemoveRecent={recentOnly ? () => onRemoveRecent(video.video_id) : undefined}
                />
              </li>
            ))}
          </ul>
        )}
          </>
        )}
        {section === "awards" ? null : (
          <ListPager page={listPage} pageCount={listPageCount} onPage={onListPage} />
        )}
        <div className="pt-6 text-center">
          {lastUpdated ? (
            <p className="mb-1 text-[11px] text-slate-500">Last Updated {formatDate(lastUpdated)}</p>
          ) : null}
          <p className="text-[12px] text-slate-500">
            {ui("본 사이트는 비영리를 목적으로 운영하는 팬 페이지입니다. · © STARSHIP Entertainment. All rights reserved.")}
          </p>
        </div>
      </main>

      {showBackToTop ? (
        <button
          type="button"
          className="back-to-top mobile-back-to-top"
          aria-label={ui("맨 위로")}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <span aria-hidden="true">↑</span>
          <span className="back-to-top-tip">{ui("맨 위로")}</span>
        </button>
      ) : null}

      <nav
        className={`fixed right-0 bottom-0 left-0 z-40 h-14 shrink-0 border-t border-white/10 bg-[#11131F] pb-[env(safe-area-inset-bottom)] ${
          cinema ? "hidden" : ""
        }`}
        aria-label={ui("모바일 하단 메뉴")}
      >
        <div className="mobile-bottom-bar flex h-14 shrink-0 items-stretch">
          <div className="grid min-w-0 flex-1 grid-cols-5" role="tablist" aria-label={ui("상위 메뉴")}>
            <TabButton active={!watchLaterOnly && !recentOnly && section === "contents"} label="Contents" icon="contents" tabId="contents" onClick={() => handleTab("contents")} />
            <TabButton active={!watchLaterOnly && !recentOnly && section === "shorts"} label="Shorts" icon="shorts" tabId="shorts" onClick={() => handleTab("shorts")} />
            <TabButton
              active={!watchLaterOnly && !recentOnly && (section === "youtube" || section === "berriz")}
              label="Live"
              icon="live"
              tabId="live"
              onClick={() => {
                if (section !== "youtube" && section !== "berriz") handleTab("youtube");
              }}
            />
            <TabButton active={!watchLaterOnly && !recentOnly && section === "fan"} label="Fan Contents" lines={["Fan", "Contents"]} icon="fan" tabId="fan" onClick={() => handleTab("fan")} />
            <TabButton active={!watchLaterOnly && !recentOnly && section === "awards"} label="Chart & Awards" lines={["Chart &", "Awards"]} icon="awards" tabId="awards" onClick={() => handleTab("awards")} />
          </div>
        </div>
      </nav>

      {filterOpen ? (
        <ActionDialog label={ui("필터")} close={()=>setFilterOpen(false)}>
          <button type="button" aria-label={ui("필터 닫기")} className="absolute inset-0 bg-black/45" onClick={() => setFilterOpen(false)} />
          <div className="ikh-sheet absolute right-0 bottom-0 left-0 max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-white/10 bg-[#191c2b] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[15px] font-semibold">{ui("필터")}</p>
              <button type="button" onClick={() => setFilterOpen(false)} className="text-[13px] text-slate-300">
                {ui("닫기")}
              </button>
            </div>

            {section === "fan" ? (
              <FilterSection title={ui("팬 콘텐츠 분류")}>
                {FAN_KINDS.filter((kind) => kind.id === "all" || enabledFanKinds.includes(kind.id)).map((kind) => (
                  <FilterChip
                    key={kind.id}
                    active={fanKind === kind.id}
                    onClick={() => onFanKind(kind.id)}
                  >
                    {ui(kind.label)}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : isContentsSection(section) ? (
              <FilterSection title={ui("카테고리")}>
                <FilterChip active={contentBucket === "all"} onClick={() => onBucket("all")}>
                  All
                </FilterChip>
                {MOBILE_BUCKETS.filter((bucket) => enabledContentBuckets.includes(bucket.id)).map((bucket) => (
                  <FilterChip
                    key={bucket.id}
                    active={contentBucket === bucket.id}
                    color={BUCKET_COLORS[bucket.id]}
                    onClick={() => onBucket(bucket.id)}
                  >
                    {ui(bucket.label)}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {(isContentsSection(section) || section === "shorts") ? (
              <FilterSection title={ui("빠른 재생목록")}>
                <FilterChip active={playlistFilter === null} onClick={() => onPlaylist(null)}>
                  All
                </FilterChip>
                {quickPlaylists(members).map((item) => (
                  <FilterChip key={item} active={playlistFilter === item} onClick={() => onPlaylist(item)}>
                    [{eraPlaylistLabel(item)}]
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            {isContentsSection(section) && contentCategories.length > 0 ? (
              <FilterSection title={ui("자체 컨텐츠 시리즈")}>
                {contentCategories.map((name) => (
                  <FilterChip key={name} active={contentCategoryFilter === name} onClick={() => onCategory(name)}>
                    {name}
                  </FilterChip>
                ))}
              </FilterSection>
            ) : null}

            <FilterSection title={ui("연도")}>
              <FilterChip active={year === "all"} onClick={() => onYear("all")}>
                {ui("전체 연도")}
              </FilterChip>
              {yearOptions.map((item) => (
                <FilterChip key={item} active={year === item} onClick={() => onYear(item)}>
                  {item}
                </FilterChip>
              ))}
            </FilterSection>

            <FilterSection title={ui("정렬")}>
              <FilterChip active={sort === "newest"} onClick={() => onSort("newest")}>
                {ui("최신순")}
              </FilterChip>
              <FilterChip active={sort === "oldest"} onClick={() => onSort("oldest")}>
                {ui("날짜순")}
              </FilterChip>
            </FilterSection>

            <div className="ikh-filter-footer">
            <button
              type="button"
              onClick={() => {
                onReset();
                setFilterOpen(false);
              }}
              className="mt-2 flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 text-[13px] font-semibold text-slate-100"
            >
              {ui("전체 초기화")}
            </button>
            <button type="button" onClick={()=>setFilterOpen(false)}>{ui("결과 보기")}</button>
            </div>
          </div>
        </ActionDialog>
      ) : null}

      {sheet ? (
        <ActionDialog label={ui("추가 메뉴")} close={()=>setSheet(null)}>
          <button type="button" aria-label={ui("닫기")} className="absolute inset-0 bg-black/45" onClick={() => setSheet(null)} />
          <div className="ikh-sheet absolute right-0 bottom-0 left-0 rounded-t-2xl border border-white/10 bg-[#191c2b] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between"><strong>{sheet.kind==="video"?ui("영상 메뉴"):ui("공지 메뉴")}</strong>
            <button type="button" className="ikh-player-btn" onClick={()=>setSheet(null)}>{ui("✕ 닫기")}</button></div>
            {sheet.kind === "video" ? (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold"><LocalizedTitle source={splitTitleHashtags(sheet.video.title).title || sheet.video.title} section={section} /></p>
                <SheetAction
                  label={watchLaterSet.has(sheet.video.video_id) ? ui("나중에 보기에서 삭제") : ui("나중에 보기")}
                  onClick={() => onToggleWatchLater(sheet.video.video_id)}
                >
                  <BookmarkMark filled={watchLaterSet.has(sheet.video.video_id)} className="h-4 w-4" />
                </SheetAction>
              </>
            ) : (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold">{noticeTitle(sheet.notice)}</p>
                <SheetAction label={ui("공지 열기")} onClick={() => { onOpenNotice(sheet.notice); setSheet(null); }} />
                {sheet.notice.url ? (
                  <SheetAction label={ui("YouTube에서 열기")} href={sheet.notice.url}>
                    <YoutubeLogoMark />
                  </SheetAction>
                ) : null}
              </>
            )}
          </div>
        </ActionDialog>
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
  section,
  video,
  detailsOpen,
  watchLayout = false,
  opaque = false,
  showShortsYoutubeLink = false,
  original,
  onOpenOriginal,
  onGroup,
  onMember,
  onChannel,
  onHashtag,
  onPlaylistKeyword,
  onSeek,
  actions,
}: {
  section: SectionTab;
  video: Video;
  detailsOpen: boolean;
  watchLayout?: boolean;
  opaque?: boolean;
  showShortsYoutubeLink?: boolean;
  original?: ShortsOriginal | null;
  onOpenOriginal?: (videoId: string) => void;
  onGroup: (group: "IVE" | "KiiiKiii") => void;
  onMember: (name: string) => void;
  onChannel: (channel: string) => void;
  onHashtag: (tag: PlayerHashtag) => void;
  onPlaylistKeyword?: (tag: PlaylistTag) => void;
  onSeek?: (time: number) => void;
  actions?: ReactNode;
}) {
  const ui = useText();
  const title = splitTitleHashtags(video.title).title || video.title;
  const description = simplifiedDescription(video.description);
  const hashtags = originalHashtags(video);
  const duration = formatDuration(video.duration);
  const summary = (video.summary ?? "").trim();
  const tags = playerHashtags(video);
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
  const playlistButtons = playlistTags(video).map((tag) => (
    <button
      key={`playlist-${tag.id}`}
      type="button"
      data-kind="playlist"
      data-playlist-id={tag.id}
      title={ui("{n} 재생목록 영상만 보기", tag.title)}
      aria-label={ui("{n} 재생목록 영상만 보기", tag.title)}
      onClick={() => onPlaylistKeyword?.(tag)}
      className="player-keyword-tag player-playlist-tag rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ ["--playlist-accent" as string]: playlistColor(tag.id) }}
    >
      <span className="player-playlist-tag-icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3">
          <path d="M2 4h12M2 8h12M2 12h8" strokeLinecap="round" />
        </svg>
      </span>
      {tag.title}
    </button>
  ));

  const descriptionBlock = description ? (
    <PlayerDetails
      key={video.video_id}
      text={description}
      hashtags={hashtags}
      youtube
      forceOpen={detailsOpen}
      onSeek={onSeek}
    />
  ) : (
    <p className="mt-2.5 border-t border-white/10 pt-2.5 text-xs leading-relaxed whitespace-pre-line text-white/80 md:text-sm">
      {ui("등록된 상세 설명이 없습니다.")}
    </p>
  );

  if (watchLayout) {
    return (
      <div className="mobile-player-info relative w-full">
        <section
          className="mt-3 rounded-xl bg-white/[0.06] p-3.5 pb-3.5"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <h2 className="text-base font-bold leading-snug text-white md:text-lg"><LocalizedTitle source={title} section={section} /></h2>
          <div className="mt-1 flex items-center gap-2">
            <time className="text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
              {formatDate(video.date)}
            </time>
            {duration ? (
              <span className="text-xs font-semibold tabular-nums text-white/60" data-player-duration>
                {duration}
              </span>
            ) : null}
          </div>
          {tagButtons.length + playlistButtons.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">{tagButtons}{playlistButtons}</div>
          ) : null}
          {summary ? <p className="player-ai-summary mt-2 line-clamp-3">{summary}</p> : null}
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
        <h2 className="text-base font-bold leading-snug text-white md:text-lg"><LocalizedTitle source={title} section={section} /></h2>
        <div className="mt-1 flex items-center gap-2">
          <time className="text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
            {formatDate(video.date)}
          </time>
          {duration ? (
            <span className="text-xs font-semibold tabular-nums text-white/60" data-player-duration>
              {duration}
            </span>
          ) : null}
        </div>
        {tagButtons.length + playlistButtons.length > 0 || showShortsYoutubeLink ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {tagButtons}{playlistButtons}
            {showShortsYoutubeLink ? <ShortsYoutubeLink videoId={video.video_id} /> : null}
          </div>
        ) : null}
        {original ? <ShortsOriginalLink original={original} onOpen={onOpenOriginal} /> : null}
        {summary ? <p className="player-ai-summary mt-2 line-clamp-3">{summary}</p> : null}
        {descriptionBlock}
        {actions ? <div className="mobile-player-actions mt-2.5">{actions}</div> : null}
      </section>
    </div>
  );
}

function VideoCard({
  video,
  section,
  watchLater,
  onPlay,
  onMore,
  onToggleWatchLater,
  onRemoveRecent,
}: {
  video: Video;
  section: SectionTab;
  watchLater: boolean;
  onPlay: () => void;
  onMore: () => void;
  onToggleWatchLater: () => void;
  onRemoveRecent?: () => void;
}) {
  const ui = useText();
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
        <span className="mt-2 line-clamp-2 text-[14px] font-bold leading-5 text-white"><LocalizedTitle source={parsed.title || video.title} section={section} /></span>
      </button>
      <div className="mt-1 flex items-center text-[11px] text-[#94A3B8]">
        <VideoMetaLine video={video} section={section} className="min-w-0 flex-1 truncate text-[11px] text-[#94A3B8]" />
        <span className="ml-2 flex shrink-0 items-center">
          <button
            type="button"
            aria-label={ui("나중에 볼 동영상")}
            title={ui("나중에 볼 동영상")}
            onClick={onToggleWatchLater}
            className={`flex h-8 w-8 items-center justify-center ${watchLater ? "text-[#c4b5fd]" : "text-slate-400"}`}
          >
            <BookmarkMark filled={watchLater} className="h-4 w-4" />
          </button>
          <button type="button" aria-label={ui("더보기")} onClick={onMore} className="flex h-8 w-8 items-center justify-center">
            ⋮
          </button>
          {onRemoveRecent ? (
            <button
              type="button"
              aria-label={ui("최근 기록에서 삭제")}
              title={ui("최근 기록에서 삭제")}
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

function MobilePlayerHeader({
  mini,onToggle,onMove,
  onHome,
  onClose,
  closeLabel = "플레이어 닫기",
  className = "",
}: {
  onHome: () => void;
  onClose: () => void;
  mini:boolean;
  onToggle?:()=>void;
  onMove:()=>void;
  closeLabel?: string;
  className?: string;
}) {
  const ui = useText();
  return (
    <div
      className={`box-border flex max-w-full shrink-0 items-center justify-between px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2.5 ${
        className || "w-full"
      }`}
    >
      {mini?<button type="button" className="ikh-player-btn" onClick={onMove}>{ ui("위치 이동") }</button>:<PlayerHomeLogo onClick={onHome} />}
      {onToggle && <button type="button" className="ikh-player-btn ml-auto mr-2" onClick={onToggle}>{mini?ui("↗ 확대"):ui("↘ 작게 보기")}</button>}
      <button
        type="button"
        aria-label={ui(closeLabel)}
        onClick={onClose}
        className="ikh-player-btn"
      >
        {ui("✕ 닫기")}
      </button>
    </div>
  );
}

function isShortVideo(video: Video): boolean {
  return video.shorts === true || Boolean(video.url?.includes("/shorts/"));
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

function classifyContent(video: ContentVideo): Exclude<ContentBucket, "all" | "notice"> {
  const stored = video.bucket ? BUCKET_FROM_LABEL[video.bucket] : undefined;
  if (stored && stored !== "notice" && stored !== "all") return stored;
  const category = (video.category ?? "").toLowerCase();
  if (category === "notice") return "review";
  if (category.includes("music video")) return "mv";
  if (category.includes("stage")) return "stage";
  if (category.includes("cover")) return "cover";
  if (category.includes("original")) return "original";
  if (category.includes("variety")) return "variety";
  return "review";
}

function categoryKind(video: Video, section: SectionTab): { label: string; color: string } {
  if (section === "youtube" || section === "berriz") {
    const source = video.live_platform ?? (section === "berriz" ? "berriz" : "youtube");
    return source === "berriz" ? { label: "Berriz", color: "#be123c" } : { label: "YT Live", color: "#dc2626" };
  }
  if (section === "shorts" || isShortVideo(video)) {
    const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
    const label = SHORTS_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official / Challenge";
    return { label, color: SHORTS_BUCKET_COLORS[bucket] ?? "#7e22ce" };
  }
  if ("category" in video && typeof (video as ContentVideo).category === "string") {
    const bucket = classifyContent(video as ContentVideo);
    const label = MOBILE_BUCKETS.find((item) => item.id === bucket)?.label ?? "Review";
    return { label, color: BUCKET_COLORS[bucket] ?? BUCKET_COLORS.review };
  }
  return { label: "Review", color: BUCKET_COLORS.review };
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
  tabId,
  onClick,
}: {
  active: boolean;
  label: string;
  lines?: [string, string];
  icon: "contents" | "fan" | "shorts" | "live" | "berriz" | "awards" | "bookmark";
  filled?: boolean;
  tabId?: string;
  onClick: () => void;
}) {
  const ui = useText();
  return (
    <button
      type="button"
      onClick={onClick}
      role={tabId ? "tab" : undefined}
      data-tab={tabId}
      aria-selected={tabId ? active : undefined}
      aria-label={icon === "bookmark" ? ui("나중에 볼 동영상") : ui(label)}
      title={icon === "bookmark" ? ui("나중에 볼 동영상") : undefined}
      className={`mobile-bottom-tab relative flex h-full w-full min-w-0 shrink-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-semibold ${
        active ? "text-white" : "text-slate-400"
      }`}
    >
      {active ? <span className="absolute top-1 h-1 w-1 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)]" aria-hidden="true" /> : null}
      <TabIcon name={icon} filled={active || filled} />
      {lines ? (
        <span className="mobile-bottom-tab-label leading-tight text-center">
          {lines[0]}
          <br />
          {lines[1]}
        </span>
      ) : (
        <span className="mobile-bottom-tab-label">{ui(label)}</span>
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
  icon: "bookmark" | "notice" | "clock";
  filled?: boolean;
  onClick: () => void;
}) {
  const ui = useText();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ui(label)}
      title={ui(label)}
      className={`mobile-bottom-utility relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
        active ? (icon === "bookmark" ? "bg-[#c4b5fd]/15 text-[#c4b5fd]" : icon === "clock" ? "bg-white/12 text-white" : "bg-sky-300/15 text-sky-200") : "text-slate-400"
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
  name: "contents" | "fan" | "shorts" | "live" | "berriz" | "awards" | "bookmark" | "clock";
  filled?: boolean;
}) {
  const className = `h-[18px] w-[18px] ${filled ? "drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]" : ""}`;
  if (name === "bookmark") {
    return <BookmarkMark filled={filled} className={className} />;
  }
  if (name === "clock") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.4" />
        <path d="M12 7.6V12l3 1.9" />
      </svg>
    );
  }
  if (name === "fan") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path
          d="M12 19.4 6.7 14a3.4 3.4 0 0 1 4.9-4.7l.4.4.4-.4A3.4 3.4 0 0 1 17.3 14L12 19.4Z"
          fill={filled ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth={filled ? 0 : 1.7}
          strokeLinejoin="round"
        />
      </svg>
    );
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


function ActionDialog({label,close,children}:{label:string;close:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} aria-label={label} className="ikh-dialog" onCancel={close}>{children}</dialog>;
}

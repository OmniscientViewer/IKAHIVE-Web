"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type {
  ContentBucket,
  ContentVideo,
  GroupFilter,
  NoticePost,
  SectionTab,
  SortOrder,
  Video,
} from "./gallery";

const IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"] as const;
const KIIIKIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"] as const;
const ALL_MEMBERS = [...IVE_MEMBERS, ...KIIIKIII_MEMBERS];
const MOBILE_BUCKETS: Array<{ id: Exclude<ContentBucket, "all">; label: string }> = [
  { id: "mv", label: "MV" },
  { id: "stage", label: "Stage" },
  { id: "cover", label: "Cover" },
  { id: "concert", label: "Concert" },
  { id: "original", label: "Original contents" },
  { id: "variety", label: "Variety" },
  { id: "official", label: "Official" },
  { id: "notice", label: "Notice" },
];
const BUCKET_FROM_LABEL: Record<string, Exclude<ContentBucket, "all" | "notice">> = {
  Cover: "cover",
  MV: "mv",
  Stage: "stage",
  Concert: "concert",
  "Original contents": "original",
  Variety: "variety",
  Official: "official",
};
const SIGNATURE_COLORS: Record<string, string> = {
  IVE: "#7DD3FC",
  KiiiKiii: "#F9A8D4",
  가을: "#93C5FD",
  안유진: "#6EE7B7",
  장원영: "#FCA5A5",
  레이: "#C4B5FD",
  리즈: "#FDBA74",
  이서: "#93C5FD",
  이솔: "#7DD3FC",
  지유: "#D8B4FE",
  수이: "#CBD5E1",
  하음: "#86EFAC",
  키야: "#FDA4AF",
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
};

type ViewMode = "list" | "card";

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
  group,
  members,
  contentBucket,
  videos,
  notices,
  visibleCount,
  playing,
  viewingNotice,
  favorites,
  favoritesOnly,
  today,
  lastUpdated,
  themeGlow,
  playerHostRef,
  loadMoreRef,
  onQuery,
  onSort,
  onYear,
  onSection,
  onGroup,
  onMember,
  onBucket,
  onPlay,
  onClosePlayer,
  onToggleFavorite,
  onFavorites,
  onOpenNotice,
  onCloseNotice,
  onReset,
}: {
  section: SectionTab;
  query: string;
  sort: SortOrder;
  year: string;
  yearOptions: string[];
  group: GroupFilter;
  members: string[];
  contentBucket: ContentBucket;
  videos: Video[];
  notices: NoticePost[];
  visibleCount: number;
  playing: Video | null;
  viewingNotice: NoticePost | null;
  favorites: string[];
  favoritesOnly: boolean;
  today: string;
  lastUpdated: string | null;
  themeGlow: string;
  playerHostRef: RefObject<HTMLDivElement | null>;
  loadMoreRef: RefObject<HTMLDivElement | null>;
  onQuery: (value: string) => void;
  onSort: (value: SortOrder) => void;
  onYear: (value: string) => void;
  onSection: (section: SectionTab) => void;
  onGroup: (group: GroupFilter) => void;
  onMember: (name: string) => void;
  onBucket: (bucket: ContentBucket) => void;
  onPlay: (video: Video) => void;
  onClosePlayer: () => void;
  onToggleFavorite: (videoId: string) => void;
  onFavorites: () => void;
  onOpenNotice: (notice: NoticePost) => void;
  onCloseNotice: () => void;
  onReset: () => void;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [headerHidden, setHeaderHidden] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetTarget>(null);
  const [copied, setCopied] = useState(false);
  const [shortsIndex, setShortsIndex] = useState(0);
  const lastScrollY = useRef(0);
  const shortsScrollerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(128);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const showingNotices = section === "contents" && contentBucket === "notice" && !favoritesOnly;
  const shortsOpen = Boolean(playing && (section === "shorts" || isShortVideo(playing)));
  const stickyPlayer = Boolean(playing && !shortsOpen);
  const listVideos = videos.slice(0, visibleCount);
  const listNotices = notices.slice(0, visibleCount);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 24) setHeaderHidden(false);
      else if (y > lastScrollY.current + 8) setHeaderHidden(true);
      else if (y < lastScrollY.current - 8) setHeaderHidden(false);
      lastScrollY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const sync = () => setHeaderHeight(node.getBoundingClientRect().height);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [section, stickyPlayer]);

  useEffect(() => {
    if (!shortsOpen || !playing) return;
    const index = videos.findIndex((video) => video.video_id === playing.video_id);
    setShortsIndex(index >= 0 ? index : 0);
  }, [shortsOpen, playing, videos]);

  useEffect(() => {
    if (!shortsOpen) return;
    const node = shortsScrollerRef.current;
    if (!node) return;
    const slide = node.querySelector<HTMLElement>(`[data-short-index="${shortsIndex}"]`);
    slide?.scrollIntoView({ block: "start" });
  }, [shortsOpen, shortsIndex]);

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

  function handleTab(next: SectionTab | "favorites") {
    if (next === "favorites") {
      if (favoritesOnly) window.scrollTo({ top: 0, behavior: "smooth" });
      else onFavorites();
      return;
    }
    if (!favoritesOnly && section === next) {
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
      className="mobile-shell relative min-h-screen bg-[#11131F] text-[#f8fafc]"
      style={{ ["--theme-glow" as string]: themeGlow }}
    >
      <div className="film-grain" aria-hidden="true" />

      {stickyPlayer && playing ? (
        <div className="fixed top-0 right-0 left-0 z-40 bg-black pt-[env(safe-area-inset-top)]">
          <div className="relative aspect-video w-full bg-black">
            <div ref={playerHostRef} title={playing.title} className="h-full w-full" />
            <button
              type="button"
              aria-label="플레이어 닫기"
              onClick={onClosePlayer}
              className="absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-[15px] text-white"
            >
              ✕
            </button>
            <a
              href={`https://www.youtube.com/watch?v=${playing.video_id}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="유튜브에서 직접 보기"
              className="absolute top-2 left-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-[#ff4d4d]"
            >
              <YoutubeMark />
            </a>
          </div>
        </div>
      ) : null}

      {stickyPlayer ? <div className="aspect-video w-full pt-[env(safe-area-inset-top)]" aria-hidden="true" /> : null}

      <div style={{ height: headerHeight }} aria-hidden="true" />

      <header
        ref={headerRef}
        className={`fixed right-0 left-0 z-30 border-b border-white/5 bg-[rgb(17_19_31_/_0.82)] pt-[env(safe-area-inset-top)] backdrop-blur-xl transition-transform duration-300 ${
          stickyPlayer ? "top-[calc(56.25vw+env(safe-area-inset-top))]" : "top-0"
        } ${headerHidden && !stickyPlayer ? "-translate-y-full" : "translate-y-0"}`}
      >
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={onReset}
            className="shrink-0 bg-gradient-to-r from-sky-200 to-fuchsia-200 bg-clip-text text-[15px] font-bold tracking-[0.12em] text-transparent"
            style={{ fontFamily: '"Plus Jakarta Sans", sans-serif' }}
          >
            IKAHIVE
          </button>
          <label className="sr-only" htmlFor="mobile-archive-search">
            제목, 멤버, 시리즈 검색
          </label>
          <div className="flex h-9 min-w-0 flex-1 items-center rounded-full border border-white/10 bg-white/5 px-2.5">
            <input
              id="mobile-archive-search"
              type="search"
              value={query}
              placeholder="제목, 멤버, 시리즈 검색..."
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
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label={sort === "newest" ? "최신순" : "날짜순"}
              aria-expanded={sortOpen}
              onClick={() => {
                setSortOpen((open) => !open);
                setYearOpen(false);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-200"
            >
              <SortMark />
            </button>
            {sortOpen ? (
              <div className="absolute top-[calc(100%+0.35rem)] right-0 z-40 min-w-[7.5rem] overflow-hidden rounded-xl border border-white/10 bg-[#191c2b] py-1 shadow-xl">
                <YearItem
                  active={sort === "newest"}
                  onClick={() => {
                    onSort("newest");
                    setSortOpen(false);
                  }}
                >
                  최신순
                </YearItem>
                <YearItem
                  active={sort === "oldest"}
                  onClick={() => {
                    onSort("oldest");
                    setSortOpen(false);
                  }}
                >
                  날짜순
                </YearItem>
              </div>
            ) : null}
          </div>
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="연도 필터"
              aria-expanded={yearOpen}
              onClick={() => {
                setYearOpen((open) => !open);
                setSortOpen(false);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-200"
            >
              <CalendarMark />
            </button>
            {yearOpen ? (
              <div className="absolute top-[calc(100%+0.35rem)] right-0 z-40 min-w-[7.5rem] overflow-hidden rounded-xl border border-white/10 bg-[#191c2b] py-1 shadow-xl">
                <YearItem
                  active={year === "all"}
                  onClick={() => {
                    onYear("all");
                    setYearOpen(false);
                  }}
                >
                  전체 연도
                </YearItem>
                {yearOptions.map((item) => (
                  <YearItem
                    key={item}
                    active={year === item}
                    onClick={() => {
                      onYear(item);
                      setYearOpen(false);
                    }}
                  >
                    {item}
                  </YearItem>
                ))}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={viewMode === "list" ? "카드형으로 보기" : "리스트형으로 보기"}
            onClick={() => setViewMode((mode) => (mode === "list" ? "card" : "list"))}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-200"
          >
            {viewMode === "list" ? "⊞" : "☰"}
          </button>
        </div>

        <div className="mobile-chip-row flex gap-1.5 overflow-x-auto px-3 pb-2">
          <FilterChip active={group === "all" && members.length === 0} onClick={() => onGroup("all")}>
            전체
          </FilterChip>
          <FilterChip
            active={group === "IVE" && members.length === 0}
            color={signatureColor("IVE")}
            onClick={() => onGroup("IVE")}
          >
            IVE
          </FilterChip>
          <FilterChip
            active={group === "KiiiKiii" && members.length === 0}
            color={signatureColor("KiiiKiii")}
            onClick={() => onGroup("KiiiKiii")}
          >
            KiiiKiii
          </FilterChip>
          {ALL_MEMBERS.map((name) => (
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

        {section === "contents" ? (
          <div className="mobile-chip-row flex gap-1.5 overflow-x-auto px-3 pb-2.5">
            <FilterChip active={contentBucket === "all"} onClick={() => onBucket("all")}>
              전체
            </FilterChip>
            {MOBILE_BUCKETS.map((bucket) => (
              <FilterChip
                key={bucket.id}
                active={contentBucket === bucket.id}
                color={BUCKET_COLORS[bucket.id as Exclude<ContentBucket, "all">]}
                onClick={() => onBucket(bucket.id)}
              >
                {bucket.label}
              </FilterChip>
            ))}
          </div>
        ) : null}
      </header>

      <main className="px-3 pt-2 pb-[calc(4.75rem+env(safe-area-inset-bottom))]">
        {viewingNotice ? (
          <article className="py-3">
            <button type="button" onClick={onCloseNotice} className="mb-3 text-[13px] text-slate-300">
              ← 목록
            </button>
            <h2 className="text-[17px] font-semibold leading-6">{noticeTitle(viewingNotice)}</h2>
            <p className="mt-1 text-[12px] text-slate-400">
              {viewingNotice.group ?? "그룹"} · {formatDate(viewingNotice.date)}
            </p>
            <p className="mt-3 whitespace-pre-wrap text-[14px] leading-6 text-slate-200">{viewingNotice.text}</p>
          </article>
        ) : showingNotices ? (
          listNotices.length === 0 ? (
            <p className="py-16 text-center text-[13px] text-slate-400">조건에 맞는 공지가 없습니다.</p>
          ) : (
            <ul>
              {listNotices.map((notice) => (
                <li key={notice.post_id} className="border-b border-white/5">
                  <div className="flex items-start gap-3 py-3">
                    <button type="button" onClick={() => onOpenNotice(notice)} className="flex min-w-0 flex-1 gap-3 text-left">
                      <span className="relative h-16 w-[112px] shrink-0 overflow-hidden rounded-xl bg-[#191c2b]">
                        {notice.thumbnail_url ? (
                          <img src={notice.thumbnail_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="flex h-full items-center px-2 text-[11px] text-slate-300">{noticeTitle(notice)}</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[14px] font-semibold leading-5">{noticeTitle(notice)}</span>
                        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                          <i className="inline-block h-2 w-2 rounded-full" style={{ background: BUCKET_COLORS.notice }} />
                          Notice · {notice.group ?? "그룹"} · {formatDate(notice.date)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="더보기"
                      onClick={() => setSheet({ kind: "notice", notice })}
                      className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center text-slate-400"
                    >
                      ⋮
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : listVideos.length === 0 ? (
          <p className="py-16 text-center text-[13px] text-slate-400">조건에 맞는 영상이 없습니다.</p>
        ) : viewMode === "card" ? (
          <ul className={section === "shorts" ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-4"}>
            {listVideos.map((video) => (
              <li key={video.video_id}>
                <VideoCard
                  video={video}
                  section={section}
                  today={today}
                  favorite={favoriteSet.has(video.video_id)}
                  onPlay={() => openVideo(video)}
                  onMore={() => setSheet({ kind: "video", video })}
                />
              </li>
            ))}
          </ul>
        ) : (
          <ul>
            {listVideos.map((video) => (
              <li key={video.video_id} className="border-b border-white/5">
                <VideoRow
                  video={video}
                  section={section}
                  today={today}
                  onPlay={() => openVideo(video)}
                  onMore={() => setSheet({ kind: "video", video })}
                />
              </li>
            ))}
          </ul>
        )}
        {(showingNotices ? notices.length : videos.length) > visibleCount ? (
          <div ref={loadMoreRef} className="h-10" aria-hidden="true" />
        ) : null}
        {lastUpdated ? (
          <p className="pt-6 text-center text-[11px] text-slate-500">Last Updated {formatDate(lastUpdated)}</p>
        ) : null}
      </main>

      <nav
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-white/10 bg-[rgb(17_19_31_/_0.88)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
        aria-label="모바일 하단 메뉴"
      >
        <div className="grid h-12 grid-cols-5">
          <TabButton active={!favoritesOnly && section === "contents"} label="Contents" icon="contents" onClick={() => handleTab("contents")} />
          <TabButton active={!favoritesOnly && section === "shorts"} label="Shorts" icon="shorts" onClick={() => handleTab("shorts")} />
          <TabButton active={!favoritesOnly && section === "youtube"} label="YT Live" icon="live" onClick={() => handleTab("youtube")} />
          <TabButton active={!favoritesOnly && section === "berriz"} label="Berriz" icon="berriz" onClick={() => handleTab("berriz")} />
          <TabButton active={favoritesOnly} label="★" icon="star" onClick={() => handleTab("favorites")} />
        </div>
      </nav>

      {sheet ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/45" onClick={() => setSheet(null)} />
          <div className="absolute right-0 bottom-0 left-0 rounded-t-2xl border border-white/10 bg-[rgb(25_28_43_/_0.96)] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur-xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            {sheet.kind === "video" ? (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold">{splitTitleHashtags(sheet.video.title).title || sheet.video.title}</p>
                <SheetAction
                  label={favoriteSet.has(sheet.video.video_id) ? "찜 해제" : "찜하기"}
                  onClick={() => onToggleFavorite(sheet.video.video_id)}
                >
                  ★
                </SheetAction>
                <SheetAction
                  label="YouTube에서 열기"
                  href={`https://www.youtube.com/watch?v=${sheet.video.video_id}`}
                />
                <SheetAction label={copied ? "복사됨" : "링크 복사"} onClick={() => copyLink(sheet.video.video_id)} />
              </>
            ) : (
              <>
                <p className="mb-3 line-clamp-2 text-[14px] font-semibold">{noticeTitle(sheet.notice)}</p>
                <SheetAction label="공지 열기" onClick={() => { onOpenNotice(sheet.notice); setSheet(null); }} />
                {sheet.notice.url ? <SheetAction label="원문 열기" href={sheet.notice.url} /> : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {shortsOpen && playing ? (
        <div
          ref={shortsScrollerRef}
          className="fixed inset-0 z-50 overflow-y-auto bg-black"
          style={{ scrollSnapType: "y mandatory" }}
          onScroll={(event) => {
            const node = event.currentTarget;
            const index = Math.round(node.scrollTop / node.clientHeight);
            const next = videos[index];
            if (next && next.video_id !== playing.video_id) onPlay(next);
            setShortsIndex(index);
          }}
        >
          <button
            type="button"
            aria-label="쇼츠 닫기"
            onClick={onClosePlayer}
            className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white"
          >
            ✕
          </button>
          {videos.map((video, index) => (
            <section
              key={video.video_id}
              data-short-index={index}
              className="relative flex h-[100dvh] snap-start snap-always items-center justify-center"
            >
              {video.video_id === playing.video_id ? (
                <iframe
                  title={video.title}
                  src={`https://www.youtube.com/embed/${video.video_id}?autoplay=1&playsinline=1&rel=0`}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              ) : (
                <ThumbnailImage video={video} className="h-full w-full object-cover" />
              )}
              <p className="absolute right-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-4 line-clamp-2 text-[14px] font-semibold text-white drop-shadow">
                {splitTitleHashtags(video.title).title || video.title}
              </p>
            </section>
          ))}
        </div>
      ) : null}

      <style>{`
        .mobile-chip-row { scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .mobile-chip-row::-webkit-scrollbar { display: none; }
        .mobile-shell svg { pointer-events: none; }
        .mobile-shell input[type="search"]::-webkit-search-decoration,
        .mobile-shell input[type="search"]::-webkit-search-cancel-button { display: none; }
      `}</style>
    </div>
  );
}

function VideoRow({
  video,
  section,
  today,
  onPlay,
  onMore,
}: {
  video: Video;
  section: SectionTab;
  today: string;
  onPlay: () => void;
  onMore: () => void;
}) {
  const parsed = splitTitleHashtags(video.title);
  const names = memberNames(video);
  const kind = categoryKind(video, section);
  return (
    <div className="flex items-start gap-3 py-3">
      <button type="button" onClick={onPlay} className="flex min-w-0 flex-1 gap-3 text-left">
        <span className={`relative shrink-0 overflow-hidden rounded-xl bg-[#191c2b] ${section === "shorts" ? "h-[112px] w-16" : "h-16 w-[112px]"}`}>
          <ThumbnailImage video={video} loading="lazy" className="h-full w-full object-cover" />
          {formatDuration(video.duration) ? (
            <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-[10px] text-white">
              {formatDuration(video.duration)}
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[14px] font-semibold leading-5 text-[#f8fafc]">
            {parsed.title || video.title}
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: kind.color }} />
            <span>{kind.label}</span>
            <span>·</span>
            <span className="truncate">{names.join(", ") || video.group || "그룹"}</span>
            <span>·</span>
            <span>{formatDate(video.date)}</span>
            {video.date === today ? <span className="text-sky-200">NEW</span> : null}
          </span>
        </span>
      </button>
      <button type="button" aria-label="더보기" onClick={onMore} className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center text-slate-400">
        ⋮
      </button>
    </div>
  );
}

function VideoCard({
  video,
  section,
  today,
  favorite,
  onPlay,
  onMore,
}: {
  video: Video;
  section: SectionTab;
  today: string;
  favorite: boolean;
  onPlay: () => void;
  onMore: () => void;
}) {
  const parsed = splitTitleHashtags(video.title);
  const names = memberNames(video);
  const kind = categoryKind(video, section);
  return (
    <article>
      <button type="button" onClick={onPlay} className="block w-full text-left">
        <span className={`relative block overflow-hidden rounded-xl bg-[#191c2b] ${section === "shorts" ? "aspect-[9/16]" : "aspect-video"}`}>
          <ThumbnailImage video={video} loading="lazy" className="h-full w-full object-cover" />
        </span>
        <span className="mt-2 line-clamp-2 text-[14px] font-semibold leading-5">{parsed.title || video.title}</span>
      </button>
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="flex min-w-0 items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full" style={{ background: kind.color }} />
          <span className="truncate">
            {kind.label} · {names.join(", ") || video.group || "그룹"} · {formatDate(video.date)}
            {video.date === today ? " · NEW" : ""}
            {favorite ? " · ★" : ""}
          </span>
        </span>
        <button type="button" aria-label="더보기" onClick={onMore} className="flex h-8 w-8 items-center justify-center">
          ⋮
        </button>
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

function classifyContent(video: ContentVideo): Exclude<ContentBucket, "all"> {
  const stored = video.bucket ? BUCKET_FROM_LABEL[video.bucket] : undefined;
  if (stored) return stored;
  const category = (video.category ?? "").toLowerCase();
  if (category.includes("mv") || category.includes("music video")) return "mv";
  if (category.includes("stage")) return "stage";
  if (category.includes("cover")) return "cover";
  if (category.includes("concert")) return "concert";
  if (category.includes("original")) return "original";
  if (category.includes("variety")) return "variety";
  return "official";
}

function ThumbnailImage({
  video,
  className,
  loading,
}: {
  video: Video;
  className: string;
  loading?: "lazy" | "eager";
}) {
  return (
    <img
      src={video.thumbnail_url || `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg`}
      alt=""
      loading={loading}
      className={className}
    />
  );
}

function categoryKind(video: Video, section: SectionTab): { label: string; color: string } {
  if (section === "youtube") return { label: "YT Live", color: "#dc2626" };
  if (section === "berriz") return { label: "Berriz", color: "#be123c" };
  if (section === "shorts" || isShortVideo(video)) return { label: "Shorts", color: "#7e22ce" };
  if ("category" in video && typeof (video as ContentVideo).category === "string") {
    const bucket = classifyContent(video as ContentVideo);
    const label = MOBILE_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official";
    return { label, color: BUCKET_COLORS[bucket] };
  }
  return { label: "Official", color: BUCKET_COLORS.official };
}

function FilterChip({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] whitespace-nowrap ${
        active ? "border-white/25 bg-white/12 text-white" : "border-white/10 bg-white/5 text-slate-300"
      }`}
      style={
        active && color
          ? {
              borderColor: color,
              background: `color-mix(in srgb, ${color} 22%, transparent)`,
              color: "#f8fafc",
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
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: "contents" | "shorts" | "live" | "berriz" | "star";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${active ? "text-white" : "text-slate-400"}`}
    >
      <TabIcon name={icon} />
      {label}
    </button>
  );
}

function TabIcon({ name }: { name: "contents" | "shorts" | "live" | "berriz" | "star" }) {
  const className = "h-4 w-4";
  if (name === "star") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M12 3.6 14.5 9l5.9.5-4.5 3.8 1.4 5.7L12 16.8 6.7 19l1.4-5.7L3.6 9.5 9.5 9 12 3.6Z" />
      </svg>
    );
  }
  if (name === "shorts") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="8" y="3.5" width="8" height="17" rx="2" />
      </svg>
    );
  }
  if (name === "live") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M6.2 6.2a8 8 0 0 0 0 11.6M17.8 6.2a8 8 0 0 1 0 11.6" />
      </svg>
    );
  }
  if (name === "berriz") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M5 7.5h14v9.5H9l-4 3V7.5Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M10 9.2v5.6L15 12 10 9.2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function YearItem({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full px-3 py-2 text-left text-[13px] ${active ? "text-white" : "text-slate-300"}`}
    >
      {children}
    </button>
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

function SortMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 6h12M8 12h8M8 18h5" />
      <path d="M4 7.5 6 5l2 2.5M6 5v14" />
    </svg>
  );
}

function CalendarMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3.5v3M16 3.5v3M4 10h16" />
    </svg>
  );
}

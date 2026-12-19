"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type Video = {
  date: string | null;
  title: string;
  member: string | null;
  group: string | null;
  video_id: string;
  duration: number | null;
  thumbnail_url: string | null;
  group_live?: boolean;
};

export type ContentVideo = Video & {
  category: string;
};

export type SnsPost = {
  id: string;
  group: string;
  platform: "Instagram" | "X" | "Berriz" | string;
  media_type: "photo" | "video" | string;
  title: string;
  caption: string;
  date: string | null;
  member: string | null;
  thumbnail_url: string | null;
  media_url: string | null;
  embed_url: string | null;
  video_id: string | null;
  post_url: string;
};

export type SectionTab = "contents" | "youtube" | "berriz" | "sns";

type CommentItem = {
  id: string;
  nickname: string;
  content: string;
  createdAt: number;
  likes: number;
};

type ProgressMap = Record<string, { time: number; duration: number }>;

const IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"] as const;
const KIIIKIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"] as const;
const YEAR_TABS = ["2026", "2025"] as const;
const FAVORITES_KEY = "archive-favorites";
const PROGRESS_KEY = "archive-progress";
const COMMENTS_KEY = "archive-comments";
const MY_COMMENTS_KEY = "archive-my-comments";
const LIKED_COMMENTS_KEY = "archive-liked-comments";
const RECENT_KEY = "archive-recent";
const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

type GroupFilter = "all" | "IVE" | "KiiiKiii";
type SortOrder = "newest" | "oldest";
type CommentSort = "newest" | "oldest" | "likes";
type Tone = "ive" | "kiki";
type ContentBucket = "all" | "mv" | "stage" | "original" | "album" | "other";
type GroupOnlyFilter = "IVE" | "KiiiKiii" | null;
type SnsPlatform = "all" | "Instagram" | "X" | "Berriz";
type SnsMedia = "all" | "photo" | "video";

const SNS_PLATFORMS: Array<{ id: SnsPlatform; label: string }> = [
  { id: "all", label: "전체" },
  { id: "Instagram", label: "Instagram" },
  { id: "X", label: "X" },
  { id: "Berriz", label: "Berriz" },
];

const SNS_MEDIA: Array<{ id: SnsMedia; label: string }> = [
  { id: "all", label: "전체" },
  { id: "photo", label: "Photo" },
  { id: "video", label: "Video" },
];

const CONTENT_BUCKETS: Array<{ id: ContentBucket; label: string }> = [
  { id: "all", label: "전체" },
  { id: "mv", label: "MV" },
  { id: "stage", label: "Stage" },
  { id: "original", label: "Original Contents" },
  { id: "album", label: "Album" },
  { id: "other", label: "Etc" },
];

const ALBUM_KEYWORDS = [
  "album",
  "revive",
  "secret",
  "empathy",
  "switch",
  "i've mine",
  "ive mine",
  "i've ive",
  "ive ive",
  "after like",
  "love dive",
  "eleven",
  "delulu",
  "uncut gem",
  "dancing alone",
];

const STAGE_PLAYLISTS = ["ive stage", "kk'stage", "dance archive", "choreography"];
const MV_PLAYLISTS = ["mv", "music video"];

const ORIGINAL_KEYWORDS = [
  "ive on",
  "ive off",
  "ive log",
  "1,2,3 ive",
  "inside ive",
  "dive into ive",
  "ive's week",
  "ive-minute",
  "앜아이브",
  "키키팡팡",
  "poiiint",
  "kiiipoii",
  "kiiiword",
  "티키타카",
  "kiiick it",
  "behind the scenes",
  "whykiiikiii",
  "kiiideo",
  "festiiival",
];

type YoutubePlayer = {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
};

type YoutubeNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YoutubePlayer }) => void;
        onStateChange?: (event: { data: number }) => void;
      };
    },
  ) => YoutubePlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number };
};

declare global {
  interface Window {
    YT?: YoutubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function memberNames(video: { member: string | null }): string[] {
  if (!video.member) return [];
  return video.member
    .split(/[,/&·、|]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function isSnsGroupPost(post: SnsPost): boolean {
  const names = memberNames(post);
  if (names.length === 0) return true;
  const roster = post.group === "KiiiKiii" ? KIIIKIII_MEMBERS : post.group === "IVE" ? IVE_MEMBERS : null;
  return Boolean(roster && roster.every((name) => names.includes(name)));
}

function snsMemberLabel(post: SnsPost): string {
  const names = memberNames(post);
  if (names.length > 0) return names.join(", ");
  return post.group || "그룹";
}

function snsMediaSrc(post: SnsPost): string | null {
  if (post.media_type === "photo") return post.thumbnail_url || post.media_url;
  return post.media_url || post.thumbnail_url;
}

function isLocalVideo(url: string | null): boolean {
  return Boolean(url && /\.(mp4|webm|ogg)(\?|$)/i.test(url));
}

function isGroupLive(video: Video): boolean {
  if (typeof video.group_live === "boolean") return video.group_live;
  const names = memberNames(video);
  if (names.length === 0) return true;
  const roster = video.group === "KiiiKiii" ? KIIIKIII_MEMBERS : video.group === "IVE" ? IVE_MEMBERS : null;
  return Boolean(roster && roster.every((name) => names.includes(name)));
}

function groupTone(group: string | null): Tone {
  return group === "IVE" ? "ive" : "kiki";
}

const SIGNATURE_COLORS: Record<string, string> = {
  IVE: "#F43F5E",
  KiiiKiii: "#38BDF8",
  안유진: "#EC4899",
  가을: "#3B82F6",
  레이: "#22C55E",
  장원영: "#EF4444",
  리즈: "#06B6D4",
  이서: "#EAB308",
  이솔: "#3B82F6",
  수이: "#CBD5E1",
  지유: "#A855F7",
  하음: "#22C55E",
  키야: "#EF4444",
};

function signatureColor(name: string): string {
  return SIGNATURE_COLORS[name] ?? "#A1A1AA";
}

function protagonistName(video: Video, preferredMember: string | string[] | null = null): string {
  return playlistSubject(video, preferredMember);
}

function protagonistColor(video: Video, preferredMember: string | string[] | null = null): string {
  return signatureColor(protagonistName(video, preferredMember));
}

function toggleMemberName(list: string[], name: string): string[] {
  return list.includes(name) ? list.filter((item) => item !== name) : [...list, name];
}

function matchesSelectedMembers(video: { member: string | null }, selected: string[]): boolean {
  if (selected.length === 0) return true;
  const names = memberNames(video);
  return selected.every((name) => names.includes(name));
}

function videoHasSignature(video: Video | null, name: string): boolean {
  if (!video) return false;
  if (name === "IVE" || name === "KiiiKiii") return video.group === name;
  return memberNames(video).includes(name);
}

function memberGroup(name: string): Exclude<GroupFilter, "all"> | null {
  if ((IVE_MEMBERS as readonly string[]).includes(name)) return "IVE";
  if ((KIIIKIII_MEMBERS as readonly string[]).includes(name)) return "KiiiKiii";
  return null;
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || Number.isNaN(seconds)) return null;
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remain).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

function formatDate(date: string | null, noDate = "날짜 없음"): string {
  if (!date) return noDate;
  const [year, month, day] = date.split("-");
  return `${year}.${month}.${day}`;
}

function hqThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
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
  const fallback = hqThumbnail(video.video_id);
  return (
    <img
      src={video.thumbnail_url || fallback}
      alt=""
      loading={loading}
      className={className}
      onError={(event) => {
        const image = event.currentTarget;
        if (image.src !== fallback) image.src = fallback;
      }}
    />
  );
}

function toChoseong(value: string): string {
  return [...value]
    .map((char) => {
      const code = char.charCodeAt(0) - 0xac00;
      if (code < 0 || code > 11171) return char;
      return CHOSEONG[Math.floor(code / 588)] ?? char;
    })
    .join("");
}

function contentCategory(video: Video): string | null {
  return "category" in video && typeof (video as ContentVideo).category === "string"
    ? (video as ContentVideo).category
    : null;
}

function uniqueByVideoId<T extends Video>(list: T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of list) {
    if (seen.has(item.video_id)) continue;
    seen.add(item.video_id);
    unique.push(item);
  }
  return unique;
}

function isStageTitle(title: string): boolean {
  return /직캠|fancam|face\s?cam|페이스캠|full\s?cam|풀캠|dance practice|choreography|안무|음악중심|인기가요|뮤직뱅크|music bank|music core|mcountdown|엠카|stagemix|교차편집|encore|앵콜|performance|무대|\bstage\b|live performance/i.test(
    title,
  );
}

function isMvTitle(title: string): boolean {
  if (/\bmv\b|music video/i.test(title)) return true;
  if (!/teaser|trailer|티저/i.test(title)) return false;
  if (/dance practice|choreography|안무|직캠|fancam|face\s?cam|greetings|dvd|blu-?ray|concert|tour|kcon/i.test(title)) {
    return false;
  }
  return /['‘’「『].+['‘’」』]/.test(title);
}

function classifyContent(video: ContentVideo): Exclude<ContentBucket, "all"> {
  const title = video.title ?? "";
  const playlist = video.category.trim().toLowerCase();
  const behind = /behind|비하인드/i.test(title);

  if (!behind && isStageTitle(title) && !/\bmv\b|music video/i.test(title)) return "stage";
  if (!behind && isMvTitle(title)) return "mv";
  if (MV_PLAYLISTS.includes(playlist) || playlist === "looks can kill" && isMvTitle(title)) return "mv";
  if (STAGE_PLAYLISTS.some((name) => playlist.includes(name))) return "stage";
  if (playlist === "looks can kill") {
    if (isStageTitle(title)) return "stage";
    if (isMvTitle(title)) return "mv";
    return "original";
  }
  if (ALBUM_KEYWORDS.some((keyword) => playlist.includes(keyword)) || /\bep\b/.test(playlist)) return "album";
  if (ORIGINAL_KEYWORDS.some((keyword) => playlist.includes(keyword)) || playlist.includes("special clip")) {
    return "original";
  }
  return "other";
}

function bucketLabel(bucket: ContentBucket): string | null {
  if (bucket === "all") return null;
  return CONTENT_BUCKETS.find((item) => item.id === bucket)?.label ?? null;
}

function categoriesFor(contents: ContentVideo[], group: GroupFilter, bucket: ContentBucket): string[] {
  const names: string[] = [];
  for (const item of contents) {
    if (group !== "all" && item.group !== group) continue;
    if (bucket !== "all" && classifyContent(item) !== bucket) continue;
    if (!names.includes(item.category)) names.push(item.category);
  }
  return names;
}

function searchHaystack(video: Video): string {
  const date = video.date ?? "";
  const dotted = date ? formatDate(date) : "";
  const compact = date.replaceAll("-", "");
  const yymmdd = compact.slice(2);
  const category = contentCategory(video);
  return [
    video.title,
    video.group ?? "",
    video.member ?? "",
    category ?? "",
    date,
    dotted,
    compact,
    yymmdd,
    `${video.group ?? ""} 라이브`,
  ]
    .join(" ")
    .toLowerCase();
}

function matchesQuery(video: Video, query: string): boolean {
  if (!query) return true;
  const haystack = searchHaystack(video);
  if (haystack.includes(query)) return true;
  return toChoseong(haystack).includes(query.replaceAll(" ", ""));
}

function matchesTitle(video: Video, query: string): boolean {
  if (!query) return true;
  const title = video.title.toLowerCase();
  if (title.includes(query)) return true;
  return toChoseong(title).includes(query.replaceAll(" ", ""));
}

function isRecent(date: string | null, today: string): boolean {
  if (!date) return false;
  const start = Date.parse(`${today}T00:00:00`);
  const target = Date.parse(`${date}T00:00:00`);
  if (Number.isNaN(start) || Number.isNaN(target)) return false;
  const diff = (start - target) / 86_400_000;
  return diff >= 0 && diff <= 7;
}

function sortVideos(list: Video[], sort: SortOrder): Video[] {
  return [...list].sort((a, b) => {
    const left = a.date ?? "";
    const right = b.date ?? "";
    if (left === right) return 0;
    if (sort === "newest") return left < right ? 1 : -1;
    return left > right ? 1 : -1;
  });
}

function playlistSubject(video: Video, preferredMember: string | string[] | null): string {
  const category = contentCategory(video);
  if (category) return category;
  if (isGroupLive(video)) return video.group ?? "그룹";
  const names = memberNames(video);
  const preferred = Array.isArray(preferredMember) ? preferredMember[0] : preferredMember;
  if (preferred && names.includes(preferred)) return preferred;
  return names[0] ?? video.group ?? "그룹";
}

function buildPlaylist(video: Video, videos: Video[], sort: SortOrder, preferredMember: string | string[] | null): Video[] {
  return buildPlaylistForTab(playlistSubject(video, preferredMember), videos, sort);
}

function buildPlaylistForTab(tab: string, videos: Video[], sort: SortOrder): Video[] {
  if (videos.some((item) => contentCategory(item))) {
    return sortVideos(
      uniqueByVideoId(videos.filter((item) => contentCategory(item) === tab)),
      sort,
    );
  }
  if (tab === "IVE" || tab === "KiiiKiii") {
    return sortVideos(
      videos.filter((item) => item.group === tab && isGroupLive(item)),
      sort,
    );
  }
  return sortVideos(
    videos.filter((item) => memberNames(item).includes(tab)),
    sort,
  );
}

function playlistTabsFor(video: Video): string[] {
  const category = contentCategory(video);
  if (category) return [category];
  if (video.group === "IVE") return ["IVE", ...IVE_MEMBERS];
  if (video.group === "KiiiKiii") return ["KiiiKiii", ...KIIIKIII_MEMBERS];
  return [];
}

function syncVideoParam(videoId: string | null, tab: SectionTab) {
  const url = new URL(window.location.href);
  if (videoId) url.searchParams.set("v", videoId);
  else url.searchParams.delete("v");
  if (tab === "berriz") url.searchParams.delete("tab");
  else url.searchParams.set("tab", tab);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota / private mode */
  }
}

let youtubeApiPromise: Promise<YoutubeNamespace> | null = null;

function loadYoutubeApi(): Promise<YoutubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      document.body.appendChild(script);
    }
  });
  return youtubeApiPromise;
}

export function Gallery({
  videos,
  contents,
  youtubeLives,
  snsPosts,
  initialVideoId,
  initialTab,
  today,
  lastUpdated,
}: {
  videos: Video[];
  contents: ContentVideo[];
  youtubeLives: Video[];
  snsPosts: SnsPost[];
  initialVideoId: string | null;
  initialTab: SectionTab;
  today: string;
  lastUpdated: string | null;
}) {
  const initialContent =
    contents.find((video) => video.video_id === initialVideoId) ?? null;
  const initialBerriz = videos.find((video) => video.video_id === initialVideoId) ?? null;
  const initialYoutube = youtubeLives.find((video) => video.video_id === initialVideoId) ?? null;
  const [section, setSection] = useState<SectionTab>(() => {
    if (initialTab === "contents" || initialTab === "youtube" || initialTab === "sns") return initialTab;
    if (initialContent && !initialBerriz && !initialYoutube) return "contents";
    if (initialYoutube && !initialBerriz) return "youtube";
    return "berriz";
  });
  const [group, setGroup] = useState<GroupFilter>("all");
  const [members, setMembers] = useState<string[]>([]);
  const [groupOnly, setGroupOnly] = useState<GroupOnlyFilter>(null);
  const [contentGroup, setContentGroup] = useState<GroupFilter>("all");
  const [contentBucket, setContentBucket] = useState<ContentBucket>("all");
  const [contentCategoryFilter, setContentCategoryFilter] = useState<string | null>(null);
  const [contentMembers, setContentMembers] = useState<string[]>([]);
  const [contentGroupOnly, setContentGroupOnly] = useState<GroupOnlyFilter>(null);
  const [snsGroup, setSnsGroup] = useState<GroupFilter>("all");
  const [snsPlatform, setSnsPlatform] = useState<SnsPlatform>("all");
  const [snsMedia, setSnsMedia] = useState<SnsMedia>("all");
  const [snsMembers, setSnsMembers] = useState<string[]>([]);
  const [snsGroupOnly, setSnsGroupOnly] = useState<GroupOnlyFilter>(null);
  const [viewingSns, setViewingSns] = useState<SnsPost | null>(null);
  const [year, setYear] = useState("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState<SortOrder>("newest");
  const [yearOpen, setYearOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [playing, setPlaying] = useState<Video | null>(
    () => initialBerriz ?? initialYoutube ?? initialContent,
  );
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [playlistTab, setPlaylistTab] = useState<string | null>(() => {
    const initial =
      videos.find((video) => video.video_id === initialVideoId) ??
      youtubeLives.find((video) => video.video_id === initialVideoId) ??
      null;
    return initial ? playlistSubject(initial, null) : null;
  });
  const [toast, setToast] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentSort, setCommentSort] = useState<CommentSort>("newest");
  const [nickname, setNickname] = useState("");
  const [commentText, setCommentText] = useState("");
  const [myCommentIds, setMyCommentIds] = useState<string[]>([]);
  const [likedCommentIds, setLikedCommentIds] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentSearchRef = useRef<HTMLInputElement>(null);
  const categorySlideRef = useRef<HTMLDivElement>(null);
  const yearMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const playerHostRef = useRef<HTMLDivElement>(null);
  const youtubeRef = useRef<YoutubePlayer | null>(null);
  const embedSeedRef = useRef<string | null>(playing?.video_id ?? null);
  const autoplayRef = useRef(autoplayNext);
  const playlistRef = useRef<Video[]>([]);
  const playingRef = useRef<Video | null>(playing);
  const toastTimerRef = useRef<number | null>(null);
  const resumeRef = useRef<string | null>(null);
  const resumedForRef = useRef<string | null>(null);

  autoplayRef.current = autoplayNext;
  playingRef.current = playing;

  const liveVideos = section === "youtube" ? youtubeLives : videos;
  const catalog = section === "contents" ? contents : liveVideos;
  const uniqueContents = useMemo(() => uniqueByVideoId(contents), [contents]);
  const contentCategories = useMemo(
    () => categoriesFor(contents, contentGroup, contentBucket),
    [contents, contentGroup, contentBucket],
  );

  const watchPlaylist = useMemo(() => {
    if (!playing) return [];
    return buildPlaylist(playing, catalog, sort, members);
  }, [playing, catalog, sort, members]);
  playlistRef.current = watchPlaylist;

  const playlist = useMemo(() => {
    if (!playing || !playlistTab) return [];
    return buildPlaylistForTab(playlistTab, catalog, sort);
  }, [playing, playlistTab, catalog, sort]);

  const watchLabel = playing ? playlistSubject(playing, members) : "";
  const playlistTabs = playing ? playlistTabsFor(playing) : [];
  const playingTone = groupTone(playing?.group ?? null);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  useEffect(() => {
    setFavorites(readJson<string[]>(FAVORITES_KEY, []));
    setRecentIds(() => {
      const stored = readJson<string[]>(RECENT_KEY, []);
      if (!initialVideoId) return stored;
      const next = [initialVideoId, ...stored.filter((id) => id !== initialVideoId)].slice(0, 50);
      writeJson(RECENT_KEY, next);
      return next;
    });
    setProgress(readJson<ProgressMap>(PROGRESS_KEY, {}));
    setMyCommentIds(readJson<string[]>(MY_COMMENTS_KEY, []));
    setLikedCommentIds(readJson<string[]>(LIKED_COMMENTS_KEY, []));
  }, []);

  useEffect(() => {
    if (!playing) {
      setComments([]);
      setPlaylistTab(null);
      return;
    }
    const stored = readJson<Record<string, CommentItem[]>>(COMMENTS_KEY, {});
    setComments(stored[playing.video_id] ?? []);
    setCommentText("");
    setPlaylistTab(playlistSubject(playing, members));
  }, [playing]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    syncVideoParam(playing?.video_id ?? null, section);
  }, [playing, section]);

  useEffect(() => {
    if (!playing) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [playing]);

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (yearOpen) {
          setYearOpen(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          setQuery("");
          return;
        }
        if (viewingSns) {
          setViewingSns(null);
          return;
        }
        if (playing) closePlayer();
        return;
      }
      if (!playing || isTypingTarget(event.target)) return;
      const player = youtubeRef.current;
      if (!player) return;
      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        try {
          if (player.getPlayerState() === 1) player.pauseVideo();
          else player.playVideo();
        } catch {
          /* player not ready */
        }
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        try {
          const time = player.getCurrentTime();
          const duration = player.getDuration() || playing.duration || 0;
          const delta = event.key === "ArrowLeft" ? -10 : 10;
          const next = Math.max(0, duration ? Math.min(duration, time + delta) : time + delta);
          player.seekTo(next, true);
        } catch {
          /* player not ready */
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [yearOpen, searchOpen, playing, viewingSns]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!yearMenuRef.current?.contains(event.target as Node)) {
        setYearOpen(false);
      }
    }
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    if (!toast) return;
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(false), 1800);
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [toast]);

  function destroyPlayer() {
    const player = youtubeRef.current;
    youtubeRef.current = null;
    embedSeedRef.current = null;
    if (player) {
      try {
        player.stopVideo();
      } catch {
        /* player already gone */
      }
      try {
        player.destroy();
      } catch {
        /* player already gone */
      }
    }
    document.querySelectorAll('iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"]').forEach((frame) => {
      frame.remove();
    });
    playerHostRef.current?.replaceChildren();
  }

  useEffect(() => {
    if (!playing) {
      destroyPlayer();
      return;
    }

    let cancelled = false;
    const videoId = playing.video_id;
    resumedForRef.current = null;
    if (!embedSeedRef.current) embedSeedRef.current = videoId;

    function resumeIfNeeded(player: YoutubePlayer, attempt = 0) {
      if (resumedForRef.current === videoId && attempt === 0) return;
      const saved = readJson<ProgressMap>(PROGRESS_KEY, {})[videoId];
      if (!saved || saved.time < 5) return;
      const duration = player.getDuration() || saved.duration;
      if (duration && saved.time >= duration - 8) return;
      player.seekTo(saved.time, true);
      if (attempt >= 8) {
        resumedForRef.current = videoId;
        return;
      }
      window.setTimeout(() => {
        if (cancelled) return;
        try {
          if (Math.abs(player.getCurrentTime() - saved.time) > 3) {
            resumeIfNeeded(player, attempt + 1);
          } else {
            resumedForRef.current = videoId;
          }
        } catch {
          resumeIfNeeded(player, attempt + 1);
        }
      }, 350);
    }

    loadYoutubeApi().then((YT) => {
      if (cancelled || !playerHostRef.current) return;
      if (youtubeRef.current) {
        youtubeRef.current.loadVideoById(videoId);
        youtubeRef.current.playVideo();
        window.setTimeout(() => {
          if (!cancelled && youtubeRef.current) resumeIfNeeded(youtubeRef.current);
        }, 450);
        return;
      }
      const mount = playerHostRef.current;
      mount.replaceChildren();
      const host = document.createElement("div");
      host.id = "archive-youtube-player";
      host.style.width = "100%";
      host.style.height = "100%";
      mount.appendChild(host);
      youtubeRef.current = new YT.Player(host, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          rel: 0,
          playsinline: 1,
          enablejsapi: 1,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            event.target.playVideo();
            resumeIfNeeded(event.target);
          },
          onStateChange: (event) => {
            if (cancelled) return;
            if (event.data === YT.PlayerState.PLAYING && youtubeRef.current) {
              resumeIfNeeded(youtubeRef.current);
            }
            if (event.data === YT.PlayerState.ENDED) {
              saveProgress(videoId, 0, 0, true);
              if (!autoplayRef.current) return;
              const current = playingRef.current;
              const list = playlistRef.current;
              if (!current) return;
              const index = list.findIndex((video) => video.video_id === current.video_id);
              const next = index >= 0 ? list[index + 1] : null;
              if (next) {
                rememberRecent(next.video_id);
                setPlaying(next);
              }
            }
          },
        },
      });
      if (cancelled) destroyPlayer();
    });

    return () => {
      cancelled = true;
    };
  }, [playing]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const player = youtubeRef.current;
      if (!player) return;
      try {
        const time = player.getCurrentTime();
        const duration = player.getDuration() || playing.duration || 0;
        if (time > 1) saveProgress(playing.video_id, time, duration, false);
      } catch {
        /* player not ready */
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    return () => {
      destroyPlayer();
    };
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (section === "contents") {
      const source = contentCategoryFilter
        ? contents.filter((video) => video.category === contentCategoryFilter)
        : contentBucket === "all"
          ? uniqueContents
          : uniqueByVideoId(contents.filter((video) => classifyContent(video) === contentBucket));
      const list = source.filter((video) => {
        if (recentOnly && !recentIds.includes(video.video_id)) return false;
        if (favoritesOnly && !favoriteSet.has(video.video_id)) return false;
        if (contentGroup !== "all" && video.group !== contentGroup) return false;
        if (contentGroupOnly && (video.group !== contentGroupOnly || !isGroupLive(video))) return false;
        if (!matchesSelectedMembers(video, contentMembers)) return false;
        return matchesTitle(video, needle);
      });
      if (recentOnly) {
        return [...list].sort((a, b) => recentIds.indexOf(a.video_id) - recentIds.indexOf(b.video_id));
      }
      return sortVideos(list, sort);
    }
    const list = liveVideos.filter((video) => {
      if (recentOnly && !recentIds.includes(video.video_id)) return false;
      if (favoritesOnly && !favoriteSet.has(video.video_id)) return false;
      if (group !== "all" && video.group !== group) return false;
      if (groupOnly && (video.group !== groupOnly || !isGroupLive(video))) return false;
      if (year !== "all" && !video.date?.startsWith(year)) return false;
      if (!matchesSelectedMembers(video, members)) return false;
      return matchesQuery(video, needle);
    });
    if (recentOnly) {
      return [...list].sort((a, b) => recentIds.indexOf(a.video_id) - recentIds.indexOf(b.video_id));
    }
    return sortVideos(list, sort);
  }, [
    section,
    videos,
    liveVideos,
    contents,
    uniqueContents,
    group,
    members,
    groupOnly,
    contentGroup,
    contentMembers,
    contentGroupOnly,
    contentBucket,
    contentCategoryFilter,
    year,
    query,
    sort,
    favoritesOnly,
    favoriteSet,
    recentOnly,
    recentIds,
  ]);

  const filteredSns = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = snsPosts.filter((post) => {
      if (snsGroup !== "all" && post.group !== snsGroup) return false;
      if (snsPlatform !== "all" && post.platform !== snsPlatform) return false;
      if (snsMedia !== "all" && post.media_type !== snsMedia) return false;
      if (snsGroupOnly && (post.group !== snsGroupOnly || !isSnsGroupPost(post))) return false;
      if (!matchesSelectedMembers(post, snsMembers)) return false;
      if (!needle) return true;
      const haystack = [post.title, post.caption, post.group, post.platform, post.member ?? "", post.date ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle) || toChoseong(haystack).includes(needle.replaceAll(" ", ""));
    });
    return [...list].sort((a, b) => {
      const left = a.date ?? "";
      const right = b.date ?? "";
      if (left === right) return 0;
      return sort === "newest" ? (left < right ? 1 : -1) : left > right ? 1 : -1;
    });
  }, [snsPosts, snsGroup, snsPlatform, snsMedia, snsGroupOnly, snsMembers, query, sort]);

  const sortedComments = useMemo(() => {
    const list = [...comments];
    list.sort((a, b) => {
      if (commentSort === "likes") return b.likes - a.likes || b.createdAt - a.createdAt;
      if (commentSort === "oldest") return a.createdAt - b.createdAt;
      return b.createdAt - a.createdAt;
    });
    return list;
  }, [comments, commentSort]);

  function saveProgress(videoId: string, time: number, duration: number, clear: boolean) {
    setProgress((current) => {
      const next = { ...current };
      if (clear || time < 5) delete next[videoId];
      else next[videoId] = { time, duration };
      writeJson(PROGRESS_KEY, next);
      return next;
    });
  }

  function persistComments(videoId: string, next: CommentItem[]) {
    const stored = readJson<Record<string, CommentItem[]>>(COMMENTS_KEY, {});
    stored[videoId] = next;
    writeJson(COMMENTS_KEY, stored);
    setComments(next);
  }

  function closePlayer() {
    const player = youtubeRef.current;
    const current = playingRef.current;
    if (player && current) {
      try {
        saveProgress(current.video_id, player.getCurrentTime(), player.getDuration() || current.duration || 0, false);
      } catch {
        /* ignore */
      }
    }
    destroyPlayer();
    setPlaying(null);
  }

  function resetToList() {
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setContentCategoryFilter(null);
    setSnsGroup("all");
    setSnsPlatform("all");
    setSnsMedia("all");
    setSnsMembers([]);
    setSnsGroupOnly(null);
    setViewingSns(null);
    setYear("all");
    setQuery("");
    setSearchOpen(false);
    setSort("newest");
    setYearOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    closePlayer();
  }

  function selectSection(next: SectionTab) {
    setSection(next);
    setQuery("");
    setSearchOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
    setViewingSns(null);
    closePlayer();
  }

  function selectSnsAll() {
    setSnsGroup("all");
    setSnsMembers([]);
    setSnsGroupOnly(null);
    setViewingSns(null);
  }

  function selectSnsGroup(next: GroupFilter) {
    setSnsGroup(next);
    setSnsMembers([]);
    setSnsGroupOnly(null);
    setViewingSns(null);
  }

  function selectSnsMember(name: string) {
    setSnsGroupOnly(null);
    setSnsMembers((current) => toggleMemberName(current, name));
    setViewingSns(null);
  }

  function selectSnsGroupOnly(next: Exclude<GroupFilter, "all">) {
    setSnsMembers([]);
    setSnsGroup(next);
    setSnsGroupOnly((current) => (current === next ? null : next));
    setViewingSns(null);
  }

  function selectAll() {
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setFavoritesOnly(false);
    setRecentOnly(false);
    closePlayer();
  }

  function selectContentAll() {
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setContentCategoryFilter(null);
    setFavoritesOnly(false);
    setRecentOnly(false);
    closePlayer();
  }

  function selectContentGroup(next: GroupFilter) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentGroup(next);
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentCategoryFilter(null);
    closePlayer();
  }

  function selectContentMember(name: string) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentGroupOnly(null);
    setContentMembers((current) => toggleMemberName(current, name));
    closePlayer();
  }

  function selectContentGroupOnly(next: Exclude<GroupFilter, "all">) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentMembers([]);
    setContentGroup(next);
    setContentGroupOnly((current) => (current === next ? null : next));
    closePlayer();
  }

  function selectContentBucket(next: ContentBucket) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentBucket(next);
    setContentCategoryFilter(null);
    closePlayer();
  }

  function selectContentCategory(name: string) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentCategoryFilter((current) => (current === name ? null : name));
    closePlayer();
  }

  function selectFavorites() {
    setFavoritesOnly(true);
    setRecentOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    closePlayer();
  }

  function selectRecent() {
    setRecentOnly((value) => !value);
    setFavoritesOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    closePlayer();
  }

  function selectGroup(next: GroupFilter) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setGroup(next);
    setMembers([]);
    setGroupOnly(null);
    closePlayer();
  }

  function selectMember(name: string) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setGroupOnly(null);
    setMembers((current) => toggleMemberName(current, name));
    closePlayer();
  }

  function selectGroupOnly(next: Exclude<GroupFilter, "all">) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    setMembers([]);
    setGroup(next);
    setGroupOnly((current) => (current === next ? null : next));
    closePlayer();
  }

  function jumpToBadge(name: string) {
    if (section === "contents") {
      const nextGroup = memberGroup(name);
      if (nextGroup) {
        selectContentMember(name);
        return;
      }
      if (name === "IVE" || name === "KiiiKiii") {
        selectContentGroup(name);
        return;
      }
      setFavoritesOnly(false);
      setRecentOnly(false);
      setContentCategoryFilter(name);
      closePlayer();
      return;
    }
    const nextGroup = memberGroup(name);
    if (nextGroup) {
      setFavoritesOnly(false);
      setRecentOnly(false);
      setGroup(nextGroup);
      setGroupOnly(null);
      setMembers([name]);
      closePlayer();
      return;
    }
    if (name === "IVE" || name === "KiiiKiii") {
      setFavoritesOnly(false);
      setRecentOnly(false);
      setGroup(name);
      setMembers([]);
      setGroupOnly(null);
      closePlayer();
    }
  }

  function rememberRecent(videoId: string) {
    setRecentIds((current) => {
      const next = [videoId, ...current.filter((id) => id !== videoId)].slice(0, 50);
      writeJson(RECENT_KEY, next);
      return next;
    });
  }

  function playVideo(video: Video) {
    resumeRef.current = video.video_id;
    rememberRecent(video.video_id);
    setPlaying(video);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleFavorite(videoId: string) {
    setFavorites((current) => {
      const next = current.includes(videoId) ? current.filter((id) => id !== videoId) : [...current, videoId];
      writeJson(FAVORITES_KEY, next);
      return next;
    });
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
  }

  async function sharePlaying() {
    if (!playing) return;
    const url =
      section === "berriz"
        ? `${window.location.origin}/?v=${playing.video_id}`
        : `${window.location.origin}/?tab=${section}&v=${playing.video_id}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast(true);
    } catch {
      const field = document.createElement("textarea");
      field.value = url;
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
      setToast(true);
    }
  }

  function submitComment(event: React.FormEvent) {
    event.preventDefault();
    if (!playing) return;
    const content = commentText.trim();
    if (!content) return;
    const item: CommentItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      nickname: nickname.trim() || "익명",
      content,
      createdAt: Date.now(),
      likes: 0,
    };
    persistComments(playing.video_id, [item, ...comments]);
    const nextMine = [...myCommentIds, item.id];
    setMyCommentIds(nextMine);
    writeJson(MY_COMMENTS_KEY, nextMine);
    setCommentText("");
  }

  function deleteComment(id: string) {
    if (!playing || !myCommentIds.includes(id)) return;
    persistComments(
      playing.video_id,
      comments.filter((item) => item.id !== id),
    );
  }

  function toggleLike(id: string) {
    if (!playing) return;
    const liked = likedCommentIds.includes(id);
    const nextLiked = liked ? likedCommentIds.filter((item) => item !== id) : [...likedCommentIds, id];
    setLikedCommentIds(nextLiked);
    writeJson(LIKED_COMMENTS_KEY, nextLiked);
    persistComments(
      playing.video_id,
      comments.map((item) =>
        item.id === id ? { ...item, likes: Math.max(0, item.likes + (liked ? -1 : 1)) } : item,
      ),
    );
  }

  const yearLabel = year === "all" ? "전체 연도" : year;
  const focusMode = playing !== null;
  const filterParts = (
    section === "contents"
      ? [
          contentGroup !== "all" ? contentGroup : null,
          contentGroupOnly ? `${contentGroupOnly} 단체` : null,
          contentMembers.length > 0 ? contentMembers.join(" + ") : null,
          bucketLabel(contentBucket),
          contentCategoryFilter,
          query.trim() ? query.trim() : null,
        ]
      : section === "sns"
        ? [
            snsGroup !== "all" ? snsGroup : null,
            snsGroupOnly ? `${snsGroupOnly} 단체` : null,
            snsMembers.length > 0 ? snsMembers.join(" + ") : null,
            snsPlatform !== "all" ? snsPlatform : null,
            snsMedia !== "all" ? (snsMedia === "photo" ? "Photo" : "Video") : null,
            query.trim() ? query.trim() : null,
          ]
        : [
            group !== "all" ? group : null,
            groupOnly ? `${groupOnly} 단체` : null,
            members.length > 0 ? members.join(" + ") : null,
            year !== "all" ? year : null,
            query.trim() ? query.trim() : null,
          ]
  ).filter((part): part is string => Boolean(part));
  const filterActive = filterParts.length > 0;

  function resetFilters() {
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setContentCategoryFilter(null);
    setSnsGroup("all");
    setSnsPlatform("all");
    setSnsMedia("all");
    setSnsMembers([]);
    setSnsGroupOnly(null);
    setYear("all");
    setQuery("");
    setSearchOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
  }

  function clearRecentHistory() {
    if (!window.confirm("최근 시청 기록을 비울까요?")) return;
    setRecentIds([]);
    writeJson(RECENT_KEY, []);
  }

  function clearFavoriteHistory() {
    if (!window.confirm("찜 목록을 비울까요?")) return;
    setFavorites([]);
    writeJson(FAVORITES_KEY, []);
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[var(--bg)] text-[var(--text)]">
      <div className="ambient-glow" aria-hidden="true">
        <span className="ambient-glow-orb ambient-glow-rose" />
        <span className="ambient-glow-orb ambient-glow-sky" />
      </div>
      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-white/10 bg-[#07090E]/72 shadow-[var(--shadow-card)] backdrop-blur-md"
      >
        <div className="relative mx-auto flex min-h-[5rem] w-full max-w-5xl items-center justify-end gap-1 px-6 py-3 sm:min-h-[5.5rem] lg:px-10">
          {searchOpen ? (
            <form
              className="mr-auto flex w-[min(20rem,calc(100%-8.5rem))] items-center sm:absolute sm:left-1/2 sm:mr-0 sm:w-[22rem] sm:-translate-x-1/2"
              onSubmit={(event) => event.preventDefault()}
              role="search"
            >
              <label className="sr-only" htmlFor="title-search">
                검색
              </label>
              <input
                ref={searchInputRef}
                id="title-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-10 min-w-0 flex-1 rounded-l-full border border-r-0 border-slate-200/70 bg-[var(--search-bg)] px-4 text-sm text-[var(--text)] outline-none transition focus:border-slate-400 dark:border-zinc-700/70"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label="검색 닫기"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-r-full border border-slate-200/70 bg-slate-50 text-slate-700 transition duration-200 ease-out hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <CloseMark />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={resetToList}
              className="absolute left-1/2 top-1/2 w-[min(calc(100%-9rem),32rem)] -translate-x-1/2 -translate-y-1/2 text-center"
              aria-label="전지적시청자의시점"
            >
              <span className="relative inline-block text-[1.35rem] font-extrabold tracking-[-0.04em] text-[#0F172A] sm:text-[1.85rem] sm:leading-none dark:text-white">
                전지적시청자의시점
                <span
                  className="absolute -top-0.5 -right-2 h-1.5 w-1.5 rounded-full bg-red-500"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1.5 block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] sm:text-[12px]">
                IVE,KiiiKiii Archiving Site
              </span>
            </button>
          )}
          {searchOpen ? null : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="검색 열기"
              className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-transparent text-slate-700 transition duration-200 ease-out hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <SearchMark />
            </button>
          )}
          <button
            type="button"
            onClick={selectRecent}
            aria-label="최근 시청 기록"
            aria-pressed={recentOnly}
            className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition duration-200 ease-out active:scale-95 ${
              recentOnly
                ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-900 hover:text-white"
                : "border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
            }`}
          >
            <ClockMark />
          </button>
        </div>

        {focusMode ? null : (
          <div className="border-t border-slate-200/70 py-3 dark:border-zinc-700/70">
            <div
              className="mx-auto mb-3 flex w-full max-w-5xl items-center justify-center gap-2 px-6 lg:px-10"
              role="tablist"
              aria-label="상위 메뉴"
            >
              <Chip active={section === "contents"} onClick={() => selectSection("contents")} tone="sky">
                Contents
              </Chip>
              <Chip active={section === "youtube"} onClick={() => selectSection("youtube")} tone="rose">
                Youtube live
              </Chip>
              <Chip active={section === "berriz"} onClick={() => selectSection("berriz")} tone="rose">
                Berriz live
              </Chip>
              <Chip active={section === "sns"} onClick={() => selectSection("sns")} tone="lavender">
                Sns
              </Chip>
            </div>
            {section === "sns" ? (
              <>
                <div
                  className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2.5 px-6 lg:px-10"
                  role="toolbar"
                  aria-label="Sns 그룹, 정렬"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip
                      active={snsGroup === "all" && snsMembers.length === 0 && snsGroupOnly === null}
                      onClick={selectSnsAll}
                      tone="rose"
                    >
                      전체
                    </Chip>
                    <Chip active={snsGroup === "IVE"} onClick={() => selectSnsGroup("IVE")} tone="rose">
                      IVE
                    </Chip>
                    <Chip active={snsGroup === "KiiiKiii"} onClick={() => selectSnsGroup("KiiiKiii")} tone="sky">
                      KiiiKiii
                    </Chip>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
                    <Chip active={sort === "newest"} onClick={() => setSort("newest")} tone="sky">
                      최신순
                    </Chip>
                    <Chip active={sort === "oldest"} onClick={() => setSort("oldest")} tone="emerald">
                      오래된순
                    </Chip>
                  </div>
                </div>
                <div className="mx-auto mt-3 flex w-full max-w-5xl flex-wrap items-center gap-2 px-6 lg:px-10">
                  {SNS_PLATFORMS.map((platform) => (
                    <Chip
                      key={platform.id}
                      active={snsPlatform === platform.id}
                      onClick={() => {
                        setSnsPlatform(platform.id);
                        setViewingSns(null);
                      }}
                      tone={platform.id === "X" ? "sky" : platform.id === "Berriz" ? "emerald" : "rose"}
                    >
                      {platform.label}
                    </Chip>
                  ))}
                </div>
                <div className="mx-auto mt-3 flex w-full max-w-5xl flex-wrap items-center gap-2 px-6 lg:px-10">
                  {SNS_MEDIA.map((media) => (
                    <Chip
                      key={media.id}
                      active={snsMedia === media.id}
                      onClick={() => {
                        setSnsMedia(media.id);
                        setViewingSns(null);
                      }}
                      tone={media.id === "video" ? "sky" : "lavender"}
                    >
                      {media.label}
                    </Chip>
                  ))}
                </div>
                <div className="mx-auto mt-3 w-full max-w-6xl px-6 pb-1 lg:px-10">
                  <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 backdrop-blur-md">
                    <MemberFilterBar
                      group={snsGroup}
                      selected={snsMembers}
                      groupOnly={snsGroupOnly}
                      playing={null}
                      onGroupOnly={selectSnsGroupOnly}
                      onMember={selectSnsMember}
                    />
                  </div>
                </div>
              </>
            ) : section === "contents" ? (
              <>
                <div
                  className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2.5 px-6 lg:px-10"
                  role="toolbar"
                  aria-label="컨텐츠 그룹, 정렬, 검색"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip
                      active={
                        contentGroup === "all" &&
                        contentMembers.length === 0 &&
                        contentGroupOnly === null &&
                        !favoritesOnly &&
                        !recentOnly
                      }
                      onClick={selectContentAll}
                      tone="rose"
                    >
                      전체
                    </Chip>
                    <Chip active={contentGroup === "IVE"} onClick={() => selectContentGroup("IVE")} tone="rose">
                      IVE
                    </Chip>
                    <Chip active={contentGroup === "KiiiKiii"} onClick={() => selectContentGroup("KiiiKiii")} tone="sky">
                      KiiiKiii
                    </Chip>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
                    <Chip active={sort === "newest"} onClick={() => setSort("newest")} tone="sky">
                      최신순
                    </Chip>
                    <Chip active={sort === "oldest"} onClick={() => setSort("oldest")} tone="emerald">
                      오래된순
                    </Chip>
                    <label className="sr-only" htmlFor="content-title-search">
                      컨텐츠 제목 검색
                    </label>
                    <input
                      ref={contentSearchRef}
                      id="content-title-search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="제목 검색"
                      className="h-9 w-[min(100%,11rem)] rounded-full border border-white/10 bg-[var(--search-bg)] px-3 text-sm text-[var(--text)] outline-none transition focus:border-slate-400"
                    />
                    <p className="shrink-0 text-[13px] font-medium tracking-tight text-[var(--text-muted)]" aria-live="polite">
                      총 {filtered.length}개 영상
                    </p>
                  </div>
                </div>
                <div className="mx-auto mt-3 w-full max-w-6xl px-6 pb-1 lg:px-10">
                  <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 backdrop-blur-md">
                    <MemberFilterBar
                      group={contentGroup}
                      selected={contentMembers}
                      groupOnly={contentGroupOnly}
                      playing={playing}
                      onGroupOnly={selectContentGroupOnly}
                      onMember={selectContentMember}
                    />
                  </div>
                </div>
                <div className="mx-auto mt-3 flex w-full max-w-5xl flex-wrap items-center gap-2 px-6 lg:px-10">
                  {CONTENT_BUCKETS.map((bucket) => (
                    <Chip
                      key={bucket.id}
                      active={contentBucket === bucket.id}
                      onClick={() => selectContentBucket(bucket.id)}
                      tone={
                        bucket.id === "album"
                          ? "lavender"
                          : bucket.id === "original"
                            ? "sky"
                            : bucket.id === "stage"
                              ? "emerald"
                              : "rose"
                      }
                    >
                      {bucket.label}
                    </Chip>
                  ))}
                </div>
                {contentBucket !== "all" ? (
                  <div className="mx-auto mt-3 w-full max-w-5xl px-6 lg:px-10">
                    <div className="rounded-2xl border border-white/15 bg-white/[0.04] px-3 py-3 backdrop-blur-md">
                      <div
                        ref={categorySlideRef}
                        className="category-slide flex items-center gap-2 overflow-x-auto pb-1"
                      >
                        {contentCategories.map((name) => (
                          <Chip
                            key={name}
                            active={contentCategoryFilter === name}
                            onClick={() => selectContentCategory(name)}
                            tone={
                              contents.find((item) => item.category === name)?.group === "KiiiKiii" ? "sky" : "rose"
                            }
                          >
                            {name}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <>
            <div
              className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2.5 px-6 md:grid md:grid-cols-[1fr_auto_1fr] lg:px-10"
              role="toolbar"
              aria-label="전체, 찜, 정렬, 연도"
            >
              <div className="flex items-center gap-2 justify-self-start">
                <Chip
                  active={group === "all" && members.length === 0 && groupOnly === null && !favoritesOnly && !recentOnly}
                  onClick={selectAll}
                  tone="rose"
                >
                  전체
                </Chip>
                <Chip active={favoritesOnly} onClick={selectFavorites} ariaLabel="찜 모아보기" tone="gold">
                  <StarMark />
                </Chip>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Chip active={sort === "newest"} onClick={() => setSort("newest")} tone="sky">
                  최신순
                </Chip>
                <Chip active={sort === "oldest"} onClick={() => setSort("oldest")} tone="emerald">
                  오래된순
                </Chip>
              </div>
              <div ref={yearMenuRef} className="relative justify-self-end">
                <Chip
                  active={year !== "all"}
                  onClick={() => setYearOpen((open) => !open)}
                  ariaExpanded={yearOpen}
                  tone="lavender"
                >
                  {yearLabel} ▾
                </Chip>
                {yearOpen ? (
                  <div
                    className="surface-card absolute top-[calc(100%+0.4rem)] right-0 z-40 min-w-[8.5rem] overflow-hidden rounded-2xl border py-1 shadow-[var(--shadow-card)]"
                    role="menu"
                    aria-label="연도 선택"
                  >
                    <YearOption
                      active={year === "all"}
                      onClick={() => {
                        setYear("all");
                        setYearOpen(false);
                      }}
                    >
                      전체 연도
                    </YearOption>
                    {YEAR_TABS.map((item) => (
                      <YearOption
                        key={item}
                        active={year === item}
                        onClick={() => {
                          setYear(item);
                          setYearOpen(false);
                        }}
                      >
                        {item}
                      </YearOption>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mx-auto mt-3 w-full max-w-6xl px-6 pb-1 lg:px-10">
              <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-4 backdrop-blur-md">
                <div className="mb-3.5 grid grid-cols-2 gap-4 border-b border-white/10 pb-3.5">
                  <GroupTile
                    title="IVE"
                    tone="ive"
                    tag="GROUP LIVE · 06"
                    active={group === "IVE"}
                    lit={videoHasSignature(playing, "IVE")}
                    onClick={() => selectGroup("IVE")}
                  />
                  <GroupTile
                    title="KiiiKiii"
                    tone="kiki"
                    tag="GROUP LIVE · 05"
                    active={group === "KiiiKiii"}
                    lit={videoHasSignature(playing, "KiiiKiii")}
                    onClick={() => selectGroup("KiiiKiii")}
                  />
                </div>
                <MemberFilterBar
                  group={group}
                  selected={members}
                  groupOnly={groupOnly}
                  playing={playing}
                  onGroupOnly={selectGroupOnly}
                  onMember={selectMember}
                />
              </div>
            </div>
              </>
            )}
          </div>
        )}
      </header>

      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-6 py-6 lg:px-10">
        {playing ? (
          <div className="relative mb-6">
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,6.5fr)_minmax(0,3.5fr)]">
              <section
                className="surface-card overflow-hidden rounded-2xl border shadow-[var(--shadow-card)]"
                aria-label="재생 중인 영상"
              >
                <div className="aspect-video bg-black">
                  <div ref={playerHostRef} title={playing.title} className="h-full w-full" />
                </div>
                <div className="space-y-3 px-5 py-4">
                    <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">{playing.title}</h2>
                    <div className="flex flex-wrap items-center gap-2">
                      {(memberNames(playing).length > 0
                        ? memberNames(playing)
                        : [playing.group ?? "그룹"]
                      ).map((name) => (
                        <SignatureBadge key={name} name={name} lit onClick={() => jumpToBadge(name)} />
                      ))}
                      <span className="text-[12px] text-[var(--text-muted)]">{formatDate(playing.date)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(playing.video_id)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition active:scale-95 ${
                          favoriteSet.has(playing.video_id)
                            ? "border-amber-200 bg-amber-50 text-amber-600"
                            : "border-slate-200/70 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                        }`}
                      >
                        ★ 찜하기
                      </button>
                      <button
                        type="button"
                        onClick={sharePlaying}
                        aria-label="공유"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        🔗 공유
                      </button>
                      <a
                        href={`https://www.youtube.com/watch?v=${playing.video_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        [유튜브에서 직접 보기 ↗]
                      </a>
                    </div>
                    <div className="border-t border-slate-200/70 pt-4 dark:border-zinc-700/70">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold tracking-tight">
                          댓글 {comments.length}
                        </h3>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              ["newest", "최신순"],
                              ["oldest", "오래된순"],
                              ["likes", "좋아요순"],
                            ] as const
                          ).map(([value, label]) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setCommentSort(value)}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                                commentSort === value
                                  ? "bg-slate-900 text-white hover:bg-slate-900 hover:text-white"
                                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="mb-3 text-[12px] text-[var(--text-muted)]">
                        로그인 없이 닉네임만 입력하면 바로 댓글을 남길 수 있어요 ✨
                      </p>
                      <form onSubmit={submitComment} className="mb-4 space-y-2">
                        <input
                          value={nickname}
                          onChange={(event) => setNickname(event.target.value)}
                          placeholder="닉네임"
                          className="h-10 w-full rounded-xl border border-slate-200/70 bg-[var(--search-bg)] px-3 text-sm outline-none focus:border-slate-400 dark:border-zinc-700/70"
                        />
                        <div className="flex gap-2">
                          <input
                            value={commentText}
                            onChange={(event) => setCommentText(event.target.value)}
                            placeholder="댓글 내용"
                            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200/70 bg-[var(--search-bg)] px-3 text-sm outline-none focus:border-slate-400 dark:border-zinc-700/70"
                          />
                          <button
                            type="submit"
                            className="h-10 shrink-0 rounded-xl bg-slate-900 px-4 text-[13px] font-medium text-white dark:bg-white dark:text-slate-900"
                          >
                            등록
                          </button>
                        </div>
                      </form>
                      <ul className="space-y-3">
                        {sortedComments.map((item) => {
                          const liked = likedCommentIds.includes(item.id);
                          const mine = myCommentIds.includes(item.id);
                          return (
                            <li key={item.id} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-zinc-800/70">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[12px] font-semibold text-[var(--text)]">{item.nickname}</p>
                                {mine ? (
                                  <button
                                    type="button"
                                    onClick={() => deleteComment(item.id)}
                                    aria-label="댓글 삭제"
                                    className="text-[11px] text-[var(--text-muted)] hover:text-rose-500"
                                  >
                                    삭제
                                  </button>
                                ) : null}
                              </div>
                              <p className="mt-1 text-[13px] leading-5 text-[var(--text-secondary)]">{item.content}</p>
                              <button
                                type="button"
                                onClick={() => toggleLike(item.id)}
                                className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] ${
                                  liked
                                    ? "bg-sky-50 font-semibold text-sky-600"
                                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                                }`}
                              >
                                👍 {item.likes}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
              </section>

              <aside className="relative min-h-[22rem] lg:min-h-0 lg:self-stretch">
                  <div className="surface-card flex h-full max-h-[36rem] flex-col overflow-hidden rounded-2xl border shadow-[var(--shadow-card)] lg:absolute lg:inset-0 lg:max-h-none">
                    <div className="border-b border-slate-200/70 px-3 py-2 dark:border-zinc-700/70">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="min-w-0 truncate text-[12px] font-semibold tracking-tight text-[var(--text)]">
                          재생목록 · ▶ {watchLabel}
                        </h2>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[11px] text-[var(--text-secondary)]">자동재생</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={autoplayNext}
                            aria-label="자동재생"
                            onClick={() => setAutoplayNext((value) => !value)}
                            className={`relative h-5 w-9 rounded-full transition ${
                              autoplayNext
                                ? playingTone === "ive"
                                  ? "bg-rose-400"
                                  : "bg-sky-400"
                                : "bg-slate-300 dark:bg-zinc-600"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition ${
                                autoplayNext ? "left-[1.125rem]" : "left-0.5"
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-1 overflow-x-auto">
                        {playlistTabs.map((tab) => {
                          const active = playlistTab === tab;
                          return (
                            <button
                              key={tab}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setPlaylistTab(tab)}
                              className={`sig-tab inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-zinc-400 transition-all duration-300 ${
                                active || tab === protagonistName(playing, members) ? "is-lit" : ""
                              }`}
                              style={{
                                ["--sig-color" as string]: contentCategory(playing)
                                  ? signatureColor(playing.group ?? tab)
                                  : signatureColor(tab),
                              }}
                            >
                              <span className="sig-dot h-1.5 w-1.5 rounded-full bg-zinc-500" aria-hidden="true" />
                              {tab}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
                      {playlist.map((video) => {
                        const active = video.video_id === playing.video_id;
                        const saved = progress[video.video_id];
                        const ratio =
                          saved && (saved.duration || video.duration)
                            ? Math.min(100, (saved.time / (saved.duration || video.duration || 1)) * 100)
                            : 0;
                        return (
                          <li key={video.video_id}>
                            <button
                              type="button"
                              onClick={() => playVideo(video)}
                              className={`flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition ${
                                active
                                  ? playingTone === "ive"
                                    ? "bg-rose-50 dark:bg-rose-500/15"
                                    : "bg-sky-50 dark:bg-sky-500/15"
                                  : "hover:bg-slate-50 dark:hover:bg-zinc-800"
                              }`}
                            >
                              <span className="relative aspect-video w-[136px] shrink-0 overflow-hidden rounded-lg bg-slate-100">
                                <ThumbnailImage video={video} className="h-full w-full object-cover" />
                                <span className="absolute top-1/2 left-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white">
                                  <PlayMark small />
                                </span>
                                <WatchProgress ratio={ratio} color={protagonistColor(video, members)} />
                              </span>
                              <span className="min-w-0">
                                <span className="line-clamp-2 text-[15px] leading-snug font-medium text-[var(--text)]">
                                  {active ? "▶ " : ""}
                                  {video.title}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
              </aside>
            </div>
          </div>
        ) : null}

        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-[13px] font-medium tracking-tight text-[var(--text-muted)]" aria-live="polite">
              {section === "sns"
                ? filterActive
                  ? `${filterParts.join(" · ")} · 총 ${filteredSns.length}개`
                  : `총 ${filteredSns.length}개`
                : section === "contents"
                  ? filterActive
                    ? `${filterParts.join(" · ")} · 총 ${filtered.length}개 영상`
                    : `총 ${filtered.length}개 영상`
                  : filterActive
                    ? `${filterParts.join(" · ")} · 총 ${filtered.length}개`
                    : `${filtered.length}개 영상`}
            </p>
            {filterActive ? (
              <button
                type="button"
                onClick={resetFilters}
                className="shrink-0 rounded-full border border-slate-200/70 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                초기화 ↺
              </button>
            ) : null}
          </div>
          {recentOnly || favoritesOnly ? (
            <button
              type="button"
              onClick={recentOnly ? clearRecentHistory : clearFavoriteHistory}
              className="shrink-0 text-[11px] font-medium text-slate-400 transition hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
            >
              기록 비우기
            </button>
          ) : null}
        </div>

        {section === "sns" ? (
          filteredSns.length === 0 ? (
            <p className="surface-card rounded-2xl border border-dashed px-6 py-16 text-center text-sm text-[var(--text-secondary)]">
              조건에 맞는 게시물이 없습니다.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {filteredSns.map((post) => {
                const names = memberNames(post);
                return (
                  <li key={post.id}>
                    <article className="video-card surface-card group block w-full rounded-2xl border p-2.5 text-left shadow-[var(--shadow-card)]">
                      <button type="button" onClick={() => setViewingSns(post)} className="block w-full text-left">
                        <div className="relative aspect-video overflow-hidden rounded-2xl bg-[var(--bg-elevated)]">
                          {post.thumbnail_url ? (
                            <img
                              src={post.thumbnail_url}
                              alt=""
                              loading="lazy"
                              className="video-thumb h-full w-full object-cover"
                            />
                          ) : post.embed_url ? (
                            <iframe
                              src={post.embed_url}
                              title={post.title}
                              className="pointer-events-none h-full w-full"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
                              {post.platform}
                            </div>
                          )}
                          <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium tracking-tight text-white backdrop-blur-md">
                            {post.group} · {post.platform}
                          </span>
                          {isRecent(post.date, today) ? (
                            <span className="absolute top-2.5 right-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-rose-500 shadow-sm">
                              NEW
                            </span>
                          ) : null}
                          {post.media_type === "video" ? (
                            <span className="video-play pointer-events-none absolute top-1/2 left-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
                              <PlayMark />
                            </span>
                          ) : null}
                        </div>
                        <h2 className="mt-3.5 line-clamp-2 min-h-[2.75rem] px-1 text-[15px] leading-[1.375rem] font-semibold tracking-tight text-[var(--text)] sm:text-base sm:leading-6">
                          {post.title}
                        </h2>
                      </button>
                      <p className="mt-1.5 px-1 pb-1 text-[12px] tracking-tight text-[var(--text-muted)]">
                        # {names.length > 0 ? names.join(", ") : snsMemberLabel(post)} · {formatDate(post.date)}
                      </p>
                    </article>
                  </li>
                );
              })}
            </ul>
          )
        ) : filtered.length === 0 ? (
          <p className="surface-card rounded-2xl border border-dashed px-6 py-16 text-center text-sm text-[var(--text-secondary)]">
            조건에 맞는 영상이 없습니다.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {filtered.map((video) => {
              const duration = formatDuration(video.duration);
              const saved = progress[video.video_id];
              const ratio =
                saved && (saved.duration || video.duration)
                  ? Math.min(100, (saved.time / (saved.duration || video.duration || 1)) * 100)
                  : 0;
              const category = contentCategory(video);
              const badges =
                memberNames(video).length > 0 ? memberNames(video) : [video.group ?? "그룹"];
              return (
                <li key={`${video.video_id}-${category ?? "berriz"}`}>
                  <article className="video-card surface-card group block w-full rounded-2xl border p-2.5 text-left shadow-[var(--shadow-card)]">
                    <button type="button" onClick={() => playVideo(video)} className="block w-full text-left">
                      <div className="relative aspect-video overflow-hidden rounded-2xl bg-[var(--bg-elevated)]">
                        <ThumbnailImage
                          video={video}
                          loading="lazy"
                          className="video-thumb h-full w-full object-cover"
                        />
                        <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium tracking-tight text-white backdrop-blur-md">
                          {category ?? (section === "youtube" ? "Youtube live" : "Berriz live")}
                        </span>
                        {isRecent(video.date, today) ? (
                          <span className="absolute top-2.5 right-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-rose-500 shadow-sm">
                            NEW
                          </span>
                        ) : null}
                        <span className="video-play pointer-events-none absolute top-1/2 left-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
                          <PlayMark />
                        </span>
                        {duration ? (
                          <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 text-xs tabular-nums text-white">
                            {duration}
                          </span>
                        ) : null}
                        <WatchProgress
                          ratio={ratio}
                          color={protagonistColor(video, section === "contents" ? contentMembers : members)}
                        />
                      </div>
                      <h2 className="mt-3.5 line-clamp-2 min-h-[2.75rem] px-1 text-[15px] leading-[1.375rem] font-semibold tracking-tight text-[var(--text)] sm:text-base sm:leading-6">
                        {video.title}
                      </h2>
                    </button>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1">
                      {badges.map((name) => (
                        <SignatureBadge
                          key={name}
                          name={name}
                          lit={playing?.video_id === video.video_id}
                          onClick={() => jumpToBadge(name)}
                        />
                      ))}
                    </div>
                    <p className="mt-0.5 px-1 pb-1 text-[12px] tracking-tight text-[var(--text-muted)]">
                      {video.group ?? "기타"} · {formatDate(video.date)}
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <footer className="relative z-10 mt-8 border-t border-slate-200/70 dark:border-white/10">
        <div className="mx-auto max-w-5xl px-6 py-8 text-center lg:px-10">
          {lastUpdated ? (
            <p className="mb-1 text-[11px] tracking-tight text-[var(--text-muted)]">
              Last Updated {formatDate(lastUpdated)}
            </p>
          ) : null}
          <p className="text-[12px] tracking-tight text-[var(--text-muted)]">
            본 사이트는 비영리를 목적으로 운영하는 팬 페이지입니다. © STARSHIP Entertainment. All rights reserved.
          </p>
        </div>
      </footer>

      {toast ? (
        <div className="toast-in fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-[13px] font-medium text-white shadow-lg">
          링크가 복사되었습니다
        </div>
      ) : null}

      {viewingSns ? (
        <SnsViewer post={viewingSns} onClose={() => setViewingSns(null)} />
      ) : null}
    </div>
  );
}

function SnsViewer({ post, onClose }: { post: SnsPost; onClose: () => void }) {
  const media = snsMediaSrc(post);
  const names = memberNames(post);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={post.title}
      onClick={onClose}
    >
      <div
        className="surface-card relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-[var(--shadow-card)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <span className="rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium tracking-tight text-white">
            {post.group} · {post.platform}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            <CloseMark />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-black">
          {post.media_type === "video" && post.video_id ? (
            <div className="aspect-video">
              <iframe
                src={`https://www.youtube.com/embed/${post.video_id}?autoplay=1&rel=0`}
                title={post.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
          ) : post.media_type === "video" && isLocalVideo(media) ? (
            <video src={media ?? undefined} controls autoPlay playsInline className="mx-auto max-h-[52vh] w-full bg-black" />
          ) : post.media_type === "video" && post.embed_url ? (
            <iframe src={post.embed_url} title={post.title} className="h-[52vh] w-full bg-black" />
          ) : media ? (
            <img src={media} alt={post.title} className="mx-auto max-h-[52vh] w-full object-contain" />
          ) : post.embed_url ? (
            <iframe src={post.embed_url} title={post.title} className="h-[52vh] w-full bg-black" />
          ) : (
            <p className="px-6 py-16 text-center text-sm text-zinc-400">미리보기를 불러올 수 없습니다.</p>
          )}
        </div>
        <div className="shrink-0 space-y-3 px-5 py-4">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">{post.title}</h2>
          {post.caption && post.caption !== post.title ? (
            <p className="whitespace-pre-wrap text-[13px] leading-5 text-[var(--text-secondary)]">{post.caption}</p>
          ) : null}
          <p className="text-[12px] tracking-tight text-[var(--text-muted)]">
            # {names.length > 0 ? names.join(", ") : snsMemberLabel(post)} · {formatDate(post.date)}
          </p>
          <a
            href={post.post_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            [원본 게시물에서 보기 ↗]
          </a>
        </div>
      </div>
    </div>
  );
}

function GroupTile({
  title,
  tone,
  tag,
  active,
  lit = false,
  onClick,
}: {
  title: string;
  tone: Tone;
  tag: string;
  active: boolean;
  lit?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-lit={lit ? "true" : "false"}
      onClick={onClick}
      className={`group-tile flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-5 py-2.5 text-zinc-200 transition-all duration-300 ${
        tone === "ive" ? "group-tile-ive" : "group-tile-kiki"
      }`}
    >
      <span className="flex items-center gap-2 text-[22px] font-extrabold">
        <span className="group-dot h-3 w-3 rounded-full bg-zinc-500" aria-hidden="true" />
        {title}
      </span>
      <span className="font-mono text-xs tracking-widest text-zinc-500">{tag}</span>
    </button>
  );
}

function MemberPill({
  name,
  active,
  lit = false,
  onClick,
  color,
  ariaLabel,
}: {
  name: string;
  active: boolean;
  lit?: boolean;
  onClick: () => void;
  color?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      data-lit={lit ? "true" : "false"}
      onClick={onClick}
      className="member-pill inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[16px] font-medium whitespace-nowrap text-zinc-400 transition-all duration-300"
      style={{ ["--member-color" as string]: color ?? signatureColor(name) }}
    >
      <span className="member-dot h-2 w-2 rounded-full bg-zinc-500" aria-hidden="true" />
      {name}
    </button>
  );
}

function MemberFilterBar({
  group,
  selected,
  groupOnly,
  playing,
  onGroupOnly,
  onMember,
}: {
  group: GroupFilter;
  selected: string[];
  groupOnly: GroupOnlyFilter;
  playing: Video | null;
  onGroupOnly: (group: Exclude<GroupFilter, "all">) => void;
  onMember: (name: string) => void;
}) {
  const showIve = group === "all" || group === "IVE";
  const showKiki = group === "all" || group === "KiiiKiii";
  return (
    <div className="flex items-center justify-between gap-2 overflow-x-auto">
      {showIve ? (
        <>
          <MemberPill
            name="단체"
            ariaLabel="IVE 단체"
            color={signatureColor("IVE")}
            active={groupOnly === "IVE"}
            lit={Boolean(playing && videoHasSignature(playing, "IVE") && isGroupLive(playing))}
            onClick={() => onGroupOnly("IVE")}
          />
          {IVE_MEMBERS.map((name) => (
            <MemberPill
              key={name}
              name={name}
              active={selected.includes(name)}
              lit={videoHasSignature(playing, name)}
              onClick={() => onMember(name)}
            />
          ))}
        </>
      ) : null}
      {showIve && showKiki ? <span className="h-6 w-px shrink-0 bg-white/10" aria-hidden="true" /> : null}
      {showKiki ? (
        <>
          <MemberPill
            name="단체"
            ariaLabel="KiiiKiii 단체"
            color={signatureColor("KiiiKiii")}
            active={groupOnly === "KiiiKiii"}
            lit={Boolean(playing && videoHasSignature(playing, "KiiiKiii") && isGroupLive(playing))}
            onClick={() => onGroupOnly("KiiiKiii")}
          />
          {KIIIKIII_MEMBERS.map((name) => (
            <MemberPill
              key={name}
              name={name}
              active={selected.includes(name)}
              lit={videoHasSignature(playing, name)}
              onClick={() => onMember(name)}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

function SignatureBadge({
  name,
  lit = false,
  onClick,
}: {
  name: string;
  lit?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-lit={lit ? "true" : "false"}
      onClick={onClick}
      className="sig-badge inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[12px] font-medium text-zinc-400 transition-all duration-300"
      style={{ ["--sig-color" as string]: signatureColor(name) === "#A1A1AA" ? "#94A3B8" : signatureColor(name) }}
    >
      <span className="sig-dot h-1.5 w-1.5 rounded-full bg-zinc-500" aria-hidden="true" />
      # {name}
    </button>
  );
}

const CHIP_LIT = {
  rose: "border-rose-400/70 bg-rose-500/[0.15] text-rose-200 hover:border-rose-400/70 hover:bg-rose-500/[0.15] hover:text-rose-200",
  gold: "border-amber-300/70 bg-amber-400/[0.15] text-amber-200 hover:border-amber-300/70 hover:bg-amber-400/[0.15] hover:text-amber-200",
  sky: "border-sky-400/70 bg-sky-400/[0.15] text-sky-200 hover:border-sky-400/70 hover:bg-sky-400/[0.15] hover:text-sky-200",
  emerald:
    "border-emerald-400/70 bg-emerald-400/[0.15] text-emerald-200 hover:border-emerald-400/70 hover:bg-emerald-400/[0.15] hover:text-emerald-200",
  moon: "border-white/60 bg-white/[0.12] text-white hover:border-white/60 hover:bg-white/[0.12] hover:text-white",
  lavender:
    "border-purple-400/70 bg-purple-500/[0.15] text-purple-200 hover:border-purple-400/70 hover:bg-purple-500/[0.15] hover:text-purple-200",
} as const;

const CHIP_IDLE = {
  rose: "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-rose-400/70 hover:bg-rose-500/[0.15] hover:text-rose-200",
  gold: "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-amber-300/70 hover:bg-amber-400/[0.15] hover:text-amber-200",
  sky: "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-sky-400/70 hover:bg-sky-400/[0.15] hover:text-sky-200",
  emerald:
    "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-emerald-400/70 hover:bg-emerald-400/[0.15] hover:text-emerald-200",
  moon: "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/60 hover:bg-white/[0.12] hover:text-white",
  lavender:
    "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-purple-400/70 hover:bg-purple-500/[0.15] hover:text-purple-200",
} as const;

function Chip({
  active,
  onClick,
  children,
  ariaExpanded,
  ariaLabel,
  tone = "moon",
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaExpanded?: boolean;
  ariaLabel?: string;
  tone?: keyof typeof CHIP_LIT;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-2.5 rounded-full border px-5 py-1.5 text-[15px] font-semibold whitespace-nowrap shadow-none backdrop-blur-md transition duration-200 ease-out active:scale-95 ${
        active ? CHIP_LIT[tone] : CHIP_IDLE[tone]
      }`}
    >
      {children}
    </button>
  );
}

function YearOption({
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
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center px-3 py-2 text-left text-[13px] transition ${
        active
          ? "bg-slate-100 font-semibold text-slate-900 dark:bg-zinc-800 dark:text-zinc-50"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function WatchProgress({ ratio, color }: { ratio: number; color: string }) {
  if (ratio <= 0) return null;
  return (
    <span className="absolute right-0 bottom-0 left-0 h-[2.5px] bg-black/20">
      <span
        className="block h-full"
        style={{ width: `${ratio}%`, background: color, boxShadow: `0 0 8px ${color}` }}
      />
    </span>
  );
}

function StarMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M12 3.4 14.6 9l6.2.6-4.7 4.1 1.4 6.1L12 16.8 6.5 19.8l1.4-6.1L3.2 9.6 9.4 9 12 3.4Z" />
    </svg>
  );
}

function ClockMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.2L15 14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SearchMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" strokeLinecap="round" />
    </svg>
  );
}

function CloseMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  );
}

function PlayMark({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? "ml-px h-2.5 w-2.5" : "ml-0.5 h-5 w-5"} fill="currentColor" aria-hidden="true">
      <path d="M8 6.8v10.4L18 12 8 6.8Z" />
    </svg>
  );
}

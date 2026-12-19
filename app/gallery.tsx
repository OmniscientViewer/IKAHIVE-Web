"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export type Video = {
  date: string | null;
  title: string;
  member: string | null;
  group: string | null;
  video_id: string;
  duration: number | null;
  thumbnail_url: string | null;
  group_live?: boolean;
  published_at?: string | null;
  description?: string | null;
  shorts?: boolean;
  url?: string | null;
};

export type ContentVideo = Video & {
  category: string;
};

export type NoticePost = {
  date: string | null;
  title: string;
  text: string;
  group: string | null;
  post_id: string;
  thumbnail_url: string | null;
  url: string;
  published_text?: string | null;
  published_at?: string | null;
};

export type SectionTab = "contents" | "shorts" | "youtube" | "berriz";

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
const PAGE_SIZE = 24;
const INITIAL_VISIBLE = 40;
const LAST_VISIT_KEY = "archive-last-visit";
const PREV_VISIT_SESSION_KEY = "archive-prev-visit";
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
type ContentBucket = "all" | "mv" | "stage" | "original" | "album" | "other" | "notice";
type GroupOnlyFilter = "IVE" | "KiiiKiii" | null;
type FeedKind = "notice" | "live" | "shorts" | "content";
type FeedFilter = "all" | FeedKind;
type FeedItem =
  | { kind: "video"; video: Video; tab: SectionTab; label: string; publishedAt: string | null }
  | { kind: "notice"; notice: NoticePost; publishedAt: string | null };

const FEED_FILTERS: Array<{ id: FeedFilter; label: string }> = [
  { id: "all", label: "전체" },
  { id: "notice", label: "Notice" },
  { id: "live", label: "Live" },
  { id: "shorts", label: "Shorts" },
  { id: "content", label: "Contents" },
];

const CONTENT_BUCKETS: Array<{ id: ContentBucket; label: string }> = [
  { id: "all", label: "전체" },
  { id: "mv", label: "MV" },
  { id: "stage", label: "Stage" },
  { id: "original", label: "Original contents" },
  { id: "album", label: "Album" },
  { id: "other", label: "Etc" },
  { id: "notice", label: "Notice" },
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

const THUMB_QUALITIES = ["maxresdefault", "sddefault", "hqdefault"] as const;

function youtubeThumbnail(videoId: string, quality: (typeof THUMB_QUALITIES)[number]): string {
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}

function youtubeIdFromThumb(url: string): string | null {
  const match = url.match(/\/vi\/([^/]+)\//);
  return match?.[1] ?? null;
}

function isYoutubeThumb(url: string): boolean {
  return /(?:i\d?\.ytimg\.com|img\.youtube\.com)\//.test(url);
}

function hqThumbFromSrc(src: string, videoId: string | null): string {
  if (src.includes("maxresdefault.jpg")) return src.replace("maxresdefault.jpg", "hqdefault.jpg");
  if (src.includes("sddefault.jpg")) return src.replace("sddefault.jpg", "hqdefault.jpg");
  if (videoId) return youtubeThumbnail(videoId, "hqdefault");
  return src;
}

function swapDummyThumb(img: HTMLImageElement, videoId: string | null): string | null {
  if (img.naturalWidth <= 0 || img.naturalWidth > 120) return null;
  const current = img.currentSrc || img.src;
  if (current.includes("/hqdefault.jpg")) return null;
  const next = hqThumbFromSrc(current, videoId ?? youtubeIdFromThumb(current));
  if (!next || next === current) return null;
  img.src = next;
  return next;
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
  const [src, setSrc] = useState(() => video.thumbnail_url || youtubeThumbnail(video.video_id, "maxresdefault"));
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setSrc(video.thumbnail_url || youtubeThumbnail(video.video_id, "maxresdefault"));
  }, [video.video_id, video.thumbnail_url]);
  const applyDummySwap = (img: HTMLImageElement) => {
    const next = swapDummyThumb(img, video.video_id);
    if (next) setSrc(next);
  };
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img?.complete) applyDummySwap(img);
  }, [src, video.video_id]);
  const fallbackOnError = () => {
    setSrc((current) =>
      current.includes("maxresdefault.jpg")
        ? current.replace("maxresdefault.jpg", "sddefault.jpg")
        : hqThumbFromSrc(current, video.video_id),
    );
  };
  return (
    <img
      ref={imgRef}
      src={src}
      alt=""
      loading={loading}
      className={className}
      onError={fallbackOnError}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth <= 120) {
          applyDummySwap(event.currentTarget);
        }
      }}
    />
  );
}

function NoticeThumb({ notice, className }: { notice: NoticePost; className?: string }) {
  const source = notice.thumbnail_url;
  const videoId = source ? youtubeIdFromThumb(source) : null;
  const [src, setSrc] = useState(source);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setSrc(source);
  }, [source]);
  const applyDummySwap = (img: HTMLImageElement) => {
    if (!videoId && !(src && isYoutubeThumb(src))) return;
    const next = swapDummyThumb(img, videoId);
    if (next) setSrc(next);
  };
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img?.complete) applyDummySwap(img);
  }, [src, videoId]);
  if (src) {
    return (
      <img
        ref={imgRef}
        src={src}
        alt=""
        className={className ?? "h-full w-full object-cover"}
        onError={() => {
          if (videoId) setSrc(youtubeThumbnail(videoId, "hqdefault"));
        }}
        onLoad={(event) => {
          if (event.currentTarget.naturalWidth <= 120) {
            applyDummySwap(event.currentTarget);
          }
        }}
      />
    );
  }
  const [first, second] = noticePreviewLines(notice.text || notice.title);
  return (
    <span className={`notice-thumb ${className ?? ""}`.trim()}>
      <span className="notice-thumb-copy">
        <span>{first}</span>
        {second ? <span>{second}</span> : null}
      </span>
    </span>
  );
}

function FeedThumb({ item }: { item: FeedItem }) {
  const kind = feedKind(item);
  const group = feedGroup(item);
  return (
    <span className="feed-thumb">
      {item.kind === "notice" ? (
        <NoticeThumb notice={item.notice} />
      ) : (
        <ThumbnailImage video={item.video} className="h-full w-full object-cover" />
      )}
      <span className="feed-badge-slot">
        <TypeCapsule kind={kind} iconOnly />
      </span>
      {group ? (
        <span className={`feed-team feed-team-${group === "IVE" ? "ive" : "kiki"}`} aria-label={group}>
          <span className="feed-team-dot" aria-hidden="true" />
        </span>
      ) : null}
    </span>
  );
}

function NoticeViewer({ notice, onClose }: { notice: NoticePost; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copyNoticeText() {
    try {
      await navigator.clipboard.writeText(notice.text);
    } catch {
      const field = document.createElement("textarea");
      field.value = notice.text;
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="surface-card mb-6 overflow-hidden rounded-2xl border" aria-label="공지">
      <div className={`notice-viewer-media ${notice.thumbnail_url ? "" : "is-text"}`.trim()}>
        <NoticeThumb notice={notice} className="h-full w-full object-cover" />
      </div>
      <div className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <TypeCapsule kind="notice" label="Notice" />
          {notice.group === "IVE" || notice.group === "KiiiKiii" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-zinc-200">
              <span
                className={`h-1.5 w-1.5 rounded-full ${notice.group === "IVE" ? "bg-sky-300" : "bg-pink-300"}`}
                aria-hidden="true"
              />
              {notice.group}
            </span>
          ) : null}
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">{noticeTitle(notice)}</h2>
        <p className="whitespace-pre-wrap text-[13px] leading-6 text-zinc-300">{notice.text}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyNoticeText}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            {copied ? "복사됨 ✓" : "본문 복사"}
          </button>
          <a
            href={notice.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            유튜브 원문 보기 ↗
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--text-muted)]">
          <span>{formatDate(notice.date)}</span>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-200">
            목록으로
          </button>
        </div>
      </div>
    </section>
  );
}

function DescriptionText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className="whitespace-pre-wrap text-[13px] leading-6 text-zinc-300">
      {parts.map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={`${part}-${index}`}
            href={part}
            target="_blank"
            rel="noreferrer"
            className="break-all text-zinc-100 underline-offset-2 hover:underline"
          >
            {part}
          </a>
        ) : (
          <span key={`${index}-${part.slice(0, 12)}`}>{part}</span>
        ),
      )}
    </p>
  );
}

function MegaphoneMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2.2 6.1h1.7l5.2-2.7c.5-.3 1.1.1 1.1.6v8c0 .5-.6.9-1.1.6L3.9 9.9H2.2c-.4 0-.7-.3-.7-.7V6.8c0-.4.3-.7.7-.7Zm9.3-.4c.8.5 1.3 1.3 1.3 2.3s-.5 1.8-1.3 2.3V5.7ZM4.4 10.4l.7 2.3c.1.4-.1.8-.5.9l-.7.2c-.4.1-.8-.1-.9-.5L2.3 11c.7-.1 1.4-.3 2.1-.6Z"
      />
    </svg>
  );
}

function ShortsMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" aria-hidden="true">
      <path fill="currentColor" d="M8.7 1.4 3.8 8.6h3.1L6.6 14.6l5.6-8.1H9.1L8.7 1.4Z" />
    </svg>
  );
}

function LiveMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" aria-hidden="true">
      <circle cx="8" cy="8" r="1.5" fill="currentColor" />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        d="M4.4 4.4a5.1 5.1 0 0 0 0 7.2M11.6 4.4a5.1 5.1 0 0 1 0 7.2M2.6 2.6a7.6 7.6 0 0 0 0 10.8M13.4 2.6a7.6 7.6 0 0 1 0 10.8"
      />
    </svg>
  );
}

function PlayCapsuleMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2.2 3.2h11.6c.5 0 .9.4.9.9v7.8c0 .5-.4.9-.9.9H2.2c-.5 0-.9-.4-.9-.9V4.1c0-.5.4-.9.9-.9Zm1.1 1.3v1.2h1.3V4.5H3.3Zm8.1 0v1.2h1.3V4.5h-1.3ZM3.3 10.3v1.2h1.3v-1.2H3.3Zm8.1 0v1.2h1.3v-1.2h-1.3ZM6.4 5.5v5L10.6 8 6.4 5.5Z"
      />
    </svg>
  );
}

function TypeCapsule({
  kind,
  label,
  iconOnly = false,
}: {
  kind: FeedKind;
  label?: string;
  iconOnly?: boolean;
}) {
  return (
    <span className={`type-capsule type-capsule-${kind}${iconOnly ? " is-icon" : ""}`} aria-label={label ?? kind}>
      {kind === "notice" ? <MegaphoneMark /> : null}
      {kind === "live" ? <LiveMark /> : null}
      {kind === "shorts" ? <ShortsMark /> : null}
      {kind === "content" ? <PlayCapsuleMark /> : null}
      {iconOnly ? null : label}
    </span>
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

function formatCount(value: number): string {
  return value.toLocaleString("ko-KR");
}

function yearsFrom(videos: Array<{ date: string | null }>): string[] {
  const years = new Set<string>();
  for (const video of videos) {
    if (video.date && /^\d{4}/.test(video.date)) years.add(video.date.slice(0, 4));
  }
  return [...years].sort((left, right) => right.localeCompare(left));
}

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized = hasZone
    ? trimmed
    : /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? `${trimmed}T00:00:00+09:00`
      : /^\d{4}-\d{2}-\d{2}T/.test(trimmed)
        ? `${trimmed}+09:00`
        : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function kstIsoDate(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs));
}

function noticePublishedAt(notice: NoticePost, nowMs: number): string | null {
  if (notice.published_at) return notice.published_at;
  const text = notice.published_text?.trim().toLowerCase() ?? "";
  if (/just now|방금/.test(text)) return new Date(nowMs).toISOString();
  const match = text.match(/(\d+)\s*(second|minute|hour|day|초|분|시간|일)/);
  if (match) {
    const count = Number(match[1]);
    const unit = match[2];
    const delta =
      unit.startsWith("day") || unit === "일"
        ? count * 86_400_000
        : unit.startsWith("hour") || unit === "시간"
          ? count * 3_600_000
          : unit.startsWith("minute") || unit === "분"
            ? count * 60_000
            : count * 1_000;
    return new Date(nowMs - delta).toISOString();
  }
  return notice.date ? `${notice.date}T00:00:00+09:00` : null;
}

function withinLastDay(publishedAt: string | null, date: string | null, today: string, nowMs: number): boolean {
  const stamp = parseTime(publishedAt);
  if (stamp != null) return nowMs - stamp <= 86_400_000 && stamp <= nowMs + 60_000;
  return date === today;
}

function feedSortValue(item: FeedItem): number {
  return parseTime(item.publishedAt) ?? 0;
}

function collectTodayFeed(
  contents: ContentVideo[],
  youtubeLives: Video[],
  videos: Video[],
  notices: NoticePost[],
  feedTimes: Record<string, string>,
  today: string,
  nowMs: number,
): FeedItem[] {
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  const kstToday = kstIsoDate(nowMs) || today;
  for (const notice of notices) {
    const publishedAt = noticePublishedAt(notice, nowMs);
    if (!withinLastDay(publishedAt, notice.date, kstToday, nowMs) || seen.has(notice.post_id)) continue;
    seen.add(notice.post_id);
    items.push({ kind: "notice", notice, publishedAt });
  }
  const push = (video: Video, tab: SectionTab, label: string) => {
    const publishedAt =
      feedTimes[video.video_id] ?? video.published_at ?? (video.date ? `${video.date}T00:00:00+09:00` : null);
    if (!withinLastDay(publishedAt, video.date, kstToday, nowMs) || seen.has(video.video_id)) return;
    seen.add(video.video_id);
    items.push({ kind: "video", video, tab, label, publishedAt });
  };
  for (const video of uniqueByVideoId(contents)) {
    push(video, isShortVideo(video) ? "shorts" : "contents", isShortVideo(video) ? "Shorts" : "Contents");
  }
  for (const video of youtubeLives) push(video, "youtube", "Youtube live");
  for (const video of videos) push(video, "berriz", "Berriz live");
  return items.sort((left, right) => feedSortValue(right) - feedSortValue(left));
}

function formatRelativeTime(publishedAt: string | null, nowMs: number): string {
  const stamp = parseTime(publishedAt);
  if (stamp == null) return "오늘";
  const diff = Math.max(0, nowMs - stamp);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "방금 전";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  return "24시간 전";
}

function isShortVideo(video: Video): boolean {
  return video.shorts === true;
}

function isOfficialSection(section: SectionTab): boolean {
  return section === "contents" || section === "shorts";
}

function feedMembers(item: FeedItem): string[] {
  if (item.kind === "notice") return [];
  return memberNames(item.video);
}

function feedPeopleLabel(item: FeedItem): { mode: "members" | "group"; names: string[] } {
  if (item.kind === "notice") {
    return { mode: "group", names: [item.notice.group === "KiiiKiii" ? "KiiiKiii" : "IVE"] };
  }
  const names = memberNames(item.video);
  if (names.length === 1 || names.length === 2) return { mode: "members", names };
  return { mode: "group", names: [item.video.group === "KiiiKiii" ? "KiiiKiii" : item.video.group ?? "IVE"] };
}

function feedKind(item: FeedItem): FeedKind {
  if (item.kind === "notice") return "notice";
  if (item.tab === "youtube" || item.tab === "berriz") return "live";
  if (isShortVideo(item.video)) return "shorts";
  return "content";
}

function feedGroup(item: FeedItem): "IVE" | "KiiiKiii" | null {
  const group = item.kind === "notice" ? item.notice.group : item.video.group;
  if (group === "IVE" || group === "KiiiKiii") return group;
  return null;
}

function noticePreviewLines(text: string): [string, string] {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/^\[?📢\]?$/.test(line));
  return [lines[0] ?? "Notice", lines[1] ?? ""];
}

function noticeTitle(notice: NoticePost): string {
  const [first] = noticePreviewLines(notice.text || notice.title);
  return first;
}

function feedHashtags(title: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const match of title.matchAll(/#([^\s#]+)/g)) {
    const tag = match[1];
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

function feedBodyTitle(title: string): string {
  const cleaned = title
    .replace(/#[^\s#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[0-9A-Za-z가-힣]/.test(cleaned) ? cleaned : "";
}

function feedSourceLabel(item: FeedItem): string {
  if (item.kind === "notice") return "Notice";
  return item.label;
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

function parseMembersParam(value: string | null): string[] {
  if (!value) return [];
  const known = new Set<string>([...IVE_MEMBERS, ...KIIIKIII_MEMBERS]);
  return value
    .split(",")
    .map((name) => name.trim())
    .filter((name) => known.has(name));
}

function syncArchiveUrl({
  videoId,
  tab,
  group,
  members,
  year,
  query,
}: {
  videoId: string | null;
  tab: SectionTab;
  group: GroupFilter;
  members: string[];
  year: string;
  query: string;
}) {
  const url = new URL(window.location.href);
  if (videoId) url.searchParams.set("v", videoId);
  else url.searchParams.delete("v");
  url.searchParams.set("tab", tab);
  if (group === "IVE" || group === "KiiiKiii") url.searchParams.set("group", group);
  else url.searchParams.delete("group");
  if (members.length > 0) url.searchParams.set("member", members.join(","));
  else url.searchParams.delete("member");
  if (year && year !== "all") url.searchParams.set("year", year);
  else url.searchParams.delete("year");
  if (query.trim()) url.searchParams.set("q", query.trim());
  else url.searchParams.delete("q");
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, "", next);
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
  notices,
  feedTimes,
  initialVideoId,
  initialTab,
  initialGroup,
  initialMembers,
  initialYear,
  initialQuery,
  today,
  nowIso,
  lastUpdated,
}: {
  videos: Video[];
  contents: ContentVideo[];
  youtubeLives: Video[];
  notices: NoticePost[];
  feedTimes: Record<string, string>;
  initialVideoId: string | null;
  initialTab: SectionTab;
  initialGroup: "IVE" | "KiiiKiii" | null;
  initialMembers: string[];
  initialYear: string;
  initialQuery: string;
  today: string;
  nowIso: string;
  lastUpdated: string | null;
}) {
  const initialContent =
    contents.find((video) => video.video_id === initialVideoId) ?? null;
  const initialBerriz = videos.find((video) => video.video_id === initialVideoId) ?? null;
  const initialYoutube = youtubeLives.find((video) => video.video_id === initialVideoId) ?? null;
  const [section, setSection] = useState<SectionTab>(() => {
    if (initialTab === "contents" || initialTab === "shorts" || initialTab === "youtube" || initialTab === "berriz") {
      if (initialTab !== "berriz" || initialBerriz || !initialContent) return initialTab;
    }
    if (initialContent && !initialBerriz && !initialYoutube) {
      return isShortVideo(initialContent) ? "shorts" : "contents";
    }
    if (initialYoutube && !initialBerriz) return "youtube";
    return "berriz";
  });
  const officialInitial = initialTab === "contents" || initialTab === "shorts";
  const restoredMembers = initialMembers.filter((name) => memberGroup(name));
  const restoredGroup =
    initialGroup ??
    (restoredMembers[0] ? memberGroup(restoredMembers[0]) : null) ??
    "all";
  const [group, setGroup] = useState<GroupFilter>(officialInitial ? "all" : restoredGroup);
  const [members, setMembers] = useState<string[]>(officialInitial ? [] : restoredMembers);
  const [groupOnly, setGroupOnly] = useState<GroupOnlyFilter>(
    !officialInitial && restoredGroup !== "all" && restoredMembers.length === 0 ? restoredGroup : null,
  );
  const [contentGroup, setContentGroup] = useState<GroupFilter>(officialInitial ? restoredGroup : "all");
  const [contentBucket, setContentBucket] = useState<ContentBucket>("all");
  const [contentCategoryFilter, setContentCategoryFilter] = useState<string | null>(null);
  const [contentMembers, setContentMembers] = useState<string[]>(officialInitial ? restoredMembers : []);
  const [contentGroupOnly, setContentGroupOnly] = useState<GroupOnlyFilter>(
    officialInitial && restoredGroup !== "all" && restoredMembers.length === 0 ? restoredGroup : null,
  );
  const [year, setYear] = useState(initialYear || "all");
  const [query, setQuery] = useState(initialQuery);
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));
  const [sort, setSort] = useState<SortOrder>("newest");
  const [yearOpen, setYearOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [playing, setPlaying] = useState<Video | null>(
    () => initialBerriz ?? initialYoutube ?? initialContent,
  );
  const [viewingNotice, setViewingNotice] = useState<NoticePost | null>(null);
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
  const yearMenuRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!searchOpen) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [searchOpen]);

  const uniqueContents = useMemo(() => uniqueByVideoId(contents), [contents]);
  const officialContents = useMemo(() => uniqueContents.filter((video) => !isShortVideo(video)), [uniqueContents]);
  const officialShorts = useMemo(() => uniqueContents.filter((video) => isShortVideo(video)), [uniqueContents]);
  const liveVideos = section === "youtube" ? youtubeLives : section === "shorts" ? officialShorts : section === "contents" ? officialContents : videos;
  const catalog = isOfficialSection(section) ? (section === "shorts" ? officialShorts : officialContents) : liveVideos;
  const [nowMs, setNowMs] = useState(() => Date.parse(nowIso) || Date.now());
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [feedOpen, setFeedOpen] = useState(true);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [visitNewCount, setVisitNewCount] = useState(0);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const feedStripRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const todayFeed = useMemo(
    () => collectTodayFeed(contents, youtubeLives, videos, notices, feedTimes, today, nowMs),
    [contents, youtubeLives, videos, notices, feedTimes, today, nowMs],
  );
  const visibleFeed = useMemo(
    () => (feedFilter === "all" ? todayFeed : todayFeed.filter((item) => feedKind(item) === feedFilter)),
    [feedFilter, todayFeed],
  );
  const visibleNotices = useMemo(() => {
    if (section !== "contents" || contentBucket !== "notice") return [];
    const needle = query.trim().toLowerCase();
    return notices.filter((notice) => {
      if (contentGroup !== "all" && notice.group !== contentGroup) return false;
      if (year !== "all" && !notice.date?.startsWith(year)) return false;
      if (!needle) return true;
      return `${notice.title} ${notice.text}`.toLowerCase().includes(needle);
    });
  }, [section, contentBucket, notices, contentGroup, year, query]);
  const yearOptions = useMemo(
    () =>
      yearsFrom(
        section === "contents" && contentBucket === "notice"
          ? notices
          : isOfficialSection(section)
            ? catalog
            : liveVideos,
      ),
    [section, contentBucket, notices, catalog, liveVideos],
  );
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
    const official = isOfficialSection(section);
    syncArchiveUrl({
      videoId: playing?.video_id ?? null,
      tab: section,
      group: official ? contentGroup : group,
      members: official ? contentMembers : members,
      year,
      query,
    });
  }, [playing, section, group, members, contentGroup, contentMembers, year, query]);

  useEffect(() => {
    function applyUrlState() {
      const params = new URLSearchParams(window.location.search);
      const nextTab = params.get("tab");
      const tab: SectionTab =
        nextTab === "contents" || nextTab === "shorts" || nextTab === "youtube" || nextTab === "berriz"
          ? nextTab
          : "berriz";
      const nextMembers = parseMembersParam(params.get("member"));
      const nextGroupRaw = params.get("group");
      const nextGroup: GroupFilter =
        nextGroupRaw === "IVE" || nextGroupRaw === "KiiiKiii"
          ? nextGroupRaw
          : nextMembers[0]
            ? (memberGroup(nextMembers[0]) ?? "all")
            : "all";
      const official = tab === "contents" || tab === "shorts";
      setSection(tab);
      if (official) {
        setContentGroup(nextGroup);
        setContentMembers(nextMembers);
        setContentGroupOnly(nextGroup !== "all" && nextMembers.length === 0 ? nextGroup : null);
        setGroup("all");
        setMembers([]);
        setGroupOnly(null);
      } else {
        setGroup(nextGroup);
        setMembers(nextMembers);
        setGroupOnly(nextGroup !== "all" && nextMembers.length === 0 ? nextGroup : null);
        setContentGroup("all");
        setContentMembers([]);
        setContentGroupOnly(null);
      }
      setYear(params.get("year") || "all");
      const nextQuery = params.get("q") ?? "";
      setQuery(nextQuery);
      setSearchOpen(Boolean(nextQuery));
      const videoId = params.get("v");
      if (!videoId) {
        setPlaying(null);
        return;
      }
      const found =
        videos.find((item) => item.video_id === videoId) ??
        youtubeLives.find((item) => item.video_id === videoId) ??
        contents.find((item) => item.video_id === videoId) ??
        null;
      setPlaying(found);
    }
    window.addEventListener("popstate", applyUrlState);
    return () => window.removeEventListener("popstate", applyUrlState);
  }, [videos, youtubeLives, contents]);

  useEffect(() => {
    let previous = 0;
    try {
      const sessionPrev = sessionStorage.getItem(PREV_VISIT_SESSION_KEY);
      if (sessionPrev) {
        previous = Date.parse(sessionPrev) || 0;
      } else {
        const stored = localStorage.getItem(LAST_VISIT_KEY);
        previous = Date.parse(stored ?? "") || 0;
        if (stored) sessionStorage.setItem(PREV_VISIT_SESSION_KEY, stored);
      }
    } catch {
      previous = 0;
    }
    if (previous) {
      const seen = new Set<string>();
      let count = 0;
      const consider = (video: Video) => {
        if (seen.has(video.video_id)) return;
        seen.add(video.video_id);
        const stamp = parseTime(
          feedTimes[video.video_id] ?? video.published_at ?? (video.date ? `${video.date}T00:00:00+09:00` : null),
        );
        if (stamp != null && stamp > previous) count += 1;
      };
      uniqueByVideoId(contents).forEach(consider);
      youtubeLives.forEach(consider);
      videos.forEach(consider);
      setVisitNewCount(count);
    }
    try {
      localStorage.setItem(LAST_VISIT_KEY, new Date().toISOString());
    } catch {
      /* ignore quota / private mode */
    }
  }, [contents, youtubeLives, videos, feedTimes]);

  useEffect(() => {
    setDescriptionOpen(false);
  }, [playing?.video_id]);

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
  }, [yearOpen, searchOpen, playing]);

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
    if (isOfficialSection(section)) {
      if (section === "contents" && contentBucket === "notice") return [];
      const room = section === "shorts" ? officialShorts : officialContents;
      const source = contentCategoryFilter
        ? room.filter((video) => video.category === contentCategoryFilter)
        : contentBucket === "all" || section === "shorts"
          ? room
          : room.filter((video) => classifyContent(video) === contentBucket);
      const list = source.filter((video) => {
        if (recentOnly && !recentIds.includes(video.video_id)) return false;
        if (favoritesOnly && !favoriteSet.has(video.video_id)) return false;
        if (contentGroup !== "all" && video.group !== contentGroup) return false;
        if (contentGroupOnly && (video.group !== contentGroupOnly || !isGroupLive(video))) return false;
        if (year !== "all" && !video.date?.startsWith(year)) return false;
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
    officialContents,
    officialShorts,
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

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
  }, [
    section,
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
    recentOnly,
  ]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((current) => current + PAGE_SIZE);
        }
      },
      { rootMargin: "480px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length, visibleNotices.length, section, contentBucket]);

  useEffect(() => {
    const total = section === "contents" && contentBucket === "notice" ? visibleNotices.length : filtered.length;
    if (visibleCount >= total) return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setVisibleCount((current) => Math.min(total, current + INITIAL_VISIBLE));
    };
    const canIdle = typeof window.requestIdleCallback === "function";
    const handle = canIdle ? window.requestIdleCallback(bump, { timeout: 500 }) : window.setTimeout(bump, 80);
    return () => {
      cancelled = true;
      if (canIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [visibleCount, filtered.length, visibleNotices.length, section, contentBucket]);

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
    setViewingNotice(null);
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
    setYear("all");
    setYearOpen(false);
    setContentBucket("all");
    setContentCategoryFilter(null);
    closePlayer();
  }

  function scrollFeed(direction: -1 | 1) {
    const strip = feedStripRef.current;
    if (!strip) return;
    strip.scrollBy({ left: direction * strip.clientWidth, behavior: "smooth" });
  }

  function focusArchiveMember(name: string, item: FeedItem) {
    closePlayer();
    const nextSection = item.kind === "video" ? item.tab : "contents";
    setSection(nextSection);
    setContentBucket("all");
    setContentCategoryFilter(null);
    setQuery("");
    setSearchOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    const nextGroup = memberGroup(name);
    if (isOfficialSection(nextSection)) {
      setContentGroupOnly(null);
      if (nextGroup) setContentGroup(nextGroup);
      setContentMembers([name]);
    } else {
      setGroupOnly(null);
      if (nextGroup) setGroup(nextGroup);
      setMembers([name]);
    }
    window.setTimeout(() => {
      document.getElementById("archive-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  }

  function selectContentGroup(next: GroupFilter) {
    setFavoritesOnly(false);
    setRecentOnly(false);
    if (contentGroup === next && contentMembers.length === 0) {
      setContentGroup("all");
      setContentMembers([]);
      setContentGroupOnly(null);
      setContentCategoryFilter(null);
      closePlayer();
      return;
    }
    setContentGroup(next);
    setContentMembers([]);
    setContentGroupOnly(next === "all" ? null : next);
    setContentCategoryFilter(null);
    closePlayer();
  }

  function selectContentMember(name: string) {
    const nextGroup = memberGroup(name);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setContentGroupOnly(null);
    if (nextGroup) setContentGroup(nextGroup);
    setContentMembers((current) => {
      const currentGroup = current[0] ? memberGroup(current[0]) : null;
      if (nextGroup && currentGroup && currentGroup !== nextGroup) return [name];
      return toggleMemberName(current, name);
    });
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
    setFavoritesOnly((value) => !value);
    setRecentOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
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
    if (group === next && members.length === 0) {
      setGroup("all");
      setMembers([]);
      setGroupOnly(null);
      closePlayer();
      return;
    }
    setGroup(next);
    setMembers([]);
    setGroupOnly(next === "all" ? null : next);
    closePlayer();
  }

  function selectMember(name: string) {
    const nextGroup = memberGroup(name);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setGroupOnly(null);
    if (nextGroup) setGroup(nextGroup);
    setMembers((current) => {
      const currentGroup = current[0] ? memberGroup(current[0]) : null;
      if (nextGroup && currentGroup && currentGroup !== nextGroup) return [name];
      return toggleMemberName(current, name);
    });
    closePlayer();
  }

  function jumpToBadge(name: string) {
    if (isOfficialSection(section)) {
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
      selectGroup(name);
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
    setViewingNotice(null);
    setPlaying(video);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const adjacentVideos = useMemo(() => {
    if (!playing) return { prev: null as Video | null, next: null as Video | null };
    const index = filtered.findIndex((video) => video.video_id === playing.video_id);
    if (index < 0) return { prev: null, next: null };
    return {
      prev: index > 0 ? filtered[index - 1] : null,
      next: index < filtered.length - 1 ? filtered[index + 1] : null,
    };
  }, [playing, filtered]);

  function playAdjacentVideo(direction: -1 | 1) {
    const next = direction < 0 ? adjacentVideos.prev : adjacentVideos.next;
    if (next) playVideo(next);
  }

  function playFeedItem(item: FeedItem) {
    setQuery("");
    setSearchOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
    if (item.kind === "notice") {
      destroyPlayer();
      setPlaying(null);
      setSection("contents");
      setContentBucket("notice");
      setViewingNotice(item.notice);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (section !== item.tab) setSection(item.tab);
    playVideo(item.video);
  }

  function toggleFavorite(videoId: string) {
    setFavorites((current) => {
      const next = current.includes(videoId) ? current.filter((id) => id !== videoId) : [...current, videoId];
      writeJson(FAVORITES_KEY, next);
      return next;
    });
  }

  async function sharePlaying() {
    if (!playing) return;
    const url = window.location.href;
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
  const focusMode = playing !== null || viewingNotice !== null;
  const filterParts = (
    isOfficialSection(section)
      ? [
          contentGroup !== "all" ? contentGroup : null,
          contentGroupOnly ? `${contentGroupOnly} 단체` : null,
          contentMembers.length > 0 ? contentMembers.join(" + ") : null,
          bucketLabel(contentBucket),
          contentCategoryFilter,
          year !== "all" ? year : null,
          favoritesOnly ? "찜" : null,
          query.trim() ? query.trim() : null,
        ]
        : [
            group !== "all" ? group : null,
            groupOnly ? `${groupOnly} 단체` : null,
            members.length > 0 ? members.join(" + ") : null,
            year !== "all" ? year : null,
            favoritesOnly ? "찜" : null,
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
    setYear("all");
    setQuery("");
    setSearchOpen(false);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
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
        className="sticky top-0 z-30 border-b border-white/10 bg-black shadow-[var(--shadow-card)]"
      >
        <div className="relative mx-auto flex w-full max-w-5xl items-center justify-center px-4 pt-6 pb-5 sm:px-6 sm:pt-[1.9rem] sm:pb-[1.7rem]">
          <button
            type="button"
            onClick={resetToList}
            className="flex w-[min(100%,24rem)] flex-col items-center"
            aria-label="IKHIVE - IVE,KiiiKiii Archiving Site"
          >
            <span className="relative block aspect-[810/230] w-[min(100%,10.25rem)] overflow-hidden bg-black sm:w-[18.5rem]">
              <img
                src="/logo.png"
                alt=""
                className="pointer-events-none absolute top-[-99.13%] left-[-32.1%] h-auto w-[165.93%] max-w-none select-none"
              />
            </span>
            <span className="mt-2 whitespace-nowrap text-[13px] font-medium tracking-[0.08em] text-[#E4EAF2] sm:text-[16px] sm:tracking-[0.2em]">
              IVE,KiiiKiii Archiving Site
            </span>
          </button>
        </div>
      </header>

        {focusMode ? null : (
          <div className="relative z-20 border-b border-white/10 bg-black pb-4">
            <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
              {todayFeed.length > 0 ? (
                <section className="pt-5" aria-label="Today's feed">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="shrink-0 text-[15px] font-medium tracking-[0.16em] text-zinc-500">Today's feed</p>
                      {visitNewCount > 0 ? (
                        <span className="rounded-full border border-amber-200/30 bg-amber-300/10 px-2 py-0.5 text-[11px] font-medium tracking-tight text-amber-100">
                          방문 이후 새 떡밥 {visitNewCount}건
                        </span>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
                      {FEED_FILTERS.map((filter, index) => (
                        <span key={filter.id} className="flex items-center gap-1.5">
                          {index > 0 ? <span className="text-[12px] text-zinc-500">·</span> : null}
                          <button
                            type="button"
                            aria-pressed={feedFilter === filter.id}
                            onClick={() => setFeedFilter(filter.id)}
                            className={`feed-mini-chip ${feedFilter === filter.id ? "is-active" : ""}`}
                          >
                            {filter.label}
                          </button>
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => setFeedOpen((open) => !open)}
                        className="feed-mini-chip ml-1"
                        aria-expanded={feedOpen}
                      >
                        {feedOpen ? "접기" : "펼치기"}
                      </button>
                      <button type="button" className="feed-nav-btn" aria-label="이전 피드" onClick={() => scrollFeed(-1)}>
                        ‹
                      </button>
                      <button type="button" className="feed-nav-btn" aria-label="다음 피드" onClick={() => scrollFeed(1)}>
                        ›
                      </button>
                    </div>
                  </div>
                  {feedOpen ? (
                    visibleFeed.length > 0 ? (
                      <div className="today-feed" ref={feedStripRef}>
                        {visibleFeed.map((item) => {
                          const key = item.kind === "notice" ? item.notice.post_id : `${item.tab}-${item.video.video_id}`;
                          const rawTitle = item.kind === "notice" ? noticeTitle(item.notice) : item.video.title;
                          const title = feedBodyTitle(rawTitle);
                          const tags = feedHashtags(rawTitle);
                          const kind = feedKind(item);
                          const people = feedPeopleLabel(item);
                          return (
                            <div
                              key={key}
                              className={`today-feed-card today-feed-card-${kind} shrink-0 transition hover:border-white/20`}
                            >
                              <button
                                type="button"
                                onClick={() => playFeedItem(item)}
                                className="today-feed-thumb-btn"
                                aria-label={rawTitle}
                              >
                                <FeedThumb item={item} />
                              </button>
                              <div className="today-feed-body">
                                {title || tags.length > 0 ? (
                                  <div className="today-feed-head">
                                    {title ? (
                                      <button
                                        type="button"
                                        onClick={() => playFeedItem(item)}
                                        className="today-feed-title"
                                      >
                                        {title}
                                      </button>
                                    ) : null}
                                    {tags.length > 0 ? (
                                      <div className="today-feed-tags">
                                        {tags.map((tag) => (
                                          <span key={tag} className="today-feed-tag">
                                            #{tag}
                                          </span>
                                        ))}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                                <div className="today-feed-foot">
                                  <div className="today-feed-people">
                                    {people.mode === "members"
                                      ? people.names.map((name) => (
                                          <button
                                            key={name}
                                            type="button"
                                            onClick={() => focusArchiveMember(name, item)}
                                            className="today-feed-chip"
                                          >
                                            {name}
                                          </button>
                                        ))
                                      : people.names.map((name) => (
                                          <span key={name} className="today-feed-chip is-group">
                                            {name}
                                          </span>
                                        ))}
                                  </div>
                                  <div className="today-feed-meta">
                                    <TypeCapsule kind={kind} label={feedSourceLabel(item)} />
                                    <span className="today-feed-time">{formatRelativeTime(item.publishedAt, nowMs)}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="py-3 text-[12px] text-zinc-600">해당 항목이 없습니다</p>
                    )
                  ) : null}
                </section>
              ) : null}
              <div id="archive-explorer" className="flex justify-center pt-6 pb-5" role="tablist" aria-label="상위 메뉴">
                <div className="segmented-tabs inline-flex rounded-full p-1">
                  <SegmentTab active={section === "contents"} onClick={() => selectSection("contents")}>
                    Contents
                  </SegmentTab>
                  <SegmentTab active={section === "shorts"} onClick={() => selectSection("shorts")}>
                    Shorts
                  </SegmentTab>
                  <SegmentTab active={section === "youtube"} onClick={() => selectSection("youtube")}>
                    Youtube live
                  </SegmentTab>
                  <SegmentTab active={section === "berriz"} onClick={() => selectSection("berriz")}>
                    Berriz live
                  </SegmentTab>
                </div>
              </div>
              <GroupMemberPanel
                group={isOfficialSection(section) ? contentGroup : group}
                selected={isOfficialSection(section) ? contentMembers : members}
                playing={playing}
                onGroup={isOfficialSection(section) ? selectContentGroup : selectGroup}
                onMember={isOfficialSection(section) ? selectContentMember : selectMember}
              />
              {section === "contents" ? (
                <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="컨텐츠 분류">
                  {CONTENT_BUCKETS.map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-pressed={contentBucket === bucket.id}
                      onClick={() => selectContentBucket(bucket.id)}
                      className={`toolbar-text ${contentBucket === bucket.id ? "is-active" : ""}`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <div
                className="archive-toolbar mt-3 flex flex-wrap items-center gap-2"
                role="toolbar"
                aria-label="정렬, 연도, 검색"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <div ref={yearMenuRef} className="relative">
                    <button
                      type="button"
                      aria-expanded={yearOpen}
                      onClick={() => setYearOpen((open) => !open)}
                      className={`toolbar-text ${year !== "all" ? "is-active" : ""}`}
                    >
                      {yearLabel} ▾
                    </button>
                    {yearOpen ? (
                      <div
                        className="surface-card absolute top-[calc(100%+0.4rem)] left-0 z-40 min-w-[8.5rem] overflow-hidden rounded-xl border py-1"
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
                        {yearOptions.map((item) => (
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
                  {filterActive ? (
                    <button type="button" onClick={resetFilters} className="toolbar-text">
                      ↺ 초기화
                    </button>
                  ) : null}
                </div>
                <div className="ml-auto flex items-center gap-1.5">
                  <div className="sort-toggle" role="group" aria-label="정렬">
                    <button
                      type="button"
                      aria-pressed={sort === "newest"}
                      onClick={() => setSort("newest")}
                      className={sort === "newest" ? "is-active" : ""}
                    >
                      최신순
                    </button>
                    <span aria-hidden="true">|</span>
                    <button
                      type="button"
                      aria-pressed={sort === "oldest"}
                      onClick={() => setSort("oldest")}
                      className={sort === "oldest" ? "is-active" : ""}
                    >
                      오래된순
                    </button>
                  </div>
                  <span className="toolbar-split" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    aria-label="찜 모아보기"
                    aria-pressed={favoritesOnly}
                    onClick={selectFavorites}
                    className={`icon-tool ${favoritesOnly ? "is-active" : ""}`}
                  >
                    <StarMark />
                  </button>
                  <button
                    type="button"
                    aria-label="최근 시청 기록"
                    aria-pressed={recentOnly}
                    onClick={selectRecent}
                    className={`icon-tool ${recentOnly ? "is-active" : ""}`}
                  >
                    <ClockMark />
                  </button>
                  <ExpandableSearch
                    id={section === "contents" ? "content-title-search" : "live-title-search"}
                    label={section === "contents" ? "컨텐츠 제목 검색" : "라이브 제목 검색"}
                    open={searchOpen}
                    query={query}
                    inputRef={searchInputRef}
                    onOpen={() => setSearchOpen(true)}
                    onClose={closeSearch}
                    onQuery={setQuery}
                  />
                  <p className="shrink-0 text-[15px] font-medium tracking-tight text-[var(--text-muted)]" aria-live="polite">
                    총 {formatCount(section === "contents" && contentBucket === "notice" ? visibleNotices.length : filtered.length)}개
                  </p>
                </div>
              </div>
              {section === "contents" && contentBucket !== "all" && contentBucket !== "notice" ? (
                <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {contentCategories.map((name) => (
                      <Chip
                        key={name}
                        size="sm"
                        active={contentCategoryFilter === name}
                        onClick={() => selectContentCategory(name)}
                      >
                        {name}
                      </Chip>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {viewingNotice ? (
          <NoticeViewer notice={viewingNotice} onClose={resetToList} />
        ) : playing ? (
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
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => playAdjacentVideo(-1)}
                        disabled={!adjacentVideos.prev}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        ◀ 이전 영상
                      </button>
                      <button
                        type="button"
                        onClick={() => playAdjacentVideo(1)}
                        disabled={!adjacentVideos.next}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/70 bg-slate-50 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700/70 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        다음 영상 ▶
                      </button>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.02]">
                      <button
                        type="button"
                        onClick={() => setDescriptionOpen((open) => !open)}
                        aria-expanded={descriptionOpen}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-[13px] font-medium text-zinc-200"
                      >
                        <span>설명란 원문 보기 {descriptionOpen ? "▴" : "▾"}</span>
                      </button>
                      {descriptionOpen ? (
                        <div className="border-t border-white/10 px-3 py-3">
                          {playing.description?.trim() ? (
                            <DescriptionText text={playing.description} />
                          ) : (
                            <p className="text-[13px] text-[var(--text-muted)]">저장된 설명란이 없습니다.</p>
                          )}
                        </div>
                      ) : null}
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
                                <span className="line-clamp-2 text-[16px] leading-snug font-medium text-[var(--text)]">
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

        {filterActive || recentOnly || favoritesOnly ? (
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {filterActive ? (
                <p className="truncate text-[14px] font-medium tracking-tight text-[var(--text-muted)]">
                  {filterParts.join(" · ")}
                </p>
              ) : null}
            </div>
            {recentOnly || favoritesOnly ? (
              <button
                type="button"
                onClick={recentOnly ? clearRecentHistory : clearFavoriteHistory}
                className="shrink-0 text-[13px] font-medium text-slate-400 transition hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              >
                기록 비우기
              </button>
            ) : null}
          </div>
        ) : null}

        {section === "contents" && contentBucket === "notice" ? (
          visibleNotices.length === 0 ? (
            <EmptyArchive
              favoritesOnly={favoritesOnly}
              recentOnly={recentOnly}
              onShowAll={resetFilters}
              fallback="조건에 맞는 공지가 없습니다."
            />
          ) : (
            <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {visibleNotices.slice(0, visibleCount).map((notice) => (
                <li key={notice.post_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(null);
                      setViewingNotice(notice);
                    }}
                    className="video-card surface-card group block w-full rounded-2xl border p-2.5 text-left shadow-[var(--shadow-card)]"
                  >
                    <div className="relative aspect-video overflow-hidden rounded-2xl bg-[var(--bg-elevated)]">
                      <NoticeThumb notice={notice} className="h-full w-full object-cover" />
                      <span className="absolute top-2.5 left-2.5">
                        <TypeCapsule kind="notice" label="Notice" />
                      </span>
                    </div>
                    <h2 className="mt-3.5 line-clamp-2 min-h-[3rem] px-1 text-[16px] leading-6 font-semibold tracking-tight text-[var(--text)] sm:text-[17px] sm:leading-[1.55rem]">
                      {noticeTitle(notice)}
                    </h2>
                    <p className="mt-0.5 px-1 pb-1 text-[13px] tracking-tight text-[var(--text-muted)] sm:text-[14px]">
                      {notice.group ?? "그룹"} · {formatDate(notice.date)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : filtered.length === 0 ? (
          <EmptyArchive
            favoritesOnly={favoritesOnly}
            recentOnly={recentOnly}
            onShowAll={resetFilters}
            fallback="조건에 맞는 영상이 없습니다."
          />
        ) : (
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {filtered.slice(0, visibleCount).map((video) => {
              const duration = formatDuration(video.duration);
              const saved = progress[video.video_id];
              const ratio =
                saved && (saved.duration || video.duration)
                  ? Math.min(100, (saved.time / (saved.duration || video.duration || 1)) * 100)
                  : 0;
              const badges =
                memberNames(video).length > 0 ? memberNames(video) : [video.group ?? "그룹"];
              return (
                <li key={video.video_id}>
                  <article
                    className={`video-card surface-card group block w-full rounded-2xl border p-2.5 text-left shadow-[var(--shadow-card)] ${
                      section === "youtube" || section === "berriz" ? "video-card-live" : ""
                    }`}
                  >
                    <button type="button" onClick={() => playVideo(video)} className="block w-full text-left">
                      <div className="relative aspect-video overflow-hidden rounded-2xl bg-[var(--bg-elevated)]">
                        <ThumbnailImage
                          video={video}
                          loading="lazy"
                          className="video-thumb h-full w-full object-cover"
                        />
                        <span className="absolute top-2.5 left-2.5">
                          <TypeCapsule
                            kind={
                              section === "youtube" || section === "berriz"
                                ? "live"
                                : isShortVideo(video)
                                  ? "shorts"
                                  : "content"
                            }
                            label={
                              section === "youtube"
                                ? "Youtube live"
                                : section === "berriz"
                                  ? "Berriz live"
                                  : isShortVideo(video)
                                    ? "Shorts"
                                    : "Contents"
                            }
                          />
                        </span>
                        {isRecent(video.date, today) ? (
                          <span className="absolute top-2.5 right-2.5 rounded-full border border-white/20 bg-black/55 px-2 py-0.5 text-[11px] font-semibold tracking-[0.12em] text-zinc-100">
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
                          color={protagonistColor(video, isOfficialSection(section) ? contentMembers : members)}
                        />
                      </div>
                      <h2 className="mt-3.5 line-clamp-2 min-h-[3rem] px-1 text-[16px] leading-6 font-semibold tracking-tight text-[var(--text)] sm:text-[17px] sm:leading-[1.55rem]">
                        {video.title}
                      </h2>
                    </button>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-1 pb-1 text-[13px] tracking-tight text-[var(--text-muted)] sm:text-[14px]">
                      <span>
                        {section === "youtube"
                          ? "Youtube live"
                          : section === "berriz"
                            ? "Berriz live"
                            : isShortVideo(video)
                              ? "Shorts"
                              : "Contents"}
                      </span>
                      {badges.map((name) => (
                        <span key={name} className="inline-flex items-center gap-x-1.5">
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => jumpToBadge(name)}
                            className="text-[var(--text-muted)] transition hover:text-[var(--text)]"
                          >
                            {name}
                          </button>
                        </span>
                      ))}
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(video.date)}</span>
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
        {(section === "contents" && contentBucket === "notice" ? visibleNotices.length : filtered.length) > visibleCount ? (
          <div ref={loadMoreRef} className="h-10" aria-hidden="true" />
        ) : null}
      </main>

      <footer className="relative z-10 mt-8 border-t border-slate-200/70 dark:border-white/10">
        <div className="mx-auto max-w-5xl px-4 py-8 text-center sm:px-6">
          {lastUpdated ? (
            <p className="mb-1 text-[11px] tracking-tight text-[var(--text-muted)]">
              Last Updated {formatDate(lastUpdated)}
            </p>
          ) : null}
          <p className="text-[12px] tracking-tight text-[var(--text-muted)]">
            본 사이트는 비영리를 목적으로 운영하는 팬 페이지입니다. · © STARSHIP Entertainment. All rights reserved.
          </p>
        </div>
      </footer>

      {toast ? (
        <div className="toast-in fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-[13px] font-medium text-white shadow-lg">
          링크가 복사되었습니다
        </div>
      ) : null}

      {showBackToTop ? (
        <button
          type="button"
          className="back-to-top"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          맨 위로 가기 ↑
        </button>
      ) : null}
    </div>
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
      className="member-pill inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-1.5 text-[15px] font-medium whitespace-nowrap text-zinc-400 transition-all duration-300"
      style={{ ["--member-color" as string]: color ?? signatureColor(name) }}
    >
      <span className="member-dot h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" aria-hidden="true" />
      {name}
    </button>
  );
}

function GroupMemberPanel({
  group,
  selected,
  playing,
  onGroup,
  onMember,
}: {
  group: GroupFilter;
  selected: string[];
  playing: Video | null;
  onGroup: (group: GroupFilter) => void;
  onMember: (name: string) => void;
}) {
  return (
    <div className="camp-board">
      <GroupCard
        title="IVE"
        tone="ive"
        names={IVE_MEMBERS}
        active={group === "IVE"}
        lit={videoHasSignature(playing, "IVE")}
        selected={selected}
        playing={playing}
        onGroup={onGroup}
        onMember={onMember}
      />
      <div className="camp-rule" aria-hidden="true" />
      <GroupCard
        title="KiiiKiii"
        tone="kiki"
        names={KIIIKIII_MEMBERS}
        active={group === "KiiiKiii"}
        lit={videoHasSignature(playing, "KiiiKiii")}
        selected={selected}
        playing={playing}
        onGroup={onGroup}
        onMember={onMember}
      />
    </div>
  );
}

function GroupCard({
  title,
  tone,
  names,
  active,
  lit,
  selected,
  playing,
  onGroup,
  onMember,
}: {
  title: "IVE" | "KiiiKiii";
  tone: Tone;
  names: readonly string[];
  active: boolean;
  lit: boolean;
  selected: string[];
  playing: Video | null;
  onGroup: (group: GroupFilter) => void;
  onMember: (name: string) => void;
}) {
  const topRow = names.slice(0, 3);
  const bottomRow = names.slice(3);
  return (
    <section
      className={`group-card flex h-full flex-col overflow-hidden ${
        tone === "ive" ? "group-card-ive" : "group-card-kiki"
      } ${active ? "is-active" : ""}`}
    >
      <button
        type="button"
        aria-pressed={active}
        data-lit={lit ? "true" : "false"}
        onClick={() => onGroup(title)}
        className={`group-tile flex h-12 w-full items-center justify-center px-3 text-zinc-100 transition-all duration-300 sm:h-[3.25rem] ${
          tone === "ive" ? "group-tile-ive" : "group-tile-kiki"
        }`}
      >
        <span className="flex items-center gap-2 text-[19px] font-extrabold tracking-tight sm:text-[21px]">
          <span className="group-dot h-3 w-3 rounded-full" aria-hidden="true" />
          {title}
        </span>
      </button>
      <div className="group-card-divider" />
      <div className="flex flex-1 flex-col justify-center gap-1.5 px-2 py-2.5 sm:gap-2 sm:px-2.5 sm:py-3">
        <div className="grid grid-cols-3 gap-1.5">
          {topRow.map((name) => (
            <MemberPill
              key={name}
              name={name}
              active={selected.includes(name)}
              lit={videoHasSignature(playing, name)}
              onClick={() => onMember(name)}
            />
          ))}
        </div>
        {tone === "ive" ? (
          <div className="grid grid-cols-3 gap-1.5">
            {bottomRow.map((name) => (
              <MemberPill
                key={name}
                name={name}
                active={selected.includes(name)}
                lit={videoHasSignature(playing, name)}
                onClick={() => onMember(name)}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-6 gap-1.5">
            {bottomRow.map((name, index) => (
              <div key={name} className={index === 0 ? "col-span-2 col-start-2" : "col-span-2"}>
                <MemberPill
                  name={name}
                  active={selected.includes(name)}
                  lit={videoHasSignature(playing, name)}
                  onClick={() => onMember(name)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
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
      className="sig-badge inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[13px] font-medium text-zinc-400 transition-all duration-300 sm:text-[14px]"
      style={{ ["--sig-color" as string]: signatureColor(name) === "#A1A1AA" ? "#94A3B8" : signatureColor(name) }}
    >
      <span className="sig-dot h-1.5 w-1.5 rounded-full bg-zinc-500" aria-hidden="true" />
      # {name}
    </button>
  );
}

const CHIP_LIT = {
  rose: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
  gold: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
  sky: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
  emerald: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
  moon: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
  lavender: "border-white/30 bg-white/[0.08] text-zinc-100 hover:border-white/30 hover:bg-white/[0.08] hover:text-zinc-100",
} as const;

const CHIP_IDLE = {
  rose: "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
  gold: "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
  sky: "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
  emerald:
    "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
  moon: "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
  lavender:
    "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200",
} as const;

function Chip({
  active,
  onClick,
  children,
  ariaExpanded,
  ariaLabel,
  tone = "moon",
  size = "md",
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaExpanded?: boolean;
  ariaLabel?: string;
  tone?: keyof typeof CHIP_LIT;
  size?: "md" | "sm";
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-semibold whitespace-nowrap shadow-none backdrop-blur-md transition duration-200 ease-out active:scale-95 ${
        size === "sm" ? "h-[36px] gap-1.5 px-3 text-[14px]" : "min-h-9 gap-2.5 px-5 py-1.5 text-[15px]"
      } ${active ? CHIP_LIT[tone] : CHIP_IDLE[tone]}`}
    >
      {children}
    </button>
  );
}

function SegmentTab({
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
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`segment-tab h-10 rounded-full px-4 text-[15px] font-semibold tracking-tight transition duration-200 sm:px-5 sm:text-[15px] ${
        active ? "is-active" : ""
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
      className={`flex w-full items-center px-3 py-2 text-left text-[15px] transition ${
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
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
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

function SearchMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" strokeLinecap="round" />
    </svg>
  );
}

function EmptyArchive({
  favoritesOnly,
  recentOnly,
  onShowAll,
  fallback,
}: {
  favoritesOnly: boolean;
  recentOnly: boolean;
  onShowAll: () => void;
  fallback: string;
}) {
  const message = favoritesOnly
    ? "찜한 영상이 없습니다."
    : recentOnly
      ? "최근 시청한 영상이 없습니다."
      : fallback;
  return (
    <div className="surface-card rounded-2xl border border-dashed px-6 py-16 text-center">
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
      {favoritesOnly || recentOnly ? (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-4 text-[13px] font-medium text-zinc-200 underline-offset-2 hover:underline"
        >
          전체 아카이브 보기
        </button>
      ) : null}
    </div>
  );
}

function ExpandableSearch({
  id,
  label,
  open,
  query,
  inputRef,
  onOpen,
  onClose,
  onQuery,
}: {
  id: string;
  label: string;
  open: boolean;
  query: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onOpen: () => void;
  onClose: () => void;
  onQuery: (value: string) => void;
}) {
  return (
    <div className={`search-shell ${open ? "is-open" : "is-closed"}`}>
      {open ? (
        <>
          <label className="sr-only" htmlFor={id}>
            {label}
          </label>
          <input
            ref={inputRef}
            id={id}
            value={query}
            autoFocus
            onChange={(event) => onQuery(event.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] text-[var(--text)] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="검색 닫기"
            className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          aria-label="검색 열기"
          aria-expanded={false}
          className="flex h-[40px] w-[40px] items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <SearchMark />
        </button>
      )}
    </div>
  );
}

function PlayMark({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? "ml-px h-2.5 w-2.5" : "ml-0.5 h-5 w-5"} fill="currentColor" aria-hidden="true">
      <path d="M8 6.8v10.4L18 12 8 6.8Z" />
    </svg>
  );
}

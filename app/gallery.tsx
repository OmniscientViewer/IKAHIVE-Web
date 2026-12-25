"use client";

import type { ChartContext } from "./chart-display";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import {
  IkahiveUniversalPlayer,
  isShortsPlayback,
  type IkahivePlayerHandle,
} from "../src/components/player/IkahiveUniversalPlayer";
import { awardRecordCount, awardYears, matchesDate, searchLabel, type AwardType } from "./pc-premium";
import { lockBodyScroll } from "./scroll-lock";
import { ArchiveSectionHead, AwardsArchiveView } from "./ArchiveHub";
import { OneUiDock } from "./OneUiDock";
import type { AwardsArchive, MvViews } from "./archive-hub";
import { quickPlaylists, quickPlaylistOwner, matchesQuickPlaylist, isPersonalPlaylist, type QuickPlaylist } from "./personal-playlists";
import { matchesPlaylist, playlistColor, playlistTags, type PlaylistTag } from "./playlists";
import { originalHashtags, simplifiedDescription } from "./description";
import type { ShortsOriginal, ShortsOriginals } from "./shorts-originals";
import type { ReleaseNotesData } from "./release-notes";
import { SafeThumbnail } from "./SafeThumbnail";
import { DescriptionParser } from "./DescriptionParser";
import {
  ListPager,
  pageCountFor,
  pageSizeFor,
  pageSlice,
} from "./list-pager";
import {
  buildSearchHaystack,
  eraPlaylistLabel,
  matchesHaystack,
  matchesVideoQuery,
} from "./search";
import {
  RegularCommentSection,
  ShortsCommentButton,
  ShortsCommentDrawer,
  useVideoComments,
} from "./comments";
import { detectAndroidApp, detectPhoneView, watchPlatform } from "./platform";
import { readStoredJson, writeStoredJson, isStoredRecord, storedStrings, storedTimestamps, storedProgress } from "./browser-storage";
import { attachMediaSession } from "./media-session";
import { adjacentVideo, playbackNeighbors } from "./player-state";
import {
  ERA_PLAYLISTS,
  IVE_MEMBERS,
  KIIIKIII_MEMBERS,
  type BerrizLiveBucket,
  type ContentBucket,
  type ContentVideo,
  type EraPlaylist,
  type GroupFilter,
  type NoticePost,
  type RecentAtMap,
  type SectionTab,
  type ShortsBucket,
  type SortOrder,
  type Video,
  type YoutubeLiveBucket,
} from "./archive-types";

import { CONTENT_BUCKETS, SHORTS_BUCKETS, SHORTS_BUCKET_FROM_LABEL, YOUTUBE_LIVE_BUCKETS, BERRIZ_LIVE_BUCKETS, BUCKET_FROM_LABEL } from "./archive-taxonomy";
import { memberNames, signatureColor, formatDate, formatDuration } from "./archive-format";

export { CONTENT_BUCKETS, SHORTS_BUCKETS, SHORTS_BUCKET_FROM_LABEL, YOUTUBE_LIVE_BUCKETS, BERRIZ_LIVE_BUCKETS };
export { memberNames, signatureColor, formatDate, formatDuration };
export { detectAndroidApp, detectPhoneView };
export {
  ERA_PLAYLISTS,
  IVE_MEMBERS,
  KIIIKIII_MEMBERS,
  type BerrizLiveBucket,
  type ContentBucket,
  type ContentVideo,
  type EraPlaylist,
  type GroupFilter,
  type NoticePost,
  type RecentAtMap,
  type SectionTab,
  type ShortsBucket,
  type SortOrder,
  type Video,
  type YoutubeLiveBucket,
};

const MobileView = dynamic(() => import("./MobileView").then((mod) => mod.MobileView), {
  loading: () => <div className="min-h-[100dvh] bg-[#11131F]" />,
});

export { eraPlaylistLabel };

const SMALL_CAPS: Record<string, string> = {
  ᴀ: "a",
  ʙ: "b",
  ᴄ: "c",
  ᴅ: "d",
  ᴇ: "e",
  ꜰ: "f",
  ɢ: "g",
  ʜ: "h",
  ɪ: "i",
  ᴊ: "j",
  ᴋ: "k",
  ʟ: "l",
  ᴍ: "m",
  ɴ: "n",
  ᴏ: "o",
  ᴘ: "p",
  ʀ: "r",
  ꜱ: "s",
  ᴛ: "t",
  ᴜ: "u",
  ᴠ: "v",
  ᴡ: "w",
  ʏ: "y",
  ᴢ: "z",
};

function liveSearchText(video: Video): string {
  return `${video.title} ${video.description ?? ""}`
    .normalize("NFKC")
    .replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ]/g, (ch) => SMALL_CAPS[ch] ?? ch)
    .toLowerCase();
}

export function classifyYoutubeLive(video: Video): Exclude<YoutubeLiveBucket, "all"> {
  const text = liveSearchText(video);
  if (
    /comeback|showcase|anniversary|debut|listening party|countdown|컴백|쇼케이스|기념|데뷔|앨범|\balbum\b|이벤트|\bevent\b/.test(
      text,
    )
  ) {
    return "event";
  }
  if (/behind|비하인드|\bstage\b|무대|concert|콘서트|\btour\b|투어|rehearsal|리허설/.test(text)) {
    return "behind";
  }
  return "talk";
}

export function classifyBerrizLive(video: Video): Exclude<BerrizLiveBucket, "all"> {
  const text = `${video.title} ${video.description ?? ""}`;
  if (/voice\s*only|보이스\s*온리|voiceonly/i.test(text)) return "voice";
  return memberNames(video).length <= 1 ? "solo" : "unit";
}

export function sectionListTitle(section: SectionTab) {
  if (section === "shorts") return "Shorts";
  if (section === "youtube") return "Youtube Live";
  if (section === "berriz") return "Berriz Live";
  return "Contents";
}

type ProgressMap = Record<string, { time: number; duration: number }>;

const FAVORITES_KEY = "archive-favorites";
const WATCH_LATER_KEY = "archive-watch-later";
const PROGRESS_KEY = "archive-progress";
const RECENT_KEY = "archive-recent";
const RECENT_AT_KEY = "archive-recent-at";
export function recentDayKey(timestamp: number | undefined): string {
  if (!timestamp) return "earlier";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(timestamp));
}

function shiftSeoulDay(day: string, delta: number): string {
  const date = new Date(`${day}T12:00:00+09:00`);
  date.setTime(date.getTime() + delta * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function recentDayLabel(key: string, today: string): string {
  if (key === "earlier") return "이전 기록";
  if (key === today) return "오늘";
  if (key === shiftSeoulDay(today, -1)) return "어제";
  return key.replaceAll("-", ".");
}

function pruneRecentAt(ids: string[], stamps: RecentAtMap): RecentAtMap {
  const next: RecentAtMap = {};
  for (const id of ids) {
    if (typeof stamps[id] === "number") next[id] = stamps[id];
  }
  return next;
}
type Tone = "ive" | "kiki";
type GroupOnlyFilter = "IVE" | "KiiiKiii" | null;
type FeedKind = "notice" | "live" | "shorts" | "content";

const MV_SERIES = new Set(["mv", "music video"]);
const STAGE_SERIES = new Set(["ive stage", "kk'stage"]);
const CONCERT_SERIES = new Set(["kiiikiii festiiival"]);
const ORIGINAL_SERIES = new Set([
  "1,2,3 ive",
  "ive on",
  "ive off",
  "ive log",
  "앜아이브",
  "알아이브",
  "ive-minute",
  "inside ive",
  "dive into ive",
  "ive's week",
  "ive special clip",
  "looks can kill",
  "behind the scenes",
  "키키팡팡",
  "kiiipoiiint",
  "kiiiword",
  "티키타카",
  "kiiick it",
  "whykiiikiii",
  "kiiideo",
]);

type YoutubePlayer = {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setPlaybackQuality: (quality: string) => void;
  getAvailableQualityLevels?: () => string[];
  setVolume: (volume: number) => void;
  destroy: () => void;
};

const PLAYER_QUALITY_FALLBACK = ["hd1080", "hd720", "large", "medium", "small", "tiny", "highres"] as const;

function applyPlayerHdAudio(player: YoutubePlayer) {
  try {
    player.setVolume(100);
  } catch {
    /* player not ready */
  }
  try {
    const levels = typeof player.getAvailableQualityLevels === "function" ? player.getAvailableQualityLevels() : [];
    if (Array.isArray(levels) && levels.length > 0 && !levels.includes("hd1080")) {
      const next = PLAYER_QUALITY_FALLBACK.find((quality) => levels.includes(quality));
      player.setPlaybackQuality(next ?? levels[0]);
      return;
    }
    player.setPlaybackQuality("hd1080");
  } catch {
    /* player not ready */
  }
}

type YoutubeNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      host?: string;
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

function isGroupLive(video: Video): boolean {
  if (typeof video.group_live === "boolean") return video.group_live;
  const names = memberNames(video);
  if (names.length === 0) return true;
  const roster = video.group === "KiiiKiii" ? KIIIKIII_MEMBERS : video.group === "IVE" ? IVE_MEMBERS : null;
  return Boolean(roster && roster.every((name) => names.includes(name)));
}

const PLATINUM_GLOW = "#B7D4E8";

function themeAccent(group: GroupFilter, members: string[]): string {
  if (members.length > 0) return signatureColor(members[members.length - 1]);
  if (group === "IVE" || group === "KiiiKiii") return signatureColor(group);
  return PLATINUM_GLOW;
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

function videoInGroup(video: { group?: string | null }, group: GroupFilter): boolean {
  if (group === "all") return true;
  const value = video.group ?? "";
  if (value === group) return true;
  return value
    .split(",")
    .map((part) => part.trim())
    .includes(group);
}

export function videoChannelName(video: { channel?: string | null }): string | null {
  const value = video.channel?.trim();
  return value ? value : null;
}

export function isHiddenOwnChannel(name: string | null | undefined): boolean {
  const value = name?.trim();
  if (!value) return false;
  const handle = value.replace(/^@/, "").replace(/[\s_]+/g, "").toLowerCase();
  return value === "전지적시청자의시점" || handle === "omniscientviewpoint";
}

export function displayChannelName(video: { channel?: string | null }): string | null {
  const channel = videoChannelName(video);
  return channel && !isHiddenOwnChannel(channel) ? channel : null;
}

const META_CATEGORY_COLORS: Record<string, string> = {
  mv: "#be185d",
  stage: "#1d4ed8",
  cover: "#a21caf",
  concert: "#c2410c",
  original: "#047857",
  variety: "#0f766e",
  official: "#4338ca",
  notice: "#b45309",
  youtube: "#dc2626",
  berriz: "#be123c",
  "shorts-official": "#7e22ce",
  "shorts-stage": "#1d4ed8",
  "shorts-variety": "#0f766e",
  "shorts-behind": "#047857",
};

export function videoCategoryMeta(video: Video, section: SectionTab): { label: string; color: string } {
  if (section === "youtube") return { label: "Youtube Live", color: META_CATEGORY_COLORS.youtube };
  if (section === "berriz") return { label: "Berriz Live", color: META_CATEGORY_COLORS.berriz };
  if (section === "shorts" || isShortVideo(video)) {
    const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
    const label = SHORTS_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official / Challenge";
    return { label, color: META_CATEGORY_COLORS[`shorts-${bucket}`] ?? META_CATEGORY_COLORS["shorts-official"] };
  }
  if ("category" in video && typeof (video as ContentVideo).category === "string") {
    const bucket = classifyContent(video as ContentVideo);
    const label = CONTENT_BUCKETS.find((item) => item.id === bucket)?.label ?? "Official";
    return { label, color: META_CATEGORY_COLORS[bucket] ?? META_CATEGORY_COLORS.official };
  }
  return { label: "Official", color: META_CATEGORY_COLORS.official };
}

export function VideoMetaLine({
  video,
  section,
  onMember,
  className = "",
}: {
  video: Video;
  section: SectionTab;
  onMember?: (name: string) => void;
  className?: string;
}) {
  const names = memberNames(video);
  const channel = displayChannelName(video);
  const kind = videoCategoryMeta(video, section);
  const dateText = video.date?.trim() ? formatDate(video.date) : "";
  const memberText = names.join(", ");
  const leading = [kind.label, names.length > 0 ? memberText : "", channel, dateText].filter(Boolean);
  return (
    <span className={`flex min-w-0 flex-1 items-center gap-x-1.5 truncate ${className}`}>
      <i className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: kind.color }} aria-hidden="true" />
      {onMember && names.length > 0 ? (
        <span className="min-w-0 truncate">
          {kind.label}
          {" · "}
          {names.map((name, index) => (
            <button
              key={name}
              type="button"
              onClick={() => onMember(name)}
              className="text-inherit transition hover:text-[var(--text)]"
            >
              {index > 0 ? ", " : ""}
              {name}
            </button>
          ))}
          {channel ? ` · ${channel}` : ""}
          {dateText ? ` · ${dateText}` : ""}
        </span>
      ) : (
        <span className="min-w-0 truncate">{leading.join(" · ")}</span>
      )}
    </span>
  );
}

export type PlayerHashtag = {
  label: string;
  kind: "group" | "member" | "channel" | "category" | "series";
  value: string;
};

function normalizePlayerTagKey(label: string): string {
  return label.replace(/^#/, "").replace(/[\s_]+/g, "").toLowerCase();
}

const PLAYER_SERIES: Array<{ test: RegExp; label: string; query: string }> = [
  { test: /1\s*,\s*2\s*,\s*3\s*IVE/i, label: "1,2,3 IVE", query: "1,2,3 IVE" },
  { test: /(?<![A-Za-z])IVE\s*ON(?![A-Za-z])/i, label: "IVE ON", query: "IVE ON" },
  { test: /(?<![A-Za-z])IVE\s*OFF(?![A-Za-z])/i, label: "IVE OFF", query: "IVE OFF" },
  { test: /(?<![A-Za-z])IVE\s*LOG(?![A-Za-z])/i, label: "IVE LOG", query: "IVE LOG" },
  { test: /알아이브/, label: "알아이브", query: "알아이브" },
  { test: /앜아이브/, label: "앜아이브", query: "앜아이브" },
  { test: /IVE-minute/i, label: "IVE-minute", query: "IVE-minute" },
  { test: /Inside IVE/i, label: "Inside IVE", query: "Inside IVE" },
  { test: /DIVE INTO IVE/i, label: "DIVE INTO IVE", query: "DIVE INTO IVE" },
  { test: /IVE'S WEEK/i, label: "IVE'S WEEK", query: "IVE'S WEEK" },
  { test: /키키팡팡/, label: "키키팡팡", query: "키키팡팡" },
  { test: /KiiiPoiiint/i, label: "KiiiPoiiint", query: "KiiiPoiiint" },
  { test: /Kiiiword/i, label: "Kiiiword", query: "Kiiiword" },
  { test: /(?:^|\[)\s*티키타카/, label: "티키타카", query: "티키타카" },
  { test: /WhyKiiiKiii/i, label: "WhyKiiiKiii", query: "WhyKiiiKiii" },
  { test: /리무진\s*서비스|leemujin\s*service/i, label: "리무진서비스", query: "리무진" },
  { test: /롤라팔루자/i, label: "롤라팔루자", query: "롤라팔루자" },
  { test: /lollapalooza/i, label: "롤라팔루자", query: "Lollapalooza" },
  { test: /(?:^|[^A-Za-z])MAMA(?:[^A-Za-z]|$)/i, label: "MAMA", query: "MAMA" },
  { test: /(?:^|[^A-Za-z])MMA(?:[^A-Za-z]|$)/i, label: "MMA", query: "MMA" },
];

export function playerHashtags(video: Video, _section?: SectionTab): PlayerHashtag[] {
  const tags: PlayerHashtag[] = [];
  const seen = new Set<string>();
  const push = (tag: PlayerHashtag) => {
    const key = normalizePlayerTagKey(tag.label);
    if (!key || seen.has(key) || /^\d{4}$/.test(tag.label)) return;
    seen.add(key);
    tags.push(tag);
  };

  if (video.group === "IVE" || video.group === "KiiiKiii") {
    push({ label: video.group, kind: "group", value: video.group });
  }
  for (const name of memberNames(video)) {
    push({ label: name, kind: "member", value: name });
  }

  const channel = displayChannelName(video);
  if (channel) push({ label: channel, kind: "channel", value: channel });

  const title = video.title ?? "";
  for (const series of PLAYER_SERIES) {
    if (series.test.test(title)) {
      push({ label: series.label, kind: "series", value: series.query });
    }
  }
  for (const tag of video.era_tags ?? []) {
    const label = eraPlaylistLabel(tag);
    push({ label, kind: "series", value: label });
  }
  return tags;
}

function PlayerDescription({
  text,
  compact = false,
  youtube = false,
  onSeek,
}: {
  text: string;
  compact?: boolean;
  youtube?: boolean;
  onSeek?: (time: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  useLayoutEffect(() => {
    const node = textRef.current;
    if (!node) return;
    setOpen(false);
    setOverflows(node.scrollHeight > node.clientHeight + 1);
  }, [text]);

  return (
    <div className={youtube ? "mt-2.5 border-t border-white/10 pt-2.5" : compact ? "mt-2.5" : "mt-3"}>
      <p
        ref={textRef}
        className={
          youtube
            ? `whitespace-pre-line text-xs leading-relaxed text-white/80 md:text-sm ${open ? "" : "line-clamp-3"}`
            : `whitespace-pre-wrap text-[13px] leading-6 text-[var(--text-secondary)] ${open ? "" : "line-clamp-3"}`
        }
      >
        <DescriptionParser text={text} onSeek={onSeek} />
      </p>
      {overflows ? (
        <div className={`mt-1.5 flex ${youtube ? "justify-start" : "justify-end"}`}>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setOpen((value) => !value);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className={
              youtube
                ? "text-sm font-semibold text-white/90 transition hover:text-white"
                : "text-[12px] font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
            }
          >
            {youtube ? (open ? "간략히" : "...더보기") : open ? "접기 ▴" : "더보기 ▾"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ShortsYoutubeLink({ videoId }: { videoId: string }) {
  return (
    <a
      data-shorts-original-link
      href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
      target="_blank"
      rel="noopener noreferrer"
      title="YouTube에서 보기"
      aria-label="YouTube에서 보기"
      className="inline-flex min-h-8 min-w-9 shrink-0 items-center justify-center rounded-md px-1 focus-visible:outline-2 focus-visible:outline-sky-400"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <YoutubePlayMark />
    </a>
  );
}

export function ShortsOriginalLink({
  original,
  onOpen,
  className,
}: {
  original: ShortsOriginal;
  onOpen?: (videoId: string) => void;
  className?: string;
}) {
  return (
    <a
      data-shorts-full-link
      href={`/?v=${encodeURIComponent(original.video_id)}`}
      title={original.title}
      aria-label={`원본 영상: ${original.title}`}
      className={`shorts-original-link mt-2 flex w-full min-w-0 items-center gap-1.5 text-xs font-medium text-white/75 transition hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 ${className ?? ""}`}
      onClick={(event) => {
        event.stopPropagation();
        if (!onOpen) return;
        event.preventDefault();
        onOpen(original.video_id);
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <svg viewBox="0 0 8 10" aria-hidden="true" className="h-2.5 w-2 shrink-0" fill="currentColor">
        <path d="M0 0l8 5-8 5z" />
      </svg>
      <span className="min-w-0 flex-1 truncate">{original.title}</span>
    </a>
  );
}

export function PlayerInfoPanel({
  video,
  onGroup,
  onMember,
  onChannel,
  onHashtag,
  onPlaylist,
  actions,
  compact = false,
  slim = false,
  detailsOpen = false,
  wrapTags = false,
  variant,
  original,
  onOpenOriginal,
  onSeek,
  className,
}: {
  video: Video;
  section?: SectionTab;
  onGroup: (group: "IVE" | "KiiiKiii") => void;
  onMember: (name: string) => void;
  onChannel: (channel: string) => void;
  onHashtag: (tag: PlayerHashtag) => void;
  onPlaylist?: (tag: PlaylistTag) => void;
  actions?: ReactNode;
  compact?: boolean;
  slim?: boolean;
  detailsOpen?: boolean;
  wrapTags?: boolean;
  variant?: "watch" | "shorts";
  original?: ShortsOriginal | null;
  onOpenOriginal?: (videoId: string) => void;
  onSeek?: (time: number) => void;
  className?: string;
}) {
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
        className={`player-keyword-tag rounded-full font-medium ${
          slim && !wrapTags ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
        }`}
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
      title={`${tag.title} 재생목록 영상만 보기`}
      aria-label={`${tag.title} 재생목록 영상만 보기`}
      onClick={() => onPlaylist?.(tag)}
      className={`player-keyword-tag player-playlist-tag rounded-full font-medium ${
        slim && !wrapTags ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      }`}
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

  if (variant === "shorts") {
    return (
      <section
        className={`w-full rounded-xl bg-white/[0.06] p-3.5 pb-3.5 ${className ?? ""}`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 className="text-base font-bold leading-snug text-white md:text-lg">{video.title}</h2>
        <time className="mt-1 block text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
          {formatDate(video.date)}
        </time>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {tagButtons}
          <ShortsYoutubeLink videoId={video.video_id} />
        </div>
        {original ? <ShortsOriginalLink original={original} onOpen={onOpenOriginal} /> : null}
        {description ? (
          <PlayerDescription key={video.video_id} text={description} youtube onSeek={onSeek} />
        ) : (
          <p className="mt-2.5 border-t border-white/10 pt-2.5 text-xs leading-relaxed text-white/80 md:text-sm">
            등록된 상세 설명이 없습니다.
          </p>
        )}
        {actions ? <div className="mt-2.5">{actions}</div> : null}
      </section>
    );
  }

  if (slim || variant === "watch") {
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
    const descriptionBlock = description ? (
      <PlayerDescription key={video.video_id} text={description} youtube onSeek={onSeek} />
    ) : (
      <p className="mt-2.5 border-t border-white/10 pt-2.5 text-xs leading-relaxed whitespace-pre-line text-white/80 md:text-sm">
        등록된 상세 설명이 없습니다.
      </p>
    );
    return (
      <section
        className={`mt-3 w-full rounded-xl bg-white/[0.06] p-3.5 pb-3.5 ${className ?? ""}`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 className="text-base font-bold leading-snug text-white md:text-lg">{title}</h2>
        <div className="mt-1 flex items-center gap-2">
          <time className="text-xs font-semibold text-white/70" dateTime={video.date ?? undefined}>
            {formatDate(video.date)}
          </time>
          {duration ? (
            <span className="text-xs font-semibold tabular-nums text-white/60" data-player-duration>
              {duration}
            </span>
          ) : null}
          {youtubeLink}
        </div>
        {tagButtons.length + playlistButtons.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">{tagButtons}{playlistButtons}</div>
        ) : null}
        {summary ? <p className="player-ai-summary mt-2 line-clamp-3">{summary}</p> : null}
        {descriptionBlock}
        {hashtags.length > 0 ? (
          <div className="mt-2">
            <HashTags tags={hashtags} />
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section
      className={`w-full rounded-2xl border border-white/10 bg-white/5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.10)] ${
        compact ? "p-3.5" : "p-4"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-[16px] leading-6 font-semibold tracking-tight text-[var(--text)] md:text-lg">{title}</h2>
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          <time className="text-[12px] tabular-nums text-[var(--text-muted)]" dateTime={video.date ?? undefined}>
            {formatDate(video.date)}
          </time>
          {duration ? (
            <span className="text-[12px] tabular-nums text-[var(--text-muted)]" data-player-duration>
              {duration}
            </span>
          ) : null}
        </div>
      </div>
      {tags.length + playlistButtons.length > 0 ? (
        <div className={`${compact ? "mt-2.5" : "mt-3"} flex flex-wrap items-center gap-1.5`}>{tagButtons}{playlistButtons}</div>
      ) : null}
      {summary ? <p className="player-ai-summary mt-3 line-clamp-3">{summary}</p> : null}
      {description ? <PlayerDescription key={video.video_id} text={description} compact={compact} onSeek={onSeek} /> : null}
      {hashtags.length > 0 ? (
        <div className="mt-2.5">
          <HashTags tags={hashtags} />
        </div>
      ) : null}
      {actions ? (
        <div className={compact ? "mt-2.5 border-t border-white/10 pt-2.5" : "mt-3 border-t border-white/10 pt-3"}>{actions}</div>
      ) : null}
    </section>
  );
}

function isDisplayHashtag(token: string): boolean {
  const body = token.startsWith("#") ? token.slice(1) : token;
  if (!body || /^\d+$/.test(body)) return false;
  return /[\p{L}\p{N}_]/u.test(body);
}

export function splitTitleHashtags(raw: string): { title: string; tags: string[] } {
  const source = (raw ?? "").trim();
  if (!source) return { title: "", tags: [] };

  const tags: string[] = [];
  let text = source;

  while (true) {
    const match = text.match(/^#([^\s#]+)(?:\s+|$)/);
    if (!match || !isDisplayHashtag(match[1])) break;
    tags.push(`#${match[1]}`);
    text = text.slice(match[0].length).trim();
  }

  const trailing: string[] = [];
  while (true) {
    const match = text.match(/(?:^|[\s\p{P}\p{S}])#([^\s#]+)$/u);
    if (!match || !isDisplayHashtag(match[1])) break;
    trailing.push(`#${match[1]}`);
    const hashAt = text.lastIndexOf(`#${match[1]}`);
    text = text.slice(0, hashAt).trim();
  }
  tags.push(...trailing.reverse());

  text = text
    .replace(/\s+/g, " ")
    .replace(/\s*[|｜]\s*$/g, "")
    .replace(/\s*w\/\s*$/i, "")
    .trim();

  const unique: string[] = [];
  for (const tag of tags) {
    if (!unique.includes(tag)) unique.push(tag);
  }
  return { title: text, tags: unique };
}

export function ThumbnailImage({
  video,
  className,
  loading,
}: {
  video: Video;
  className: string;
  loading?: "lazy" | "eager";
}) {
  return <SafeThumbnail videoId={video.video_id} src={video.thumbnail_url} className={className} loading={loading ?? "lazy"} />;
}

function NoticeThumb({ notice, className }: { notice: NoticePost; className?: string }) {
  return (
    <SafeThumbnail
      src={notice.thumbnail_url}
      className={className ?? "h-full w-full object-cover"}
      loading="lazy"
    />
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
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-chip)] px-2 py-0.5 text-[11px] text-[var(--text)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${notice.group === "IVE" ? "bg-sky-300" : "bg-pink-300"}`}
                aria-hidden="true"
              />
              {notice.group}
            </span>
          ) : null}
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">{noticeTitle(notice)}</h2>
        <p className="whitespace-pre-wrap text-[13px] leading-6 text-[var(--text-muted)]">{notice.text}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyNoticeText}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-chip)] px-3 text-[12px] font-medium text-[var(--text-muted)] transition-all duration-500 hover:bg-[var(--bg-chip-hover)] hover:text-[var(--text)] active:scale-95"
          >
            {copied ? "복사됨 ✓" : "본문 복사"}
          </button>
          <a
            href={notice.url}
            target="_blank"
            rel="noreferrer"
            aria-label="YouTube 원문"
            title="YouTube 원문"
            className="youtube-logo-btn player-fav-btn"
          >
            <YoutubeLogoMark />
            <span className="fav-star-tip">YouTube 원문</span>
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--text-muted)]">
          <span>{formatDate(notice.date)}</span>
          <button type="button" onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text)]">
            목록으로
          </button>
        </div>
      </div>
    </section>
  );
}

export function MegaphoneMark({ className = "h-2.5 w-2.5", strokeWidth }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        stroke={strokeWidth ? "currentColor" : "none"}
        strokeWidth={strokeWidth ?? 0}
        strokeLinejoin="round"
        d="M2.2 6.1h1.7l5.2-2.7c.5-.3 1.1.1 1.1.6v8c0 .5-.6.9-1.1.6L3.9 9.9H2.2c-.4 0-.7-.3-.7-.7V6.8c0-.4.3-.7.7-.7Zm9.3-.4c.8.5 1.3 1.3 1.3 2.3s-.5 1.8-1.3 2.3V5.7ZM4.4 10.4l.7 2.3c.1.4-.1.8-.5.9l-.7.2c-.4.1-.8-.1-.9-.5L2.3 11c.7-.1 1.4-.3 2.1-.6Z"
      />
    </svg>
  );
}

export function DownloadMark({ className = "h-2.5 w-2.5", strokeWidth }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth ?? 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.1" y="1.4" width="7.8" height="13.2" rx="1.9" />
      <path d="M8 4.6v4.2m0 0L6.2 7m1.8 1.8L9.8 7" />
      <path d="M6.9 12.3h2.2" />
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

type ThumbKind =
  | "mv"
  | "stage"
  | "cover"
  | "concert"
  | "original"
  | "variety"
  | "official"
  | "notice"
  | "shorts"
  | "shorts-official"
  | "shorts-stage"
  | "shorts-variety"
  | "shorts-behind"
  | "youtube"
  | "berriz";

const THUMB_LABELS: Record<ThumbKind, string> = {
  mv: "MV",
  stage: "Stage",
  cover: "Cover",
  concert: "Concert",
  original: "Original Contents",
  variety: "Variety",
  official: "Official",
  notice: "Notice",
  shorts: "Shorts",
  "shorts-official": "Official / Challenge",
  "shorts-stage": "Stage",
  "shorts-variety": "Variety",
  "shorts-behind": "Behind / Teaser",
  youtube: "Youtube Live",
  berriz: "Berriz Live",
};

function ThumbMark({ kind }: { kind: ThumbKind }) {
  if (kind === "notice") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M2.2 6.1h1.7l5.2-2.7c.5-.3 1.1.1 1.1.6v8c0 .5-.6.9-1.1.6L3.9 9.9H2.2c-.4 0-.7-.3-.7-.7V6.8c0-.4.3-.7.7-.7Zm9.3-.4c.8.5 1.3 1.3 1.3 2.3s-.5 1.8-1.3 2.3V5.7ZM4.4 10.4l.7 2.3c.1.4-.1.8-.5.9l-.7.2c-.4.1-.8-.1-.9-.5L2.3 11c.7-.1 1.4-.3 2.1-.6Z"
        />
      </svg>
    );
  }
  if (kind === "shorts" || kind.startsWith("shorts-")) {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path fill="currentColor" d="M8.7 1.4 3.8 8.6h3.1L6.6 14.6l5.6-8.1H9.1L8.7 1.4Z" />
      </svg>
    );
  }
  if (kind === "youtube" || kind === "berriz") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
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
  if (kind === "mv") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M2.2 3.2h11.6c.5 0 .9.4.9.9v7.8c0 .5-.4.9-.9.9H2.2c-.5 0-.9-.4-.9-.9V4.1c0-.5.4-.9.9-.9Zm4.2 2.3v5L10.6 8 6.4 5.5Z"
        />
      </svg>
    );
  }
  if (kind === "stage") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M8 1.6c1.3 0 2.3 1 2.3 2.3v3.2c0 1.3-1 2.3-2.3 2.3S5.7 8.4 5.7 7.1V3.9C5.7 2.6 6.7 1.6 8 1.6Zm-3.6 5.4a3.6 3.6 0 0 0 7.2 0h1.2a4.8 4.8 0 0 1-4.2 4.7V13h2.1v1.2H5.3V13h2.1v-1.3A4.8 4.8 0 0 1 3.2 7h1.2Z"
        />
      </svg>
    );
  }
  if (kind === "cover") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M8 1.5a5.2 5.2 0 0 0-5.2 5.2v2.1c0 .7.5 1.2 1.2 1.2h.7V7.1A3.3 3.3 0 0 1 8 3.8a3.3 3.3 0 0 1 3.3 3.3V10h.7c.7 0 1.2-.5 1.2-1.2V6.7A5.2 5.2 0 0 0 8 1.5ZM4.2 10.2h1.5v2.4H4.8c-.3 0-.6-.3-.6-.6v-1.8Zm6.1 0h1.5V12c0 .3-.3.6-.6.6h-.9v-2.4ZM7.2 11.4h1.6c.3 0 .5.2.5.5v1.3c0 .8-.6 1.4-1.3 1.4s-1.3-.6-1.3-1.4v-1.3c0-.3.2-.5.5-.5Z"
        />
      </svg>
    );
  }
  if (kind === "original") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M8 1.4 9.2 5l3.8.2-3 2.3 1 3.7L8 9.2l-3 2 1-3.7-3-2.3L6.8 5 8 1.4Zm4.7 8.3.6 1.7 1.8.1-1.4 1.1.5 1.7-1.5-.9-1.5.9.5-1.7-1.4-1.1 1.8-.1.6-1.7Z"
        />
      </svg>
    );
  }
  if (kind === "concert") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M5.1 2.1h5.8v1.3c1.3.3 2.3 1.4 2.3 2.8 0 1.8-1.6 3.1-3.5 3.3V11h1.7v1.3H4.6V11h1.7V9.5C4.4 9.3 2.8 8 2.8 6.2c0-1.4 1-2.5 2.3-2.8V2.1Zm1.3 1.3v.8c.5.1.9.4 1.2.8h.8c.3-.4.7-.7 1.2-.8v-.8H6.4ZM4.1 6.2c0 1.2 1.1 2.1 2.5 2.1h2.8c1.4 0 2.5-.9 2.5-2.1S10.8 4.1 9.4 4.1H6.6C5.2 4.1 4.1 5 4.1 6.2ZM7.3 12.3h1.4v1.6H7.3v-1.6Z"
        />
      </svg>
    );
  }
  if (kind === "variety") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M2.2 3.1h8.3c.6 0 1.1.5 1.1 1.1v5.1c0 .6-.5 1.1-1.1 1.1H7.2L5.4 12H4.1l.7-1.6H2.2c-.6 0-1.1-.5-1.1-1.1V4.2c0-.6.5-1.1 1.1-1.1Zm10.4 2.2 2.2-1.2v6.3l-2.2-1.2V5.3ZM8 5.2c.9 0 1.6.7 1.6 1.6v1.3c0 .9-.7 1.6-1.6 1.6s-1.6-.7-1.6-1.6V6.8c0-.9.7-1.6 1.6-1.6Z"
        />
      </svg>
    );
  }
  if (kind === "official") {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M8 1.3 9.5 2l1.7-.2.8 1.5 1.5.8-.2 1.7.7 1.5-.7 1.5.2 1.7-1.5.8-.8 1.5-1.7-.2L8 14.7 6.5 14l-1.7.2-.8-1.5-1.5-.8.2-1.7L2 8.7l.7-1.5-.2-1.7 1.5-.8.8-1.5 1.7.2L8 1.3Zm2.5 5.1L7.2 9.7 5.5 8l.8-.8 1 1 2.5-2.5.7.7Z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.3 9.5 2l1.7-.2.8 1.5 1.5.8-.2 1.7.7 1.5-.7 1.5.2 1.7-1.5.8-.8 1.5-1.7-.2L8 14.7 6.5 14l-1.7.2-.8-1.5-1.5-.8.2-1.7L2 8.7l.7-1.5-.2-1.7 1.5-.8.8-1.5 1.7.2L8 1.3Zm2.5 5.1L7.2 9.7 5.5 8l.8-.8 1 1 2.5-2.5.7.7Z"
      />
    </svg>
  );
}

export function ThumbBadge({ kind }: { kind: ThumbKind }) {
  const label = THUMB_LABELS[kind];
  return (
    <span className={`type-capsule is-thumb type-capsule-${kind}`} title={label} aria-label={label}>
      <ThumbMark kind={kind} />
    </span>
  );
}

export function thumbKindFor(video: Video, section: SectionTab): ThumbKind {
  if (section === "youtube") return "youtube";
  if (section === "berriz") return "berriz";
  if (section === "shorts" || isShortVideo(video)) {
    const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : undefined;
    if (bucket === "stage") return "shorts-stage";
    if (bucket === "variety") return "shorts-variety";
    if (bucket === "behind") return "shorts-behind";
    return "shorts-official";
  }
  if ("category" in video && typeof (video as ContentVideo).category === "string") {
    return classifyContent(video as ContentVideo);
  }
  return "official";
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

const TEASER_TITLE = /teaser|trailer|티저|preview|프리뷰|예고/i;
const BEHIND_TITLE =
  /behind|비하인드|making film|\[making\]|making behind|making of|photo making|메이킹|녹음실|recording film|recording behind|jacket behind|jacket shoot|\bjacket\b|자켓|mv shoot|reaction|리액션/i;
const ALBUM_COVER = /album\s*cover|앨범\s*커버|앨범커버|jacket\s*(behind|shoot|cover)|자켓\s*(비하인드|촬영|커버)?/i;
const MAGAZINE_COVER =
  /cover\s*star|커버\s*걸|커버걸|cover\s*girls?|magazine\s*cover|매거진\s*커버|커버\s*스타|화보\s*커버|cover\s*shoot|covergirl|print\s*cover|커버\s*촬영|킬커버|kill\s*cover/i;
const COVER_TITLE = /\bcovered\b|\bcovers?\b|\bcovering\b|(?<!킬)커버|dance\s*cover|vocal\s*cover|special\s*stage\s*cover/i;
const COVER_DESCRIPTION =
  /\bcovered\s+by\b|dance\s*cover|vocal\s*cover|special\s*stage\s*cover|커버곡|커버\s*무대|커버무대|커버\s*댄스|커버댄스/i;
const DANCE_PRACTICE =
  /dance practice|dance\s*practice|안무\s*연습|안무연습|연습\s*영상|연습영상|rehearsal|리허설/i;
const MV_TITLE = /\bM\s*\/\s*V\b|\bMV\b|music video|뮤직비디오|(?<![가-힣A-Za-z])뮤비(?![가-힣A-Za-z])/i;
const PERFORMANCE_VIDEO = /performance video/i;
const MV_PLAYLIST_EXCLUDE =
  /teaser|trailer|티저|preview|프리뷰|예고|coming soon|concept film|spoiler|logo motion|promotion video|spin-off|theater|crumbs film|hero comics|post credit|track film|lyric video/i;
const INTERVIEW_TITLE =
  /music\s*bank.{0,40}interview|interview.{0,40}music\s*bank|comeback interview|debut interview|컴백\s*인터뷰|chart-topping interview|winner'?s ceremony|엠카운트다운.{0,20}인터뷰|인터뷰.{0,20}엠카운트다운/i;
const MUSIC_SHOW_TITLE =
  /엠카운트다운|m\s*countdown|mcountdown|엠카|뮤직뱅크|music\s*bank|뮤뱅|음악중심|music core|쇼음악중심|음중|인기가요|inkigayo|(?<![가-힣A-Za-z0-9])인가(?![가-힣A-Za-z0-9])|더쇼|the show|쇼챔피언|show champion|쇼챔|comeback stage|컴백\s*무대/i;
const FANCAM_TITLE =
  /직캠|입덕직캠|얼빡직캠|페이스캠|fancam|fan cam|face\s*cam|eye contact|아이컨택|백스테이지|backstage|열린\s*음악회|open concert/i;
const STAGE_TITLE =
  /엠카운트다운|m\s*countdown|mcountdown|엠카|뮤직뱅크|music\s*bank|뮤뱅|음악중심|music core|쇼음악중심|음중|인기가요|inkigayo|(?<![가-힣A-Za-z0-9])인가(?![가-힣A-Za-z0-9])|더쇼|the show|쇼챔피언|show champion|쇼챔|직캠|입덕직캠|얼빡직캠|페이스캠|fancam|fan cam|face\s*cam|eye contact|아이컨택|백스테이지|backstage|열린\s*음악회|open concert|comeback stage|컴백\s*무대/i;
const CONCERT_TITLE =
  /콘서트|concert|팬콘|fan concert|팬\s*콘서트|롤라팔루자|lollapalooza|서머소닉|summer sonic|가요대전|가요대축제|가요대제전|가요대상|gayo daejeon|gayo daejejeon|song festival|music festival|golden disc|inkigayo live|MAMA|MMA|KGMA|골든디스크|golden disc|축제|festival|festiiival/i;
const ORIGINAL_SERIES_TITLE =
  /1\s*,\s*2\s*,\s*3\s*IVE|(?<![A-Za-z])IVE ON(?![A-Za-z])|(?<![A-Za-z])IVE OFF(?![A-Za-z])|(?<![A-Za-z])IVE LOG(?![A-Za-z])|알아이브|앜아이브|IVE-minute|Inside IVE|Inside Scout|DIVE INTO IVE|IVE'S WEEK|IVE SPECIAL CLIP|키키팡팡|KiiiPoiiint|Kiiiword|(?:^|\[)\s*티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO/i;
const ORIGINAL_TITLE =
  /1\s*,\s*2\s*,\s*3\s*IVE|(?<![A-Za-z])IVE ON(?![A-Za-z])|(?<![A-Za-z])IVE OFF(?![A-Za-z])|(?<![A-Za-z])IVE LOG(?![A-Za-z])|알아이브|앜아이브|IVE-minute|Inside IVE|DIVE INTO IVE|IVE'S WEEK|IVE SPECIAL CLIP|Behind|비하인드|making film|\[making\]|making behind|making of|photo making|메이킹|녹음실|recording film|recording behind|jacket behind|jacket shoot|\bjacket\b|자켓|mv shoot|reaction|리액션|키키팡팡|KiiiPoiiint|Kiiiword|(?:^|\[)\s*티키타카|Kiiick it|WhyKiiiKiii|KiiiDEO/i;
const VARIETY_SHOW =
  /컬투쇼|가요광장|살롱드립|salon drip|차쥐뿔|할명수|halmyungsoo|집대성|zip daesung|리무진서비스|leemujin service|킬링보이스|잇츠라이브|it's live|its live|스튜디오 춤|studio choom|인간극장|idol human theater|아는 형님|아는형님|knowing bros|놀라운 토요일|amazing\s*saturday|놀토|런닝맨|running man|지구오락실|earth arcade|우주떡집|space rice cake|space rice|space tteok|woozoo tteok|워크맨|workdol|워크돌|주간아이돌|weekly idol|주간아|weekly playlist|위플플|놀면 뭐하니|hangout with yoo|놀뭐|전참시|전지적 참견|사장님 귀는 당나귀|boss in the mirror|집 나가면 개호강|냉장고를 부탁해|최강야구|크레이지 리치 코리안|crazy rich koreans|더 시즌즈|the seasons|유퀴즈|youquiz|복면가왕|굿모닝\s*fm|정오의 희망곡|친한친구|the first take|1thek|1thekillpo|원더킬포|be original|unfiltered cam|stage break|스테이지브레이크|dance society|댄스 소사이어티|citypop car live|시티팝 카 라이브|kollabo project|콜라보 프로젝트|아이돌등판|\biddp\b|출장십오야|game\s*caterers|gamecaterers|hangoutwithyoo|k-?909|jtbc\s*뉴스|뉴스룸|즐거움송|tvn joy|라디오|idol\s*radio|아이돌라디오|mbc radio/i;
const VARIETY_GENERIC = /예능|라디오/i;

export function classifyContent(video: ContentVideo): Exclude<ContentBucket, "all" | "past"> {
  if (isPersonalPlaylist(video.category) && video.channel === video.category) return "original";
  const stored = video.bucket ? BUCKET_FROM_LABEL[video.bucket] : undefined;
  if (stored) return stored;
  if (video.category.trim().toLowerCase() === "notice" || video.bucket === "Notice") return "official";

  const title = video.title ?? "";
  const description = video.description ?? "";
  const playlist = video.category.trim().toLowerCase();

  const isTeaser = TEASER_TITLE.test(title);
  const isBehind = BEHIND_TITLE.test(title);
  const isDance = DANCE_PRACTICE.test(title);
  const albumCover = ALBUM_COVER.test(title) || ALBUM_COVER.test(video.category);
  const magazineCover = MAGAZINE_COVER.test(title) && !/covered|dance\s*cover|vocal\s*cover|special\s*stage\s*cover|롤모델\s*커버/i.test(title);
  const titleCover = COVER_TITLE.test(title) && !albumCover && !magazineCover && !isBehind && !isDance;
  const weeklyPlaylistClip = /weekly playlist|주간아.{0,8}캠/i.test(title);
  const descriptionCover =
    COVER_DESCRIPTION.test(description.slice(0, 160)) &&
    !MAGAZINE_COVER.test(description.slice(0, 160)) &&
    !ALBUM_COVER.test(description.slice(0, 160)) &&
    ((!VARIETY_SHOW.test(title) && !/weekly idol|주간아이돌/i.test(title)) || weeklyPlaylistClip);

  if (titleCover || (!COVER_TITLE.test(title) && descriptionCover && !isBehind && !isDance && !isTeaser && !albumCover && !magazineCover) || (weeklyPlaylistClip && /원곡/.test(`${title}\n${description.slice(0, 240)}`) && !isBehind && !isDance)) {
    return "cover";
  }
  if (
    !isTeaser &&
    !isBehind &&
    !/reaction|리액션|making|메이킹|sketch|concept film|coming soon|spoiler|acceptance|수상|찍어봄|watch the mv|뮤비 설명|watching the mv/i.test(title) &&
    (MV_TITLE.test(title) ||
      (PERFORMANCE_VIDEO.test(title) && !STAGE_TITLE.test(title) && !CONCERT_TITLE.test(title)) ||
      (MV_SERIES.has(playlist) &&
        !MV_PLAYLIST_EXCLUDE.test(title) &&
        /music video|뮤직비디오|\bM\s*\/\s*V\b|\bMV\b/i.test(description)))
  ) {
    return "mv";
  }
  if (isBehind) return "original";
  if (isDance) return "official";
  if (CONCERT_TITLE.test(title) && /performance|무대|직캠|fancam|winner|수상/i.test(title) && !isBehind) return "concert";
  if (VARIETY_SHOW.test(title) || INTERVIEW_TITLE.test(title)) return "variety";
  if (ORIGINAL_SERIES_TITLE.test(title)) return "original";
  if (
    !isBehind &&
    !isDance &&
    !isTeaser &&
    !INTERVIEW_TITLE.test(title) &&
    !VARIETY_SHOW.test(title) &&
    !MUSIC_SHOW_TITLE.test(title) &&
    !/quiz|퀴즈/i.test(title) &&
    (!ORIGINAL_SERIES_TITLE.test(title) || /fan concert|팬콘|팬\s*콘서트|콘서트|concert/i.test(title)) &&
    (CONCERT_TITLE.test(title) || CONCERT_TITLE.test(video.category) || CONCERT_SERIES.has(playlist))
  ) {
    return "concert";
  }
  if (
    !isDance &&
    !isBehind &&
    !isTeaser &&
    !VARIETY_SHOW.test(title) &&
    !INTERVIEW_TITLE.test(title) &&
    !(CONCERT_TITLE.test(title) && !MUSIC_SHOW_TITLE.test(title)) &&
    (MUSIC_SHOW_TITLE.test(title) || FANCAM_TITLE.test(title) || (STAGE_SERIES.has(playlist) && !CONCERT_TITLE.test(title) && !ORIGINAL_SERIES_TITLE.test(title)))
  ) {
    return "stage";
  }
  if (VARIETY_SHOW.test(title) || INTERVIEW_TITLE.test(title) || (VARIETY_GENERIC.test(title) && !STAGE_TITLE.test(title)) || (VARIETY_SHOW.test(description.slice(0, 240)) && !STAGE_TITLE.test(title) && !CONCERT_TITLE.test(title))) {
    return "variety";
  }
  if (ORIGINAL_TITLE.test(title) || ORIGINAL_TITLE.test(video.category) || ORIGINAL_SERIES.has(playlist)) {
    return "original";
  }
  const descriptionHead = description.slice(0, 240);
  if (VARIETY_SHOW.test(descriptionHead) && !STAGE_TITLE.test(title)) return "variety";
  if (STAGE_TITLE.test(descriptionHead) && !isDance && !isTeaser && !CONCERT_TITLE.test(title)) return "stage";
  if (CONCERT_TITLE.test(descriptionHead) && !isDance && !isTeaser && !STAGE_TITLE.test(title) && !/quiz|퀴즈/i.test(title)) {
    return "concert";
  }
  if (BEHIND_TITLE.test(descriptionHead) && !isTeaser) return "original";
  return "official";
}

function bucketLabel(bucket: ContentBucket): string | null {
  if (bucket === "all") return null;
  return CONTENT_BUCKETS.find((item) => item.id === bucket)?.label ?? null;
}

function filterChipLabel(label: string): string {
  return label
    .replaceAll("Original contents", "Original Contents")
    .replaceAll("Official / challenge", "Official / Challenge")
    .replaceAll("Behind / teaser", "Behind / Teaser");
}

function categoriesFor(contents: ContentVideo[], group: GroupFilter, bucket: ContentBucket): string[] {
  const ive: string[] = [];
  const kiki: string[] = [];
  const rest: string[] = [];
  for (const item of contents) {
    if (group !== "all" && item.group !== group) continue;
    if (bucket === "past") {
      if (!(item.playlists ?? []).some((name) => ERA_PLAYLISTS.includes(name as EraPlaylist))) continue;
    } else if (bucket !== "all" && classifyContent(item) !== bucket) continue;
    if (isHiddenOwnChannel(item.category)) continue;
    if (ive.includes(item.category) || kiki.includes(item.category) || rest.includes(item.category)) continue;
    if (item.group === "IVE") ive.push(item.category);
    else if (item.group === "KiiiKiii") kiki.push(item.category);
    else rest.push(item.category);
  }
  return [...ive, ...kiki, ...rest];
}

function seriesOwner(contents: ContentVideo[], category: string): "IVE" | "KiiiKiii" | null {
  const owner = contents.find((item) => item.category === category)?.group;
  return owner === "IVE" || owner === "KiiiKiii" ? owner : null;
}

export type CategoryShelfItem = { name: string; count: number; group: "IVE" | "KiiiKiii" | null };

function shelfItemGroup(contents: ContentVideo[], name: string): "IVE" | "KiiiKiii" | null {
  if (name === "IVE" || name === "KiiiKiii") return name;
  return seriesOwner(contents, name);
}
export type CategoryShelfSection = { title: string; items: CategoryShelfItem[] };
export type CategoryShelfData = {
  firstTier: CategoryShelfItem[];
  overflowCount: number;
  sections: CategoryShelfSection[];
};

const FIRST_TIER_BY_BUCKET: Record<Exclude<ContentBucket, "all">, string[]> = {
  mv: ["IVE", "KiiiKiii", "STARSHIP", "MV", "MUSIC VIDEO", "IVE SPECIAL CLIP"],
  stage: ["IVE STAGE", "KK'stage", "KBS WORLD TV", "Mnet K-POP", "KBS Kpop", "MBCkpop"],
  cover: ["IVE SPECIAL CLIP", "DIVE INTO IVE", "IVE STAGE", "KiiiPlay", "KBS Kpop", "KBS WORLD TV"],
  concert: ["IVE STAGE", "IVE", "IVE SPECIAL CLIP", "KK'stage", "Golden Disc", "KCON official"],
  original: ["IVE SPECIAL CLIP", "IVE ON", "KiiiPoiiint", "1,2,3 IVE", "IVE LOG", "키키팡팡"],
  variety: ["IVE SPECIAL CLIP", "IVE STAGE", "JTBC Voyage", "샾잉 #ing", "디글 :Diggle", "it's Live"],
  official: ["IVE", "KiiiKiii", "STARSHIP", "MV", "DANCE ARCHIVE", "KBS Kpop"],
  notice: ["IVE", "KiiiKiii"],
  past: [],
};

const OFFICIAL_CHANNEL_NAMES = new Set(["IVE", "KiiiKiii", "STARSHIP", "IVE STAGE", "KK'stage"]);
const OFFICIAL_SERIES_NAMES = new Set([
  "IVE ON",
  "IVE OFF",
  "IVE LOG",
  "IVE'S WEEK",
  "IVE SPECIAL CLIP",
  "1,2,3 IVE",
  "DIVE INTO IVE",
  "Inside IVE",
  "KiiiPoiiint",
  "키키팡팡",
  "Kiiiword",
  "KiiiDEO",
  "KiiiPlay",
  "WhyKiiiKiii",
  "MV",
  "MUSIC VIDEO",
]);

function isBroadcasterName(name: string): boolean {
  return /KBS|Mnet|MBC|SBS|M2|1theK|JTBC|tvN|멜론|Melon/i.test(name);
}

function shelfSectionTitle(
  bucket: Exclude<ContentBucket, "all">,
  name: string,
  contents: ContentVideo[],
): string {
  if (bucket === "notice" || OFFICIAL_CHANNEL_NAMES.has(name)) {
    return "공식 채널";
  }
  if (bucket === "original") {
    const owner = seriesOwner(contents, name);
    if (owner === "KiiiKiii") return "KiiiKiii 공식 시리즈";
    if (owner === "IVE") return "IVE 공식 시리즈";
    return OFFICIAL_SERIES_NAMES.has(name) || /IVE|Kiii|키키/i.test(name) ? "IVE 공식 시리즈" : "기타";
  }
  if (bucket === "stage") {
    if (OFFICIAL_SERIES_NAMES.has(name) || /STAGE|stage|KiiiDEO/i.test(name)) return "공식 스테이지";
    if (isBroadcasterName(name)) return "방송국";
    return "기타";
  }
  if (bucket === "concert") {
    if (isBroadcasterName(name)) return "방송국";
    if (/Disc|KCON|AWARD|FesTiiival|festival|가요/i.test(name)) return "시상식 · 페스티벌";
    return "공식 채널 · 시리즈";
  }
  if (bucket === "variety") {
    if (OFFICIAL_CHANNEL_NAMES.has(name) || OFFICIAL_SERIES_NAMES.has(name)) return "공식 채널 · 시리즈";
    return "예능 · 방송";
  }
  if (bucket === "mv" || bucket === "cover" || bucket === "official") {
    if (OFFICIAL_SERIES_NAMES.has(name)) return "공식 시리즈";
    if (isBroadcasterName(name)) return "방송국";
    return "기타";
  }
  return "기타";
}

export function buildCategoryShelf(
  contents: ContentVideo[],
  notices: NoticePost[],
  group: GroupFilter,
  bucket: ContentBucket,
): CategoryShelfData | null {
  if (bucket === "all" || bucket === "past") return null;
  const counts = new Map<string, number>();
  if (bucket === "notice") {
    for (const notice of notices) {
      if (group !== "all" && notice.group !== group) continue;
      const name = notice.group === "IVE" || notice.group === "KiiiKiii" ? notice.group : null;
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  } else {
    for (const video of contents) {
      if (video.shorts) continue;
      if (group !== "all" && video.group !== group) continue;
      if (classifyContent(video) !== bucket) continue;
      const name = video.category?.trim();
      if (!name || isHiddenOwnChannel(name)) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  const firstTier: CategoryShelfItem[] = [];
  for (const name of FIRST_TIER_BY_BUCKET[bucket]) {
    const count = counts.get(name);
    if (!count) continue;
    firstTier.push({ name, count, group: shelfItemGroup(contents, name) });
    if (firstTier.length >= 6) break;
  }
  const firstNames = new Set(firstTier.map((item) => item.name));
  const overflow = [...counts.entries()]
    .filter(([name]) => !firstNames.has(name))
    .map(([name, count]) => ({ name, count, group: shelfItemGroup(contents, name) }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, "ko"));

  const sectionMap = new Map<string, CategoryShelfItem[]>();
  for (const item of overflow) {
    const title = shelfSectionTitle(bucket, item.name, contents);
    const list = sectionMap.get(title) ?? [];
    list.push(item);
    sectionMap.set(title, list);
  }

  return {
    firstTier,
    overflowCount: overflow.length,
    sections: [...sectionMap.entries()].map(([title, items]) => ({ title, items })),
  };
}

export function CategoryShelf({
  data,
  active,
  onSelect,
}: {
  data: CategoryShelfData;
  active: string | null;
  onSelect: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [data]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (data.firstTier.length === 0 && data.overflowCount === 0) return null;

  return (
    <div ref={rootRef}>
      <div className="flex w-full items-center gap-2.5 overflow-x-auto py-1.5">
        {data.firstTier.map((item) => (
          <button
            key={item.name}
            type="button"
            aria-pressed={active === item.name}
            onClick={() => {
              onSelect(item.name);
              setOpen(false);
            }}
            data-group={item.group ?? undefined}
            className={`series-shelf-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 transition-all duration-200 active:scale-95 ${
              active === item.name ? "is-active font-bold" : ""
            }`}
          >
            <span className="series-shelf-spark text-[11px]" data-group={item.group ?? undefined} aria-hidden="true">
              ✦
            </span>
            <span className={`text-[13px] ${active === item.name ? "font-bold" : "font-medium"}`}>{item.name}</span>
            <span className="series-shelf-count text-[11px] tabular-nums">{item.count}</span>
          </button>
        ))}
        {data.overflowCount > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className={`series-shelf-pill ml-auto inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-medium transition-all duration-200 active:scale-95 ${
              open ? "is-active" : ""
            }`}
          >
            전체 보기 (+{data.overflowCount}) ▾
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-2 max-h-[70vh] w-full overflow-y-auto rounded-2xl border border-white/10 bg-[#181B2C] p-3">
          <div className="flex flex-col gap-2.5">
            {data.sections.map((section) => (
              <section key={section.title} className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="mb-2 text-[11px] font-semibold tracking-wide text-white/55">{section.title}</p>
                <div className="flex flex-wrap gap-1.5">
                  {section.items.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      aria-pressed={active === item.name}
                      onClick={() => {
                        onSelect(item.name);
                        setOpen(false);
                      }}
                      data-group={item.group ?? undefined}
                      className={`series-shelf-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3 transition-all duration-200 active:scale-95 ${
                        active === item.name ? "is-active font-bold" : ""
                      }`}
                    >
                      <span className="series-shelf-spark text-[11px]" data-group={item.group ?? undefined} aria-hidden="true">
                        ✦
                      </span>
                      <span className={`text-[12px] ${active === item.name ? "font-bold" : "font-medium"}`}>{item.name}</span>
                      <span className="series-shelf-count text-[11px] tabular-nums">{item.count}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const BUCKET_SEARCH_ALIASES: Record<string, string[]> = {
  mv: ["MV", "M/V", "뮤비", "뮤직비디오"],
  stage: ["Stage", "무대"],
  cover: ["Cover", "커버"],
  concert: ["Concert", "콘서트", "공연"],
  original: ["Original Contents", "Original contents", "오리지널", "자체컨텐츠"],
  variety: ["Variety", "예능"],
  official: ["Official", "공식"],
  notice: ["Notice", "공지"],
  past: ["과거"],
};

function searchExtras(video: Video): string[] {
  const category = contentCategory(video);
  const bucketId =
    "category" in video && typeof (video as ContentVideo).category === "string"
      ? classifyContent(video as ContentVideo)
      : "";
  const bucket = bucketId ? bucketLabel(bucketId) : "";
  const aliases = bucketId ? (BUCKET_SEARCH_ALIASES[bucketId] ?? []) : [];
  const dotted = video.date ? formatDate(video.date) : "";
  return [category ?? "", bucket ?? "", ...aliases, dotted].filter(Boolean);
}

function matchesQuery(video: Video, query: string): boolean {
  if (!query) return true;
  return matchesVideoQuery(video, query, searchExtras(video));
}

function eraPlaylistMember(playlist: string | null): string | null {
  if (!playlist) return null;
  const match = playlist.match(/^(.+?)\(/);
  return match?.[1] ?? null;
}

export function formatCount(value: number): string {
  return value.toLocaleString("ko-KR");
}

function yearsFrom(videos: Array<{ date: string | null }>): string[] {
  const years = new Set<string>();
  for (const video of videos) {
    if (video.date && /^\d{4}/.test(video.date)) years.add(video.date.slice(0, 4));
  }
  return [...years].sort((left, right) => right.localeCompare(left));
}

export function isShortVideo(video: Video): boolean {
  return video.shorts === true;
}

// The archive's large-screen/cinema layout is for regular videos only.
function usesShortsWatchLayout(section: SectionTab, video: Video): boolean {
  return section === "shorts" || isShortsPlayback(video);
}

export function isOfficialSection(section: SectionTab): boolean {
  return section === "contents" || section === "shorts";
}

export function isHubSection(section: SectionTab): boolean {
  return section === "awards";
}

export function usesContentScope(section: SectionTab): boolean {
  return isOfficialSection(section) || isHubSection(section);
}

function noticePreviewLines(text: string): [string, string] {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/^\[?📢\]?$/.test(line));
  return [lines[0] ?? "Notice", lines[1] ?? ""];
}

export function noticeTitle(notice: NoticePost): string {
  const [first] = noticePreviewLines(notice.text || notice.title);
  return first;
}

export function youtubeOriginalUrl(video: { video_id: string; url?: string | null }): string {
  if (video.url && /(?:youtube\.com|youtu\.be)\//.test(video.url)) return video.url;
  return `https://www.youtube.com/watch?v=${video.video_id}`;
}

export async function copyTextToClipboard(value: string): Promise<void> {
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
}

export function isFreshUpload(
  video: { date: string | null; published_at?: string | null },
  nowMs = Date.now(),
): boolean {
  const raw = video.published_at?.trim() || video.date?.trim() || "";
  if (!raw) return false;
  const stamp = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00+09:00` : raw;
  const uploaded = Date.parse(stamp);
  if (Number.isNaN(uploaded)) return false;
  const age = nowMs - uploaded;
  return age >= -60_000 && age <= 48 * 60 * 60 * 1000;
}

function sortVideos(list: Video[], sort: SortOrder): Video[] {
  return [...list].sort((a, b) => {
    const left = a.date ?? "";
    const right = b.date ?? "";
    if (left === right) return 0;
    if (!left) return 1;
    if (!right) return -1;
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

function parseMembersParam(value: string | null): string[] {
  if (!value) return [];
  const known = new Set<string>([...IVE_MEMBERS, ...KIIIKIII_MEMBERS]);
  return value
    .split(",")
    .map((name) => name.trim())
    .filter((name) => known.has(name));
}

const DEFAULT_TAB: SectionTab = "contents";

function sectionStartsOfficial(
  initialTab: SectionTab | null,
  initialContent: ContentVideo | null,
  initialBerriz: Video | null,
  initialYoutube: Video | null,
) {
  if (initialTab === "contents" || initialTab === "shorts" || initialTab === "awards") return true;
  if (initialTab === "youtube" || initialTab === "berriz") return false;
  if (initialContent && !initialBerriz && !initialYoutube) return true;
  if (initialYoutube || initialBerriz) return false;
  return true;
}

type ListHistoryState = {
  playerOpen?: boolean;
  listUrl?: string;
  listPage?: number;
  listScrollY?: number;
  contentBucket?: ContentBucket;
  shortsBucket?: ShortsBucket;
  contentCategoryFilter?: string | null;
  favoritesOnly?: boolean;
  watchLaterOnly?: boolean;
  recentOnly?: boolean;
  sort?: SortOrder;
};

function homeUrl() {
  return "/";
}

function syncArchiveUrl({
  videoId,
  tab,
  group,
  members,
  year,
  query,
  channel,
}: {
  videoId: string | null;
  tab: SectionTab;
  group: GroupFilter;
  members: string[];
  year: string;
  query: string;
  channel: string | null;
}) {
  const url = new URL(window.location.href);
  if (videoId) url.searchParams.set("v", videoId);
  else url.searchParams.delete("v");
  if (tab !== DEFAULT_TAB) url.searchParams.set("tab", tab);
  else url.searchParams.delete("tab");
  if (group === "IVE" || group === "KiiiKiii") url.searchParams.set("group", group);
  else url.searchParams.delete("group");
  if (members.length > 0) url.searchParams.set("member", members.join(","));
  else url.searchParams.delete("member");
  if (year && year !== "all") url.searchParams.set("year", year);
  else url.searchParams.delete("year");
  if (query.trim()) url.searchParams.set("q", query.trim());
  else url.searchParams.delete("q");
  if (channel?.trim()) url.searchParams.set("channel", channel.trim());
  else url.searchParams.delete("channel");
  const next = url.searchParams.toString() ? `${url.pathname}${url.search}${url.hash}` : homeUrl();
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(window.history.state, "", next);
}

function playerHistoryOpen() {
  return Boolean(window.history.state && window.history.state.playerOpen);
}

function pushPlayerHistory(videoId: string, listState: ListHistoryState) {
  const url = new URL(window.location.href);
  url.searchParams.set("v", videoId);
  window.history.pushState({ ...listState, playerOpen: true }, "", `${url.pathname}${url.search}${url.hash}`);
}

function historyStateWithoutPlayer() {
  const current = window.history.state;
  if (!current || typeof current !== "object") return current ?? null;
  return { ...current, playerOpen: false };
}

function clearPlayerHistory() {
  if (!playerHistoryOpen()) return;
  const url = new URL(window.location.href);
  url.searchParams.delete("v");
  const next = url.searchParams.toString() ? `${url.pathname}${url.search}${url.hash}` : homeUrl();
  window.history.replaceState(historyStateWithoutPlayer(), "", next);
}

function resetHomeHistory() {
  window.history.replaceState(historyStateWithoutPlayer(), "", homeUrl());
}

function readJson(key: string): unknown {
  const result = readStoredJson("localStorage", key);
  return result.ok ? result.value : undefined;
}

function writeJson(key: string, value: unknown) {
  writeStoredJson("localStorage", key, value);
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
  archiveCount,
  releaseNotes,
  awardsArchive,
  mvViews,
  chartContext,
  shortsOriginals,
  initialVideoId,
  initialTab,
  initialGroup,
  initialMembers,
  initialYear,
  initialQuery,
  initialChannel,
  today,
  lastUpdated,
}: {
  videos: Video[];
  contents: ContentVideo[];
  youtubeLives: Video[];
  notices: NoticePost[];
  archiveCount: number;
  releaseNotes: ReleaseNotesData;
  awardsArchive: AwardsArchive;
  mvViews: MvViews;
  chartContext: ChartContext;
  shortsOriginals: ShortsOriginals;
  initialVideoId: string | null;
  initialTab: SectionTab | null;
  initialGroup: "IVE" | "KiiiKiii" | null;
  initialMembers: string[];
  initialYear: string;
  initialQuery: string;
  initialChannel: string;
  today: string;
  lastUpdated: string | null;
}) {
  const initialContent =
    contents.find((video) => video.video_id === initialVideoId) ?? null;
  const initialBerriz = videos.find((video) => video.video_id === initialVideoId) ?? null;
  const initialYoutube = youtubeLives.find((video) => video.video_id === initialVideoId) ?? null;
  const [section, setSection] = useState<SectionTab>(() => {
    if (
      initialTab === "contents" ||
      initialTab === "shorts" ||
      initialTab === "youtube" ||
      initialTab === "berriz" ||
      initialTab === "awards"
    ) {
      return initialTab;
    }
    if (initialContent && !initialBerriz && !initialYoutube) {
      return isShortVideo(initialContent) ? "shorts" : "contents";
    }
    if (initialYoutube && !initialBerriz) return "youtube";
    if (initialBerriz) return "berriz";
    return "contents";
  });
  const officialInitial = sectionStartsOfficial(initialTab, initialContent, initialBerriz, initialYoutube);
  const restoredMembers = initialMembers.filter((name) => memberGroup(name));
  const restoredGroup =
    initialGroup ??
    (restoredMembers[0] ? memberGroup(restoredMembers[0]) : null) ??
    "all";
  const [group, setGroup] = useState<GroupFilter>(officialInitial ? "all" : restoredGroup);
  const [members, setMembers] = useState<string[]>(officialInitial ? [] : restoredMembers);
  const [groupOnly, setGroupOnly] = useState<GroupOnlyFilter>(null);
  const [contentGroup, setContentGroup] = useState<GroupFilter>(
    officialInitial ? (restoredGroup === "all" && (initialTab === "awards") ? "IVE" : restoredGroup) : "all",
  );
  const [contentBucket, setContentBucket] = useState<ContentBucket>("all");
  const [bucketExclude, setBucketExclude] = useState(false);
  const [playlistFilter, setPlaylistFilter] = useState<QuickPlaylist | null>(null);
  const [ytPlaylistFilter, setYtPlaylistFilter] = useState<PlaylistTag | null>(null);
  const [pastPlaylist, setPastPlaylist] = useState<EraPlaylist | null>(null);
  const [shortsBucket, setShortsBucket] = useState<ShortsBucket>("all");
  const [youtubeBucket, setYoutubeBucket] = useState<YoutubeLiveBucket>("all");
  const [berrizBucket, setBerrizBucket] = useState<BerrizLiveBucket>("all");
  const [contentCategoryFilter, setContentCategoryFilter] = useState<string | null>(null);
  const [contentMembers, setContentMembers] = useState<string[]>(officialInitial ? restoredMembers : []);
  const [contentGroupOnly, setContentGroupOnly] = useState<GroupOnlyFilter>(null);
  const [year, setYear] = useState(initialYear || "all");
  const [pcMonth, setPcMonth] = useState("all");
  const [pcAwardType, setPcAwardType] = useState<AwardType>("all");
  const [pcWide, setPcWide] = useState(true);
  const [pcWideReady, setPcWideReady] = useState(false);
  useEffect(() => {
    try { setPcWide(window.localStorage.getItem("ikahive.pcWide") !== "false"); } catch {}
    setPcWideReady(true);
  }, []);
  useEffect(() => {
    if (!pcWideReady) return;
    try { window.localStorage.setItem("ikahive.pcWide", String(pcWide)); } catch {}
  }, [pcWide, pcWideReady]);
  const [pcCopyError, setPcCopyError] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [channelFilter, setChannelFilter] = useState(initialChannel);
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));
  const [homeRefreshKey, setHomeRefreshKey] = useState(0);
  const [sort, setSort] = useState<SortOrder>("newest");
  const [yearOpen, setYearOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [listPage, setListPage] = useState(1);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [watchLaterOnly, setWatchLaterOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [watchLater, setWatchLater] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [recentAt, setRecentAt] = useState<RecentAtMap>({});
  const [recentClearOpen, setRecentClearOpen] = useState(false);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [playing, setPlaying] = useState<Video | null>(
    () => initialBerriz ?? initialYoutube ?? initialContent,
  );
  const videoComments = useVideoComments(playing?.video_id ?? null);
  const [shortsDetailsOpen, setShortsDetailsOpen] = useState(false);
  const [shortsCommentsOpen, setShortsCommentsOpen] = useState(false);
  const [shortsStarted, setShortsStarted] = useState(false);
  const [shortsMetaVisible, setShortsMetaVisible] = useState(false);
  const [playerChromeVisible, setPlayerChromeVisible] = useState(true);
  const [playerHoverShield, setPlayerHoverShield] = useState(false);
  const [playerActive, setPlayerActive] = useState(false);
  const playerChromeVisibleRef = useRef(true);
  const shortsPlayRequestedRef = useRef(false);
  const shortsLastTimeRef = useRef(0);
  const listScrollRef = useRef(0);
  const restoreScrollRef = useRef(false);
  const listSnapshotRef = useRef<ListHistoryState>({});
  const [viewingNotice, setViewingNotice] = useState<NoticePost | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isAndroidApp, setIsAndroidApp] = useState(false);
  const [viewReady, setViewReady] = useState(false);
  const pcPremium = viewReady && !isMobileViewport && !isAndroidApp;
  const month = pcPremium && year !== "all" ? pcMonth : "all";
  const pcScope = useMemo(() => ({ group: contentGroup, members: contentMembers, year, month, query }), [contentGroup, contentMembers, year, month, query]);
  useEffect(() => { setPcMonth("all"); }, [year, section]);
  useEffect(() => { setPcAwardType("all"); }, [section, contentGroup, contentMembers]);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const yearMenuRef = useRef<HTMLDivElement>(null);
  const playlistMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const playerHostRef = useRef<HTMLDivElement>(null);
  const playerFrameRef = useRef<HTMLDivElement>(null);
  const youtubeRef = useRef<YoutubePlayer | null>(null);
  const universalPlayerRef = useRef<IkahivePlayerHandle | null>(null);
  const [liveReplayPlaying, setLiveReplayPlaying] = useState(false);
  const [liveReplayTime, setLiveReplayTime] = useState(0);
  const [liveReplayDuration, setLiveReplayDuration] = useState(0);
  const [liveReplayMuted, setLiveReplayMuted] = useState(false);
  const [liveReplayFullscreen, setLiveReplayFullscreen] = useState(false);
  const embedSeedRef = useRef<string | null>(playing?.video_id ?? null);
  const filteredRef = useRef<Video[]>([]);
  const playingRef = useRef<Video | null>(playing);
  const resumeRef = useRef<string | null>(null);
  const resumedForRef = useRef<string | null>(null);
  const previewStartRef = useRef(0);
  const skipSavedResumeRef = useRef(false);
  const lastProgressSaveRef = useRef(0);

  playingRef.current = playing;
  const sectionRef = useRef(section);
  sectionRef.current = section;

  useLayoutEffect(() => watchPlatform((mobile, android) => {
    setIsMobileViewport(mobile);
    setIsAndroidApp(android);
    setViewReady(true);
  }), []);

  const uniqueContents = useMemo(() => uniqueByVideoId(contents), [contents]);
  const officialContents = useMemo(() => uniqueContents.filter((video) => !isShortVideo(video)), [uniqueContents]);
  const officialShorts = useMemo(() => uniqueContents.filter((video) => isShortVideo(video)), [uniqueContents]);
  const liveVideos = section === "youtube" ? youtubeLives : section === "shorts" ? officialShorts : section === "contents" || isHubSection(section) ? officialContents : videos;
  const liveReplay = Boolean(playing && youtubeLives.some((video) => video.video_id === playing.video_id));
  const catalog = isHubSection(section) ? uniqueContents : isOfficialSection(section) ? (section === "shorts" ? officialShorts : officialContents) : liveVideos;
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const linkToastTimer = useRef<number | null>(null);
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const visibleNotices = useMemo(() => {
    if (section !== "contents" || contentBucket !== "notice" || bucketExclude) return [];
    const needle = query.trim().toLowerCase();
    return notices.filter((notice) => {
      if (!videoInGroup(notice, contentGroup)) return false;
      if (year !== "all" && !notice.date?.startsWith(year)) return false;
      if (month !== "all" && !matchesDate(notice.date, year, month)) return false;
      if (!needle) return true;
      return matchesHaystack(
        buildSearchHaystack(
          {
            video_id: notice.post_id,
            title: notice.title,
            member: null,
            group: notice.group,
            date: notice.date,
            description: notice.text,
          },
          ["Notice", "공지", "All"],
        ),
        needle,
      );
    });
  }, [section, contentBucket, bucketExclude, notices, contentGroup, year, month, query]);
  const facetMembers = usesContentScope(section) ? contentMembers : members;
  const facetGroup = usesContentScope(section) ? contentGroup : group;
  const yearOptions = useMemo(() => {
    if (pcPremium && isHubSection(section)) return awardYears(awardsArchive, pcScope, mvViews);
    if (section === "contents" && contentBucket === "notice" && !bucketExclude) {
      return yearsFrom(notices.filter((notice) => videoInGroup(notice, contentGroup)));
    }
    const room = usesContentScope(section) ? (section === "shorts" ? officialShorts : officialContents) : liveVideos;
    return yearsFrom(
      room.filter((video) => {
        if (facetMembers.length > 0) {
          if (!matchesSelectedMembers(video, facetMembers)) return false;
        } else if (!videoInGroup(video, facetGroup)) return false;
        if (playlistFilter && !matchesQuickPlaylist(video, playlistFilter)) return false;
        if (!matchesPlaylist(video, ytPlaylistFilter?.id ?? null)) return false;
        if (section === "contents" && contentBucket !== "all" && contentBucket !== "notice") {
          if (contentBucket === "past") {
            const inPast = (video.playlists ?? []).some((name) => ERA_PLAYLISTS.includes(name as EraPlaylist));
            if (bucketExclude ? inPast : !inPast) return false;
            if (!bucketExclude && pastPlaylist && !(video.playlists ?? []).includes(pastPlaylist)) return false;
          } else if ("category" in video) {
            const matched = classifyContent(video as ContentVideo) === contentBucket;
            if (bucketExclude ? matched : !matched) return false;
          }
        }
        if (section === "shorts" && shortsBucket !== "all") {
          const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
          if (bucketExclude ? bucket === shortsBucket : bucket !== shortsBucket) return false;
        }
        return true;
      }),
    );
  }, [
    section,
    contentBucket,
    bucketExclude,
    notices,
    contentGroup,
    officialShorts,
    officialContents,
    liveVideos,
    facetMembers,
    facetGroup,
    pastPlaylist,
    playlistFilter,
    pcPremium, awardsArchive, pcScope, mvViews,
    shortsBucket,
  ]);
  const enabledContentBuckets = useMemo(() => {
    const enabled = new Set<ContentBucket>(["all"]);
    const scoped = officialContents.filter((video) => {
      if (contentMembers.length > 0) {
        if (!matchesSelectedMembers(video, contentMembers)) return false;
      } else if (!videoInGroup(video, contentGroup)) return false;
      if (year !== "all" && !video.date?.startsWith(year)) return false;
      return true;
    });
    for (const bucket of CONTENT_BUCKETS) {
      if (bucket.id === "all") continue;
      if (bucket.id === "past" && contentGroup !== "IVE") continue;
      if (bucket.id === "notice") {
        if (notices.some((notice) => videoInGroup(notice, contentGroup) && (year === "all" || notice.date?.startsWith(year)))) {
          enabled.add("notice");
        }
        continue;
      }
      if (bucket.id === "past") {
        if (scoped.some((video) => (video.playlists ?? []).some((name) => ERA_PLAYLISTS.includes(name as EraPlaylist)))) {
          enabled.add("past");
        }
        continue;
      }
      if (scoped.some((video) => classifyContent(video) === bucket.id)) enabled.add(bucket.id);
    }
    return enabled;
  }, [officialContents, notices, contentMembers, contentGroup, year]);
  const enabledShortsBuckets = useMemo(() => {
    const enabled = new Set<ShortsBucket>(["all"]);
    const scoped = officialShorts.filter((video) => {
      if (contentMembers.length > 0) return matchesSelectedMembers(video, contentMembers);
      return videoInGroup(video, contentGroup);
    });
    for (const video of scoped) {
      const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
      if (bucket) enabled.add(bucket);
    }
    return enabled;
  }, [officialShorts, contentMembers, contentGroup]);

  useEffect(() => {
    if (year !== "all" && !yearOptions.includes(year)) setYear("all");
  }, [year, yearOptions]);

  useEffect(() => {
    if (section !== "contents" || contentBucket === "all") return;
    if (!enabledContentBuckets.has(contentBucket)) {
      setContentBucket("all");
      setBucketExclude(false);
      setPastPlaylist(null);
    }
  }, [section, contentBucket, enabledContentBuckets]);

  useEffect(() => {
    if (section !== "shorts" || shortsBucket === "all") return;
    if (!enabledShortsBuckets.has(shortsBucket)) {
      setShortsBucket("all");
      setBucketExclude(false);
    }
  }, [section, shortsBucket, enabledShortsBuckets]);
  const contentCategories = useMemo(
    () => categoriesFor(contents, contentGroup, contentBucket),
    [contents, contentGroup, contentBucket],
  );
  const categoryShelf = useMemo(
    () =>
      section === "contents" && contentBucket !== "all" && !bucketExclude
        ? buildCategoryShelf(officialContents, notices, contentGroup, contentBucket)
        : null,
    [section, contentBucket, bucketExclude, officialContents, notices, contentGroup],
  );

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const watchLaterSet = useMemo(() => new Set(watchLater), [watchLater]);
  useEffect(() => {
    setFavorites(storedStrings(readJson(FAVORITES_KEY)));
    setWatchLater(storedStrings(readJson(WATCH_LATER_KEY)));
    setRecentIds(() => {
      const recentResult = readStoredJson("localStorage", RECENT_KEY);
      const timestampResult = readStoredJson("localStorage", RECENT_AT_KEY);
      const stored = storedStrings(recentResult.ok ? recentResult.value : undefined);
      const storedAt = storedTimestamps(timestampResult.ok ? timestampResult.value : undefined);
      const next = initialVideoId
        ? [initialVideoId, ...stored.filter((id) => id !== initialVideoId)].slice(0, 50)
        : stored.slice(0, 50);
      const stamps = pruneRecentAt(next, initialVideoId ? { ...storedAt, [initialVideoId]: Date.now() } : storedAt);
      if (initialVideoId && recentResult.ok && (recentResult.value === undefined ||
        (Array.isArray(recentResult.value) && recentResult.value.every((item) => typeof item === "string")))) {
        writeJson(RECENT_KEY, next);
      }
      if (timestampResult.ok && (timestampResult.value === undefined ||
        (isStoredRecord(timestampResult.value) && Object.values(timestampResult.value).every(
          (item) => typeof item === "number" && Number.isFinite(item) && item >= 0)))) {
        writeJson(RECENT_AT_KEY, stamps);
      }
      setRecentAt(stamps);
      return next;
    });
    setProgress(storedProgress(readJson(PROGRESS_KEY)));
  }, []);

  useEffect(() => {
    if (contentGroup === "IVE") return;
    if (contentBucket === "past") setContentBucket("all");
    if (pastPlaylist) setPastPlaylist(null);
    if (playlistFilter) setPlaylistFilter(null);
    if (playlistOpen) setPlaylistOpen(false);
  }, [contentGroup, contentBucket, pastPlaylist, playlistFilter, playlistOpen]);

  useEffect(() => {
    if ((section === "awards") && contentGroup === "all") {
      setContentGroup("IVE");
      setContentMembers([]);
    }
  }, [section, contentGroup]);

  useEffect(() => {
    const official = usesContentScope(section);
    if (!playing && playerHistoryOpen()) return;
    syncArchiveUrl({
      videoId: playing?.video_id ?? null,
      tab: section,
      group: official ? contentGroup : group,
      members: official ? contentMembers : members,
      year,
      query,
      channel: channelFilter || null,
    });
  }, [playing, section, group, members, contentGroup, contentMembers, year, query, channelFilter]);

  useEffect(() => {
    function applyUrlState() {
      const params = new URLSearchParams(window.location.search);
      const snapshot = listSnapshotRef.current;
      if (pcPremium && !params.get("v") && snapshot.listUrl === window.location.pathname + window.location.search + window.location.hash) {
        listSnapshotRef.current = {};
        restoreScrollRef.current = true;
        setPlaying(null);
        setListPage(snapshot.listPage ?? 1);
        return;
      }
      const nextTab = params.get("tab");
      const tab: SectionTab =
        nextTab === "contents" ||
        nextTab === "shorts" ||
        nextTab === "youtube" ||
        nextTab === "berriz" ||
        nextTab === "awards"
          ? nextTab
          : nextTab === "music" ? "awards" : DEFAULT_TAB;
      if (!params.get("v")) {
        restoreScrollRef.current = true;
      }
      const nextMembers = parseMembersParam(params.get("member"));
      const nextGroupRaw = params.get("group");
      const nextGroup: GroupFilter =
        nextGroupRaw === "IVE" || nextGroupRaw === "KiiiKiii"
          ? nextGroupRaw
          : nextMembers[0]
            ? (memberGroup(nextMembers[0]) ?? "all")
            : "all";
      const official = tab === "contents" || tab === "shorts" || tab === "awards";
      setSection(tab);
      if (official) {
        setContentGroup(nextGroup);
        setContentMembers(nextMembers);
        setContentGroupOnly(null);
        setGroup("all");
        setMembers([]);
        setGroupOnly(null);
      } else {
        setGroup(nextGroup);
        setMembers(nextMembers);
        setGroupOnly(null);
        setContentGroup("all");
        setContentMembers([]);
        setContentGroupOnly(null);
      }
      setYear(params.get("year") || "all");
      const nextQuery = params.get("q") ?? "";
      setQuery(nextQuery);
      setChannelFilter(params.get("channel") ?? "");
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
  }, [videos, youtubeLives, contents, pcPremium]);

  useEffect(() => {
    if (playing) {
      return;
    }
    if (!restoreScrollRef.current) return;
    restoreScrollRef.current = false;
    const y = listScrollRef.current;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: y });
      window.requestAnimationFrame(() => window.scrollTo({ top: y }));
    });
  }, [playing, isMobileViewport]);

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    }

    function modalFrame() {
      return playerHostRef.current?.querySelector("iframe") ?? null;
    }

    function seekModalBy(delta: number) {
      const player = universalPlayerRef.current;
      const frame = modalFrame();
      if (!player || !frame) return;
      const time = player.getCurrentTime();
      const duration = player.getDuration() || playing?.duration || 0;
      const next = Math.max(0, duration > 0 ? Math.min(duration, time + delta) : time + delta);
      frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      postPreviewCommand(frame, "seekTo", [next, true]);
    }

    function reclaimPlayerKeyboard() {
      if (isMobileViewport) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLIFrameElement)) return;
      const src = active.getAttribute("src") || "";
      if (!src.includes("youtube")) return;
      active.blur();
      window.focus();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (releaseNotesOpen) {
          setReleaseNotesOpen(false);
          return;
        }
        if (yearOpen) {
          setYearOpen(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        return;
      }
      if (isMobileViewport) return;
      if (isTypingTarget(event.target) || isTypingTarget(document.activeElement)) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const delta = event.key === "ArrowLeft" ? -5 : 5;
        if (playing) {
          event.preventDefault();
          event.stopPropagation();
          seekModalBy(delta);
          return;
        }
        if (seekActiveHoverPreview) {
          event.preventDefault();
          event.stopPropagation();
          seekActiveHoverPreview(delta);
        }
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (pcPremium && !playing && event.key === "/") { event.preventDefault(); setSearchOpen(true); return; }
      if (!playing) return;
      if (pcPremium && event.key.toLowerCase() === "t" && section !== "shorts") { event.preventDefault(); setPcWide(w=>!w); return; }
      if (event.key === " " || event.code === "Space") {
        if (pcPremium && event.target instanceof HTMLElement && event.target.closest("button,[role=button],[role=slider]")) return;
        event.preventDefault();
        const player = universalPlayerRef.current;
        if (!player) return;
        if (player.isPaused()) player.play();
        else player.pause();
      }
    }

    function onPointerUp() {
      window.setTimeout(reclaimPlayerKeyboard, 0);
    }

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("blur", reclaimPlayerKeyboard);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("blur", reclaimPlayerKeyboard);
    };
  }, [yearOpen, query, playing, isMobileViewport, releaseNotesOpen, searchOpen, section, pcPremium]);

  useEffect(() => {
    setShortsDetailsOpen(false);
    setShortsCommentsOpen(false);
    setShortsStarted(false);
    setShortsMetaVisible(false);
    setPlayerChromeVisible(true);
    setPlayerHoverShield(false);
    playerChromeVisibleRef.current = true;
    setPlayerActive(false);
    shortsPlayRequestedRef.current = false;
    shortsLastTimeRef.current = 0;
  }, [playing?.video_id]);

  useEffect(() => {
    const setFrameInteractive = (_interactive: boolean) => {
      const frame = playerHostRef.current?.querySelector("iframe");
      if (frame) frame.style.pointerEvents = "auto";
    };
    if (!playing || !playerActive || shortsCommentsOpen) {
      setShortsMetaVisible(Boolean(playing && section === "shorts" && shortsStarted));
      setPlayerChromeVisible(true);
      setPlayerHoverShield(false);
      playerChromeVisibleRef.current = true;
      setFrameInteractive(true);
      return;
    }
    const releaseFocus = () => {
      const active = document.activeElement;
      const frame = playerHostRef.current?.querySelector("iframe");
      if (isMobileViewport && active !== frame) return;
      if (active instanceof HTMLElement && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)) return;
      if (active instanceof HTMLElement) active.blur();
      frame?.blur();
      window.focus();
    };
    let pendingFrame: number | null = null;
    const cancelPendingFrame = () => {
      if (pendingFrame !== null) window.cancelAnimationFrame(pendingFrame);
      pendingFrame = null;
    };
    const hideChrome = () => {
      setShortsMetaVisible(false);
      setPlayerChromeVisible(false);
      setPlayerHoverShield(false);
      playerChromeVisibleRef.current = false;
      setFrameInteractive(false);
      releaseFocus();
      cancelPendingFrame();
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = null;
        setPlayerHoverShield(true);
        releaseFocus();
      });
    };
    setShortsMetaVisible(true);
    setPlayerChromeVisible(true);
    setPlayerHoverShield(false);
    playerChromeVisibleRef.current = true;
    setFrameInteractive(true);
    releaseFocus();
    let hideTimer = window.setTimeout(hideChrome, 1500);
    const revealChrome = () => {
      cancelPendingFrame();
      setShortsMetaVisible(true);
      setPlayerChromeVisible(true);
      setPlayerHoverShield(false);
      playerChromeVisibleRef.current = true;
      setFrameInteractive(true);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(hideChrome, 1500);
    };
    window.addEventListener("mousemove", revealChrome);
    window.addEventListener("pointermove", revealChrome);
    window.addEventListener("touchstart", revealChrome);
    window.addEventListener("touchmove", revealChrome);
    return () => {
      window.clearTimeout(hideTimer);
      cancelPendingFrame();
      window.removeEventListener("mousemove", revealChrome);
      window.removeEventListener("pointermove", revealChrome);
      window.removeEventListener("touchstart", revealChrome);
      window.removeEventListener("touchmove", revealChrome);
      setFrameInteractive(true);
    };
  }, [playing, section, isMobileViewport, playerActive, shortsCommentsOpen]);

  useEffect(() => {
    // MobileView owns its own modal lock; a second lock blocks mini-player browsing.
    if (!playing || isMobileViewport) return;
    return lockBodyScroll();
  }, [playing, isMobileViewport]);

  useEffect(() => {
    setLiveReplayPlaying(false);
    setLiveReplayTime(0);
    setLiveReplayDuration(playing?.duration ?? 0);
    setLiveReplayMuted(false);
  }, [playing?.video_id, playing?.duration]);

  useEffect(() => {
    function onFullscreenChange() {
      setLiveReplayFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!searchOpen || isMobileViewport) return;
    searchInputRef.current?.focus();
  }, [searchOpen, isMobileViewport]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!yearMenuRef.current?.contains(event.target as Node)) {
        setYearOpen(false);
      }
      if (!playlistMenuRef.current?.contains(event.target as Node)) {
        setPlaylistOpen(false);
      }
    }
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function lockEmbedPlaybackParams() {
    const frames = document.querySelectorAll<HTMLIFrameElement>(
      '#archive-youtube-player iframe, iframe[src*="youtube-nocookie.com/embed"], iframe[src*="youtube.com/embed"]',
    );
    frames.forEach((frame) => {
      const src = frame.getAttribute("src") || "";
      if (!src || src === "about:blank") return;
      try {
        const url = new URL(src, window.location.origin);
        const needsLock = url.searchParams.has("playlist") || url.searchParams.get("loop") === "1";
        if (!needsLock) return;
        url.searchParams.delete("playlist");
        url.searchParams.set("loop", "0");
        url.searchParams.set("rel", "0");
        frame.src = url.toString();
      } catch {
        /* ignore malformed embed urls */
      }
    });
  }

  function destroyPlayer() {
    youtubeRef.current = null;
    embedSeedRef.current = null;
    universalPlayerRef.current?.pause();
    const frames = document.querySelectorAll<HTMLIFrameElement>(".ikahive-universal-player iframe");
    frames.forEach((frame) => {
      try {
        frame.src = "about:blank";
      } catch {
        /* iframe already gone */
      }
    });
  }

  useEffect(() => {
    if (!playing) {
      destroyPlayer();
      return;
    }
    if (!embedSeedRef.current) embedSeedRef.current = playing.video_id;
  }, [playing, isMobileViewport, viewReady, section]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const player = youtubeRef.current;
      if (!player) return;
      try {
        const time = player.getCurrentTime();
        const duration = player.getDuration() || playing.duration || 0;
        if (duration > 0) {
          const looped =
            shortsLastTimeRef.current > Math.max(0.8, duration - 0.9) && time < 0.45;
          if (player.getPlayerState() === 0 || time >= duration - 0.18 || looped) {
            saveProgress(playing.video_id, 0, 0, true);
            if (sectionRef.current === "shorts" && !isMobileViewport) stopPcShortsPlayback();
            else {
              try {
                player.pauseVideo();
              } catch {
                /* player already gone */
              }
              setPlayerActive(false);
            }
            shortsLastTimeRef.current = 0;
            return;
          }
          shortsLastTimeRef.current = time;
        }
        if (time > 1) saveProgress(playing.video_id, time, duration, false);
        if (youtubeLives.some((video) => video.video_id === playing.video_id)) {
          setLiveReplayTime(time);
          setLiveReplayDuration(duration);
          setLiveReplayPlaying(player.getPlayerState() === 1);
          setLiveReplayMuted(player.isMuted());
        }
      } catch {
        /* player not ready */
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [playing, section, isMobileViewport]);

  useEffect(() => {
    if (!playing) return;
    const artwork = playing.thumbnail_url || `https://i.ytimg.com/vi/${playing.video_id}/hqdefault.jpg`;
    return attachMediaSession({
      title: playing.title,
      artist: playing.group ?? "IVE · KiiiKiii",
      album: "IKAHIVE",
      artwork: [
        { src: artwork, sizes: "480x360", type: "image/jpeg" },
        { src: `https://i.ytimg.com/vi/${playing.video_id}/hqdefault.jpg`, sizes: "480x360", type: "image/jpeg" },
      ],
    }, {
      play: () => universalPlayerRef.current?.play(),
      pause: () => universalPlayerRef.current?.pause(),
      previoustrack: () => playAdjacent(-1),
      nexttrack: () => playAdjacent(1),
    });
  }, [playing]);

  useEffect(() => {
    return () => {
      destroyPlayer();
    };
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (isHubSection(section)) {
      const list = uniqueContents.filter((video) => {
        if (contentMembers.length > 0) {
          if (!matchesSelectedMembers(video, contentMembers)) return false;
        } else if (!videoInGroup(video, contentGroup)) return false;
        return matchesQuery(video, needle);
      });
      return sortVideos(list, sort);
    }
    if (isOfficialSection(section)) {
      if (section === "contents" && contentBucket === "notice" && !bucketExclude) return [];
      const room = section === "shorts" ? officialShorts : officialContents;
      const source = contentCategoryFilter
        ? room.filter((video) => video.category === contentCategoryFilter)
        : section === "shorts"
          ? shortsBucket === "all"
            ? room
            : room.filter((video) => {
                const bucket = video.shorts_bucket ? SHORTS_BUCKET_FROM_LABEL[video.shorts_bucket] : "official";
                return bucketExclude ? bucket !== shortsBucket : bucket === shortsBucket;
              })
          : contentBucket === "all" || (contentBucket === "notice" && bucketExclude)
            ? room
            : contentBucket === "past"
              ? room.filter((video) => {
                  const inPast = (video.playlists ?? []).some((name) => ERA_PLAYLISTS.includes(name as EraPlaylist));
                  return bucketExclude ? !inPast : inPast;
                })
              : room.filter((video) => {
                  const matched = classifyContent(video) === contentBucket;
                  return bucketExclude ? !matched : matched;
                });
      const list = source.filter((video) => {
        if (recentOnly && !recentIds.includes(video.video_id)) return false;
        if (favoritesOnly && !favoriteSet.has(video.video_id)) return false;
        if (watchLaterOnly && !watchLaterSet.has(video.video_id)) return false;
        if (contentMembers.length > 0) {
          if (!matchesSelectedMembers(video, contentMembers)) return false;
        } else if (!videoInGroup(video, contentGroup)) return false;
        if (year !== "all" && !video.date?.startsWith(year)) return false;
        if (month !== "all" && !matchesDate(video.date, year, month)) return false;
        if (channelFilter && videoChannelName(video) !== channelFilter) return false;
        if (playlistFilter && !matchesQuickPlaylist(video, playlistFilter)) return false;
        if (!matchesPlaylist(video, ytPlaylistFilter?.id ?? null)) return false;
        if (contentBucket === "past" && !bucketExclude && pastPlaylist && !(video.playlists ?? []).includes(pastPlaylist)) return false;
        return matchesQuery(video, needle);
      });
      if (recentOnly) {
        return [...list].sort((a, b) => recentIds.indexOf(a.video_id) - recentIds.indexOf(b.video_id));
      }
      return sortVideos(list, sort);
    }
    const list = liveVideos.filter((video) => {
      if (recentOnly && !recentIds.includes(video.video_id)) return false;
      if (favoritesOnly && !favoriteSet.has(video.video_id)) return false;
      if (watchLaterOnly && !watchLaterSet.has(video.video_id)) return false;
      if (section === "youtube" && youtubeBucket !== "all") {
        const matched = classifyYoutubeLive(video) === youtubeBucket;
        if (bucketExclude ? matched : !matched) return false;
      }
      if (section === "berriz" && berrizBucket !== "all") {
        const matched = classifyBerrizLive(video) === berrizBucket;
        if (bucketExclude ? matched : !matched) return false;
      }
      if (members.length > 0) {
        if (!matchesSelectedMembers(video, members)) return false;
      } else if (!videoInGroup(video, group)) return false;
      if (year !== "all" && !video.date?.startsWith(year)) return false;
      if (month !== "all" && !matchesDate(video.date, year, month)) return false;
      if (channelFilter && videoChannelName(video) !== channelFilter) return false;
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
    bucketExclude,
    playlistFilter,
    pastPlaylist,
    shortsBucket,
    youtubeBucket,
    berrizBucket,
    contentCategoryFilter,
    year,
    month,
    query,
    channelFilter,
    sort,
    favoritesOnly,
    favoriteSet,
    watchLaterOnly,
    watchLaterSet,
    recentOnly,
    recentIds,
  ]);
  filteredRef.current = filtered;

  const showingNoticeList = section === "contents" && contentBucket === "notice" && !bucketExclude;
  const listPageSize = pageSizeFor(section);
  const rawListLength = showingNoticeList ? visibleNotices.length : filtered.length;
  const listPageCount = pageCountFor(rawListLength, listPageSize);
  const safeListPage = Math.min(listPage, listPageCount);
  const pagedVideos = pageSlice(filtered, safeListPage, listPageSize);
  const pagedNotices = pageSlice(visibleNotices, safeListPage, listPageSize);

  function goToListPage(next: number) {
    setListPage(Math.min(Math.max(1, next), listPageCount));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useLayoutEffect(() => {
    setListPage(1);
  }, [
    section,
    group,
    members,
    groupOnly,
    contentGroup,
    contentMembers,
    contentGroupOnly,
    contentBucket,
    bucketExclude,
    playlistFilter,
    pastPlaylist,
    contentCategoryFilter,
    year,
    month,
    query,
    channelFilter,
    sort,
    favoritesOnly,
    watchLaterOnly,
    recentOnly,
    shortsBucket,
    youtubeBucket,
    berrizBucket,
  ]);

  function saveProgress(videoId: string, time: number, duration: number, clear: boolean) {
    setProgress((current) => {
      const next = { ...current };
      const longform = duration >= 180 || (duration <= 0 && time >= 180);
      const finished = duration > 0 && time / duration >= 0.95;
      if (clear || time < 5 || !longform || finished) delete next[videoId];
      else next[videoId] = { time, duration };
      writeJson(PROGRESS_KEY, next);
      return next;
    });
  }

  function clearProgressFor(videoIds: string[]) {
    if (videoIds.length === 0) return;
    setProgress((current) => {
      const next = { ...current };
      for (const videoId of videoIds) delete next[videoId];
      writeJson(PROGRESS_KEY, next);
      return next;
    });
  }

  function closePlayer(historyMode: "back" | "replace" = "replace") {
    const player = universalPlayerRef.current;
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
    restoreScrollRef.current = true;
    if (historyMode === "back" && playerHistoryOpen()) {
      window.history.back();
      return;
    }
    clearPlayerHistory();
  }

  function resetToList() {
    restoreScrollRef.current = false;
    listScrollRef.current = 0;
    setSection(DEFAULT_TAB);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setBucketExclude(false);
    setPastPlaylist(null);
    setPlaylistFilter(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setYear("all");
    setQuery("");
    setChannelFilter("");
    setSort("newest");
    setYearOpen(false);
    setPlaylistOpen(false);
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setListPage(1);
    if (!isMobileViewport || !playingRef.current) {
      closePlayer();
      resetHomeHistory();
    }
    restoreScrollRef.current = false;
    window.scrollTo({ top: 0 });
  }

  function resetHomeFromLogo() {
    restoreScrollRef.current = false;
    listScrollRef.current = 0;
    setSection(DEFAULT_TAB);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setBucketExclude(false);
    setPastPlaylist(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setYear("all");
    setQuery("");
    setChannelFilter("");
    setSearchOpen(false);
    setSort("newest");
    setYearOpen(false);
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setListPage(1);
    setViewingNotice(null);
    setReleaseNotesOpen(false);
    closePlayer();
    restoreScrollRef.current = false;
    listScrollRef.current = 0;
    resetHomeHistory();
    window.scrollTo({ top: 0 });
    setHomeRefreshKey((key) => key + 1);
  }

  function selectSection(next: SectionTab) {
    setSection(next);
    setQuery("");
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
    setContentBucket("all");
    setBucketExclude(false);
    setPastPlaylist(null);
    setPlaylistFilter(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setChannelFilter("");
    const fromOfficial = usesContentScope(section);
    const toOfficial = next === "contents" || next === "shorts" || next === "awards";
    if (fromOfficial && !toOfficial) {
      const liveMembers = contentMembers.filter((name) => !contentGroup || contentGroup === "all" || memberGroup(name) === contentGroup);
      setGroup(contentGroup);
      setMembers(liveMembers);
      setGroupOnly(null);
    } else if (!fromOfficial && toOfficial) {
      const officialMembers = members.filter((name) => group === "all" || memberGroup(name) === group);
      setContentGroup(group);
      setContentMembers(officialMembers);
      setContentGroupOnly(null);
      if (group !== "IVE") {
        setPastPlaylist(null);
        setPlaylistFilter(null);
      }
    } else if (toOfficial && contentGroup !== "IVE") {
      setPastPlaylist(null);
      setPlaylistFilter(null);
    }
    if (next === "awards") {
      const current = fromOfficial ? contentGroup : group;
      if (current !== "KiiiKiii") {
        setContentGroup("IVE");
        if (current === "all") setContentMembers([]);
      }
    }
    if (!isMobileViewport) closePlayer();
  }

  function clearPastScope() {
    setContentBucket((current) => (current === "past" ? "all" : current));
    setBucketExclude(false);
    setPastPlaylist(null);
    setPlaylistFilter(null);
    setPlaylistOpen(false);
  }

  function closePlayerForBrowsing() {
    if (isMobileViewport && document.querySelector("[data-ikahive-mini]")) return;
    closePlayer();
  }

  function toggleCategoryExclude() {
    setBucketExclude((current) => !current);
    closePlayerForBrowsing();
  }

  function selectContentGroup(next: GroupFilter) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (contentGroup === next && contentMembers.length === 0) {
      setContentGroup("all");
      setContentMembers([]);
      setContentGroupOnly(null);
      setContentCategoryFilter(null);
      clearPastScope();
      closePlayerForBrowsing();
      return;
    }
    setContentGroup(next);
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentCategoryFilter(null);
    setBucketExclude(false);
    if (isPersonalPlaylist(playlistFilter)) setPlaylistFilter(null);
    if (next !== "IVE") clearPastScope();
    closePlayerForBrowsing();
  }

  function selectHubGroup(next: "IVE" | "KiiiKiii") {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setContentGroup(next);
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentCategoryFilter(null);
    setBucketExclude(false);
    if (next !== "IVE") clearPastScope();
    closePlayerForBrowsing();
  }

  function selectHubMember(name: string | null) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setContentGroupOnly(null);
    if (!name) {
      setContentMembers([]);
      closePlayerForBrowsing();
      return;
    }
    const nextGroup = memberGroup(name);
    if (nextGroup === "IVE" || nextGroup === "KiiiKiii") setContentGroup(nextGroup);
    if (nextGroup !== "IVE") clearPastScope();
    setContentMembers([name]);
    closePlayerForBrowsing();
  }

  function selectContentMember(name: string) {
    const nextGroup = memberGroup(name);
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setContentGroupOnly(null);
    if (nextGroup) setContentGroup(nextGroup);
    if (nextGroup !== "IVE") clearPastScope();
    if (nextGroup && contentGroup !== "all" && contentGroup !== nextGroup) {
      setContentCategoryFilter(null);
      setPlaylistFilter(null);
    }
    const currentGroup = contentMembers[0] ? memberGroup(contentMembers[0]) : null;
    let nextMembers =
      nextGroup && currentGroup && currentGroup !== nextGroup ? [name] : toggleMemberName(contentMembers, name);
    const playlistOwner = eraPlaylistMember(pastPlaylist) ?? quickPlaylistOwner(playlistFilter);
    if (playlistOwner && nextMembers.length > 0 && !nextMembers.includes(playlistOwner)) {
      nextMembers = [name];
      if (eraPlaylistMember(pastPlaylist) && eraPlaylistMember(pastPlaylist) !== name) setPastPlaylist(null);
      if (quickPlaylistOwner(playlistFilter) && quickPlaylistOwner(playlistFilter) !== name) setPlaylistFilter(null);
    }
    if (isPersonalPlaylist(playlistFilter) && !nextMembers.includes(quickPlaylistOwner(playlistFilter)!)) setPlaylistFilter(null);
    setContentMembers(nextMembers);
    closePlayerForBrowsing();
  }

  function selectPastPlaylist(next: EraPlaylist | null) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (!next) {
      setPastPlaylist(null);
      closePlayerForBrowsing();
      return;
    }
    const owner = eraPlaylistMember(next);
    setContentGroup("IVE");
    setContentBucket("past");
    setBucketExclude(false);
    setPastPlaylist(next);
    if (owner && contentMembers.length > 0 && contentMembers.some((member) => member !== owner)) {
      setContentMembers([owner]);
    }
    if (playlistFilter && playlistFilter !== next) setPlaylistFilter(null);
    closePlayerForBrowsing();
  }

  function selectPlaylistFilter(next: QuickPlaylist | null) {
    setPlaylistFilter(next);
    const owner = quickPlaylistOwner(next);
    if (isPersonalPlaylist(next)) {
      setContentGroup("IVE");
      if (owner) setContentMembers([owner]);
      setContentBucket("all");
      setShortsBucket("all");
      setContentCategoryFilter(null);
      setBucketExclude(false);
      setYear("all");
      setChannelFilter("");
      setQuery("");
      setFavoritesOnly(false);
      setWatchLaterOnly(false);
      setRecentOnly(false);
    }
    if (owner && contentMembers.length > 0 && contentMembers.some((member) => member !== owner)) {
      setContentGroup("IVE");
      setContentMembers([owner]);
    }
    if (next && pastPlaylist && pastPlaylist !== next) setPastPlaylist(null);
    closePlayerForBrowsing();
  }

  function selectContentBucket(next: ContentBucket) {
    if (next === "past" && contentGroup !== "IVE") return;
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (next !== "all" && next === contentBucket) {
      setContentBucket("all");
      setBucketExclude(false);
      setPastPlaylist(null);
      setContentCategoryFilter(null);
      closePlayerForBrowsing();
      return;
    }
    setContentBucket(next);
    setBucketExclude(false);
    if (next !== "past") setPastPlaylist(null);
    setContentCategoryFilter(null);
    closePlayerForBrowsing();
  }

  function selectShortsBucket(next: ShortsBucket) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (next !== "all" && next === shortsBucket) {
      setShortsBucket("all");
      setBucketExclude(false);
      closePlayerForBrowsing();
      return;
    }
    setShortsBucket(next);
    setBucketExclude(false);
    closePlayerForBrowsing();
  }

  function selectYoutubeBucket(next: YoutubeLiveBucket) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (next !== "all" && next === youtubeBucket) {
      setYoutubeBucket("all");
      setBucketExclude(false);
      closePlayerForBrowsing();
      return;
    }
    setYoutubeBucket(next);
    setBucketExclude(false);
    closePlayerForBrowsing();
  }

  function selectBerrizBucket(next: BerrizLiveBucket) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (next !== "all" && next === berrizBucket) {
      setBerrizBucket("all");
      setBucketExclude(false);
      closePlayerForBrowsing();
      return;
    }
    setBerrizBucket(next);
    setBucketExclude(false);
    closePlayerForBrowsing();
  }

  function selectContentCategory(name: string) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setContentCategoryFilter((current) => (current === name ? null : name));
    closePlayerForBrowsing();
  }

  function selectCategoryShelfItem(name: string) {
    if (contentBucket === "notice" && (name === "IVE" || name === "KiiiKiii")) {
      selectContentGroup(name);
      return;
    }
    selectContentCategory(name);
  }

  function selectFavorites() {
    setFavoritesOnly((value) => !value);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    if (!isMobileViewport) closePlayer();
  }

  function selectWatchLater() {
    setWatchLaterOnly((value) => !value);
    setFavoritesOnly(false);
    setRecentOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    if (!isMobileViewport) closePlayer();
  }

  function selectRecent() {
    setRecentOnly((value) => !value);
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    closePlayerForBrowsing();
  }

  // ALL lifts the group/member filters only; search, year, bucket, playlist and
  // favourites stay exactly as the viewer left them.
  function selectAllGroups() {
    if (isOfficialSection(section) || isHubSection(section)) {
      setContentGroup("all");
      setContentMembers([]);
      setContentGroupOnly(null);
    } else {
      setGroup("all");
      setMembers([]);
      setGroupOnly(null);
    }
    closePlayerForBrowsing();
  }

  function selectGroup(next: GroupFilter) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    if (group === next && members.length === 0) {
      setGroup("all");
      setMembers([]);
      setGroupOnly(null);
      closePlayerForBrowsing();
      return;
    }
    setGroup(next);
    setMembers([]);
    setGroupOnly(null);
    closePlayerForBrowsing();
  }

  function selectMember(name: string) {
    const nextGroup = memberGroup(name);
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setGroupOnly(null);
    if (nextGroup) setGroup(nextGroup);
    const currentGroup = members[0] ? memberGroup(members[0]) : null;
    const nextMembers =
      nextGroup && currentGroup && currentGroup !== nextGroup ? [name] : toggleMemberName(members, name);
    setMembers(nextMembers);
    closePlayerForBrowsing();
  }

  function jumpToBadge(name: string) {
    if (usesContentScope(section)) {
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
      setWatchLaterOnly(false);
      setRecentOnly(false);
      setContentCategoryFilter(name);
      closePlayerForBrowsing();
      return;
    }
    const nextGroup = memberGroup(name);
    if (nextGroup) {
      setFavoritesOnly(false);
      setWatchLaterOnly(false);
      setRecentOnly(false);
      setGroup(nextGroup);
      setGroupOnly(null);
      setMembers([name]);
      closePlayerForBrowsing();
      return;
    }
    if (name === "IVE" || name === "KiiiKiii") {
      selectGroup(name);
    }
  }

  function jumpToChannel(name: string) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setChannelFilter(name);
    closePlayerForBrowsing();
  }

  function jumpToHashtag(tag: PlayerHashtag) {
    if (tag.kind === "group" && (tag.value === "IVE" || tag.value === "KiiiKiii")) {
      jumpToBadge(tag.value);
      return;
    }
    if (tag.kind === "member") {
      jumpToBadge(tag.value);
      return;
    }
    if (tag.kind === "channel") {
      jumpToChannel(tag.value);
      return;
    }
    if (tag.kind === "category") {
      if (section === "shorts") {
        selectShortsBucket(tag.value as ShortsBucket);
        return;
      }
      if (section === "contents") {
        selectContentBucket(tag.value as ContentBucket);
        return;
      }
    }
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setChannelFilter("");
    setContentBucket("all");
    setPastPlaylist(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setYtPlaylistFilter(null);
    setQuery(tag.value);
    setSearchOpen(true);
    closePlayerForBrowsing();
  }

  function jumpToPlaylist(tag: PlaylistTag) {
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setChannelFilter("");
    setContentBucket("all");
    setPastPlaylist(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setPlaylistFilter(null);
    setQuery("");
    setYtPlaylistFilter(tag);
    closePlayerForBrowsing();
  }

  function rememberRecent(videoId: string) {
    const seenAt = Date.now();
    setRecentIds((current) => {
      const next = [videoId, ...current.filter((id) => id !== videoId)].slice(0, 50);
      writeJson(RECENT_KEY, next);
      setRecentAt((stamps) => {
        const updated = pruneRecentAt(next, { ...stamps, [videoId]: seenAt });
        writeJson(RECENT_AT_KEY, updated);
        return updated;
      });
      return next;
    });
  }

  function currentListSnapshot(): ListHistoryState {
    return {
      listScrollY: window.scrollY,
      ...(pcPremium ? {listUrl: window.location.pathname + window.location.search + window.location.hash, listPage: safeListPage} : {}),
      contentBucket,
      shortsBucket,
      contentCategoryFilter,
      favoritesOnly,
      watchLaterOnly,
      recentOnly,
      sort,
    };
  }

  function toggleLiveReplayPlay() {
    const player = youtubeRef.current;
    if (!player) return;
    try {
      if (player.getPlayerState() === 1) player.pauseVideo();
      else player.playVideo();
    } catch {
      /* player not ready */
    }
  }

  function seekLiveReplay(time: number) {
    const player = youtubeRef.current;
    if (!player) return;
    try {
      player.seekTo(time, true);
      setLiveReplayTime(time);
    } catch {
      /* player not ready */
    }
  }

  function toggleLiveReplayMute() {
    const player = youtubeRef.current;
    if (!player) return;
    try {
      if (player.isMuted()) {
        player.unMute();
        player.setVolume(100);
        setLiveReplayMuted(false);
      } else {
        player.mute();
        setLiveReplayMuted(true);
      }
    } catch {
      /* player not ready */
    }
  }

  function toggleLiveReplayFullscreen() {
    const frame = playerFrameRef.current;
    if (!frame) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    void frame.requestFullscreen();
  }

  function playVideo(video: Video) {
    const current = playingRef.current;
    const player = universalPlayerRef.current;
    if (current && player && current.video_id !== video.video_id) {
      try {
        saveProgress(current.video_id, player.getCurrentTime(), player.getDuration() || current.duration || 0, false);
      } catch {
        /* player not ready */
      }
    }
    lastProgressSaveRef.current = 0;
    const previewStart = takePreviewHandoff(video.video_id);
    previewStartRef.current = previewStart;
    skipSavedResumeRef.current = previewStart > 0;
    stopActiveHoverPreview?.();
    const opening = !playingRef.current;
    resumeRef.current = video.video_id;
    rememberRecent(video.video_id);
    setViewingNotice(null);
    if (opening) {
      const snapshot = currentListSnapshot();
      listScrollRef.current = snapshot.listScrollY ?? 0;
      listSnapshotRef.current = snapshot;
      pushPlayerHistory(video.video_id, snapshot);
    }
    setPlaying(video);
  }

  function openOriginalVideo(videoId: string) {
    const target =
      videos.find((item) => item.video_id === videoId) ??
      youtubeLives.find((item) => item.video_id === videoId) ??
      contents.find((item) => item.video_id === videoId) ??
      null;
    if (target) playVideo(target);
  }

  function stopPcShortsPlayback() {
    shortsPlayRequestedRef.current = false;
    setShortsStarted(false);
    setShortsMetaVisible(false);
    setPlayerActive(false);
    setPlayerChromeVisible(true);
    universalPlayerRef.current?.pause();
  }

  function playAdjacent(step: number) {
    const current = playingRef.current;
    const next = adjacentVideo(filtered, current?.video_id, step);
    if (!next) return;
    playVideo(next);
  }

  const { canPlayPrev, canPlayNext } = playbackNeighbors(playing ? filtered : [], playing?.video_id);

  function toggleFavorite(videoId: string) {
    setFavorites((current) => {
      const next = current.includes(videoId) ? current.filter((id) => id !== videoId) : [...current, videoId];
      writeJson(FAVORITES_KEY, next);
      return next;
    });
  }

  function toggleWatchLater(videoId: string) {
    setWatchLater((current) => {
      const next = current.includes(videoId) ? current.filter((id) => id !== videoId) : [...current, videoId];
      writeJson(WATCH_LATER_KEY, next);
      return next;
    });
  }

  const yearLabel = year === "all" ? "연도" : year;
  const focusMode = playing !== null || viewingNotice !== null;
  const themeGlow = themeAccent(
    usesContentScope(section) ? contentGroup : group,
    usesContentScope(section) ? contentMembers : members,
  );
  function resetFilters() {
    setGroup("all");
    setMembers([]);
    setGroupOnly(null);
    setContentGroup("all");
    setContentMembers([]);
    setContentGroupOnly(null);
    setContentBucket("all");
    setBucketExclude(false);
    setPastPlaylist(null);
    setPlaylistFilter(null);
    setShortsBucket("all");
    setYoutubeBucket("all");
    setBerrizBucket("all");
    setContentCategoryFilter(null);
    setYear("all");
    setQuery("");
    setChannelFilter("");
    setFavoritesOnly(false);
    setWatchLaterOnly(false);
    setRecentOnly(false);
    setYearOpen(false);
    setPlaylistOpen(false);
  }

  const officialFilters = usesContentScope(section);
  const activeGroup = officialFilters ? contentGroup : group;
  const activeMembers = officialFilters ? contentMembers : members;
  const activeFilterChips: Array<{ id: string; label: string; onClear: () => void }> = [];
  if (activeGroup !== "all") {
    activeFilterChips.push({
      id: "group",
      label: activeGroup,
      onClear: () => {
        if (officialFilters) {
          setContentGroup("all");
          clearPastScope();
        } else setGroup("all");
      },
    });
  }
  for (const name of activeMembers) {
    activeFilterChips.push({
      id: `member-${name}`,
      label: name,
      onClear: () => {
        if (officialFilters) setContentMembers((current) => current.filter((item) => item !== name));
        else setMembers((current) => current.filter((item) => item !== name));
      },
    });
  }
  if (section === "contents" && contentBucket !== "all") {
    const label = bucketLabel(contentBucket) ?? contentBucket;
    activeFilterChips.push({
      id: "bucket",
      label: bucketExclude ? `-${label}` : label,
      onClear: () => {
        setContentBucket("all");
        setBucketExclude(false);
        setPastPlaylist(null);
        setContentCategoryFilter(null);
      },
    });
  }
  if (section === "shorts" && shortsBucket !== "all") {
    const label = SHORTS_BUCKETS.find((item) => item.id === shortsBucket)?.label ?? shortsBucket;
    activeFilterChips.push({
      id: "shorts-bucket",
      label: bucketExclude ? `-${label}` : label,
      onClear: () => {
        setShortsBucket("all");
        setBucketExclude(false);
      },
    });
  }
  if ((section === "contents" || section === "shorts") && playlistFilter) {
    activeFilterChips.push({
      id: "playlist",
      label: `[${eraPlaylistLabel(playlistFilter)}]`,
      onClear: () => setPlaylistFilter(null),
    });
  }
  if (section === "youtube" && youtubeBucket !== "all") {
    const label = YOUTUBE_LIVE_BUCKETS.find((item) => item.id === youtubeBucket)?.label ?? youtubeBucket;
    activeFilterChips.push({
      id: "youtube-bucket",
      label: bucketExclude ? `-${label}` : label,
      onClear: () => {
        setYoutubeBucket("all");
        setBucketExclude(false);
      },
    });
  }
  if (section === "berriz" && berrizBucket !== "all") {
    const label = BERRIZ_LIVE_BUCKETS.find((item) => item.id === berrizBucket)?.label ?? berrizBucket;
    activeFilterChips.push({
      id: "berriz-bucket",
      label: bucketExclude ? `-${label}` : label,
      onClear: () => {
        setBerrizBucket("all");
        setBucketExclude(false);
      },
    });
  }
  if (ytPlaylistFilter) {
    activeFilterChips.push({
      id: "yt-playlist",
      label: ytPlaylistFilter.title,
      onClear: () => setYtPlaylistFilter(null),
    });
  }
  if (section === "contents" && contentCategoryFilter) {
    activeFilterChips.push({
      id: "series",
      label: contentCategoryFilter,
      onClear: () => setContentCategoryFilter(null),
    });
  }
  if (pcPremium && month !== "all") activeFilterChips.push({id:"pc-month",label: `${Number(month)}월`,onClear:()=>setPcMonth("all")});
  if (year !== "all") {
    activeFilterChips.push({
      id: "year",
      label: year,
      onClear: () => setYear("all"),
    });
  }
  if (favoritesOnly) {
    activeFilterChips.push({
      id: "favorites",
      label: "좋아요",
      onClear: () => setFavoritesOnly(false),
    });
  }
  if (watchLaterOnly) {
    activeFilterChips.push({
      id: "watch-later",
      label: "나중에 볼 동영상",
      onClear: () => setWatchLaterOnly(false),
    });
  }
  if (query.trim()) {
    activeFilterChips.push({
      id: "query",
      label: query.trim(),
      onClear: () => setQuery(""),
    });
  }
  if (channelFilter) {
    activeFilterChips.push({
      id: "channel",
      label: `채널: ${channelFilter}`,
      onClear: () => setChannelFilter(""),
    });
  }

  function clearRecentHistory() {
    if (recentIds.length === 0) return;
    setRecentClearOpen(true);
  }

  function confirmClearRecent() {
    const clearedIds = recentIds;
    setRecentIds([]);
    setRecentAt({});
    writeJson(RECENT_KEY, []);
    writeJson(RECENT_AT_KEY, {});
    clearProgressFor(clearedIds);
    setRecentClearOpen(false);
  }

  function removeRecentHistory(videoId: string) {
    setRecentIds((current) => {
      const next = current.filter((id) => id !== videoId);
      writeJson(RECENT_KEY, next);
      setRecentAt((stamps) => {
        const updated = pruneRecentAt(next, stamps);
        writeJson(RECENT_AT_KEY, updated);
        return updated;
      });
      return next;
    });
    clearProgressFor([videoId]);
  }

  function clearFavoriteHistory() {
    if (!window.confirm("좋아요 목록을 비울까요?")) return;
    setFavorites([]);
    writeJson(FAVORITES_KEY, []);
  }

  function clearWatchLaterHistory() {
    if (!window.confirm("나중에 볼 동영상 목록을 비울까요?")) return;
    setWatchLater([]);
    writeJson(WATCH_LATER_KEY, []);
  }

  async function sharePlayingVideo() {
    if (!playing) return;
    if (pcPremium) {
      try { await navigator.clipboard.writeText(youtubeOriginalUrl(playing)); } catch { setPcCopyError(true); return; }
    } else void copyTextToClipboard(youtubeOriginalUrl(playing));
    setPcCopyError(false);
    setLinkCopied(true);
    if (linkToastTimer.current) window.clearTimeout(linkToastTimer.current);
    linkToastTimer.current = window.setTimeout(() => setLinkCopied(false), 1500);
  }

  useEffect(() => {
    return () => {
      if (linkToastTimer.current) window.clearTimeout(linkToastTimer.current);
    };
  }, []);

  const modalPlayerStart = (() => {
    if (!playing) return 0;
    if (previewStartRef.current > 0) return previewStartRef.current;
    if (skipSavedResumeRef.current) return 0;
    const saved = progress[playing.video_id];
    if (!saved || saved.time < 5) return 0;
    const duration = saved.duration || playing.duration || 0;
    if (duration > 0 && duration < 180) return 0;
    if (duration > 0 && saved.time / duration >= 0.95) return 0;
    return saved.time;
  })();

  const modalPlayer = playing ? (
    <IkahiveUniversalPlayer
      ref={universalPlayerRef}
      videoId={playing.video_id}
      title={playing.title}
      group={playing.group}
      shorts={isShortsPlayback(playing)}
      legacyAndroidShortsControls={isAndroidApp}
      // Samsung's browser popup can compete with the in-page mini window.
      // Scope the standard PiP restriction to Samsung mobile regular videos;
      // fullscreen, YouTube controls, PC and Shorts remain unchanged.
      nativePipAllowed={!isMobileViewport || (isAndroidApp && isShortsPlayback(playing))}
      mobileInlineSeek={isMobileViewport && !isAndroidApp && !isShortsPlayback(playing)}
      startAt={modalPlayerStart}
      onPlay={() => {
        setPlayerActive(true);
        if (section === "shorts") setShortsStarted(true);
      }}
      onPause={() => setPlayerActive(false)}
      onEnded={() => {
        saveProgress(playing.video_id, 0, 0, true);
        if (section === "shorts" && !isMobileViewport) stopPcShortsPlayback();
        else setPlayerActive(false);
      }}
      onRestart={() => saveProgress(playing.video_id, 0, 0, true)}
      onTimeUpdate={(time, duration) => {
        const now = Date.now();
        if (now - lastProgressSaveRef.current < 5000) return;
        lastProgressSaveRef.current = now;
        saveProgress(playing.video_id, time, duration || playing.duration || 0, false);
      }}
    />
  ) : null;

  const listTotal = isHubSection(section)
    ? pcPremium
      ? awardRecordCount(awardsArchive, pcScope, pcAwardType)
      : awardsArchive.awards.length
    : section === "contents" && contentBucket === "notice" && !bucketExclude
      ? visibleNotices.length
      : filtered.length;

  if (!viewReady) {
    return <div className="min-h-[100dvh] bg-[#11131F]" />;
  }

  if (isMobileViewport) {
    return (
      <>
      <MobileView
        section={section}
        query={query}
        sort={sort}
        year={year}
        yearOptions={yearOptions}
        enabledContentBuckets={[...enabledContentBuckets]}
        enabledShortsBuckets={[...enabledShortsBuckets]}
        group={isOfficialSection(section) || isHubSection(section) ? contentGroup : group}
        members={isOfficialSection(section) || isHubSection(section) ? contentMembers : members}
        contentBucket={contentBucket}
        bucketExclude={bucketExclude}
        pastPlaylist={pastPlaylist}
        playlistFilter={playlistFilter}
        shortsBucket={shortsBucket}
        youtubeBucket={youtubeBucket}
        berrizBucket={berrizBucket}
        contentCategoryFilter={contentCategoryFilter}
        channelFilter={channelFilter}
        contentCategories={contentCategories}
        categoryShelf={categoryShelf}
        videos={pagedVideos}
        notices={notices}
        totalCount={listTotal}
        listPage={safeListPage}
        listPageCount={isHubSection(section) ? 1 : listPageCount}
        onListPage={goToListPage}
        playing={playing}
        viewingNotice={viewingNotice}
        favorites={favorites}
        favoritesOnly={favoritesOnly}
        recentOnly={recentOnly}
        watchLater={watchLater}
        watchLaterOnly={watchLaterOnly}
        today={today}
        lastUpdated={lastUpdated}
        themeGlow={themeGlow}
        playerHostRef={playerHostRef}
playerRef={universalPlayerRef}
canSeek={section === "contents"}
        playerFrameRef={playerFrameRef}
        liveReplay={liveReplay}
        liveReplayBar={null}
        modalPlayer={modalPlayer}
        onSeekTimestamp={(time) => universalPlayerRef.current?.seek(time)}
        onQuery={setQuery}
        onSort={setSort}
        onYear={setYear}
        onSection={selectSection}
        onGroup={isHubSection(section) ? (next) => selectHubGroup(next === "KiiiKiii" ? "KiiiKiii" : "IVE") : isOfficialSection(section) ? selectContentGroup : selectGroup}
        onMember={isHubSection(section) ? (name) => selectHubMember(name) : isOfficialSection(section) ? selectContentMember : selectMember}
        onBucket={selectContentBucket}
        onToggleCategoryExclude={toggleCategoryExclude}
        onPastPlaylist={selectPastPlaylist}
        onPlaylist={selectPlaylistFilter}
        onShortsBucket={selectShortsBucket}
        onYoutubeBucket={selectYoutubeBucket}
        onBerrizBucket={selectBerrizBucket}
        onCategory={selectContentCategory}
        onShelfSelect={selectCategoryShelfItem}
        onChannel={jumpToChannel}
        onHashtag={jumpToHashtag}
onPlaylistKeyword={jumpToPlaylist}
onAll={selectAllGroups}
        onClearChannel={() => setChannelFilter("")}
        onPlay={playVideo}
        onClosePlayer={() => closePlayer("back")}
        onPrevVideo={() => playAdjacent(-1)}
        onNextVideo={() => playAdjacent(1)}
        canPlayPrev={canPlayPrev}
        canPlayNext={canPlayNext}
        onToggleFavorite={toggleFavorite}
        onFavorites={selectFavorites}
        onToggleWatchLater={toggleWatchLater}
        onWatchLater={selectWatchLater}
        onRecent={selectRecent}
        onClearRecent={clearRecentHistory}
        onRemoveRecent={removeRecentHistory}
        recentAt={recentAt}
        onShareYoutube={sharePlayingVideo}
        onOpenNotice={(notice) => {
          setPlaying(null);
          setViewingNotice(notice);
        }}
        onCloseNotice={() => setViewingNotice(null)}
        onReset={resetToList}
        onLogoHome={resetHomeFromLogo}
        onOpenReleaseNotes={() => setReleaseNotesOpen(true)}
        playerChromeVisible={playerChromeVisible}
        playerHoverShield={playerHoverShield}
        awardsArchive={awardsArchive}
        mvViews={mvViews}
        chartContext={chartContext}
        hubVideos={uniqueContents}
        shortsOriginals={shortsOriginals}
        onOpenOriginal={openOriginalVideo}
        androidApp={isAndroidApp}
      />
      <ReleaseNotesModal
        open={releaseNotesOpen}
        onClose={() => setReleaseNotesOpen(false)}
        notes={releaseNotes}
        archiveCount={archiveCount}
        lastUpdated={lastUpdated}
      />
      <CopyLinkToast show={linkCopied} mobile />
      <RecentClearDialog
        open={recentClearOpen}
        onCancel={() => setRecentClearOpen(false)}
        onConfirm={confirmClearRecent}
      />
      </>
    );
  }

  return (
    <>
    <div
      className={`relative box-border flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[var(--bg)] pb-[env(safe-area-inset-bottom)] text-[var(--text)] ${pcPremium ? "pc-premium" : ""}`}
      style={{ ["--theme-glow" as string]: themeGlow }}
    >
      <div className="film-grain" aria-hidden="true" />
      <div className="ambient-glow" aria-hidden="true" />
      <header
        ref={headerRef}
        className="relative z-10 box-border w-full max-w-full overflow-visible border-b border-[var(--header-line)] bg-[var(--header)] pt-[env(safe-area-inset-top)] shadow-[var(--shadow-card)] backdrop-blur-xl"
      >
        <div className="relative mx-auto box-border flex w-full max-w-full items-center justify-center overflow-visible px-4 pt-2 pb-2 sm:max-w-5xl sm:px-6 md:pt-9 md:pb-10">
          <button
            type="button"
            onClick={resetHomeFromLogo}
            className="site-logo-stage flex w-[min(100%,40rem)] cursor-pointer select-none flex-col items-center overflow-visible shadow-none outline-none ring-0 focus:outline-none focus:ring-0 active:shadow-none [-webkit-tap-highlight-color:transparent] active:scale-95"
            aria-label="IKAHIVE - IVE · KiiiKiii Archiving"
          >
            <svg className="site-logo-orbit" viewBox="0 0 520 200" aria-hidden="true">
              <defs>
                <linearGradient id="site-logo-orbit-silver" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.08" />
                  <stop offset="28%" stopColor="#f8fafc" stopOpacity="0.72" />
                  <stop offset="72%" stopColor="#e2e8f0" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              <path
                d="M46 118 C22 86, 28 38, 78 22"
                fill="none"
                stroke="url(#site-logo-orbit-silver)"
                strokeWidth="1.15"
                strokeLinecap="round"
              />
              <path
                d="M92 176 C188 194, 332 192, 428 168"
                fill="none"
                stroke="url(#site-logo-orbit-silver)"
                strokeWidth="0.9"
                strokeLinecap="round"
                opacity="0.55"
              />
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
              <g className="site-logo-star site-logo-star-d" transform="translate(18 86) scale(0.7)">
                <path d="M6 0 L7.15 4.85 L12 6 L7.15 7.15 L6 12 L4.85 7.15 L0 6 L4.85 4.85 Z" />
              </g>
              <g className="site-logo-star site-logo-star-e" transform="translate(456 174) scale(0.52)">
                <path d="M6 0 L7.15 4.85 L12 6 L7.15 7.15 L6 12 L4.85 7.15 L0 6 L4.85 4.85 Z" />
              </g>
            </svg>
            <span className="site-logo-copy relative z-[1] flex flex-col items-center">
              <span
                className="site-logo-wordmark"
                style={{
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                  fontWeight: 700,
                  fontStyle: "normal",
                  letterSpacing: "0.10em",
                }}
              >
                IKAHIVE
              </span>
              <span
                className="site-logo-sub mt-1.5 whitespace-nowrap md:mt-3.5"
                style={{
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                  fontWeight: 500,
                  fontStyle: "normal",
                  letterSpacing: "0.08em",
                }}
              >
                IVE · KiiiKiii Archiving
              </span>
            </span>
          </button>
        </div>
      </header>

        {focusMode ? null : (
          <div className="relative z-30 box-border w-full max-w-full overflow-visible border-b border-[var(--header-line)] bg-[var(--header)] pb-6 backdrop-blur-xl">
            <div className={`mx-auto flex box-border w-full max-w-full flex-col gap-6 px-4 pt-6 sm:px-6 ${section === "shorts" ? "sm:max-w-6xl" : "sm:max-w-5xl"}`}>
              <div id="archive-explorer" className="flex justify-center">
                <OneUiDock section={section} onSection={selectSection} />
              </div>
              <GroupMemberPanel
                group={isOfficialSection(section) || isHubSection(section) ? contentGroup : group}
                selected={isOfficialSection(section) || isHubSection(section) ? contentMembers : members}
                playing={playing}
                onGroup={isHubSection(section) ? (next) => selectHubGroup(next === "KiiiKiii" ? "KiiiKiii" : "IVE") : isOfficialSection(section) ? selectContentGroup : selectGroup}
                onMember={isHubSection(section) ? (name) => selectHubMember(name) : isOfficialSection(section) ? selectContentMember : selectMember}
                onAll={selectAllGroups}
              />
              <div className="console-bar">
              <div className="console-category-row">
              <div className="console-category-pills">
              {section === "contents" ? (
                <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label="컨텐츠 분류">
                  {CONTENT_BUCKETS.filter((bucket) => bucket.id !== "past" || contentGroup === "IVE").map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-pressed={contentBucket === bucket.id}
                      disabled={bucket.id !== "all" && !enabledContentBuckets.has(bucket.id)}
                      onClick={() => selectContentBucket(bucket.id)}
                      className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${contentBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {section === "shorts" ? (
                <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label="쇼츠 분류">
                  {SHORTS_BUCKETS.map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                        aria-pressed={shortsBucket === bucket.id}
                        disabled={bucket.id !== "all" && !enabledShortsBuckets.has(bucket.id)}
                        onClick={() => selectShortsBucket(bucket.id)}
                        className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${shortsBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {section === "youtube" ? (
                <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label="유튜브 라이브 분류">
                  {YOUTUBE_LIVE_BUCKETS.map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-pressed={youtubeBucket === bucket.id}
                      onClick={() => selectYoutubeBucket(bucket.id)}
                      className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${youtubeBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {section === "berriz" ? (
                <div className="content-bucket-bar flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label="베리즈 라이브 분류">
                  {BERRIZ_LIVE_BUCKETS.map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-pressed={berrizBucket === bucket.id}
                      onClick={() => selectBerrizBucket(bucket.id)}
                      className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${berrizBucket === bucket.id ? "is-active theme-glow-active" : ""}`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
              ) : null}
              </div>
              <div className="console-search">
                {searchOpen ? (
                  <ArchiveSearch
                    id={section === "contents" ? "content-title-search" : "live-title-search"}
                    label={pcPremium ? searchLabel(section) : section === "contents" ? "컨텐츠 제목 검색" : "라이브 제목 검색"}
                    query={query}
                    inputRef={searchInputRef}
                    onQuery={setQuery}
                    onClose={() => {
                      setQuery("");
                      setSearchOpen(false);
                    }}
                  />
                ) : null}
                <button
                  type="button"
                  aria-label="검색"
                  aria-expanded={searchOpen}
                  aria-pressed={Boolean(query)}
                  title="검색"
                  onClick={() => {
                    if (searchOpen && !query) {
                      setSearchOpen(false);
                      return;
                    }
                    setSearchOpen((open) => !open);
                  }}
                  className={`icon-tool utility-icon flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 transition-all hover:border-white/25 hover:bg-white/15 active:scale-90 ${query || searchOpen ? "is-active" : ""}`}
                >
                  <SearchMark className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
              </div>
              {section === "contents" && contentGroup === "IVE" && contentBucket === "past" ? (
                <div className="content-bucket-bar mt-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto" role="group" aria-label="과거 멤버 재생목록">
                  {ERA_PLAYLISTS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={pastPlaylist === item}
                      onClick={() => selectPastPlaylist(pastPlaylist === item ? null : item)}
                      className={`content-bucket-pill glass-pill h-9 whitespace-nowrap shrink-0 transition-all duration-200 active:scale-95 ${pastPlaylist === item ? "is-active theme-glow-active" : ""}`}
                    >
                      {eraPlaylistLabel(item)}
                    </button>
                  ))}
                </div>
              ) : null}
              {activeFilterChips.length > 0 ? (
                <div className="active-filter-bar" role="region" aria-label="적용 중인 필터">
                  <div className="active-filter-chips">
                    {activeFilterChips.map((chip) => (
                      <span
                        key={chip.id}
                        className={`active-filter-chip${chip.id === "favorites" ? " is-favorite" : ""}${chip.id === "watch-later" ? " is-watch-later" : ""}${bucketExclude && (chip.id === "bucket" || chip.id === "shorts-bucket" || chip.id === "youtube-bucket" || chip.id === "berriz-bucket") ? " is-except" : ""}`}
                        title={chip.id === "favorites" ? "좋아요" : chip.id === "watch-later" ? "나중에 볼 동영상" : undefined}
                      >
                        {chip.id === "favorites" ? (
                          <span className="fav-star-chip" aria-hidden="true">
                            <HeartMark filled className="h-3.5 w-3.5" />
                            <span className="fav-star-tip">좋아요</span>
                          </span>
                        ) : chip.id === "watch-later" ? (
                          <span className="watch-later-chip" aria-hidden="true">
                            <BookmarkMark filled className="h-3.5 w-3.5" />
                            <span className="fav-star-tip">나중에 볼 동영상</span>
                          </span>
                        ) : chip.id === "bucket" || chip.id === "shorts-bucket" || chip.id === "youtube-bucket" || chip.id === "berriz-bucket" ? (
                          <>
                            <span className="active-filter-spark" aria-hidden="true">
                              ✦
                            </span>
                            <button type="button" className="truncate" onClick={toggleCategoryExclude}>
                              {filterChipLabel(chip.label)}
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="active-filter-spark" aria-hidden="true">
                              ✦
                            </span>
                            <span className="truncate">{filterChipLabel(chip.label)}</span>
                          </>
                        )}
                        <button
                          type="button"
                          className="active-filter-clear"
                          aria-label={
                            chip.id === "favorites"
                              ? "좋아요 필터 해제"
                              : chip.id === "watch-later"
                                ? "나중에 볼 동영상 필터 해제"
                                : `${chip.label} 필터 해제`
                          }
                          onClick={chip.onClear}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                  <button type="button" className="active-filter-reset" onClick={resetFilters}>
                    전체 초기화 ↺
                  </button>
                </div>
              ) : null}
              <div className="console-rule" aria-hidden="true" />
              <div
                className="archive-toolbar relative flex w-full max-w-full items-center justify-between gap-2 overflow-visible z-50"
                role="toolbar"
                aria-label="정렬, 연도"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 justify-self-start">
                  <div ref={yearMenuRef} className="relative z-50 shrink-0">
                    <button
                      type="button"
                      aria-expanded={yearOpen}
                      onClick={() => setYearOpen((open) => !open)}
                      className={`toolbar-text h-9 whitespace-nowrap shrink-0 text-xs sm:text-sm ${year !== "all" ? "is-active" : ""}`}
                    >
                      {yearLabel} ▾
                    </button>
                    {yearOpen ? (
                      <div
                        className="absolute top-[calc(100%+0.4rem)] left-0 z-50 min-w-[8.5rem] overflow-hidden rounded-xl border border-white/10 bg-[#181B2C] py-1 shadow-2xl"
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
                  {pcPremium && year !== "all" && <select className="toolbar-text h-9 max-w-[76px] text-xs" value={month} aria-label="월 선택" onChange={e => setPcMonth(e.target.value)}><option value="all">전체 월</option>{Array.from({length:12}, (_, i) => <option key={i} value={String(i+1).padStart(2,"0")}>{i+1}월</option>)}</select>}
                  {(section === "contents" || section === "shorts") && contentGroup === "IVE" ? (
                    <div ref={playlistMenuRef} className="relative z-50 shrink-0">
                      <button
                        type="button"
                        aria-expanded={playlistOpen}
                        onClick={() => setPlaylistOpen((open) => !open)}
                        className={`toolbar-text h-9 whitespace-nowrap shrink-0 text-xs sm:text-sm ${playlistFilter ? "is-active" : ""}`}
                      >
                        {playlistFilter ? `[${eraPlaylistLabel(playlistFilter)}]` : "재생목록"} ▾
                      </button>
                      {playlistOpen ? (
                        <div
                          className="absolute top-[calc(100%+0.4rem)] left-0 z-50 min-w-[11.5rem] overflow-hidden rounded-xl border border-white/10 bg-[#181B2C] py-1 shadow-2xl"
                          role="menu"
                          aria-label="빠른 재생목록"
                        >
                          <YearOption
                            active={playlistFilter === null}
                            onClick={() => {
                              setPlaylistFilter(null);
                              setPlaylistOpen(false);
                            }}
                          >
                            All
                          </YearOption>
                          {quickPlaylists(contentMembers).map((item) => (
                            <YearOption
                              key={item}
                              active={playlistFilter === item}
                              onClick={() => {
                                selectPlaylistFilter(item);
                                setPlaylistOpen(false);
                              }}
                            >
                              [{eraPlaylistLabel(item)}]
                            </YearOption>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="sort-toggle shrink-0 whitespace-nowrap max-md:mx-auto md:absolute md:left-1/2 md:-translate-x-1/2" role="group" aria-label="정렬">
                    <button
                      type="button"
                      aria-pressed={sort === "newest"}
                      onClick={() => setSort("newest")}
                      className={`whitespace-nowrap shrink-0 rounded-full border border-white/10 bg-white/5 text-xs sm:text-sm transition-all duration-200 active:scale-95 ${sort === "newest" ? "is-active" : ""}`}
                    >
                      최신순
                    </button>
                    <button
                      type="button"
                      aria-pressed={sort === "oldest"}
                      onClick={() => setSort("oldest")}
                      className={`whitespace-nowrap shrink-0 rounded-full border border-white/10 bg-white/5 text-xs sm:text-sm transition-all duration-200 active:scale-95 ${sort === "oldest" ? "is-active" : ""}`}
                    >
                      날짜순
                    </button>
                </div>
                <div className="flex shrink-0 items-center justify-self-end gap-2">
                  <button
                    type="button"
                    aria-label="좋아요"
                    aria-pressed={favoritesOnly}
                    title="좋아요"
                    onClick={selectFavorites}
                    className={`icon-tool utility-icon fav-star-btn flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 transition-all hover:border-white/25 hover:bg-white/15 active:scale-90 ${favoritesOnly ? "is-active" : ""}`}
                  >
                    <HeartMark filled={favoritesOnly} className="h-4 w-4" strokeWidth={1.75} />
                    <span className="fav-star-tip">좋아요</span>
                  </button>
                  <button
                    type="button"
                    aria-label="나중에 볼 동영상"
                    aria-pressed={watchLaterOnly}
                    title="나중에 볼 동영상"
                    onClick={selectWatchLater}
                    className={`icon-tool utility-icon watch-later-btn flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 transition-all hover:border-white/25 hover:bg-white/15 active:scale-90 ${watchLaterOnly ? "is-active" : ""}`}
                  >
                    <BookmarkMark filled={watchLaterOnly} className="h-4 w-4" strokeWidth={1.75} />
                    <span className="fav-star-tip">나중에 볼 동영상</span>
                  </button>
                  <button
                    type="button"
                    aria-label="최근 시청 기록"
                    aria-pressed={recentOnly}
                    title="최근 기록"
                    onClick={selectRecent}
                    className={`icon-tool utility-icon flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 transition-all hover:border-white/25 hover:bg-white/15 active:scale-90 ${recentOnly ? "is-active" : ""}`}
                  >
                    <ClockMark strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    aria-label="업데이트 내역"
                    title="업데이트 내역"
                    onClick={() => setReleaseNotesOpen(true)}
                    className={`icon-tool utility-icon flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 transition-all hover:border-white/25 hover:bg-white/15 active:scale-90 ${releaseNotesOpen ? "is-active" : ""}`}
                  >
                    <MegaphoneMark className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                  <Link
                    href="/download"
                    aria-label="앱 다운로드"
                    title="앱 다운로드"
                    className="icon-tool utility-icon download-icon flex h-9 w-9 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 text-[#D5B58B] transition-all hover:border-[#AA8E69] hover:bg-white/15 active:scale-90"
                  >
                    <DownloadMark className="h-4 w-4" strokeWidth={1.75} />
                    <span className="fav-star-tip">앱 다운로드</span>
                  </Link>
                </div>
              </div>
              </div>
              {categoryShelf ? (
                <CategoryShelf
                  data={categoryShelf}
                  active={
                    contentBucket === "notice"
                      ? contentGroup === "IVE" || contentGroup === "KiiiKiii"
                        ? contentGroup
                        : null
                      : contentCategoryFilter
                  }
                  onSelect={selectCategoryShelfItem}
                />
              ) : null}
            </div>
          </div>
        )}

      <main
        key={homeRefreshKey}
        className={`relative mx-auto mt-6 box-border w-full max-w-full flex-1 px-4 pt-0 pb-6 sm:px-6 ${
          playing ? "z-[9999]" : "z-10"
        } ${playing || section === "shorts" ? "sm:max-w-6xl" : "sm:max-w-5xl"} ${homeRefreshKey ? "home-refresh-in" : ""}`}
      >
        {viewingNotice ? (
          <NoticeViewer notice={viewingNotice} onClose={resetToList} />
        ) : playing ? (
          usesShortsWatchLayout(section, playing) ? (
            <div className="shorts-portrait-modal fixed inset-0 z-[9999] h-screen w-full overflow-hidden bg-[#05070A]">
              <div className="absolute top-5 left-5 z-10 max-md:hidden">
                <PlayerHomeLogo onClick={resetHomeFromLogo} />
              </div>
              <div className="absolute top-5 right-5 z-10 max-md:hidden">
                <PlayerCloseButton onClick={() => closePlayer("back")} />
              </div>
              <div className="absolute top-3 left-4 z-50 hidden max-md:block">
                <PlayerHomeLogo onClick={resetHomeFromLogo} />
              </div>
              <button
                type="button"
                aria-label="쇼츠 닫기"
                onClick={() => closePlayer("back")}
                className="absolute top-4 right-4 z-[9998] hidden h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/70 text-[18px] font-semibold leading-none text-white max-md:flex"
              >
                X
              </button>
              <section
                className="flex h-screen w-full items-center justify-center gap-4 max-md:h-full max-md:gap-2 max-md:px-2 max-md:pt-14"
                aria-label="재생 중인 쇼츠"
              >
                <div className="flex items-center justify-center max-md:gap-2 md:flex-row md:gap-4">
                <div className="flex items-center gap-2 md:contents">
                <div className={`shorts-portrait-player group relative mx-auto overflow-hidden rounded-2xl bg-black shadow-[var(--shadow-card)] aspect-[9/16] max-md:shrink md:h-[560px] md:w-[315px] md:max-h-none md:min-h-0 md:shrink-0 ${shortsDetailsOpen ? "max-md:h-[min(340px,calc(min(190px,calc((100vw-3.75rem)*0.535))*340/190))] max-md:w-[min(190px,calc((100vw-3.75rem)*0.535))]" : "max-md:h-[470px] max-md:w-[265px]"}`}>
                  <div
                    ref={playerHostRef}
                    title={playing.title}
                    className="relative flex h-full w-full items-center justify-center"
                    onPointerDown={() => {
                      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                    }}
                  >
                    {modalPlayer}
                  </div>
                </div>
                <div className="shorts-action-rail flex shrink-0 flex-col items-center gap-2.5 pb-1">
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
                    onClick={() => toggleFavorite(playing.video_id)}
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
                    onClick={() => {
                      setShortsCommentsOpen((open) => {
                        const next = !open;
                        if (next) setShortsDetailsOpen(false);
                        return next;
                      });
                    }}
                  />
                  <button
                    type="button"
                    aria-label="링크 복사"
                    title="공유"
                    onClick={sharePlayingVideo}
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
                    onClick={() => toggleWatchLater(playing.video_id)}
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
                    onClick={() => playAdjacent(-1)}
                    disabled={!canPlayPrev}
                    className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label="다음 영상"
                    title="다음 영상"
                    onClick={() => playAdjacent(1)}
                    disabled={!canPlayNext}
                    className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    ↓
                  </button>
                </div>
                </div>
                {shortsDetailsOpen ? (
                <div className="shorts-side-details h-[560px] w-[360px] shrink-0 overflow-y-auto overscroll-contain max-md:h-[380px] max-md:w-[min(165px,calc((100vw-3.75rem)*0.465))] max-md:shrink max-md:rounded-xl max-md:border max-md:border-white/15 max-md:bg-[#0E1218] max-md:p-2.5 max-md:text-xs">
                  <PlayerInfoPanel
                    video={playing}
                    section={section}
                    variant="shorts"
                    className="max-md:bg-transparent max-md:p-0"
                    onGroup={(name) => jumpToBadge(name)}
                    onMember={jumpToBadge}
                    onChannel={jumpToChannel}
                    onHashtag={jumpToHashtag}
                    onPlaylist={jumpToPlaylist}
                    original={shortsOriginals[playing.video_id] ?? null}
                    onOpenOriginal={openOriginalVideo}
                    onSeek={(time) => universalPlayerRef.current?.seek(time)}
                  />
                </div>
                ) : null}
                </div>
                {shortsCommentsOpen ? (
                  <ShortsCommentDrawer
                    comments={videoComments.comments}
                    sessionId={videoComments.sessionId}
                    onAdd={videoComments.addComment}
                    onRemove={videoComments.removeComment}
                    onClose={() => setShortsCommentsOpen(false)}
                  />
                ) : null}
              </section>
            </div>
          ) : (
            <div
              className={
                section === "shorts"
                  ? "cinema-player-modal fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto overscroll-contain bg-[#05070A] px-4 py-8"
                  : "cinema-player-modal fixed inset-0 z-[9999] overflow-y-auto overscroll-contain bg-[#05070A] py-6 px-4"
              }
            >
              <div
                className={
                  section === "shorts"
                    ? "w-full max-w-5xl"
                    : `cinema-player-stack cinema-watch-layout mx-auto flex w-full max-w-[960px] flex-col ${pcPremium && pcWide ? "pc-premium-wide" : ""}`
                }
              >
                <div className={`${section === "shorts" ? "mb-3" : "mb-2.5"} flex w-full items-center justify-between`}>
                  <PlayerHomeLogo onClick={resetHomeFromLogo} />
                  <PlayerCloseButton onClick={() => closePlayer("back")} />
                </div>
                {pcPremium && pcCopyError && <p role="status">링크 복사 실패 · 주소 표시줄에서 직접 복사하세요.</p>}
                <div className={section === "shorts" ? undefined : "grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3.5"}>
                <div
                  ref={liveReplay ? playerFrameRef : undefined}
                  className={liveReplay ? "live-replay-stage" : section === "shorts" ? undefined : "col-start-1 row-start-1 min-w-0"}
                >
                <div className={section === "shorts" ? undefined : "w-full"}>
                <section
                  className={`overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[var(--shadow-card)] ${
                    section === "shorts"
                      ? ""
                      : "cinema-player-frame aspect-video w-full max-h-[54vh] overflow-hidden rounded-xl"
                  }`}
                  aria-label="재생 중인 영상"
                >
                  <div
                    ref={liveReplay ? undefined : playerFrameRef}
                    className={`relative aspect-video bg-black ${
                      section === "shorts" ? "" : "aspect-video max-h-[54vh] w-full overflow-hidden rounded-xl"
                    }`}
                  >
                    <div
                      ref={playerHostRef}
                      title={playing.title}
                      className="relative flex h-full w-full items-center justify-center"
                      onPointerDown={() => {
                        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                      }}
                    >
                      {modalPlayer}
                    </div>
                  </div>
                </section>
                </div>
                {null}
                </div>
                {section === "shorts" ? null : (
                <div className="cinema-player-frame col-start-1 row-start-2 w-full opacity-100">
                  <PlayerInfoPanel
                    video={playing}
                    section={section}
                    slim
                    variant="watch"
                    wrapTags
                    onGroup={(name) => jumpToBadge(name)}
                    onMember={jumpToBadge}
                    onChannel={jumpToChannel}
                    onHashtag={jumpToHashtag}
                    onPlaylist={jumpToPlaylist}
                    onSeek={(time) => universalPlayerRef.current?.seek(time)}
                    actions={
                      <a
                        href={`https://www.youtube.com/watch?v=${playing.video_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="유튜브에서 직접 보기"
                        title="YouTube 보기"
                        className="youtube-logo-btn player-fav-btn"
                      >
                        <YoutubeLogoMark />
                        <span className="fav-star-tip">YouTube 보기</span>
                      </a>
                    }
                  />
                </div>
                )}
                {section === "shorts" ? null : (
                  <div className="cinema-watch-comments cinema-player-frame col-start-1 row-start-3 mt-3 w-full">
                    <RegularCommentSection
                      className="w-full rounded-xl bg-white/[0.04] p-4"
                      comments={videoComments.comments}
                      sessionId={videoComments.sessionId}
                      onAdd={videoComments.addComment}
                      onRemove={videoComments.removeComment}
                    />
                  </div>
                )}
                {section === "shorts" ? null : (
                  <div className={`cinema-action-rail col-start-2 row-start-1 flex shrink-0 flex-col items-center justify-end gap-2.5 self-end ${pcPremium && pcWide ? "pc-wide-action-rail" : ""}`}>
                    {pcPremium && (
                      <button type="button" className="player-fav-btn" aria-label={pcWide ? "기본 화면" : "대형 화면"} title={pcWide ? "기본 화면" : "대형 화면"} aria-pressed={pcWide} onClick={() => setPcWide(w => !w)}>
                        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="5" width="18" height="14" rx="2" />
                          {pcWide ? <path d="M5 9h4v4m10 2h-4v-4" /> : <path d="M10 8H6v4m8 4h4v-4" />}
                        </svg>
                        <span className="fav-star-tip">{pcWide ? "기본 화면" : "대형 화면"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="좋아요"
                      aria-pressed={favoriteSet.has(playing.video_id)}
                      title="좋아요"
                      onClick={() => toggleFavorite(playing.video_id)}
                      className={`fav-star-btn player-fav-btn ${
                        favoriteSet.has(playing.video_id) ? "is-active" : ""
                      }`}
                    >
                      <LikeHeart filled={favoriteSet.has(playing.video_id)} className="h-[16px] w-[16px]" />
                      <span className="fav-star-tip">좋아요</span>
                    </button>
                    <button
                      type="button"
                      aria-label="링크 복사"
                      title="링크 복사"
                      onClick={sharePlayingVideo}
                      className="player-fav-btn"
                    >
                      <ShareMark className="h-4 w-4" />
                      <span className="fav-star-tip">링크 복사</span>
                    </button>
                    <button
                      type="button"
                      aria-label="나중에 볼 동영상"
                      aria-pressed={watchLaterSet.has(playing.video_id)}
                      title="나중에 볼 동영상"
                      onClick={() => toggleWatchLater(playing.video_id)}
                      className={`watch-later-btn player-fav-btn ${
                        watchLaterSet.has(playing.video_id) ? "is-watch-later-active" : ""
                      }`}
                    >
                      <BookmarkMark filled={watchLaterSet.has(playing.video_id)} className="h-[16px] w-[16px]" />
                      <span className="fav-star-tip">나중에 볼 동영상</span>
                    </button>
                    <button
                      type="button"
                      aria-label="이전 영상"
                      title="이전 영상"
                      onClick={() => playAdjacent(-1)}
                      disabled={!canPlayPrev}
                      className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg>
                      <span className="fav-star-tip">이전 영상</span>
                    </button>
                    <button
                      type="button"
                      aria-label="다음 영상"
                      title="다음 영상"
                      onClick={() => playAdjacent(1)}
                      disabled={!canPlayNext}
                      className="player-fav-btn disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
                      <span className="fav-star-tip">다음 영상</span>
                    </button>
                  </div>
                )}
                </div>
                {section === "shorts" ? (
                <div className="mt-3 w-full">
                  {section === "shorts" ? (
                    <div className="space-y-3">
                  <div className="opacity-100">
                  <PlayerInfoPanel
                    video={playing}
                    section={section}
                    variant="shorts"
                    onGroup={(name) => jumpToBadge(name)}
                    onMember={jumpToBadge}
                    onChannel={jumpToChannel}
                    onHashtag={jumpToHashtag}
                    onPlaylist={jumpToPlaylist}
                    original={shortsOriginals[playing.video_id] ?? null}
                    onOpenOriginal={openOriginalVideo}
                    onSeek={(time) => universalPlayerRef.current?.seek(time)}
                  />
                  </div>
                    <div
                      className={`flex flex-wrap items-center gap-2 transition-opacity duration-200 ${
                        playerChromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                      }`}
                    >
                      <button
                        type="button"
                        aria-label="좋아요"
                        aria-pressed={favoriteSet.has(playing.video_id)}
                        title="좋아요"
                        onClick={() => toggleFavorite(playing.video_id)}
                        className={`fav-star-btn inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)] ${
                          favoriteSet.has(playing.video_id) ? "is-active" : ""
                        }`}
                      >
                        <LikeHeart filled={favoriteSet.has(playing.video_id)} className="h-[16px] w-[16px]" />
                        좋아요
                      </button>
                      <button
                        type="button"
                        aria-label="댓글"
                        aria-pressed={shortsCommentsOpen}
                        title="댓글"
                        onClick={() => setShortsCommentsOpen((open) => !open)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)] ${
                          shortsCommentsOpen ? "is-active" : ""
                        }`}
                      >
                        댓글 {videoComments.comments.length > 0 ? videoComments.comments.length : ""}
                      </button>
                      <button
                        type="button"
                        aria-label="나중에 볼 동영상"
                        aria-pressed={watchLaterSet.has(playing.video_id)}
                        title="나중에 볼 동영상"
                        onClick={() => toggleWatchLater(playing.video_id)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)] ${
                          watchLaterSet.has(playing.video_id) ? "text-[#c4b5fd]" : ""
                        }`}
                      >
                        <BookmarkMark filled={watchLaterSet.has(playing.video_id)} className="h-[16px] w-[16px]" />
                        나중에 볼 동영상
                      </button>
                      <button
                        type="button"
                        aria-label="링크 복사"
                        title="링크 복사"
                        onClick={sharePlayingVideo}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)]"
                      >
                        <ShareMark className="h-[16px] w-[16px]" />
                        링크 복사
                      </button>
                      <a
                        href={`https://www.youtube.com/watch?v=${playing.video_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="유튜브에서 직접 보기"
                        title="YouTube 보기"
                        className="youtube-logo-btn player-fav-btn"
                      >
                        <YoutubeLogoMark />
                        <span className="fav-star-tip">YouTube 보기</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => playAdjacent(-1)}
                        disabled={!canPlayPrev}
                        className="ml-auto inline-flex h-9 items-center rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        ‹ 이전 영상
                      </button>
                      <button
                        type="button"
                        onClick={() => playAdjacent(1)}
                        disabled={!canPlayNext}
                        className="inline-flex h-9 items-center rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-medium text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        다음 영상 ›
                      </button>
                    </div>
                    {shortsCommentsOpen ? (
                      <RegularCommentSection
                        comments={videoComments.comments}
                        sessionId={videoComments.sessionId}
                        onAdd={videoComments.addComment}
                        onRemove={videoComments.removeComment}
                      />
                    ) : null}
                    </div>
                  ) : null}
                </div>
                ) : null}
              </div>
            </div>
          )
        ) : null}

        {isHubSection(section) && !playing && !viewingNotice ? (
            <AwardsArchiveView
              archive={awardsArchive}
              mvViews={mvViews}
              chartContext={chartContext}
              pcScope={pcPremium ? pcScope : undefined}
              pcAwardType={pcAwardType}
              onPcAwardType={setPcAwardType}
              videos={uniqueContents}
              group={contentGroup}
              members={contentMembers}
              query={query}
              sort={sort}
              onPlay={playVideo}
              onGroup={selectHubGroup}
              onMember={selectHubMember}
            />
        ) : (
          <>
        {recentOnly || favoritesOnly || watchLaterOnly ? (
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              {favoritesOnly ? (
                <p className="text-[12px] tracking-tight text-[var(--text-muted)]">
                  좋아요는 현재 브라우저에 자동 저장됩니다
                </p>
              ) : null}
              {watchLaterOnly ? (
                <p className="text-[12px] tracking-tight text-[var(--text-muted)]">
                  나중에 볼 동영상은 현재 브라우저에 자동 저장됩니다
                </p>
              ) : null}
            </div>
            {recentOnly ? (
              <button
                type="button"
                aria-label="전체 기록 비우기"
                title="전체 기록 비우기"
                onClick={clearRecentHistory}
                disabled={recentIds.length === 0}
                className="icon-tool utility-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 border-t-white/20 bg-white/5 text-[var(--text-muted)] transition-all hover:border-white/25 hover:bg-white/15 hover:text-[var(--text)] active:scale-90 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <TrashMark />
              </button>
            ) : favoritesOnly || watchLaterOnly ? (
              <button
                type="button"
                onClick={favoritesOnly ? clearFavoriteHistory : clearWatchLaterHistory}
                className="shrink-0 text-[13px] font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
              >
                기록 비우기
              </button>
            ) : null}
          </div>
        ) : null}

        {!isHubSection(section) ? (
          <div className="archive-video-panel">
            <ArchiveSectionHead
              tone="video"
              title={sectionListTitle(section)}
              meta={`총 ${formatCount(listTotal)}개`}
            />
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <EmptyArchive
            favoritesOnly={favoritesOnly}
            watchLaterOnly={watchLaterOnly}
            recentOnly={recentOnly}
            onShowAll={resetFilters}
            fallback="조건에 맞는 영상이 없습니다."
          />
        ) : (
          <ul
            className={
              section === "shorts"
                ? "grid grid-cols-2 gap-4 md:grid-cols-4"
                : "grid grid-cols-1 gap-6 md:grid-cols-2"
            }
          >
            {(recentOnly
              ? pagedVideos.flatMap((video, index) => {
                  const key = recentDayKey(recentAt[video.video_id]);
                  const previous = index > 0 ? recentDayKey(recentAt[pagedVideos[index - 1].video_id]) : "";
                  const rows: Array<{ kind: "day"; key: string; label: string } | { kind: "video"; video: Video }> = [];
                  if (key !== previous) rows.push({ kind: "day", key: `${key}-${video.video_id}`, label: recentDayLabel(key, today) });
                  rows.push({ kind: "video", video });
                  return rows;
                })
              : pagedVideos.map((video) => ({ kind: "video" as const, video }))
            ).map((row) => {
              if (row.kind === "day") {
                return (
                  <li key={row.key} className="recent-history-day col-span-full">
                    {row.label}
                  </li>
                );
              }
              const video = row.video;
              const duration = formatDuration(video.duration);
              const saved = progress[video.video_id];
              const ratio =
                saved && (saved.duration || video.duration)
                  ? Math.min(100, (saved.time / (saved.duration || video.duration || 1)) * 100)
                  : 0;
              const parsed = splitTitleHashtags(video.title);
              const tagOnly = !parsed.title && parsed.tags.length > 0;
              return (
                <li key={video.video_id}>
                  <article
                    className={`video-card group block w-full text-left ${
                      section === "youtube" || section === "berriz" ? "video-card-live" : ""
                    }`}
                  >
                    <button type="button" onClick={() => playVideo(video)} className="block w-full text-left">
                      <HoverPreviewThumb
                        video={video}
                        shorts={section === "shorts"}
                        duration={duration}
                        ratio={ratio}
                        progressColor={protagonistColor(video, usesContentScope(section) ? contentMembers : members)}
                        badgeKind={thumbKindFor(video, section)}
                        onOpenPlayer={() => playVideo(video)}
                      />
                      {tagOnly ? (
                        <div className="mt-3.5 min-h-[3rem]">
                          <HashTags tags={parsed.tags} limit={4} />
                        </div>
                      ) : (
                        <h2 className="mt-3.5 line-clamp-2 min-h-[3rem] text-[16px] leading-6 font-bold tracking-tight text-white sm:text-[17px] sm:leading-[1.55rem]">
                          {parsed.title || video.title}
                        </h2>
                      )}
                    </button>
                    <p className="mt-1.5 flex items-center pb-1 text-[13px] tracking-tight text-[#94A3B8] sm:text-[14px]">
                      <VideoMetaLine video={video} section={section} onMember={jumpToBadge} className="min-w-0 flex-1 truncate" />
                      <span className="ml-2 inline-flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label="좋아요"
                          aria-pressed={favoriteSet.has(video.video_id)}
                          title="좋아요"
                          onClick={() => toggleFavorite(video.video_id)}
                          className={`fav-star-btn player-fav-btn h-8 w-8 ${favoriteSet.has(video.video_id) ? "is-active" : ""}`}
                        >
                          <LikeHeart filled={favoriteSet.has(video.video_id)} className="h-4 w-4" />
                          <span className="fav-star-tip">좋아요</span>
                        </button>
                        <button
                          type="button"
                          aria-label="나중에 볼 동영상"
                          aria-pressed={watchLaterSet.has(video.video_id)}
                          title="나중에 볼 동영상"
                          onClick={() => toggleWatchLater(video.video_id)}
                          className={`watch-later-btn player-fav-btn h-8 w-8 ${watchLaterSet.has(video.video_id) ? "is-watch-later-active" : ""}`}
                        >
                          <BookmarkMark filled={watchLaterSet.has(video.video_id)} className="h-4 w-4" />
                          <span className="fav-star-tip">나중에 볼 동영상</span>
                        </button>
                        {recentOnly ? (
                          <button
                            type="button"
                            aria-label="최근 기록에서 삭제"
                            title="최근 기록에서 삭제"
                            onClick={() => removeRecentHistory(video.video_id)}
                            className="player-fav-btn h-8 w-8"
                          >
                            ✕
                            <span className="fav-star-tip">기록에서 삭제</span>
                          </button>
                        ) : null}
                      </span>
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
        {!isHubSection(section) ? <ListPager page={safeListPage} pageCount={listPageCount} onPage={goToListPage} pcQuickJump={pcPremium} /> : null}
          </>
        )}
      </main>

      <footer className="relative z-10 mt-8 border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto box-border w-full max-w-full px-4 py-8 text-center sm:max-w-5xl sm:px-6">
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

      {showBackToTop ? (
        <button
          type="button"
          className="back-to-top"
          aria-label="맨 위로"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <span aria-hidden="true">↑</span>
          <span className="back-to-top-tip">맨 위로</span>
        </button>
      ) : null}
    </div>
    <ReleaseNotesModal
      open={releaseNotesOpen}
      onClose={() => setReleaseNotesOpen(false)}
      notes={releaseNotes}
      archiveCount={archiveCount}
      lastUpdated={lastUpdated}
    />
    <CopyLinkToast show={linkCopied} />
    <RecentClearDialog
      open={recentClearOpen}
      onCancel={() => setRecentClearOpen(false)}
      onConfirm={confirmClearRecent}
    />
    </>
  );
}

let stopActiveHoverPreview: (() => void) | null = null;
let seekActiveHoverPreview: ((delta: number) => void) | null = null;
let previewSessionMuted = true;
let activePreviewVideoId: string | null = null;
let activePreviewElapsed = 0;
let previewHandoff: { videoId: string; start: number } | null = null;

function claimHoverPreview(stop: () => void) {
  if (stopActiveHoverPreview && stopActiveHoverPreview !== stop) {
    stopActiveHoverPreview();
  }
  stopActiveHoverPreview = stop;
}

function releaseHoverPreview(stop: () => void) {
  if (stopActiveHoverPreview === stop) stopActiveHoverPreview = null;
}

function takePreviewHandoff(videoId: string) {
  if (activePreviewVideoId !== videoId || activePreviewElapsed <= 0) {
    previewHandoff = null;
    return 0;
  }
  const start = Math.max(0, Math.floor(activePreviewElapsed));
  previewHandoff = { videoId, start };
  return start;
}

function previewEmbedUrl(videoId: string) {
  const origin = typeof window === "undefined" ? "" : encodeURIComponent(window.location.origin);
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&modestbranding=1&rel=0&loop=0&playsinline=1&iv_load_policy=3&cc_load_policy=0&enablejsapi=1&origin=${origin}`;
}

function postPreviewCommand(
  iframe: HTMLIFrameElement | null,
  func:
    | "mute"
    | "unMute"
    | "setVolume"
    | "loadModule"
    | "unloadModule"
    | "setOption"
    | "seekTo"
    | "pauseVideo"
    | "playVideo",
  args: unknown[] = [],
) {
  if (!iframe?.contentWindow) return;
  const payloadArgs = func === "setVolume" && args.length === 0 ? [100] : args;
  iframe.contentWindow.postMessage(
    JSON.stringify({ event: "command", func, args: payloadArgs }),
    "https://www.youtube-nocookie.com",
  );
}

function applyPreviewCaptions(iframe: HTMLIFrameElement | null, enabled: boolean) {
  if (enabled) {
    postPreviewCommand(iframe, "loadModule", ["captions"]);
    postPreviewCommand(iframe, "setOption", ["captions", "reload", true]);
    postPreviewCommand(iframe, "setOption", ["captions", "track", { languageCode: "ko" }]);
    return;
  }
  postPreviewCommand(iframe, "setOption", ["captions", "track", {}]);
  postPreviewCommand(iframe, "unloadModule", ["captions"]);
}

function readPreviewMessage(data: unknown): { currentTime?: number; duration?: number; playerState?: number } | null {
  if (!data) return null;
  try {
    const parsed =
      typeof data === "string"
        ? (JSON.parse(data) as {
            event?: string;
            info?: { currentTime?: number; duration?: number; playerState?: number };
          })
        : (data as {
            event?: string;
            info?: { currentTime?: number; duration?: number; playerState?: number };
          });
    if (parsed?.event === "infoDelivery" && parsed.info) {
      return {
        currentTime: typeof parsed.info.currentTime === "number" ? parsed.info.currentTime : undefined,
        duration: typeof parsed.info.duration === "number" ? parsed.info.duration : undefined,
        playerState: typeof parsed.info.playerState === "number" ? parsed.info.playerState : undefined,
      };
    }
    if (parsed?.event === "onStateChange" && typeof (parsed as { info?: number }).info === "number") {
      return { playerState: (parsed as { info?: number }).info };
    }
  } catch {
    return null;
  }
  return null;
}

function destroyPreviewIframe(iframe: HTMLIFrameElement | null) {
  if (!iframe) return;
  iframe.src = "";
}

function stopPreviewControlEvent(event: { preventDefault: () => void; stopPropagation: () => void }) {
  event.preventDefault();
  event.stopPropagation();
}

function PreviewCtlIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" className="hover-preview-icon" aria-hidden="true">
      {children}
    </svg>
  );
}

function HoverPreviewThumb({
  video,
  shorts,
  duration,
  ratio,
  progressColor,
  badgeKind,
  onOpenPlayer,
}: {
  video: Video;
  shorts: boolean;
  duration: string | null;
  ratio: number;
  progressColor: string;
  badgeKind: ThumbKind;
  onOpenPlayer: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const currentTimeRef = useRef<number | null>(null);
  const durationRef = useRef(video.duration || 0);
  const endedRef = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  const [muted, setMuted] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewingRef = useRef(false);
  const mutedRef = useRef(true);
  const captionsRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (hoverTimerRef.current != null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (progressTimerRef.current != null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const syncPreviewClock = useCallback(() => {
    const wall = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0;
    const elapsed = Math.max(0, currentTimeRef.current ?? wall);
    const total = durationRef.current || video.duration || 0;
    activePreviewElapsed = elapsed;
    setPreviewProgress(total > 0 ? Math.min(100, (elapsed / total) * 100) : 0);
  }, [video.duration]);

  const stopPreview = useCallback(() => {
    clearTimers();
    destroyPreviewIframe(iframeRef.current);
    iframeRef.current = null;
    previewingRef.current = false;
    captionsRef.current = false;
    currentTimeRef.current = null;
    startedAtRef.current = 0;
    endedRef.current = false;
    if (activePreviewVideoId === video.video_id) {
      activePreviewVideoId = null;
      activePreviewElapsed = 0;
    }
    setPreviewing(false);
    setCaptionsOn(false);
    setPreviewProgress(0);
    releaseHoverPreview(stopPreview);
  }, [clearTimers, video.video_id]);

  const startPreview = useCallback(() => {
    claimHoverPreview(stopPreview);
    previewingRef.current = true;
    mutedRef.current = previewSessionMuted;
    captionsRef.current = false;
    currentTimeRef.current = null;
    durationRef.current = video.duration || 0;
    startedAtRef.current = Date.now();
    endedRef.current = false;
    activePreviewVideoId = video.video_id;
    activePreviewElapsed = 0;
    setMuted(previewSessionMuted);
    setCaptionsOn(false);
    setPreviewProgress(0);
    setPreviewing(true);
    progressTimerRef.current = window.setInterval(syncPreviewClock, 100);
  }, [stopPreview, syncPreviewClock, video.duration, video.video_id]);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, [stopPreview]);

  const seekPreview = useCallback(
    (seconds: number) => {
      const total = durationRef.current || video.duration || 0;
      const next = Math.max(0, total > 0 ? Math.min(seconds, Math.max(0, total - 0.25)) : seconds);
      currentTimeRef.current = next;
      endedRef.current = false;
      postPreviewCommand(iframeRef.current, "seekTo", [next, true]);
      postPreviewCommand(iframeRef.current, "playVideo");
      syncPreviewClock();
    },
    [syncPreviewClock, video.duration],
  );

  useEffect(() => {
    if (!previewing) {
      seekActiveHoverPreview = null;
      return;
    }
    const seekBy = (delta: number) => {
      const time = currentTimeRef.current ?? activePreviewElapsed;
      seekPreview(time + delta);
    };
    seekActiveHoverPreview = seekBy;
    return () => {
      if (seekActiveHoverPreview === seekBy) seekActiveHoverPreview = null;
    };
  }, [previewing, seekPreview]);

  useEffect(() => {
    if (!previewing) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://www.youtube-nocookie.com" && event.origin !== "https://www.youtube.com") return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      const info = readPreviewMessage(event.data);
      if (!info) return;
      if (info.duration && info.duration > 0) durationRef.current = info.duration;
      if (info.currentTime != null) currentTimeRef.current = info.currentTime;
      if (info.playerState === 0 && !endedRef.current) {
        endedRef.current = true;
        postPreviewCommand(iframeRef.current, "pauseVideo");
      }
      syncPreviewClock();
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [previewing, syncPreviewClock]);

  const applyMute = useCallback((nextMuted: boolean) => {
    previewSessionMuted = nextMuted;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    const iframe = iframeRef.current;
    if (!nextMuted) postPreviewCommand(iframe, "setVolume");
    postPreviewCommand(iframe, nextMuted ? "mute" : "unMute");
    window.setTimeout(() => {
      if (!previewingRef.current) return;
      if (!nextMuted) postPreviewCommand(iframeRef.current, "setVolume");
      postPreviewCommand(iframeRef.current, nextMuted ? "mute" : "unMute");
    }, 160);
  }, []);

  const applyCaptions = useCallback((nextOn: boolean) => {
    captionsRef.current = nextOn;
    setCaptionsOn(nextOn);
    applyPreviewCaptions(iframeRef.current, nextOn);
    window.setTimeout(() => {
      if (!previewingRef.current) return;
      applyPreviewCaptions(iframeRef.current, captionsRef.current);
    }, 180);
  }, []);

  const onPreviewLoad = useCallback(() => {
    const iframe = iframeRef.current;
    iframe?.contentWindow?.postMessage(
      JSON.stringify({ event: "listening", id: video.video_id, channel: "widget" }),
      "https://www.youtube-nocookie.com",
    );
    if (mutedRef.current) {
      postPreviewCommand(iframe, "mute");
    } else {
      postPreviewCommand(iframe, "setVolume");
      postPreviewCommand(iframe, "unMute");
    }
    if (captionsRef.current) applyPreviewCaptions(iframe, true);
  }, [video.video_id]);

  return (
    <div
      className={`video-thumb-frame relative ${shorts ? "aspect-[9/16]" : "aspect-video"} ${
        previewing ? "is-previewing" : ""
      }`}
      onMouseEnter={() => {
        if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = window.setTimeout(startPreview, 500);
      }}
      onMouseLeave={() => {
        stopPreview();
      }}
    >
      <ThumbnailImage
        video={video}
        loading="lazy"
        className="video-thumb h-full w-full object-cover"
      />
      {previewing ? (
        <iframe
          ref={iframeRef}
          className="hover-preview-frame"
          src={previewEmbedUrl(video.video_id)}
          title=""
          allow="autoplay; encrypted-media; picture-in-picture"
          tabIndex={-1}
          onLoad={onPreviewLoad}
        />
      ) : null}
      <span className={`absolute top-2.5 left-2.5 ${previewing ? "hover-preview-hide" : ""}`}>
        <ThumbBadge kind={badgeKind} />
      </span>
      <NewThumbBadge
        video={video}
        className={`absolute top-2.5 right-2.5 ${previewing ? "hover-preview-hide" : ""}`}
      />
      <span className="video-play pointer-events-none absolute top-1/2 left-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
        <PlayMark />
      </span>
      {duration ? (
        <span
          className={`thumb-badge thumb-badge-duration absolute right-2 bottom-2 ${
            previewing ? "hover-preview-hide" : ""
          }`}
        >
          {duration}
        </span>
      ) : null}
      <WatchProgress ratio={ratio} color={progressColor} />
      {previewing ? (
        <>
          <span className="hover-preview-controls">
            <span
              role="button"
              tabIndex={0}
              className="hover-preview-ctl"
              aria-label={muted ? "미리보기 소리 켜기" : "미리보기 소리 끄기"}
              title={muted ? "[🔇]" : "[🔊]"}
              onMouseDown={stopPreviewControlEvent}
              onClick={(event) => {
                stopPreviewControlEvent(event);
                applyMute(!mutedRef.current);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                stopPreviewControlEvent(event);
                applyMute(!mutedRef.current);
              }}
            >
              <PreviewCtlIcon>
                {muted ? (
                  <>
                    <path d="M3 6.2h2.1L8 4.1v7.8L5.1 9.8H3V6.2Z" fill="currentColor" />
                    <path d="m10 6.2 3.2 3.6M13.2 6.2 10 9.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  </>
                ) : (
                  <>
                    <path d="M3 6.2h2.1L8 4.1v7.8L5.1 9.8H3V6.2Z" fill="currentColor" />
                    <path d="M10.1 6.1a2.4 2.4 0 0 1 0 3.8M11.7 4.8a4.2 4.2 0 0 1 0 6.4" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </>
                )}
              </PreviewCtlIcon>
            </span>
            <span
              role="button"
              tabIndex={0}
              className={`hover-preview-ctl ${captionsOn ? "is-on" : ""}`}
              aria-label={captionsOn ? "미리보기 자막 끄기" : "미리보기 자막 켜기"}
              aria-pressed={captionsOn}
              title="[CC]"
              onMouseDown={stopPreviewControlEvent}
              onClick={(event) => {
                stopPreviewControlEvent(event);
                applyCaptions(!captionsRef.current);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                stopPreviewControlEvent(event);
                applyCaptions(!captionsRef.current);
              }}
            >
              CC
            </span>
            <span
              role="button"
              tabIndex={0}
              className="hover-preview-ctl"
              aria-label="크게 보기"
              title="[⛶ 크게 보기]"
              onMouseDown={stopPreviewControlEvent}
              onClick={(event) => {
                stopPreviewControlEvent(event);
                onOpenPlayer();
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                stopPreviewControlEvent(event);
                onOpenPlayer();
              }}
            >
              <PreviewCtlIcon>
                <path d="M3.2 6.1V3.2H6M10 3.2h2.8V6M12.8 10v2.8H10M6 12.8H3.2V10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </PreviewCtlIcon>
            </span>
          </span>
          <span
            className="hover-preview-progress"
            role="slider"
            aria-label="미리보기 재생 위치"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(previewProgress)}
            onMouseDown={stopPreviewControlEvent}
            onClick={(event) => {
              stopPreviewControlEvent(event);
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
              const total = durationRef.current || video.duration || 0;
              if (total > 0) seekPreview(ratio * total);
            }}
          >
            <span style={{ width: `${previewProgress}%` }} />
          </span>
        </>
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
      className="member-pill glass-pill inline-flex h-8 w-full items-center justify-center gap-1 rounded-[20px] px-1 text-center text-[12px] font-medium whitespace-nowrap text-[var(--text)] transition-all duration-200 active:scale-[0.97] md:h-10 md:gap-1.5 md:px-1.5 md:text-[15px]"
      style={{ ["--member-color" as string]: color ?? signatureColor(name) }}
    >
      <span className="member-dot h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" aria-hidden="true" />
      {name}
    </button>
  );
}

export function GroupMemberPanel({
  group,
  selected,
  playing,
  onGroup,
  onMember,
  onAll,
  layout = "responsive",
}: {
  group: GroupFilter;
  selected: string[];
  playing: Video | null;
  onGroup: (group: GroupFilter) => void;
  onMember: (name: string) => void;
  onAll?: () => void;
  layout?: "responsive" | "split";
}) {
  const allActive = group === "all" && selected.length === 0;
  const allButton = onAll ? (
    <button
      type="button"
      aria-pressed={allActive}
      aria-label="그룹 전체"
      title="그룹 전체"
      onClick={onAll}
      className={`group-all-pill${allActive ? " is-active" : ""}`}
    >
      ALL
    </button>
  ) : null;
  const cards = (
    <>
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
    </>
  );
  if (layout === "split") {
    return (
      <div>
        <div className="mobile-group-panels grid grid-cols-2 gap-2">{cards}</div>
        {onAll ? (
          <div className="mobile-group-all-row">
            <span className="mobile-group-all-rule" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={allActive}
              aria-label="그룹 전체"
              title="그룹 전체"
              onClick={onAll}
              className={`mobile-group-all${allActive ? " is-active" : ""}`}
            >
              ALL
            </button>
            <span className="mobile-group-all-rule" aria-hidden="true" />
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-3">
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
      <div className="flex items-center justify-center">{allButton}</div>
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
  const groupOnly = active && !names.some((name) => selected.includes(name));
  return (
    <section
      className={`group-card flex h-full flex-col overflow-hidden rounded-[28px] ${
        tone === "ive" ? "group-card-ive" : "group-card-kiki"
      }`}
    >
      <button
        type="button"
        aria-pressed={groupOnly}
        data-lit={lit ? "true" : "false"}
        onClick={() => onGroup(title)}
        className={`group-tile flex h-9 w-full items-center justify-center border px-3 text-center transition-all duration-200 md:h-[3.25rem] md:px-4 ${
          groupOnly
            ? title === "IVE"
              ? "border-sky-400/85 bg-sky-400/10 text-sky-50 shadow-[0_0_18px_rgba(56,189,248,0.38)]"
              : "border-emerald-400/85 bg-emerald-400/10 text-emerald-50 shadow-[0_0_18px_rgba(52,211,153,0.38)]"
            : "border-white/10 text-white/60 hover:text-white/90"
        }`}
      >
        <span className="flex items-center justify-center gap-2 text-center text-[16px] font-extrabold tracking-tight md:text-[21px]">
          <span className="group-dot h-3 w-3 rounded-full" aria-hidden="true" />
          {title}
        </span>
      </button>
      <div className="group-card-divider" />
      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-1.5 py-1.5 text-center md:gap-2 md:px-3 md:py-3">
        <div className="grid w-full grid-cols-3 justify-items-center gap-1 md:gap-1.5">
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
          <div className="grid w-full grid-cols-3 justify-items-center gap-1 md:gap-1.5">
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
          <div className="flex w-full items-center justify-center gap-1.5">
            {bottomRow.map((name) => (
              <div key={name} className="w-[calc((100%-0.75rem)/3)]">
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

export function HashTags({ tags, limit }: { tags: string[]; limit?: number }) {
  const shown = typeof limit === "number" ? tags.slice(0, limit) : tags;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((tag) => (
        <span key={tag} className="hash-chip">
          <span aria-hidden="true">#</span>
          {tag.replace(/^#/, "")}
        </span>
      ))}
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
      className="sig-badge inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-chip)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--text-muted)] transition-all duration-500 sm:text-[14px]"
      style={{ ["--sig-color" as string]: signatureColor(name) === "#A1A1AA" ? "#94A3B8" : signatureColor(name) }}
    >
      <span className="sig-dot h-1.5 w-1.5 rounded-full bg-zinc-500" aria-hidden="true" />
      # {name}
    </button>
  );
}

function Chip({
  active,
  onClick,
  children,
  ariaExpanded,
  ariaLabel,
  seriesGroup,
  size = "md",
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaExpanded?: boolean;
  ariaLabel?: string;
  seriesGroup?: "IVE" | "KiiiKiii" | null;
  size?: "md" | "sm";
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      data-series-group={seriesGroup ?? undefined}
      onClick={onClick}
      className={`series-chip inline-flex shrink-0 items-center justify-center rounded-full border font-semibold whitespace-nowrap backdrop-blur-xl transition-all duration-500 active:scale-95 ${
        size === "sm" ? "h-[36px] gap-1.5 px-3 text-[14px]" : "min-h-9 gap-2.5 px-5 py-1.5 text-[15px]"
      }`}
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
      className={`segment-tab glass-pill ${active ? "is-active theme-glow-active" : ""}`}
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
          ? "bg-[var(--bg-elevated)] font-semibold text-[var(--text)]"
          : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text)]"
      }`}
    >
      {children}
    </button>
  );
}

function WatchProgress({ ratio, color }: { ratio: number; color: string }) {
  if (ratio <= 0) return null;
  return (
    <span className="watch-progress absolute right-0 bottom-0 left-0 h-[2.5px] bg-black/20">
      <span
        className="block h-full"
        style={{ width: `${ratio}%`, background: color, boxShadow: `0 0 8px ${color}` }}
      />
    </span>
  );
}

export function HeartMark({
  filled = false,
  outlined = false,
  className = "h-5 w-5",
  strokeWidth = 1.7,
}: {
  filled?: boolean;
  outlined?: boolean;
  className?: string;
  strokeWidth?: number;
}) {
  const showStroke = !filled || outlined;
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke={showStroke ? "currentColor" : "none"}
      strokeWidth={showStroke ? strokeWidth : 0}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20.35 10.55 19.03C5.4 14.36 2 11.28 2 7.5 2 4.42 4.42 2 7.5 2c1.74 0 3.41.81 4.5 2.09C13.09 2.81 14.76 2 16.5 2 19.58 2 22 4.42 22 7.5c0 3.78-3.4 6.86-8.55 11.54L12 20.35Z" />
    </svg>
  );
}

export function LikeHeart({
  filled,
  className = "h-4 w-4",
}: {
  filled: boolean;
  className?: string;
}) {
  const [popping, setPopping] = useState(false);
  const wasFilled = useRef(filled);

  useEffect(() => {
    if (filled && !wasFilled.current) {
      setPopping(true);
      const timer = window.setTimeout(() => setPopping(false), 200);
      wasFilled.current = filled;
      return () => window.clearTimeout(timer);
    }
    wasFilled.current = filled;
  }, [filled]);

  return (
    <HeartMark
      filled={filled}
      outlined={filled}
      className={`${className}${filled ? " text-rose-500 fill-rose-500" : ""}${popping ? " like-heart-pop" : ""}`}
    />
  );
}

export function ShareMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function HomeMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 11.2 12 4.8l7.5 6.4" />
      <path d="M7 10.6V19h10v-8.4" />
      <path d="M10.2 19v-4.4h3.6V19" />
    </svg>
  );
}

export function PlayerCloseButton({
  onClick,
  label = "플레이어 닫기",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[15px] text-white transition hover:border-rose-400/50 hover:bg-rose-500/25"
    >
      ✕
    </button>
  );
}

export function PlayerHomeLogo({
  onClick,
  className = "",
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="홈으로 이동"
      title="홈으로 이동"
      onClick={onClick}
      className={`player-home-logo select-none shadow-none outline-none ring-0 focus:outline-none focus:ring-0 active:shadow-none [-webkit-tap-highlight-color:transparent] ${className.includes("absolute") || className.includes("fixed") ? "" : "relative"} ${className}`}
    >
      <span className="player-home-logo-word">IKAHIVE</span>
      <span className="fav-star-tip player-home-tip">홈으로 이동</span>
    </button>
  );
}

export function PlayerHomeButton({
  onClick,
  className = "player-fav-btn",
  iconClassName = "h-[17px] w-[17px]",
}: {
  onClick: () => void;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <button type="button" aria-label="홈으로" title="홈으로" onClick={onClick} className={className}>
      <HomeMark className={iconClassName} />
      <span className="fav-star-tip">홈으로</span>
    </button>
  );
}

export function NewThumbBadge({
  video,
  className = "",
  compact = false,
}: {
  video: { date: string | null; published_at?: string | null };
  className?: string;
  compact?: boolean;
}) {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    setFresh(isFreshUpload(video));
  }, [video]);
  if (!fresh) return null;
  return (
    <span className={`thumb-badge thumb-badge-new ${compact ? "is-compact" : ""} ${className}`.trim()}>
      NEW
    </span>
  );
}

export function CopyLinkToast({ show, mobile = false }: { show: boolean; mobile?: boolean }) {
  if (!show) return null;
  return (
    <div className={`copy-link-toast toast-in ${mobile ? "is-mobile" : ""}`} role="status" aria-live="polite">
      링크가 복사되었습니다
    </div>
  );
}

export function BookmarkMark({
  filled = false,
  className = "h-5 w-5",
  strokeWidth = 1.7,
}: {
  filled?: boolean;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : strokeWidth}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 3.75h10A1.25 1.25 0 0 1 18.25 5v15.1L12 16.4 5.75 20.1V5A1.25 1.25 0 0 1 7 3.75Z" />
    </svg>
  );
}

export function TrashMark({ className = "h-4 w-4", strokeWidth = 1.75 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <path d="M4.5 7h15" strokeLinecap="round" />
      <path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" strokeLinecap="round" />
      <path d="M7.2 7.2 8 19.1a1.2 1.2 0 0 0 1.2 1.1h5.6a1.2 1.2 0 0 0 1.2-1.1l.8-11.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.2 10.5v6.2M13.8 10.5v6.2" strokeLinecap="round" />
    </svg>
  );
}

function RecentClearDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    return lockBodyScroll();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/55 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="recent-clear-title"
        className="w-full max-w-sm rounded-[28px] border border-white/10 border-t-white/15 bg-[#181D30]/95 p-5 shadow-2xl backdrop-blur-2xl"
      >
        <h2 id="recent-clear-title" className="text-[16px] font-bold text-white">
          시청 기록을 모두 삭제할까요?
        </h2>
        <p className="mt-2 text-[13px] leading-5 text-[#94A3B8]">
          최근 기록만 비웁니다. 좋아요, 나중에 볼 동영상, 재생목록과 영상 데이터는 그대로 남습니다.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-full border border-white/10 bg-white/5 px-4 text-[13px] font-semibold text-slate-200"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-10 rounded-full border border-pink-400/35 bg-pink-500/10 px-4 text-[13px] font-bold text-white shadow-[0_0_12px_rgba(244,114,182,0.18)]"
          >
            삭제
          </button>
        </div>
      </div>
    </div>
  );
}

export function ClockMark({ strokeWidth = 1.8 }: { strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.2L15 14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SearchMark({ className = "h-5 w-5", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" strokeLinecap="round" />
    </svg>
  );
}

function EmptyArchive({
  favoritesOnly,
  watchLaterOnly,
  recentOnly,
  onShowAll,
  fallback,
}: {
  favoritesOnly: boolean;
  watchLaterOnly: boolean;
  recentOnly: boolean;
  onShowAll: () => void;
  fallback: string;
}) {
  const message = favoritesOnly
    ? "좋아요한 영상이 없습니다."
    : watchLaterOnly
      ? "나중에 볼 동영상이 없습니다."
      : recentOnly
        ? "최근 시청한 영상이 없습니다."
        : fallback;
  return (
    <div className="surface-card rounded-2xl border border-dashed px-6 py-16 text-center">
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
      {favoritesOnly || watchLaterOnly || recentOnly ? (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-4 text-[13px] font-medium text-[var(--text)] underline-offset-2 hover:underline"
        >
          전체 아카이브 보기
        </button>
      ) : null}
    </div>
  );
}

function ArchiveSearch({
  id,
  label,
  query,
  inputRef,
  onQuery,
  onClose,
}: {
  id: string;
  label: string;
  query: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onQuery: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="archive-search archive-search-toolbar box-border flex h-8 w-40 max-w-[12rem] items-center sm:w-48">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="search"
        value={query}
        placeholder=""
        autoFocus
        onChange={(event) => onQuery(event.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="검색 닫기"
        className="mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text)]"
      >
        ✕
      </button>
    </div>
  );
}

export function YoutubeLogoMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
      <path
        fill="currentColor"
        d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.54 3.5 12 3.5 12 3.5s-7.54 0-9.38.56A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14C4.46 20.5 12 20.5 12 20.5s7.54 0 9.38-.56a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8Z"
      />
      <path fill="#fff" d="M9.75 15.52V8.48L15.82 12 9.75 15.52Z" />
    </svg>
  );
}

export function YoutubePlayMark() {
  return (
    <svg viewBox="0 0 28 20" className="h-5 w-auto" aria-hidden="true">
      <path
        fill="#FF0000"
        d="M27.4 3.1A3.5 3.5 0 0 0 24.94.64C22.78 0 14 0 14 0S5.22 0 3.06.64A3.5 3.5 0 0 0 .6 3.1 36.6 36.6 0 0 0 0 10a36.6 36.6 0 0 0 .6 6.9 3.5 3.5 0 0 0 2.46 2.46C5.22 20 14 20 14 20s8.78 0 10.94-.64a3.5 3.5 0 0 0 2.46-2.46A36.6 36.6 0 0 0 28 10a36.6 36.6 0 0 0-.6-6.9Z"
      />
      <path fill="#fff" d="M11.2 14.3V5.7L18.6 10l-7.4 4.3Z" />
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

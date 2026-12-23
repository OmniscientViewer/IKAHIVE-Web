import { readFileSync } from "node:fs";
import path from "node:path";
import { loadArchiveContents } from "./contents";
import type { ContentVideo, NoticePost, Video } from "./archive-types";
import { loadArchiveNotices } from "./notices";
import { loadYoutubeLives } from "./youtube-sync";

export type CatalogItem = {
  id: string;
  type: "contents" | "shorts" | "youtube_live" | "berriz_live" | "notice";
  group: string | null;
  members: string[];
  category: string | null;
  bucket?: string | null;
  published_at: string | null;
  thumbnail: string | null;
  title: string;
  content: string;
  url: string;
  video_id?: string;
  date?: string | null;
  member?: string | null;
  duration?: number | null;
  thumbnail_url?: string | null;
  group_live?: boolean;
  description?: string | null;
  shorts?: boolean;
  shorts_bucket?: string | null;
  channel?: string | null;
  era_tags?: string[] | null;
  playlists?: string[] | null;
  post_id?: string;
  text?: string;
  published_text?: string | null;
};

function readStoredVideos(): Video[] {
  const filePath = path.join(process.cwd(), "videos.json");
  return JSON.parse(readFileSync(filePath, "utf8")) as Video[];
}

function isShort(video: { shorts?: boolean }): boolean {
  return video.shorts === true;
}

function membersOf(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[,/&·、|]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function fromVideo(video: Video, type: CatalogItem["type"], category: string | null): CatalogItem {
  return {
    id: video.video_id,
    type,
    group: video.group,
    members: membersOf(video.member),
    category,
    bucket: "bucket" in video ? ((video as ContentVideo).bucket ?? null) : null,
    published_at: video.published_at ?? video.date,
    thumbnail: video.thumbnail_url,
    title: video.title,
    content: video.description ?? "",
    url: isShort(video)
      ? `https://www.youtube.com/shorts/${video.video_id}`
      : `https://www.youtube.com/watch?v=${video.video_id}`,
    video_id: video.video_id,
    date: video.date,
    member: video.member,
    duration: video.duration,
    thumbnail_url: video.thumbnail_url,
    group_live: video.group_live,
    description: video.description ?? null,
    shorts: isShort(video),
    shorts_bucket: isShort(video) ? (video.shorts_bucket ?? null) : null,
    channel: video.channel ?? null,
    era_tags: video.era_tags ?? null,
    playlists: video.playlists ?? null,
  };
}

function fromNotice(notice: NoticePost): CatalogItem {
  return {
    id: notice.post_id,
    type: "notice",
    group: notice.group,
    members: [],
    category: "Notice",
    published_at: notice.published_at ?? notice.date,
    thumbnail: notice.thumbnail_url,
    title: notice.title,
    content: notice.text,
    url: notice.url,
    post_id: notice.post_id,
    date: notice.date,
    thumbnail_url: notice.thumbnail_url,
    text: notice.text,
    published_text: notice.published_text,
  };
}

function mapLegacyCatalog(): CatalogItem[] {
  const items: CatalogItem[] = [];
  const seen = new Set<string>();
  const add = (item: CatalogItem) => {
    if (!item.id || seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };
  for (const video of loadArchiveContents()) {
    add(fromVideo(video, isShort(video) ? "shorts" : "contents", video.category));
  }
  for (const video of loadYoutubeLives()) add(fromVideo(video, "youtube_live", "Youtube Live"));
  for (const video of readStoredVideos()) add(fromVideo(video, "berriz_live", "Berriz Live"));
  for (const notice of loadArchiveNotices()) add(fromNotice(notice));
  return items;
}

export function loadCatalog(): CatalogItem[] {
  const filePath = path.join(process.cwd(), "catalog.json");
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as CatalogItem[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* fall back to the preserved archive files */
  }
  return mapLegacyCatalog();
}

const PERSONAL_CHANNELS: Record<string,string> = {"가을의 온도":"가을","따라해볼레이":"레이"};
export function catalogContents(items: CatalogItem[]): ContentVideo[] {
  return items
    .filter((item) => item.type === "contents" || item.type === "shorts")
    .map((item) => ({
      date: item.date ?? item.published_at,
      title: item.title,
      member: item.group === "IVE" && item.channel && PERSONAL_CHANNELS[item.channel.trim()] ? [...new Set([PERSONAL_CHANNELS[item.channel.trim()], ...(item.member ?? item.members.join(", ")).split(/[,/·]+/).map(s=>s.trim()).filter(Boolean)])].join(", ") : item.member ?? (item.members.length > 0 ? item.members.join(", ") : null),
      group: item.group,
      video_id: item.video_id ?? item.id,
      duration: item.duration ?? null,
      thumbnail_url: item.thumbnail_url ?? item.thumbnail,
      category: item.group === "IVE" && item.channel && PERSONAL_CHANNELS[item.channel.trim()] ? item.channel.trim() : item.category ?? (item.group === "KiiiKiii" ? "Kiiiword" : "IVE'S WEEK"),
      bucket: item.bucket ?? null,
      published_at: item.published_at,
      description: item.description ?? item.content ?? null,
      shorts: item.shorts ?? item.type === "shorts",
      shorts_bucket: item.shorts_bucket ?? null,
      url: item.url,
      channel: item.channel ?? null,
      era_tags: item.era_tags ?? null,
      playlists: item.playlists ?? null,
    }));
}

export function catalogLives(items: CatalogItem[], type: "youtube_live" | "berriz_live"): Video[] {
  return items
    .filter((item) => item.type === type)
    .map((item) => ({
      date: item.date ?? item.published_at,
      title: item.title,
      member: item.member ?? (item.members.length > 0 ? item.members.join(", ") : null),
      group: item.group,
      video_id: item.video_id ?? item.id,
      duration: item.duration ?? null,
      thumbnail_url: item.thumbnail_url ?? item.thumbnail,
      group_live: item.group_live,
      published_at: item.published_at,
      description: item.description ?? item.content ?? null,
      shorts: item.shorts ?? false,
      url: item.url,
      channel: item.channel ?? null,
    }));
}

export function catalogNotices(items: CatalogItem[]): NoticePost[] {
  return items
    .filter((item) => item.type === "notice")
    .map((item) => ({
      date: item.date ?? item.published_at,
      title: item.title,
      text: item.text ?? item.content,
      group: item.group,
      post_id: item.post_id ?? item.id,
      thumbnail_url: item.thumbnail_url ?? item.thumbnail,
      url: item.url,
      published_text: item.published_text,
      published_at: item.published_at,
    }));
}

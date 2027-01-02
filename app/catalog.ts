import { readFileSync } from "node:fs";
import path from "node:path";
import { isBlockedBerrizRow } from "./berriz-source";
import { loadArchiveContents } from "./contents";
import type { ContentVideo, NoticePost, Video } from "./archive-types";
import { PERSONAL_PLAYLISTS } from "./personal-playlists";
import { loadArchiveNotices } from "./notices";
import { loadYoutubeLives } from "./youtube-sync";
import { loadYoutubePlaylists } from "./youtube-playlists";
import { loadSummaries } from "./summaries";
import { withoutTopicAudioDuplicates } from "./duplicate-visibility";
import { applyReviewedCatalog, readReviewedClassifications } from "./classification-overrides";
import { dropQuarantined } from "./classification-invariants";
import { heldIds } from "./quarantine-gate";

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
  channel_id?: string | null;
  source_kind?: string | null;
  fan_kind?: string | null;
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
    if (isBlockedBerrizRow(video)) continue;
    add(fromVideo(video, isShort(video) ? "shorts" : "contents", video.category));
  }
  for (const video of loadYoutubeLives()) {
    if (isBlockedBerrizRow(video)) continue;
    add(fromVideo(video, "youtube_live", "Youtube Live"));
  }
  for (const video of readStoredVideos()) {
    if (isBlockedBerrizRow(video)) continue;
    add(fromVideo(video, "berriz_live", "Berriz Live"));
  }
  for (const notice of loadArchiveNotices()) add(fromNotice(notice));
  return items;
}

// Personal channels use a separate additive snapshot; never rewrite the archive
// based on a failed or incomplete network scan. IDs remain the deduplication key.
function withPersonalContents(items: CatalogItem[]): CatalogItem[] {
  try {
    const raw = JSON.parse(readFileSync(path.join(process.cwd(), "data", "personal-contents.json"), "utf8")) as (ContentVideo & { channel_id: string })[];
    if (!Array.isArray(raw)) return items;
    const byId = new Map(items.map(item => [item.id, item]));
    // Existing records already attributed to the exact official channel keep their
    // original dates, titles, guest members and IDs. Restore the channel owner's
    // IVE scope without dropping any KiiiKiii guest appearance.
    for (const item of items) {
      const source = PERSONAL_PLAYLISTS.find(s => s.name === item.channel);
      if (!source || (item.type !== "contents" && item.type !== "shorts")) continue;
      const members = [...new Set([source.member, ...item.members])];
      const groups = [...new Set(["IVE", ...(item.group ?? "").split(",").map(g => g.trim()).filter(Boolean)])];
      byId.set(item.id, {...item, group:groups.join(", "), member:members.join(", "), members,
        category:source.name, bucket:"Original Contents",
        playlists:[...new Set([...(item.playlists ?? []), source.name])]});
    }
    for (const video of raw) {
      const source = PERSONAL_PLAYLISTS.find(item => item.channelId === video?.channel_id);
      if (!source || isBlockedBerrizRow({ ...video, channel: source.name }) || !/^[A-Za-z0-9_-]{11}$/.test(video.video_id) || typeof video.title !== "string" || !video.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(video.date ?? "")) continue;
      const prior = byId.get(video.video_id);
      if (prior && prior.type !== "contents" && prior.type !== "shorts") continue;
      const ownedMembers = [...new Set([source.member, ...(prior?.members ?? []), ...membersOf(video.member)])];
      const canonical = fromVideo({
        ...video,
        group: [...new Set(["IVE", ...(prior?.group ?? "").split(",").map(g => g.trim()).filter(Boolean)])].join(", "),
        member: ownedMembers.join(", "),
        channel: source.name,
        category: source.name,
        bucket: "Original Contents",
        thumbnail_url: `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg`,
        playlists: [...new Set([...(prior?.playlists ?? []), ...(video.playlists ?? []), source.name])],
        description: video.description || prior?.description || null,
        duration: video.duration ?? prior?.duration ?? null,
      } as ContentVideo, video.shorts ? "shorts" : "contents", source.name);
      byId.set(video.video_id, {...prior, ...canonical});
    }
    return [...byId.values()];
  } catch { return items; }
}

export function loadCatalog(): CatalogItem[] {
  const filePath = path.join(process.cwd(), "catalog.json");
  const reviewed = readReviewedClassifications();
  const held = heldIds();
  const finalize = (items: CatalogItem[]) => withoutTopicAudioDuplicates(
    dropQuarantined(withPersonalContents(items).map(item => applyReviewedCatalog(item, reviewed)), held),
  );
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as CatalogItem[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return finalize(parsed.filter(item => item.type === "notice" || !isBlockedBerrizRow(item)));
    }
  } catch {
    /* fall back to the preserved archive files */
  }
  return finalize(mapLegacyCatalog());
}

function playlistTagsFor(index: ReturnType<typeof loadYoutubePlaylists>, videoId: string, shorts: boolean) {
  // Shorts never show playlist keywords.
  if (shorts) return null;
  return index.byVideo.get(videoId) ?? null;
}

export function catalogContents(items: CatalogItem[]): ContentVideo[] {
  const playlistIndex = loadYoutubePlaylists();
  const summaries = loadSummaries();
  return items
    .filter((item) => item.type === "contents" || item.type === "shorts")
    .map((item) => ({
      date: item.date ?? item.published_at,
      title: item.title,
      member: item.member ?? (item.members.length > 0 ? item.members.join(", ") : null),
      group: item.group,
      video_id: item.video_id ?? item.id,
      duration: item.duration ?? null,
      thumbnail_url: item.thumbnail_url ?? item.thumbnail,
      category: item.category ?? (item.group === "KiiiKiii" ? "Kiiiword" : "IVE'S WEEK"),
      bucket: item.bucket ?? null,
      published_at: item.published_at,
      description: item.description ?? item.content ?? null,
      shorts: item.shorts ?? item.type === "shorts",
      shorts_bucket: item.shorts_bucket ?? null,
      url: item.url,
      channel: item.channel ?? null,
      channel_id: item.channel_id ?? null,
      source_kind: item.source_kind ?? null,
      fan_kind: item.fan_kind ?? null,
      era_tags: item.era_tags ?? null,
      playlists: item.playlists ?? null,
      yt_playlists: playlistTagsFor(playlistIndex, item.video_id ?? item.id, item.shorts ?? item.type === "shorts"),
      // AI summaries are for normal videos only, and only when one exists.
      summary: item.shorts ?? item.type === "shorts" ? null : (summaries.byVideo.get(item.video_id ?? item.id) ?? null),
    }));
}

export function catalogLives(items: CatalogItem[], type: "youtube_live" | "berriz_live"): Video[] {
  const playlistIndex = loadYoutubePlaylists();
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
      yt_playlists: playlistTagsFor(playlistIndex, item.video_id ?? item.id, false),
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

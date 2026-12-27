import type { Video, ContentVideo } from './archive-types';
import type { ShortsOriginals } from './shorts-originals';

export const CONTENT_CHECK_MS = 15_000;
// A preview build can point at an isolated feed; production stays on the
// published data branch and never depends on a website deployment.
export const FEED_ROOT = (process.env.NEXT_PUBLIC_LIVE_FEED_ROOT || 'https://raw.githubusercontent.com/OmniscientViewer/IKAHIVE-Web/beta-data/production').replace(/\/+$/, '');
export type FeedVersion = { schema: 1; channel: 'production'; version: string; contentHash: string; sourceCommit: string; generated_at: string };
export type LiveContent = { videos: Video[]; youtubeLives: Video[]; contents: ContentVideo[]; shortsOriginals: ShortsOriginals };
const hex = (value: unknown, size: number) => typeof value === 'string' && new RegExp(`^[a-f0-9]{${size}}$`).test(value);
export function validVersion(value: unknown): value is FeedVersion {
  const v = value as FeedVersion;
  return !!v && v.schema === 1 && v.channel === 'production' && hex(v.version, 40) && hex(v.contentHash, 64) && hex(v.sourceCommit, 40) && Number.isFinite(Date.parse(v.generated_at));
}
export function applyFeed(current: LiveContent, probe: FeedVersion, value: unknown): LiveContent {
  const body = value as FeedVersion & { files: { videos: Video[]; youtube_lives: Video[]; contents: ContentVideo[]; shorts_originals?: { links?: ShortsOriginals } }; excluded: string[]; held?: string[] };
  if (!validVersion(body) || body.version !== probe.version || body.contentHash !== probe.contentHash || body.sourceCommit !== probe.sourceCommit || body.generated_at !== probe.generated_at) throw Error('Content pair mismatch');
  const { files, excluded, held } = body;
  if (!files || !Array.isArray(excluded) || (held !== undefined && !Array.isArray(held))) throw Error('Incomplete content');
  const refused = new Set([...excluded, ...(held ?? [])]);
  const seen = new Set<string>();
  for (const rows of [files.videos, files.youtube_lives, files.contents]) {
    if (!Array.isArray(rows) || !rows.length) throw Error('Incomplete content');
    for (const row of rows) {
      if (!row || !/^[\w-]{11}$/.test(row.video_id) || seen.has(row.video_id) || refused.has(row.video_id) || !row.title || !row.duration || row.duration <= 0 || !row.group || row.group.split(',').some(g => !['IVE', 'KiiiKiii'].includes(g.trim()))) throw Error('Invalid content row');
      seen.add(row.video_id);
    }
  }
  // Preserve existing catalog enrichment and personal rows; remove only explicit refusals.
  const merge = <T extends Video>(previous: T[], next: T[]): T[] => {
    const old = new Map(previous.map(row => [row.video_id, row]));
    const rows = next.map(row => {
      const prior = old.get(row.video_id);
      return ({ ...prior, ...row }) as T;
    });
    for (const row of previous) if (!seen.has(row.video_id) && !refused.has(row.video_id)) rows.push(row);
    return rows;
  };
  return {
    videos: merge(current.videos, files.videos), youtubeLives: merge(current.youtubeLives, files.youtube_lives),
    contents: merge(current.contents, files.contents),
    shortsOriginals: Object.fromEntries(Object.entries(files.shorts_originals?.links ?? {}).filter(([id, row]) => seen.has(id) && seen.has(row.video_id))),
  };
}
export function versionAddress(now = Date.now()) { return `${FEED_ROOT}/app-version.json?m=${Math.floor(now / 10_000)}`; }
export function snapshotAddress(version: string, now = Date.now()) { return `${FEED_ROOT}/app-snapshot.json?v=${version}&m=${Math.floor(now / 10_000)}`; }

// Cache the last validated HTTP payload in browser Cache Storage (not a new DB).
// No write on an unchanged version; cache errors never affect playback.
export type StoredFeed = { probe: FeedVersion; body: unknown };
const cacheKey = () => new Request(new URL('/__ikahive_content_cache_v1', location.origin));
export async function readFeedCache(): Promise<StoredFeed | undefined> {
  const cache = await caches.open('ikahive-content-v1');
  const result = await cache.match(cacheKey());
  return result ? result.json() : undefined;
}
export async function writeFeedCache(value: StoredFeed): Promise<void> {
  const cache = await caches.open('ikahive-content-v1');
  await cache.put(cacheKey(), new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json'}}));
}

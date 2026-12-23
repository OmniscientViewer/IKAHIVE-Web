import { readFileSync } from "node:fs";
import path from "node:path";
import { chartArt, type ChartContext } from "./chart-display";

export type HubTrack = {
  no: number;
  title: string;
  title_track: boolean;
  lyrics: string;
  composer: string;
  arranger: string;
};
export type HubAlbum = {
  id: string;
  group: "IVE" | "KiiiKiii";
  title: string;
  released: string;
  kind: string;
  kind_label: string;
  lane: "group" | "collab";
  description: string;
  genre: string;
  agency: string;
  distributor: string;
  sales: string;
  certification: string;
  cover: string;
  members: string[];
  tracks: HubTrack[];
  participation?: string;
  metadata?: {
    release_format: string;
    market: string;
    language: string | null;
    context: string;
    participation: string;
    credited_artist: string;
    source_urls: string[];
    verification: string;
  };
};
export type HubPhoto = {
  id: string;
  album_id: string;
  group: "IVE" | "KiiiKiii";
  album: string;
  version: string;
  released: string;
  source: string;
  keywords: string[];
  query: string;
  scope: "jacket" | "group" | "member";
  category: "jacket" | "concept" | "activity";
  member: string | null;
  image: string;
  video_id: string | null;
};
export type ChartEntry = {
  rank: number;
  change: "up" | "down" | "same" | "new";
  delta: number;
  title: string;
  artist: string;
  group: "IVE" | "KiiiKiii";
  artist_verified?: boolean;
  previous_rank?: number;
  history?: number[];
};
export type ChartBoard = {
  id: string;
  name: string;
  source: string;
  updated_at: string;
  entries: ChartEntry[];
};
export type ChartRankings = {
  updated_at: string;
  fallback: boolean;
  charts: ChartBoard[];
};
export type MvViewTrack = {
  id: string;
  group: "IVE" | "KiiiKiii";
  title: string;
  album: string;
  released: string;
  video_id: string;
  view_count: number;
  previous_view_count: number;
  delta: number;
  query: string;
  history?: number[];
};
export type MvViews = {
  updated_at: string;
  source: string;
  fallback: boolean;
  tracks: MvViewTrack[];
};
export type AwardItem = {
  year: number;
  date: string;
  ceremony: string;
  group: "IVE" | "KiiiKiii";
  member: string | null;
  award: string;
  work: string;
  grade: string;
  query: string;
  video_id: string | null;
  image: string;
  source: string;
  youtube: string;
};
export type AwardsArchive = {
  timeline: Array<{ date: string; group: "IVE" | "KiiiKiii"; member: string | null; text: string }>;
  shows: Array<{
    group: "IVE" | "KiiiKiii";
    song: string;
    program: string;
    wins: number;
    date: string;
    query: string;
    video_id: string | null;
    image: string;
    source: string;
    youtube: string;
  }>;
  awards: AwardItem[];
};
export type MusicArchive = { albums: HubAlbum[]; photos: HubPhoto[] };

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "data", file), "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function loadMusicArchive(): MusicArchive {
  return readJson("music-archive.json", { albums: [], photos: [] });
}

const chartTitleKey = (group: string, title: string) => group + ":" + title.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
let verifiedLegacyTracks: Set<string> | undefined;
export function isVerifiedChartTitle(group: unknown, title: unknown, artistVerified?: unknown): boolean {
  if ((group !== "IVE" && group !== "KiiiKiii") || typeof title !== "string" || !title.trim()) return false;
  if (artistVerified === true) return true; // provenance from the row-scoped collector
  if (!verifiedLegacyTracks) {
    verifiedLegacyTracks = new Set<string>();
    const albums = [...loadMusicArchive().albums, ...readJson<HubAlbum[]>("pc-music-additions.json", [])];
    for (const album of albums) for (const track of album.tracks) verifiedLegacyTracks.add(chartTitleKey(album.group, track.title));
    for (const track of loadMvViews().tracks) verifiedLegacyTracks.add(chartTitleKey(track.group, track.title));
  }
  return verifiedLegacyTracks.has(chartTitleKey(group,title));
}

export function loadChartRankings(): ChartRankings {
  const data = readJson<ChartRankings>("chart-rankings.json", { updated_at: "", fallback: true, charts: [] });
  return {...data, charts:data.charts.map(chart=>({...chart,entries:chart.entries.filter(e=>isVerifiedChartTitle(e.group,e.title,e.artist_verified))}))};
}

export function loadMvViews(): MvViews {
  return readJson("mv-views.json", { updated_at: "", source: "", fallback: true, tracks: [] });
}

export function loadAwardsArchive(): AwardsArchive {
  return readJson("awards-archive.json", { timeline: [], shows: [], awards: [] });
}

export function loadChartContext(): ChartContext {
  return { art: chartArt(loadMusicArchive().albums), rankings: loadChartRankings() };
}

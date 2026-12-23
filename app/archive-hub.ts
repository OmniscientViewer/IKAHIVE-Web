import { readFileSync } from "node:fs";
import path from "node:path";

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

export function loadChartRankings(): ChartRankings {
  return readJson("chart-rankings.json", { updated_at: "", fallback: true, charts: [] });
}

export function loadMvViews(): MvViews {
  return readJson("mv-views.json", { updated_at: "", source: "", fallback: true, tracks: [] });
}

export function loadAwardsArchive(): AwardsArchive {
  return readJson("awards-archive.json", { timeline: [], shows: [], awards: [] });
}

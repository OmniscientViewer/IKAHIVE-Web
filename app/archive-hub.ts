import { readFileSync } from "node:fs";
import path from "node:path";

export type HubTrack = { no: number; title: string; title_track: boolean };
export type HubAlbum = {
  id: string;
  group: "IVE" | "KiiiKiii" | "IZ*ONE";
  title: string;
  released: string;
  kind: string;
  kind_label: string;
  description: string;
  members: string[];
  tracks: HubTrack[];
};
export type HubPhoto = {
  id: string;
  album_id: string;
  group: "IVE" | "KiiiKiii" | "IZ*ONE";
  album: string;
  version: string;
  released: string;
  source: string;
  keywords: string[];
  query: string;
  scope: "jacket" | "group" | "member";
  member: string | null;
};
export type ChartEntry = {
  rank: number;
  change: "up" | "down" | "same" | "new";
  delta: number;
  title: string;
  artist: string;
  group: "IVE" | "KiiiKiii";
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
export type AwardItem = {
  year: number;
  ceremony: string;
  group: "IVE" | "KiiiKiii" | "IZ*ONE";
  award: string;
  work: string;
  grade: string;
  query: string;
};
export type AwardsArchive = {
  timeline: Array<{ date: string; group: "IVE" | "KiiiKiii" | "IZ*ONE"; text: string }>;
  shows: Array<{ group: "IVE" | "KiiiKiii" | "IZ*ONE"; song: string; wins: number }>;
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

export function loadAwardsArchive(): AwardsArchive {
  return readJson("awards-archive.json", { timeline: [], shows: [], awards: [] });
}

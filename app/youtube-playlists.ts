import { readFileSync } from "node:fs";
import path from "node:path";
import type { PlaylistTag } from "./playlists";

export type YoutubePlaylistRecord = {
  id: string;
  title: string;
  channel?: string | null;
  channel_id?: string | null;
  videos: string[];
};

export type YoutubePlaylistIndex = {
  generated_at: string | null;
  provider: string | null;
  byVideo: Map<string, PlaylistTag[]>;
};

const EMPTY: YoutubePlaylistIndex = { generated_at: null, provider: null, byVideo: new Map() };

// Membership comes from sync_playlists.py (YouTube Data API). A missing or broken
// file must not remove the keyword row; it only means no playlist keywords exist.
export function loadYoutubePlaylists(): YoutubePlaylistIndex {
  try {
    const raw = JSON.parse(
      readFileSync(path.join(process.cwd(), "data", "youtube-playlists.json"), "utf8"),
    ) as { generated_at?: string; provider?: string; playlists?: YoutubePlaylistRecord[] };
    const byVideo = new Map<string, PlaylistTag[]>();
    for (const playlist of raw.playlists ?? []) {
      if (!playlist?.id || !playlist?.title) continue;
      for (const videoId of playlist.videos ?? []) {
        if (!videoId) continue;
        const tags = byVideo.get(videoId) ?? [];
        if (!tags.some((tag) => tag.id === playlist.id)) tags.push({ id: playlist.id, title: playlist.title });
        byVideo.set(videoId, tags);
      }
    }
    return { generated_at: raw.generated_at ?? null, provider: raw.provider ?? null, byVideo };
  } catch {
    return EMPTY;
  }
}

// Playlist keywords are a classification aid, never a queue. The colour is
// derived from the playlist id alone so it survives reloads, data refreshes and
// every platform.
export const PLAYLIST_PALETTE = [
  "#B8A7E8", // lavender
  "#9DBDE8", // sky blue
  "#A3D5C4", // mint
  "#D9A6BA", // rose
  "#E4B49B", // peach
  "#B4C6A1", // sage
  "#DCCB91", // pale gold
  "#A6AFE1", // periwinkle
] as const;

export type PlaylistTag = { id: string; title: string };

export function playlistPaletteIndex(id: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % PLAYLIST_PALETTE.length;
}

export function playlistColor(id: string): string {
  return PLAYLIST_PALETTE[playlistPaletteIndex(id)];
}

export function playlistTags(video: { yt_playlists?: PlaylistTag[] | null; shorts?: boolean }): PlaylistTag[] {
  // Shorts never carry playlist keywords.
  if (video.shorts) return [];
  const seen = new Set<string>();
  const tags: PlaylistTag[] = [];
  for (const tag of video.yt_playlists ?? []) {
    if (!tag?.id || !tag?.title || seen.has(tag.id)) continue;
    seen.add(tag.id);
    tags.push({ id: tag.id, title: tag.title });
  }
  return tags;
}

export function matchesPlaylist(video: { yt_playlists?: PlaylistTag[] | null; shorts?: boolean }, id: string | null): boolean {
  if (!id) return true;
  return playlistTags(video).some((tag) => tag.id === id);
}

export function adjacentVideo<T extends { video_id: string }>(
  list: T[],
  currentId: string | null | undefined,
  step: number,
): T | null {
  if (!currentId) return null;
  const index = list.findIndex((video) => video.video_id === currentId);
  if (index < 0) return null;
  return list[index + step] ?? null;
}

export function playbackNeighbors<T extends { video_id: string }>(
  list: T[],
  currentId: string | null | undefined,
): { index: number; canPlayPrev: boolean; canPlayNext: boolean } {
  const index = currentId ? list.findIndex((video) => video.video_id === currentId) : -1;
  return {
    index,
    canPlayPrev: index > 0,
    canPlayNext: index >= 0 && index < list.length - 1,
  };
}

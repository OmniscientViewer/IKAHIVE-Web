import type { MvViews, MvViewTrack } from "./archive-hub";

export type MvPulseSeries = { source: string; group: string; title: string; points: [number, number][] };
export type RankedMvTrack = {
  track: MvViewTrack;
  rank: number;
  count: number;
  delta: number | null;
  updatedAt: number | null;
  source: "pulse" | "snapshot";
  fallback: boolean;
};

const validCount = (n: number) => Number.isSafeInteger(n) && n >= 0;
const validTime = (n: number) => Number.isFinite(n) && n > 0 && n <= 8.64e15 - 9 * 60 * 60 * 1000;

function mvPoints(track: MvViewTrack, snapshotTime: number, series: MvPulseSeries[]): [number, number][] {
    const points = new Map<number, number>();
    for (const row of series) {
      if (row.source !== "mv" || row.group !== track.group || row.title !== track.title) continue;
      for (const [time, count] of row.points) {
        if (validTime(time) && validCount(count) && (!validTime(snapshotTime) || time !== snapshotTime)) points.set(time, count);
      }
    }
    if (validTime(snapshotTime) && validCount(track.view_count)) points.set(snapshotTime, track.view_count);
    return [...points].sort((a, b) => a[0] - b[0]);
}

// The graph and rank list use the same recorded counts and exact registered titles.
// Old snapshots are inserted at their recorded time, not fabricated as a live point.
export function officialMvSeries(views: MvViews, rows: RankedMvTrack[], series: MvPulseSeries[]): MvPulseSeries[] {
  return rows.flatMap(({track}) => {
    const points = mvPoints(track, Date.parse(views.updated_at), series);
    return points.length ? [{source: "mv", group: track.group, title: track.title, points}] : [];
  });
}

// Rank only registered official M/Vs for the selected group; do not mix
// audio-chart ranks, unofficial uploads or another group's video statistics.
export function rankMvViews(views: MvViews, series: MvPulseSeries[], group: string): RankedMvTrack[] {
  const snapshotTime = Date.parse(views.updated_at);
  const ids = new Set<string>();
  const rows: Omit<RankedMvTrack, "rank">[] = [];
  for (const track of views.tracks) {
    if (track.group !== group || !/^[A-Za-z0-9_-]{11}$/.test(track.video_id) || ids.has(track.video_id)) continue;
    ids.add(track.video_id);
    const ordered = mvPoints(track, snapshotTime, series);
    const newest = ordered.at(-1);
    if (newest && (!validTime(snapshotTime) || newest[0] > snapshotTime)) {
      const previous = ordered.at(-2);
      rows.push({ track, count: newest[1], delta: previous ? newest[1] - previous[1] : null, updatedAt: newest[0], source: "pulse", fallback: false });
    } else if (validCount(track.view_count)) {
      rows.push({
        track, count: track.view_count,
        delta: validCount(track.previous_view_count) ? track.view_count - track.previous_view_count : null,
        updatedAt: validTime(snapshotTime) ? snapshotTime : null,
        source: "snapshot", fallback: views.fallback,
      });
    }
  }
  rows.sort((a, b) => b.count - a.count || a.track.title.localeCompare(b.track.title));
  let rank = 0;
  return rows.map((row, index) => {
    if (index === 0 || row.count !== rows[index - 1].count) rank = index + 1;
    return { ...row, rank };
  });
}

export function mvTimeLabel(timestamp: number | null): string {
  if (timestamp === null || !validTime(timestamp)) return "수집 시각 미기록";
  return new Date(timestamp + 9 * 60 * 60 * 1000).toISOString().slice(0, 16).replace("T", " ") + " KST";
}

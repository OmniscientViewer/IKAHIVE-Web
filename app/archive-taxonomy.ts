import type { ContentBucket, FanKind, ShortsBucket, YoutubeLiveBucket, BerrizLiveBucket } from "./archive-types";

// One list, one order, one set of English labels for PC web, mobile web,
// Android QA and the production app. Only the Contents tab shows it.
export const CONTENT_BUCKETS: Array<{ id: ContentBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "stage", label: "Stage" },
  { id: "original", label: "Original Contents" },
  { id: "variety", label: "Variety" },
  { id: "mv", label: "MV" },
  { id: "cover", label: "Cover" },
];

// The Fan Contents tab is classified by what the fan made, not by the shelf the
// work would sit on. The ids are the stored ``fan_kind`` values, so one list
// serves the PC web, the mobile web and the Android apps.
export const FAN_KINDS: Array<{ id: FanKind; label: string }> = [
  { id: "all", label: "All" },
  { id: "fancam", label: "Fancam" },
  { id: "edit", label: "Fan Edit" },
  { id: "creative", label: "Fan Creative" },
  { id: "info", label: "Info / Analysis" },
  { id: "stage", label: "Stage Compilation" },
  { id: "other", label: "Other" },
];

const FAN_KIND_IDS = new Set(FAN_KINDS.map((kind) => kind.id));

// Fan work is the source's own lane, not a bucket: a fan fancam keeps the
// Stage bucket it was shot in, so only this flag can keep it off the official
// shelves.
export function isFanVideo(row: { source_kind?: string | null }): boolean {
  return row?.source_kind === "fan";
}

export function fanKindOf(row: { fan_kind?: string | null }): Exclude<FanKind, "all"> {
  const stored = String(row?.fan_kind ?? "").trim();
  return (FAN_KIND_IDS.has(stored as FanKind) && stored !== "all" ? stored : "other") as Exclude<FanKind, "all">;
}

// Stored labels, including ones retired in 0.9.31 so old snapshots and cached
// copies keep rendering instead of losing their category.
export const BUCKET_FROM_LABEL: Record<string, ContentBucket | undefined> = {
  Stage: "stage",
  "Original Contents": "original",
  "Original contents": "original",
  Variety: "variety",
  MV: "mv",
  "M/V": "mv",
  Cover: "cover",
  Concert: "stage",
  Performance: "stage",
  "Music Show": "stage",
  Review: "review",
};

export const SHORTS_BUCKETS: Array<{ id: ShortsBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "official", label: "Official / Challenge" },
  { id: "stage", label: "Stage" },
  { id: "variety", label: "Variety" },
  { id: "behind", label: "Behind / Teaser" },
];

export const SHORTS_BUCKET_FROM_LABEL: Record<string, Exclude<ShortsBucket, "all">> = {
  "Official / Challenge": "official",
  "Official / challenge": "official",
  Stage: "stage",
  Variety: "variety",
  "Behind / Teaser": "behind",
  "Behind / teaser": "behind",
};

export const YOUTUBE_LIVE_BUCKETS: Array<{ id: YoutubeLiveBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "event", label: "Comeback / Event" },
  { id: "behind", label: "Behind / Stage" },
  { id: "talk", label: "Talk / Daily" },
];

export const BERRIZ_LIVE_BUCKETS: Array<{ id: BerrizLiveBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "solo", label: "Solo" },
  { id: "unit", label: "Unit / Group" },
  { id: "voice", label: "Voice Only" },
];

// Mobile shows the same five categories; nothing is renamed per screen size.
export const MOBILE_BUCKETS = CONTENT_BUCKETS.filter(
  (bucket): bucket is { id: Exclude<ContentBucket, "all">; label: string } => bucket.id !== "all",
);

// One Live menu holds both platforms; the filter order is fixed here so the PC
// and mobile shells never drift apart.
export const LIVE_PLATFORMS: Array<{ id: "all" | "youtube" | "berriz"; label: string }> = [
  { id: "all", label: "All" },
  { id: "youtube", label: "YouTube Live" },
  { id: "berriz", label: "Berriz Live" },
];

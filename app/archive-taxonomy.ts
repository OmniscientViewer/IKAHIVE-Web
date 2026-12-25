import type { ContentBucket, ShortsBucket, YoutubeLiveBucket, BerrizLiveBucket } from "./archive-types";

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

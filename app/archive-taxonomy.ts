import type { ContentBucket, ShortsBucket, YoutubeLiveBucket, BerrizLiveBucket } from "./archive-types";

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

export const CONTENT_BUCKETS: Array<{ id: ContentBucket; label: string }> = [
  { id: "all", label: "All" },
  { id: "mv", label: "M/V" },
  { id: "stage", label: "Stage" },
  { id: "cover", label: "Cover" },
  { id: "concert", label: "Concert" },
  { id: "original", label: "Original Contents" },
  { id: "variety", label: "Variety" },
  { id: "official", label: "Official" },
  { id: "past", label: "과거" },
];

export const BUCKET_FROM_LABEL: Record<string, Exclude<ContentBucket, "all" | "notice" | "past">> = {
  Cover: "cover",
  MV: "mv",
  Stage: "stage",
  Concert: "concert",
  "Original Contents": "original",
  "Original contents": "original",
  Variety: "variety",
  Official: "official",
};

// The mobile filter sheet adds All and Past separately. Preserve its seven regular categories.
export const MOBILE_BUCKETS = CONTENT_BUCKETS.filter(
  (bucket): bucket is { id: Exclude<ContentBucket, "all" | "past">; label: string } => bucket.id !== "all" && bucket.id !== "past",
);

export type Video = {
  date: string | null;
  title: string;
  member: string | null;
  group: string | null;
  video_id: string;
  duration: number | null;
  thumbnail_url: string | null;
  group_live?: boolean;
  published_at?: string | null;
  description?: string | null;
  shorts?: boolean;
  /** Set on rows of the merged Live shelf so a card keeps its own platform. */
  live_platform?: LiveSource | null;
  shorts_bucket?: string | null;
  url?: string | null;
  channel?: string | null;
  era_tags?: string[] | null;
  playlists?: string[] | null;
  yt_playlists?: { id: string; title: string }[] | null;
  summary?: string | null;
};

export const ERA_PLAYLISTS = [
  "안유진(IZ*ONE)",
  "장원영(IZ*ONE)",
  "가을(데뷔 전)",
  "레이(데뷔 전)",
  "리즈(데뷔 전)",
  "이서(데뷔 전)",
] as const;
export type EraPlaylist = (typeof ERA_PLAYLISTS)[number];

export type ShortsBucket = "all" | "official" | "stage" | "variety" | "behind";
export type YoutubeLiveBucket = "all" | "event" | "behind" | "talk";
export type BerrizLiveBucket = "all" | "solo" | "unit" | "voice";

export type ContentVideo = Video & {
  category: string;
  bucket?: string | null;
  /** "official", "external" or "fan", decided by the uploader's channel id. */
  source_kind?: string | null;
  /** For fan rows: "fancam", "stage", "creative", "info", "edit" or "other". */
  fan_kind?: string | null;
};

export type NoticePost = {
  date: string | null;
  title: string;
  text: string;
  group: string | null;
  post_id: string;
  thumbnail_url: string | null;
  url: string;
  published_text?: string | null;
  published_at?: string | null;
};

// ``youtube`` and ``berriz`` stay the stored sections; the UI shows one Live tab
// and a platform filter decides which of the two shelves (or both) is listed.
export type LiveSource = "youtube" | "berriz";
export type LivePlatform = "all" | LiveSource;
export type SectionTab = "contents" | "fan" | "shorts" | "youtube" | "berriz" | "awards";
export type RecentAtMap = Record<string, number>;
export type GroupFilter = "all" | "IVE" | "KiiiKiii";
export type SortOrder = "newest" | "oldest";

// What kind of fan work an external fan upload is. ``fan_lane.py`` decides it
// from the title with the archive's own keyword rules, and the Fan Contents tab,
// the mobile web and the Android apps all read the same stored value.
export type FanKind = "all" | "fancam" | "stage" | "creative" | "info" | "edit" | "other";
// The five representative categories plus the "all" view. "notice" is the
// notice strip and "review" is held for a human, so neither is a menu entry.
export type ContentBucket =
  | "all"
  | "stage"
  | "original"
  | "variety"
  | "mv"
  | "cover"
  | "review"
  | "notice";

export const IVE_MEMBERS = ["가을", "안유진", "장원영", "레이", "리즈", "이서"] as const;
export const KIIIKIII_MEMBERS = ["이솔", "지유", "수이", "하음", "키야"] as const;

/** Types and the platform filter shared by the server loader and the client modal. */
export type ReleaseNoteItem = {
  label: string;
  text: string;
};

export type ReleasePlatform = "common" | "pc" | "mobile" | "android";

export type ReleaseNoteSection = {
  heading: string;
  platform?: ReleasePlatform;
  items: ReleaseNoteItem[];
};

export type ReleaseNote = {
  version: string;
  title: string;
  period: string;
  /** True until the release is live on every platform it names. */
  pending?: boolean;
  /** Generator-owned collection log; kept in the file but never published. */
  internal?: boolean;
  sections: ReleaseNoteSection[];
};

/** Roadmap states the developer notes can show; one label per state. */
export type RoadmapStatus = "done" | "in_progress" | "verifying" | "planned" | "needs_user";

export type RoadmapTask = {
  title: string;
  status: RoadmapStatus;
  items: string[];
};

export type ReleaseNotesData = {
  status: {
    archive_count: number;
    updated_at: string | null;
    auto_sync: string;
  };
  releases: ReleaseNote[];
  roadmap: RoadmapTask[];
  disclaimer_ko: string;
  disclaimer: string;
};

export const PLATFORMS: ReleasePlatform[] = ["common", "pc", "mobile", "android"];

export const ROADMAP_STATUSES: RoadmapStatus[] = ["done", "in_progress", "verifying", "planned", "needs_user"];

export const ROADMAP_LABELS: Record<RoadmapStatus, string> = {
  done: "완료",
  in_progress: "진행 중",
  verifying: "검증 중",
  planned: "예정",
  needs_user: "사용자 설정 필요",
};

/** One shared history: a platform sees the common sections plus its own. */
export function sectionsForPlatform(
  sections: ReleaseNoteSection[],
  platform: ReleasePlatform
): ReleaseNoteSection[] {
  return sections.filter((section) => {
    const scope = section.platform ?? "common";
    return scope === "common" || scope === platform;
  });
}

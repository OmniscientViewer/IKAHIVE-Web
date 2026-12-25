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

export type ReleaseNotesData = {
  status: {
    archive_count: number;
    updated_at: string | null;
    auto_sync: string;
  };
  releases: ReleaseNote[];
  disclaimer_ko: string;
  disclaimer: string;
};

export const PLATFORMS: ReleasePlatform[] = ["common", "pc", "mobile", "android"];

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

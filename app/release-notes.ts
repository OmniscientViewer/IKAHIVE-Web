import { readFileSync } from "node:fs";
import path from "node:path";

export type ReleaseNoteItem = {
  label: string;
  text: string;
};

export type ReleaseNoteSection = {
  heading: string;
  items: ReleaseNoteItem[];
};

export type ReleaseNote = {
  version: string;
  title: string;
  period: string;
  sections: ReleaseNoteSection[];
};

export type ReleaseNotesData = {
  status: {
    archive_count: number;
    updated_at: string | null;
    auto_sync: string;
  };
  releases: ReleaseNote[];
  disclaimer: string;
};

const FALLBACK_DISCLAIMER =
  "IKAHIVE is a Non-Profit Fan Page created solely for archiving and celebrating the official activities of IVE and KiiiKiii. All copyrights and media rights belong to their respective agencies, broadcasters, and official creators.";

export function loadReleaseNotes(): ReleaseNotesData {
  const filePath = path.join(process.cwd(), "data", "release-notes.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<ReleaseNotesData>;
  const status = parsed.status ?? { archive_count: 0, updated_at: null, auto_sync: "24H Auto-Sync Active" };
  return {
    status: {
      archive_count: typeof status.archive_count === "number" ? status.archive_count : 0,
      updated_at: typeof status.updated_at === "string" ? status.updated_at : null,
      auto_sync: typeof status.auto_sync === "string" ? status.auto_sync : "24H Auto-Sync Active",
    },
    releases: Array.isArray(parsed.releases) ? parsed.releases : [],
    disclaimer: typeof parsed.disclaimer === "string" ? parsed.disclaimer : FALLBACK_DISCLAIMER,
  };
}

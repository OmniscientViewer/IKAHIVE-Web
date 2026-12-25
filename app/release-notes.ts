import { readFileSync } from "node:fs";
import path from "node:path";

import { PLATFORMS, type ReleaseNoteSection, type ReleaseNotesData, type ReleasePlatform } from "./release-notes-model";

export type {
  ReleaseNote,
  ReleaseNoteItem,
  ReleaseNoteSection,
  ReleaseNotesData,
  ReleasePlatform,
} from "./release-notes-model";
export { PLATFORMS, sectionsForPlatform } from "./release-notes-model";

const FALLBACK_DISCLAIMER_KO =
  "IKAHIVE는 IVE와 KiiiKiii의 공식 활동 기록을 체계적으로 보존하고 팬들과 함께 나누기 위해 운영되는 Non-Profit Fan Page입니다. 사이트 내 모든 영상 및 미디어의 저작권은 STARSHIP Entertainment, 방송국 및 원저작자에게 있습니다.";

const FALLBACK_DISCLAIMER =
  "IKAHIVE is a Non-Profit Fan Page created solely for archiving and celebrating the official activities of IVE and KiiiKiii. All copyrights and media rights belong to STARSHIP Entertainment, broadcasters, and official creators.";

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
    releases: Array.isArray(parsed.releases)
      ? parsed.releases.filter((release) => release.internal !== true).map((release) => ({
          ...release,
          sections: (release.sections ?? [])
            .filter((section) => PLATFORMS.includes((section.platform ?? "common") as ReleasePlatform))
            .map((section) => ({ ...section, items: Array.isArray(section.items) ? section.items : [] })),
        }))
      : [],
    disclaimer_ko: typeof parsed.disclaimer_ko === "string" ? parsed.disclaimer_ko : FALLBACK_DISCLAIMER_KO,
    disclaimer: typeof parsed.disclaimer === "string" ? parsed.disclaimer : FALLBACK_DISCLAIMER,
  };
}

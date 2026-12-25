import { readFileSync } from "node:fs";
import path from "node:path";

export type AppRelease = {
  approved: boolean;
  version: string | null;
  releasedAt: string | null;
  sizeBytes: number | null;
  sha256: string | null;
  url: string | null;
  highlights: string[];
  noteKo: string;
};

const PENDING_NOTE = "정식 버전을 준비하고 있습니다. 공개되면 이 페이지에서 바로 내려받을 수 있습니다.";

const PENDING: AppRelease = {
  approved: false,
  version: null,
  releasedAt: null,
  sizeBytes: null,
  sha256: null,
  url: null,
  highlights: [],
  noteKo: PENDING_NOTE,
};

const SHA256 = /^[0-9a-f]{64}$/;
const VERSION = /^\d+\.\d+\.\d+$/;

function readRaw(): Record<string, unknown> {
  try {
    const file = path.join(process.cwd(), "data", "app-release.json");
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// A build only reaches the public page when every provenance field is present.
// Anything incomplete stays in the "준비 중" state instead of linking an unverified file.
export function loadAppRelease(): AppRelease {
  const raw = readRaw();
  const version = typeof raw.version === "string" && VERSION.test(raw.version) ? raw.version : null;
  const url = typeof raw.url === "string" && /^https:\/\/[^\s"'<>]+$/.test(raw.url) ? raw.url : null;
  const sha256 = typeof raw.sha256 === "string" && SHA256.test(raw.sha256.toLowerCase()) ? raw.sha256.toLowerCase() : null;
  const releasedAt = typeof raw.released_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.released_at) ? raw.released_at : null;
  const sizeBytes =
    typeof raw.size_bytes === "number" && Number.isFinite(raw.size_bytes) && raw.size_bytes > 0 ? raw.size_bytes : null;
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const noteKo = typeof raw.note_ko === "string" && raw.note_ko.trim() ? raw.note_ko : PENDING_NOTE;
  const approved = raw.status === "approved" && !!version && !!url && !!sha256 && !!releasedAt;
  if (!approved) return { ...PENDING, noteKo };
  return { approved, version, releasedAt, sizeBytes, sha256, url, highlights, noteKo };
}

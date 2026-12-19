import { readFileSync } from "node:fs";
import path from "node:path";
import type { SnsPost } from "./gallery";

export function loadArchiveSns(): SnsPost[] {
  const filePath = path.join(process.cwd(), "sns.json");
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as SnsPost[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadYoutubeLives(): import("./gallery").Video[] {
  const filePath = path.join(process.cwd(), "youtube_lives.json");
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as import("./gallery").Video[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

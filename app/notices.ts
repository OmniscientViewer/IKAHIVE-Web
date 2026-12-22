import { readFileSync } from "node:fs";
import path from "node:path";
import type { NoticePost } from "./archive-types";

export function loadArchiveNotices(): NoticePost[] {
  const filePath = path.join(process.cwd(), "notices.json");
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as NoticePost[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.post_id === "string" && item.post_id);
  } catch {
    return [];
  }
}

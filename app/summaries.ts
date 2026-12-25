import { readFileSync } from "node:fs";
import path from "node:path";

export type SummaryIndex = { generatedAt: string | null; model: string | null; byVideo: Map<string, string> };

const EMPTY: SummaryIndex = { generatedAt: null, model: null, byVideo: new Map() };

// Summaries are generated once per video by summarize_videos.py and shared by
// every platform. A missing entry simply hides the block; it never blocks play.
export function loadSummaries(): SummaryIndex {
  try {
    const raw = JSON.parse(readFileSync(path.join(process.cwd(), "data", "summaries.json"), "utf8")) as {
      generated_at?: string;
      model?: string;
      summaries?: Record<string, { text?: string } | string>;
    };
    const byVideo = new Map<string, string>();
    for (const [videoId, value] of Object.entries(raw.summaries ?? {})) {
      const text = typeof value === "string" ? value : value?.text;
      const trimmed = (text ?? "").trim();
      if (!videoId || !trimmed) continue;
      byVideo.set(videoId, trimmed);
    }
    return { generatedAt: raw.generated_at ?? null, model: raw.model ?? null, byVideo };
  } catch {
    return EMPTY;
  }
}

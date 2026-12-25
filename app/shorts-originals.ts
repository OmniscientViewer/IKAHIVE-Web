import { readFileSync } from "node:fs";
import path from "node:path";

export type ShortsOriginal = {
  video_id: string;
  title: string;
  source?: "description" | "title";
};

export type ShortsOriginals = Record<string, ShortsOriginal>;

/** Shorts whose full video is known, keyed by the Short's own video id.
 *
 * The file only ever holds links that `shorts_original.py` could prove, so an
 * absent key means "show nothing" rather than "we did not check".
 */
export function loadShortsOriginals(): ShortsOriginals {
  const filePath = path.join(process.cwd(), "data", "shorts-originals.json");
  let payload: { links?: ShortsOriginals };
  try {
    payload = JSON.parse(readFileSync(filePath, "utf8")) as { links?: ShortsOriginals };
  } catch {
    return {};
  }
  const links = payload.links ?? {};
  const clean: ShortsOriginals = {};
  for (const [shortId, link] of Object.entries(links)) {
    if (!link?.video_id || !link.title) continue;
    clean[shortId] = { video_id: link.video_id, title: link.title, source: link.source };
  }
  return clean;
}

import { readFileSync, statSync } from "node:fs";
import path from "node:path";

// IDs the archive must not serve, read from the two lists the publisher already
// honours when it builds the feed. The feed and the server render therefore use
// one visibility rule instead of two.
const SOURCES = ["data/quarantine.json", "data/identity-review.json"];

type Payload = { items?: { video_id?: string }[] } | { video_id?: string }[];
type Stamp = { key: string; ids: Set<string> };

let cached: Stamp | undefined;

function idsOf(file: string): Set<string> {
  const payload = JSON.parse(readFileSync(file, "utf8")) as Payload;
  const rows = Array.isArray(payload) ? payload : payload.items ?? [];
  return new Set(rows.map((row) => String(row.video_id ?? "")).filter(Boolean));
}

export function heldIds(): Set<string> {
  const files = SOURCES.map((name) => path.join(process.cwd(), name));
  const key = files
    .map((file) => {
      try {
        const info = statSync(file);
        return `${info.mtimeMs}:${info.size}`;
      } catch {
        return "missing";
      }
    })
    .join("|");
  if (cached?.key === key) return cached.ids;
  const ids = new Set<string>();
  for (const file of files) {
    try {
      for (const id of idsOf(file)) ids.add(id);
    } catch {
      // A missing or half-written list must not hide the archive.
    }
  }
  cached = { key, ids };
  return ids;
}

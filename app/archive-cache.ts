import { readFileSync, statSync } from "node:fs";
import path from "node:path";

// Reading a 30 MB archive file costs more than rendering the page. A request
// re-reads only when the file actually changed, and the network-backed video
// list is reused for a minute so one page view does not re-run the RSS probe.
type Entry = { key: string; value: unknown };

const files = new Map<string, Entry>();
const memos = new Map<string, { until: number; value: unknown }>();

function stamp(file: string): string {
  try {
    const info = statSync(file);
    return `${info.mtimeMs}:${info.size}`;
  } catch {
    return "missing";
  }
}

export function readJsonFile<T>(file: string): T {
  const key = stamp(file);
  const cached = files.get(file);
  if (cached && cached.key === key) return cached.value as T;
  const value = JSON.parse(readFileSync(path.resolve(process.cwd(), file), "utf8")) as T;
  files.set(file, { key, value });
  return value;
}

export async function memo<T>(name: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const cached = memos.get(name);
  if (cached && cached.until > Date.now()) return cached.value as T;
  const value = await load();
  memos.set(name, { until: Date.now() + ttlMs, value });
  return value;
}

export function clearArchiveCache(): void {
  files.clear();
  memos.clear();
}

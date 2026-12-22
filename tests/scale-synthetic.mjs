import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { matchesVideoQuery } from "../app/search.ts";

const root = path.resolve(import.meta.dirname, "..");
const source = JSON.parse(readFileSync(path.join(root, "contents.json"), "utf8"));
const outDir = path.join(root, "tests", "results");
mkdirSync(outDir, { recursive: true });

function synthesize(count) {
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const base = source[i % source.length];
    items.push({
      ...base,
      video_id: `${base.video_id.slice(0, 6)}${String(i).padStart(5, "0")}`.slice(0, 11),
      title: `${base.title} #${i}`,
    });
  }
  return items;
}

function time(fn) {
  const start = process.hrtime.bigint();
  const result = fn();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  return { ms, result };
}

const sizes = [source.length, 10000, 50000, 100000];
const report = { measuredAt: new Date().toISOString(), sourceCount: source.length, runs: [] };

for (const size of sizes) {
  const items = size === source.length ? source : synthesize(size);
  const firstSearch = time(() => items.filter((item) => matchesVideoQuery(item, "안유진")).length);
  const cachedSearch = time(() => items.filter((item) => matchesVideoQuery(item, "안유진")).length);
  const filter = time(() => items.filter((item) => item.group === "IVE").length);
  const page = time(() => items.slice(0, 30).length);
  const heap = process.memoryUsage();
  report.runs.push({
    size,
    firstSearchMs: Number(firstSearch.ms.toFixed(2)),
    cachedSearchMs: Number(cachedSearch.ms.toFixed(2)),
    searchHits: firstSearch.result,
    filterMs: Number(filter.ms.toFixed(2)),
    filterHits: filter.result,
    pageMs: Number(page.ms.toFixed(2)),
    heapUsed: heap.heapUsed,
    rss: heap.rss,
  });
}

const file = path.join(outDir, `scale-${Date.now()}.json`);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(file);
console.log(JSON.stringify(report, null, 2));

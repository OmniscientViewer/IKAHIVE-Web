// Local review export only. No upload, Git history, or production-data reads.
import { createHash } from "node:crypto";
import { mkdir, lstat, readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

export const SOURCE_FILES = Object.freeze([
  "LICENSE", "CONTENT-RIGHTS.md", "THIRD-PARTY-NOTICES.md",
  "package-lock.json", "next-env.d.ts", "next.config.ts", "postcss.config.mjs", "tsconfig.json",
  "app/ArchiveHub.tsx", "app/DescriptionParser.tsx", "app/MobileView.tsx",
  "app/OneUiDock.tsx", "app/ReleaseNotesModal.tsx", "app/SafeThumbnail.tsx", "app/Trend.tsx",
  "app/api/mobile-aspect/aspect.ts", "app/archive-format.ts", "app/archive-hub.ts",
  "app/archive-taxonomy.ts", "app/archive-transport.ts", "app/archive-types.ts",
  "app/browser-storage.ts", "app/catalog.ts", "app/comments.tsx", "app/contents.ts",
  "app/gallery-loader.tsx", "app/gallery.tsx", "app/globals.css", "app/layout.tsx",
  "app/list-pager.tsx", "app/manifest.ts", "app/media-session.ts", "app/mobile-pip-layout.ts",
  "app/notices.ts", "app/page.tsx", "app/platform.ts", "app/player-state.ts",
  "app/release-notes.ts", "app/scroll-lock.ts", "app/search.ts", "app/trend.css",
  "src/components/player/IkahiveUniversalPlayer.tsx",
]);
export const FIXTURES = Object.freeze({
  "catalog.json": [],
  "contents.json": [],
  "videos.json": [],
  "notices.json": [],
  "youtube_lives.json": [],
  "data/music-archive.json": { albums: [], photos: [] },
  "data/chart-rankings.json": { updated_at: "", fallback: true, charts: [] },
  "data/mv-views.json": { updated_at: "", source: "", fallback: true, tracks: [] },
  "data/awards-archive.json": { timeline: [], shows: [], awards: [] },
  "data/release-notes.json": {
    status: { archive_count: 0, updated_at: null, auto_sync: "Disabled (source review only)" },
    releases: [],
    disclaimer_ko: "소스 검토용 빈 데이터이며 운영 아카이브와 연결되지 않습니다.",
    disclaimer: "Empty source-review fixture; not connected to the production archive.",
  },
});
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const json = value => JSON.stringify(value, null, 2) + "\n";
const hash = data => createHash("sha256").update(data).digest("hex");
const inside = (base, target) => {
  const relative = path.relative(base, target);
  return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative));
};

async function readAllowed(root, relative) {
  // Reject symlinks in every component, even when they happen to point inside root.
  let current = root;
  const segments = relative.split("/");
  for (const [i, segment] of segments.entries()) {
    current = path.join(current, segment);
    const info = await lstat(current);
    if (info.isSymbolicLink() || (i === segments.length - 1 ? !info.isFile() : !info.isDirectory())) {
      throw Error("Not an ordinary source file: " + relative);
    }
  }
  if (!inside(root, await realpath(current))) throw Error("Source escapes root: " + relative);
  return readFile(current);
}

function pngFixture() {
  // Original flat-color 128x128 image, generated instead of copying a logo or cover.
  const chunk = (name, bytes) => {
    const type = Buffer.from(name);
    let crc = 0xffffffff;
    for (const b of Buffer.concat([type, bytes])) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const size = Buffer.alloc(4), checksum = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([size, type, bytes, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(128, 0); header.writeUInt32BE(128, 4);
  header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + 128 * 3);
  for (let i = 1; i < row.length; i += 3) {
    row[i] = 22; row[i + 1] = 28; row[i + 2] = 43;
  }
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(Array(128).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const STUBS = {
  "app/youtube-sync.ts": `// Source review: never query the production channel.
import type { Video } from "./archive-types";
export function loadYoutubeLives(): Video[] { return []; }
export async function loadArchiveVideos(): Promise<Video[]> { return []; }
`,
  "app/api/pulse/route.ts": `export function GET() {
  return Response.json({series: [], version: "source-review"}, {headers: {"Cache-Control": "no-store"}});
}
`,
  "app/api/caption-tracks/route.ts": `export function GET() { return Response.json({tracks: []}); }\n`,
  "app/api/mobile-aspect/route.ts": `export function GET() { return Response.json({width: null, height: null}); }\n`,
  "app/api/shorts-aspect/route.ts": `export function GET() { return Response.json({width: null, height: null, landscape: false}); }\n`,
  "app/sync-refresh.tsx": `"use client";
type Series = {source: string; group: string; title: string; points: [number, number][]};
const empty = {series: [] as Series[], error: false, now: 1};
export function usePulse() { return empty; }
export function SyncRefresh(_props: {version: string}) { return null; }
`,
};

function transform(relative, data) {
  let value = data.toString("utf8");
  if (relative === "app/layout.tsx") {
    const pattern = /\s*<link\b[\s\S]*?\/>/g;
    if (!pattern.test(value)) throw Error("Layout changed: review resource hints");
    value = value.replace(pattern, "");
  } else if (relative === "app/ArchiveHub.tsx") {
    if (!value.includes('"/covers/ive-looks.jpg"')) throw Error("Cover references changed: review expected fallback");
    value = value.replace(/"\/covers\/[^"]+"/g, '"/logo.png"');
  } else if (relative === "app/manifest.ts") {
    value = value.replace('sizes: "1344x756"', 'sizes: "128x128"');
  }
  return Buffer.from(value);
}

export async function exportCodeReview({sourceRoot = ROOT, outputDir}) {
  const root = await realpath(sourceRoot);
  const destination = path.resolve(outputDir);
  const parent = await realpath(path.dirname(destination));
  const target = path.join(parent, path.basename(destination));
  if (inside(root, target) || inside(target, root)) {
    throw Error("Choose a new output folder outside the source checkout");
  }
  // Exclusive creation: refuse existing dirs/files/symlinks; never overwrite.
  await mkdir(target);
  const files = [];
  async function put(relative, data, origin) {
    const result = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const dest = path.join(target, relative);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, result, { flag: "wx" });
    files.push({ path: relative, origin, sha256: hash(result), bytes: result.length });
  }

  try {
    for (const relative of SOURCE_FILES) {
      const source = await readAllowed(root, relative);
      const exported = transform(relative, source);
      await put(relative, exported, exported.equals(source) ? "source" : "review-adapted-source");
    }
    const { name, dependencies, devDependencies } = JSON.parse(await readAllowed(root, "package.json"));
    await put("package.json", json({
      name, private: true,
      scripts: { dev: "next dev", build: "npm run typecheck && next build", start: "next start", typecheck: "tsc --noEmit --incremental false" },
      dependencies, devDependencies,
    }), "generated-review-config");
    for (const [relative, fixture] of Object.entries(FIXTURES)) {
      await put(relative, json(fixture), "generated-empty-fixture");
    }
    for (const [relative, data] of Object.entries(STUBS)) {
      await put(relative, data, "generated-local-stub");
    }
    await put("public/logo.png", pngFixture(), "generated-neutral-placeholder");
    await put(".gitignore", "node_modules/\n.next/\n.env*\n*.tsbuildinfo\n", "generated-review-config");
    await put("README.md", `# IKAHIVE Web — source review only

A local code-review snapshot, not a release. Original archived titles, descriptions,
posts, charts, avatars, artwork, logos, credentials, sync jobs and Git history are omitted.
All archive data files are newly generated empty fixtures; live data loaders and
network-facing metadata API routes use local stubs. No automatic collection is enabled.
External navigation/player code and artist-specific names, embedded UI branding, and
third-party symbols remain in the source and still require owner/rights review.
Do not publish this snapshot or treat the draft license as clearance.

Node 20.9+ with npm:
- npm ci
- npm run build
- npm start -- --hostname 127.0.0.1

No real media, live chart, caption, aspect, or sync behavior is expected.
See CONTENT-RIGHTS.md and THIRD-PARTY-NOTICES.md before any redistribution.
`, "generated-review-documentation");
    files.sort((a, b) => a.path.localeCompare(b.path, "en"));
    await writeFile(path.join(target, "EXPORT-MANIFEST.json"), json({
      format: 1, purpose: "local-source-review-only", productionData: false,
      publishApproved: false, files,
    }), { flag: "wx" });
    return { target, files };
  } catch (error) {
    // Only remove the newly-created output directory owned by this attempt.
    await rm(target, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error("Usage: node scripts/export-code-review.mjs <new-folder-outside-checkout>");
    process.exitCode = 2;
  } else {
    try {
      const result = await exportCodeReview({ outputDir: process.argv[2] });
      console.log(`Created local review export: ${result.files.length} manifest entries at ${result.target}`);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

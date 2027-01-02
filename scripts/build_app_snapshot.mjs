#!/usr/bin/env node
// One file the Android apps can pull instead of seven raw sources: the archive
// the web already verified, plus a version the app compares before downloading.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { BLOCKED_COMMUNITY_LIVE_IDS, isBlockedBubbleLiveRow } from "../app/berriz-source.ts";
import { applyReviewedContent, readReviewedClassifications } from "../app/classification-overrides.ts";
import { registerHooks } from "node:module";
import { packArchiveContents } from "../app/archive-transport.ts";

export const SOURCES = [
  ["youtube_lives", "youtube_lives.json"],
  ["videos", "videos.json"],
  ["contents", "contents.json"],
  ["charts", "data/chart-rankings.json"],
  ["awards", "data/awards-archive.json"],
  ["mv", "data/mv-views.json"],
  ["shorts_originals", "data/shorts-originals.json"],
];

// Kept in step with ``fan_lane.KINDS`` and ``app/archive-taxonomy.ts``.
const FAN_KINDS = new Set(["fancam", "stage", "creative", "info", "edit", "other"]);
const GROUPS = new Set(["IVE", "KiiiKiii"]);
const VIDEO_ID = /^[\w-]{11}$/;

export function readJson(root, name) {
  return JSON.parse(readFileSync(path.join(root, name), "utf8"));
}

function excludedIds(root) {
  const trail = readJson(root, "data/identity-excluded.json");
  const items = Array.isArray(trail) ? trail : trail.items || [];
  const ids = new Set(items.map(item => String(item.video_id)));
  // A fan's live broadcast, a re-upload of one and any edit cut from one are
  // blocked forever, so the apps are told about them even if a row survived a
  // source sweep.
  const blocked = readJson(root, "data/fan-live-block.json");
  for (const row of (Array.isArray(blocked) ? blocked : blocked.items || [])) {
    if (row?.video_id) ids.add(String(row.video_id));
  }
  return ids;
}

// The app shows whatever this file contains, so every rule the web applies has to
// hold here too: only identified rows, only measured durations, and nothing the
// audit excluded.
export function validate(files, excluded) {
  const problems = [];
  const warnings = [];
  const seen = new Set();
  for (const [key, rows] of [["youtube_lives", files.youtube_lives], ["videos", files.videos], ["contents", files.contents]]) {
    if (!Array.isArray(rows) || !rows.length) {
      problems.push(`${key}: empty or not an array`);
      continue;
    }
    for (const row of rows) {
      const id = String(row?.video_id ?? "");
      if (!VIDEO_ID.test(id)) problems.push(`${key}: bad video id ${JSON.stringify(id)}`);
      else if (seen.has(id)) problems.push(`${key}: duplicate id ${id}`);
      seen.add(id);
      // The web labels a shared upload "IVE, KiiiKiii"; both parts still have to be ours.
      const groups = String(row?.group ?? "").split(",").map(g => g.trim());
      if (!groups.length || groups.some(g => !GROUPS.has(g))) problems.push(`${key}/${id}: group ${JSON.stringify(row?.group)}`);
      if (excluded.has(id)) problems.push(`${key}/${id}: excluded by the identity audit`);
      if (typeof row?.title !== "string" || !row.title.trim()) problems.push(`${key}/${id}: no title`);
      if (!Number.isFinite(row?.duration) || row.duration <= 0) problems.push(`${key}/${id}: duration ${row?.duration}`);
      // A stage that aired but carries no publish time yet (an upcoming Gayo Daejeon
      // upload) is still archived by the web; the app renders it without a date.
      if (!/^\d{4}-\d{2}-\d{2}/.test(String(row?.published_at ?? ""))) warnings.push(`${key}/${id}: no publish date`);
      // The Fan Contents tab is classified by ``fan_kind``; an unlabelled fan row
      // would look like a different kind on every screen.
      if (row?.source_kind === "fan" && !FAN_KINDS.has(String(row?.fan_kind ?? ""))) {
        problems.push(`${key}/${id}: fan row without a fan kind`);
      }
    }
  }
  if (!files.charts?.charts?.length) problems.push("charts: no charts");
  if (!files.awards?.timeline?.length) problems.push("awards: no timeline");
  if (!files.mv?.tracks?.length) problems.push("mv: no tracks");
  const links = files.shorts_originals?.links;
  for (const [shortId, link] of Object.entries(links && typeof links === "object" ? links : {})) {
    if (!seen.has(shortId)) problems.push(`shorts_originals: ${shortId} is not in the archive`);
    const target = String(link?.video_id ?? "");
    if (!seen.has(target)) problems.push(`shorts_originals/${shortId}: target ${target} is not in the archive`);
  }
  return { problems, warnings };
}

export function versionOf(files, excluded = []) {
  const hash = createHash("sha256");
  for (const [key] of SOURCES) hash.update(key).update("\u0000").update(JSON.stringify(files[key] ?? null)).update("\u0000");
  hash.update("excluded\u0000").update(JSON.stringify([...excluded].sort()));
  return hash.digest("hex").slice(0, 40);
}

function sourceCommit(root, options) {
  if (options.sourceCommit) return options.sourceCommit;
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try { return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim(); } catch { return ""; }
}
export function build(root, options = {}) {
  const files = {};
  for (const [key, name] of SOURCES) files[key] = readJson(root, name);
  const reviewed = readReviewedClassifications(root);
  files.contents = files.contents.map(row => applyReviewedContent(row, reviewed));
  const excluded = excludedIds(root);
  // Held and rejected IDs are both explicit removals, never silent omission.
  for (const name of ["data/quarantine.json", "data/identity-review.json"]) {
    const payload = readJson(root, name);
    for (const row of (Array.isArray(payload) ? payload : payload.items || [])) {
      if (VIDEO_ID.test(String(row.video_id || ""))) excluded.add(row.video_id);
    }
  }
  // The confirmed IDs must stay excluded even after the next source sweep prunes them.
  for (const id of BLOCKED_COMMUNITY_LIVE_IDS) excluded.add(id);
  const communityExcluded = new Set(excluded);
  for (const key of ["youtube_lives", "videos", "contents"]) {
    for (const row of files[key]) {
      if (isBlockedBubbleLiveRow(row)) { communityExcluded.add(row.video_id); excluded.add(row.video_id); }
    }
  }
  for (const key of ["youtube_lives", "videos", "contents"]) {
    files[key] = files[key].filter(row => !communityExcluded.has(row.video_id));
  }
  const links = files.shorts_originals?.links;
  if (links && typeof links === "object") {
    files.shorts_originals = { ...files.shorts_originals, links: Object.fromEntries(Object.entries(links).filter(([id, link]) => !communityExcluded.has(id) && !communityExcluded.has(link?.video_id))) };
  }
  const { problems, warnings } = validate(files, excluded);
  if (problems.length) throw new Error(`app snapshot rejected (${problems.length}):\n  ${problems.slice(0, 20).join("\n  ")}`);
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  const counts = {
    youtube_lives: files.youtube_lives.length,
    videos: files.videos.length,
    contents: files.contents.length,
    mv: files.mv.tracks.length,
  };
  return {
    schema: 1,
    channel: options.channel ?? (process.env.VERCEL_ENV === "preview" ? "beta" : "production"),
    sourceCommit: sourceCommit(root, options),
    contentHash: createHash("sha256").update(JSON.stringify({ files, excluded: [...excluded].sort() })).digest("hex"),
    version: versionOf(files, excluded),
    // The app keeps rows an upstream drops, so a refused row has to be named
    // explicitly or it would survive in the installed archive forever.
    excluded: [...excluded].sort(),
    generated_at: new Date().toISOString(),
    counts,
    files,
  };
}

export function write(root, publicDir = path.join(root, "public"), options = {}) {
  const snapshot = build(root, options);
  mkdirSync(publicDir, { recursive: true });
  const body = JSON.stringify(snapshot);
  writeFileSync(path.join(publicDir, "app-snapshot.json"), body);
  // A few dozen bytes the app asks for on every launch: the archive itself is
  // only fetched when this number moves.
  // The Contents shelf is fetched by the browser instead of inlined in the
  // document. It is written here, as a file named by its version, because a
  // platform function response cannot carry 8 MB; a static file can.
  writeContentsPayload(publicDir, snapshot.version);
  writeFileSync(path.join(publicDir, "app-version.json"), JSON.stringify({
    schema: 1,
    version: snapshot.version,
    channel: snapshot.channel,
    sourceCommit: snapshot.sourceCommit,
    contentHash: snapshot.contentHash,
    counts: snapshot.counts,
    generated_at: snapshot.generated_at,
  }));
  return { snapshot, bytes: body.length };
}

export function contentsPayloadName(version) {
  return `archive-contents.${version}.json`;
}

export function writeContentsPayload(publicDir, version, root = path.resolve(import.meta.dirname, "..")) {
  const body = JSON.stringify(packArchiveContents(catalogContents(loadCatalog())));
  const name = contentsPayloadName(version);
  for (const file of readdirSync(publicDir)) {
    if (/^archive-contents\..+\.json$/.test(file) && file !== name) rmSync(path.join(publicDir, file), { force: true });
  }
  writeFileSync(path.join(publicDir, name), body);
  return { name, bytes: body.length };
}

const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/app/")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});
const { catalogContents, loadCatalog } = await import("../app/catalog.ts");
hook.deregister();

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(import.meta.dirname, "..");
  const { snapshot, bytes } = write(root);
  console.log(`app snapshot ${snapshot.version} -> public/app-snapshot.json (${(bytes / 1048576).toFixed(1)} MB, ${snapshot.counts.contents} contents / ${snapshot.counts.youtube_lives} lives / ${snapshot.counts.videos} berriz)`);
}

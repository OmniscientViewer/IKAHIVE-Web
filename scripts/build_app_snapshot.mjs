#!/usr/bin/env node
// One file the Android apps can pull instead of seven raw sources: the archive
// the web already verified, plus a version the app compares before downloading.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export const SOURCES = [
  ["youtube_lives", "youtube_lives.json"],
  ["videos", "videos.json"],
  ["contents", "contents.json"],
  ["charts", "data/chart-rankings.json"],
  ["awards", "data/awards-archive.json"],
  ["mv", "data/mv-views.json"],
  ["shorts_originals", "data/shorts-originals.json"],
];

const GROUPS = new Set(["IVE", "KiiiKiii"]);
const VIDEO_ID = /^[\w-]{11}$/;

export function readJson(root, name) {
  return JSON.parse(readFileSync(path.join(root, name), "utf8"));
}

function heldIds(root) {
  try {
    const payload = readJson(root, "data/quarantine.json");
    const items = Array.isArray(payload) ? payload : payload.items || [];
    return items.map(item => String(item.video_id)).filter(Boolean);
  } catch {
    return [];
  }
}

// Which deployment produced this file. A preview build is the beta channel: the
// beta app refuses anything else, so production data can never replace it.
export function channelOf(env = process.env) {
  const forced = String(env.IKAHIVE_CHANNEL || "").trim();
  if (forced === "beta" || forced === "production") return forced;
  return String(env.VERCEL_ENV || "").trim() === "preview" ? "beta" : "production";
}

export function commitOf(env = process.env) {
  const sha = String(env.VERCEL_GIT_COMMIT_SHA || env.GIT_COMMIT || env.IKAHIVE_SOURCE_COMMIT || "").trim();
  return /^[a-f0-9]{40}$/i.test(sha) ? sha.toLowerCase() : "";
}

function excludedIds(root) {
  const trail = readJson(root, "data/identity-excluded.json");
  const items = Array.isArray(trail) ? trail : trail.items || [];
  return new Set(items.map(item => String(item.video_id)));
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

export function contentHashOf(files) {
  return createHash("sha256").update(JSON.stringify(files)).digest("hex");
}

export function versionOf(files, excluded = []) {
  const hash = createHash("sha256");
  for (const [key] of SOURCES) hash.update(key).update("\u0000").update(JSON.stringify(files[key] ?? null)).update("\u0000");
  hash.update("excluded\u0000").update(JSON.stringify([...excluded].sort()));
  return hash.digest("hex").slice(0, 40);
}

export function build(root) {
  const files = {};
  for (const [key, name] of SOURCES) files[key] = readJson(root, name);
  const excluded = excludedIds(root);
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
    version: versionOf(files, excluded),
    channel: channelOf(),
    sourceCommit: commitOf(),
    contentHash: contentHashOf(files),
    // The app keeps rows an upstream drops, so a refused row has to be named
    // explicitly or it would survive in the installed archive forever.
    excluded: [...excluded].sort(),
    // Relevance and playability refusals travel too: a stale copy on a device must
    // not resurrect a row the archive has since held.
    held: heldIds(root).sort(),
    generated_at: new Date().toISOString(),
    counts,
    files,
  };
}

export function write(root, publicDir = path.join(root, "public")) {
  const snapshot = build(root);
  mkdirSync(publicDir, { recursive: true });
  const body = JSON.stringify(snapshot);
  writeFileSync(path.join(publicDir, "app-snapshot.json"), body);
  // A few dozen bytes the app asks for on every launch: the archive itself is
  // only fetched when this number moves.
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(import.meta.dirname, "..");
  const { snapshot, bytes } = write(root);
  console.log(`app snapshot ${snapshot.version} -> public/app-snapshot.json (${(bytes / 1048576).toFixed(1)} MB, ${snapshot.counts.contents} contents / ${snapshot.counts.youtube_lives} lives / ${snapshot.counts.videos} berriz)`);
}

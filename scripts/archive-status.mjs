import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");
const FILES = [
  "contents.json", "videos.json", "youtube_lives.json", "notices.json",
  "catalog.json", "shorts_ids.json", "data/identity-review.json", "data/quarantine.json",
  "data/music-archive.json",
  "data/awards-archive.json", "data/chart-rankings.json", "data/mv-views.json",
  "data/release-notes.json",
];
const idPattern = /^[A-Za-z0-9_-]{11}$/;
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const nonempty = value => typeof value === "string" && value.trim().length > 0;

export function readArchive(root = ROOT) {
  return Object.fromEntries(FILES.map(file => [file, JSON.parse(readFileSync(path.join(root, file), "utf8"))]));
}

// Read-only validation: malformed records are reported, never repaired or deleted.
export function auditArchive(files) {
  const errors = [];
  const warnings = [];
  const counts = {};
  const allVideos = new Set();
  const allNotices = new Set();
  const catalogVideoIds = new Set();
  const catalogNoticeIds = new Set();
  function rows(file) {
    const value = files[file];
    if (!Array.isArray(value)) {
      errors.push(file + ": expected an array");
      return [];
    }
    counts[file] = value.length;
    return value;
  }
  function validRows(file, key, pattern, target) {
    const list = rows(file);
    const seen = new Set();
    for (const [index, row] of list.entries()) {
      if (!object(row) || !nonempty(row[key]) || (pattern && !pattern.test(row[key]))) {
        errors.push(file + "[" + index + "]: invalid " + key);
        continue;
      }
      if (!nonempty(row.title)) errors.push(file + "[" + index + "]: empty title");
      if (seen.has(row[key])) errors.push(file + ": duplicate " + row[key]);
      seen.add(row[key]);
      target.add(row[key]);
    }
  }
  for (const file of ["contents.json", "videos.json", "youtube_lives.json"]) {
    validRows(file, "video_id", idPattern, allVideos);
  }
  validRows("notices.json", "post_id", null, allNotices);
  const catalog = rows("catalog.json");
  const seenCatalog = new Set();
  for (const [index, row] of catalog.entries()) {
    if (!object(row) || !nonempty(row.id) || !nonempty(row.title)) {
      errors.push("catalog.json[" + index + "]: invalid id/title");
      continue;
    }
    if (seenCatalog.has(row.id)) errors.push("catalog.json: duplicate id " + row.id);
    seenCatalog.add(row.id);
    if (row.type === "notice") {
      if (!nonempty(row.post_id) || row.post_id !== row.id) errors.push("catalog.json[" + index + "]: invalid post_id");
      else catalogNoticeIds.add(row.post_id);
    } else if (["contents", "shorts", "youtube_live", "berriz_live"].includes(row.type)) {
      if (typeof row.video_id !== "string" || !idPattern.test(row.video_id) || row.video_id !== row.id) {
        errors.push("catalog.json[" + index + "]: invalid video_id");
      } else catalogVideoIds.add(row.video_id);
    } else errors.push("catalog.json[" + index + "]: unexpected item type");
  }
  const heldVideos = new Set();
  for (const file of ["data/identity-review.json", "data/quarantine.json"]) {
    const payload = files[file];
    const items = Array.isArray(payload) ? payload : payload?.items || [];
    for (const row of items) if (nonempty(row?.video_id)) heldVideos.add(row.video_id);
  }
  for (const id of allVideos) if (!heldVideos.has(id) && !catalogVideoIds.has(id)) errors.push("catalog missing video " + id);
  for (const id of allNotices) if (!catalogNoticeIds.has(id)) errors.push("catalog missing notice " + id);
  for (const id of catalogVideoIds) if (!allVideos.has(id)) errors.push("catalog orphan video " + id);
  for (const id of catalogNoticeIds) if (!allNotices.has(id)) errors.push("catalog orphan notice " + id);
  const publishedVideos = [...allVideos].filter(id => !heldVideos.has(id));

  const hubShapes = {
    "data/music-archive.json": ["albums", "photos"],
    "data/awards-archive.json": ["timeline", "shows", "awards"],
    "data/chart-rankings.json": ["charts"],
    "data/mv-views.json": ["tracks"],
    "data/release-notes.json": ["releases"],
  };
  for (const [file, keys] of Object.entries(hubShapes)) {
    const record = files[file];
    if (!object(record)) { errors.push(file + ": expected an object"); continue; }
    for (const key of keys) {
      if (!Array.isArray(record[key])) errors.push(file + ": invalid " + key);
      else counts[file + ":" + key] = record[key].length;
    }
  }
  const shorts = files["shorts_ids.json"];
  if (!object(shorts)) errors.push("shorts_ids.json: expected an object");
  else for (const [channel, ids] of Object.entries(shorts)) {
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !idPattern.test(id))) {
      errors.push("shorts_ids.json: invalid ids for " + channel);
    } else counts["shorts_ids.json:" + channel] = ids.length;
  }

  // The backlog is a queue, not a count: an id held for a channel that has
  // since been registered is still excluded, and a `count` field that drifts
  // from its items hides that. Report both instead of one number.
  const backlog = Object.fromEntries(["data/quarantine.json", "data/identity-review.json"].map((file) => {
    const payload = files[file];
    const items = Array.isArray(payload) ? payload : payload?.items || [];
    const ids = items.map((row) => row.video_id).filter(nonempty);
    const reasons = {};
    const sources = {};
    for (const row of items) {
      const reason = nonempty(row?.reason) ? row.reason.split(/[:：]/)[0].trim() : "unknown";
      reasons[reason] = (reasons[reason] || 0) + 1;
      const source = nonempty(row?.source) ? row.source : "unknown";
      sources[source] = (sources[source] || 0) + 1;
    }
    const unique = new Set(ids);
    const unreachable = ids.filter((id) => !allVideos.has(id) && !catalogVideoIds.has(id));
    const declared = object(payload) && Number.isInteger(payload.count) ? payload.count : null;
    if (declared !== null && declared !== items.length) {
      warnings.push(file + ": count field " + declared + " differs from " + items.length + " items");
    }
    if (unique.size !== ids.length) warnings.push(file + ": " + (ids.length - unique.size) + " duplicate ids");
    return [file, {
      items: items.length,
      uniqueIds: unique.size,
      declaredCount: declared,
      // Held before the archive ever saw it: the queue, not an exclusion.
      queued: unreachable.length,
      // Ids that are actually being kept out of the published archive.
      excluded: ids.length - unreachable.length,
      sources,
      reasons: Object.fromEntries(Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 8)),
    }];
  }));

  const notes = files["data/release-notes.json"]?.status;
  if (!object(notes)) errors.push("data/release-notes.json: invalid status");
  else if (notes.archive_count !== catalog.length) warnings.push("release-note archive_count differs from catalog");
  const charts = files["data/chart-rankings.json"];
  const mv = files["data/mv-views.json"];
  if (charts?.fallback === true) warnings.push("chart rankings use fallback data");
  if (mv?.fallback === true) warnings.push("MV views use fallback data");
  function timestamp(value) {
    return nonempty(value) && Number.isFinite(Date.parse(value)) ? value : null;
  }
  return {
    ok: errors.length === 0,
    counts, uniqueVideos: publishedVideos.length, uniqueNotices: allNotices.size,
    heldVideos: heldVideos.size,
    backlog,
    catalogUniqueVideos: catalogVideoIds.size,
    metadata: {
      releaseNotesUpdatedAt: timestamp(notes?.updated_at),
      chartsUpdatedAt: timestamp(charts?.updated_at),
      chartsFallback: typeof charts?.fallback === "boolean" ? charts.fallback : null,
      mvUpdatedAt: timestamp(mv?.updated_at),
      mvFallback: typeof mv?.fallback === "boolean" ? mv.fallback : null,
      workflowLastRun: "unverified (snapshot metadata only)",
    },
    warnings, errors,
  };
}

function gitCommit(root) {
  try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return null; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = auditArchive(readArchive());
    console.log(JSON.stringify({ commit: gitCommit(ROOT), ...result }, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error("Archive audit failed:", error.message);
    process.exitCode = 1;
  }
}

#!/usr/bin/env node
// Publisher-side gate for rows that fail the classification invariants.
//
// A row is held back (the same `data/quarantine.json` list the feed builder
// already honours) instead of failing the website build. Rows this gate held
// earlier are released again as soon as upstream data satisfies the rules, so a
// corrected row never stays hidden.
//
//   node scripts/quarantine_misclassified.mjs           # update the list
//   node scripts/quarantine_misclassified.mjs --check   # report only, exit 1 when stale
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findViolations, classificationViolations, rowId } from "../app/classification-invariants.ts";

// ARCHIVE_ROOT lets the regression test drive the gate on a throwaway archive.
const root = process.env.ARCHIVE_ROOT
  ? path.resolve(process.env.ARCHIVE_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gateSource = "classification-gate";
const reasonPrefix = "분류 불일치: ";
const check = process.argv.includes("--check");

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const catalogPath = path.join(root, "catalog.json");
const quarantinePath = path.join(root, "data/quarantine.json");

const catalog = readJson(catalogPath);
const quarantined = (() => {
  if (!existsSync(quarantinePath)) return [];
  const payload = readJson(quarantinePath);
  return payload.items ?? [];
})();

const held = new Set(quarantined.map((row) => row.video_id));
const violations = findViolations(catalog);
const fresh = violations.filter((row) => !held.has(row.id));

const byId = new Map(catalog.map((row) => [rowId(row), row]));
const released = quarantined.filter(
  (row) => row.source === gateSource && !classificationViolations(byId.get(row.video_id) ?? {}).length,
);

console.log(`catalog rows            ${catalog.length}`);
console.log(`held already            ${held.size}`);
console.log(`held by this gate       ${quarantined.filter((row) => row.source === gateSource).length}`);
console.log(`violations now          ${violations.length}`);
console.log(`new holds this run      ${fresh.length}`);
console.log(`released after repair   ${released.length}`);

if (check) {
  for (const row of fresh.slice(0, 20)) console.log(`  stale hold: ${row.id} ${row.reason}`);
  if (fresh.length) {
    console.error("classification gate is stale: run node scripts/quarantine_misclassified.mjs");
    process.exit(1);
  }
  process.exit(0);
}

if (!fresh.length && !released.length) {
  console.log("classification gate already current");
  process.exit(0);
}

const releasedIds = new Set(released.map((row) => row.video_id));
const nextItems = quarantineItems();
function quarantineItems() {
  const kept = quarantined.filter((row) => !releasedIds.has(row.video_id));
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const added = fresh.map((row) => ({
    video_id: row.id,
    reason: reasonPrefix + row.reason,
    source: gateSource,
    held_at: stamp,
  }));
  return [...kept, ...added];
}

const payload = existsSync(quarantinePath) ? readJson(quarantinePath) : {};
const updated = {
  ...payload,
  updated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  items: nextItems,
  count: nextItems.length,
};
writeFileSync(quarantinePath, JSON.stringify(updated, null, 1) + "\n");
console.log(`wrote ${path.relative(root, quarantinePath)}: ${nextItems.length} items`);

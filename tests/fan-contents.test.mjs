import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// One fan classification has to hold on the PC web, the mobile web and the apps,
// so the stored value is checked against the shared taxonomy and the snapshot.
const hook = registerHooks({resolve(s,c,n) {
  if(s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s+".ts",c);
  return n(s,c);
}});
const { FAN_KINDS, fanKindOf } = await import("../app/archive-taxonomy.ts");
const { loadCatalog, catalogContents } = await import("../app/catalog.ts");
hook.deregister();

const root = new URL("..", import.meta.url);
// The snapshot is a build product (gitignored), so it is built here instead of
// read from public/.
const { build } = await import("../scripts/build_app_snapshot.mjs");
const snapshot = build(root.pathname);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const items = catalogContents(loadCatalog());
const fanRows = items.filter((item) => item.source_kind === "fan");
const kindIds = FAN_KINDS.filter((kind) => kind.id !== "all").map((kind) => kind.id);

test("the fan taxonomy matches the collector's kinds", () => {
  const python = execFileSync("python3", ["-c",
    "import json, fan_lane; print(json.dumps(sorted(fan_lane.KINDS)))"],
    { cwd: new URL("..", import.meta.url) }).toString();
  assert.deepEqual(JSON.parse(python), [...kindIds].sort());
});

test("every fan row carries a kind the taxonomy knows", () => {
  assert.ok(fanRows.length > 0);
  for (const row of fanRows) assert.ok(kindIds.includes(row.fan_kind), `${row.id} ${row.fan_kind}`);
  assert.equal(fanKindOf({ fan_kind: "nonsense" }), "other");
  assert.equal(fanKindOf({}), "other");
});

test("a fan upload never sits in the official shelf or the shorts tab", () => {
  const official = new Set(items.filter((item) => item.source_kind !== "fan").map((item) => item.video_id));
  for (const row of fanRows) {
    assert.notEqual(row.shorts, true, row.video_id);
    assert.ok(!official.has(row.video_id), row.video_id);
  }
});

test("a fan live that was blocked is never in the catalog or the snapshot", () => {
  const blocked = readJson("data/fan-live-block.json").items ?? [];
  const ids = new Set(items.map((item) => item.id));
  for (const row of blocked) assert.ok(!ids.has(row.video_id), row.video_id);
  for (const row of blocked) assert.ok(snapshot.excluded.includes(row.video_id), row.video_id);
});

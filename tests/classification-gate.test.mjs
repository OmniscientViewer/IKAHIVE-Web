import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { classificationViolations, findViolations, dropQuarantined, groupsOf } = await import("../app/classification-invariants.ts");
const { loadCatalog } = await import("../app/catalog.ts");
hook.deregister();

const root = path.resolve(import.meta.dirname, "..");
const script = path.join(root, "scripts/quarantine_misclassified.mjs");

// The row that stopped fifteen production builds: a two-group label with one
// group's lineup, which is what a description mention produces.
const brokenRow = { id: "JslqRRNOMY8", group: "IVE, KiiiKiii", members: ["지유", "이솔", "수이", "하음", "키야"] };

test("the production failure reproduces: a mixed label with one lineup is rejected", () => {
  assert.deepEqual(groupsOf(brokenRow), ["IVE", "KiiiKiii"]);
  assert.deepEqual(classificationViolations(brokenRow), ["mixed-group-missing-members:IVE"]);
});

test("a real collaboration row stays publishable", () => {
  assert.deepEqual(classificationViolations({ id: "anHTENI5YSE", group: "IVE, KiiiKiii", members: ["레이", "하음"] }), []);
  assert.deepEqual(
    classificationViolations({ id: "vCGuEikDgf4", group: "IVE, KiiiKiii", members: ["레이", "지유", "이솔", "수이", "하음", "키야"] }),
    [],
  );
});

test("unknown groups and unknown members are rejected instead of guessed", () => {
  assert.match(classificationViolations({ id: "aaaaaaaaaaa", group: "IVE, USPEER", members: [] })[0], /^unknown-group:/);
  assert.match(classificationViolations({ id: "bbbbbbbbbbb", group: "IVE", members: ["아이유"] })[0], /^unknown-member:/);
});

test("a single-group row is never judged on the mixed rule", () => {
  assert.deepEqual(classificationViolations({ id: "ccccccccccc", group: "KiiiKiii", members: ["지유"] }), []);
  assert.deepEqual(classificationViolations({ id: "ddddddddddd", group: "KiiiKiii", members: [] }), []);
});

test("quarantined ids leave the rendered catalog while valid rows stay", () => {
  const rows = [{ id: "keep0000001" }, { id: "drop0000001" }];
  assert.deepEqual(dropQuarantined(rows, new Set()).map((row) => row.id), ["keep0000001", "drop0000001"]);
  assert.deepEqual(dropQuarantined(rows, new Set(["drop0000001"])).map((row) => row.id), ["keep0000001"]);
});

function sandbox(catalog, items = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "gate-"));
  mkdirSync(path.join(dir, "data"), { recursive: true });
  writeFileSync(path.join(dir, "catalog.json"), JSON.stringify(catalog));
  writeFileSync(
    path.join(dir, "data/quarantine.json"),
    JSON.stringify({ updated_at: "2027-01-01T00:00:00Z", note: "test", items, count: items.length }),
  );
  return dir;
}

const run = (dir, ...args) =>
  execFileSync(process.execPath, [script, ...args], { env: { ...process.env, ARCHIVE_ROOT: dir }, encoding: "utf8" });

test("the publisher holds a misclassified row and releases it once it is repaired", () => {
  const dir = sandbox([{ id: "aaaaaaaaaaa", group: "IVE", members: ["가을"], title: "fine" }, brokenRow]);
  try {
    assert.equal(findViolations([brokenRow]).length, 1);
    run(dir);
    const held = JSON.parse(readFileSync(path.join(dir, "data/quarantine.json"), "utf8"));
    assert.deepEqual(held.items.map((row) => row.video_id), ["JslqRRNOMY8"]);
    assert.equal(held.count, 1);
    assert.match(held.items[0].reason, /^분류 불일치: mixed-group-missing-members:IVE/);
    assert.equal(held.items[0].source, "classification-gate");
    // Nothing else is hidden: the valid row was never written.
    assert.ok(!held.items.some((row) => row.video_id === "aaaaaaaaaaa"));
    // A second pass is a no-op, and the gate is no longer stale.
    run(dir);
    run(dir, "--check");

    const repaired = [{ id: "aaaaaaaaaaa", group: "IVE", members: ["가을"] }, { ...brokenRow, members: ["레이", "지유"] }];
    writeFileSync(path.join(dir, "catalog.json"), JSON.stringify(repaired));
    run(dir);
    const released = JSON.parse(readFileSync(path.join(dir, "data/quarantine.json"), "utf8"));
    assert.equal(released.count, 0, "a repaired row must not stay hidden");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--check fails when a new violation is not yet quarantined", () => {
  const dir = sandbox([brokenRow]);
  try {
    assert.throws(() => run(dir, "--check"), /stale/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the repository archive is consistent with its quarantine list", () => {
  const catalog = JSON.parse(readFileSync(path.join(root, "catalog.json"), "utf8"));
  const quarantine = JSON.parse(readFileSync(path.join(root, "data/quarantine.json"), "utf8"));
  const violations = findViolations(catalog);
  assert.deepEqual(violations, [], "the published archive must not carry a misclassified row");
  const gateHolds = (quarantine.items ?? []).filter((row) => row.source === "classification-gate");
  assert.deepEqual(gateHolds, [], "no row may stay hidden after it was repaired");
  const byId = new Map(catalog.map((row) => [row.id, row]));
  for (const row of quarantine.items ?? []) {
    const live = byId.get(row.video_id);
    if (live) assert.deepEqual(classificationViolations(live), [], `${row.video_id} is quarantined but valid`);
  }
});

test("the rendered catalog equals the archive minus held rows", () => {
  const catalog = JSON.parse(readFileSync(path.join(root, "catalog.json"), "utf8"));
  const quarantine = JSON.parse(readFileSync(path.join(root, "data/quarantine.json"), "utf8"));
  const review = JSON.parse(readFileSync(path.join(root, "data/identity-review.json"), "utf8"));
  const held = new Set([...(quarantine.items ?? []), ...(review.items ?? [])].map((row) => row.video_id));
  const rendered = loadCatalog();
  const heldVisible = rendered.filter((row) => held.has(row.id));
  assert.deepEqual(heldVisible, [], "a held row must not reach the server render");
  assert.ok(rendered.length > 19000, `catalog shrank unexpectedly: ${rendered.length}`);
});

test("the publisher runs the gate before it publishes the feed", () => {
  const publisher = readFileSync(path.join(root, "scripts/archive_publish.py"), "utf8");
  const start = publisher.indexOf("REGENERATE =");
  const regenerated = publisher.slice(start, publisher.indexOf("\n]\n", start));
  assert.match(regenerated, /scripts\/quarantine_misclassified\.mjs/, "the publisher must hold misclassified rows");
  const feed = readFileSync(path.join(root, "scripts/publish_content_feed.sh"), "utf8");
  assert.match(feed, /build_app_snapshot|publish_content_feed\.mjs/, "the feed must be built from the gated archive");
});

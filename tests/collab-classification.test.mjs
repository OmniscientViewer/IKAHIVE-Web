import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { loadCatalog } = await import("../app/catalog.ts");
const { loadArchiveContents } = await import("../app/contents.ts");
const { applyReviewedCatalog, applyReviewedContent, readReviewedClassifications } = await import("../app/classification-overrides.ts");
hook.deregister();

const catalog = new Map(loadCatalog().map((row) => [row.id, row]));
const overrides = JSON.parse(readFileSync(new URL("../data/classification-overrides.json", import.meta.url)));

function groups(row) {
  return (row.group ?? "").split(",").map((part) => part.trim()).sort();
}

test("anHTENI5YSE is the Rei and Haum collaboration", () => {
  const row = catalog.get("anHTENI5YSE");
  assert.deepEqual(groups(row), ["IVE", "KiiiKiii"]);
  assert.deepEqual(row.members, ["레이", "하음"]);
});

test("vCGuEikDgf4 includes Rei and all five KiiiKiii members", () => {
  const row = catalog.get("vCGuEikDgf4");
  assert.deepEqual(groups(row), ["IVE", "KiiiKiii"]);
  assert.deepEqual(row.members, ["레이", "지유", "이솔", "수이", "하음", "키야"]);
});

test("a mixed group never carries only one group's members", () => {
  const ive = new Set(["가을", "안유진", "장원영", "레이", "리즈", "이서"]);
  for (const row of catalog.values()) {
    if (groups(row).length < 2) continue;
    if (!row.members?.length) continue;
    assert.ok(row.members.some((member) => !ive.has(member)), row.id);
    assert.ok(row.members.some((member) => ive.has(member)), row.id);
  }
});

test("vC527sstWuw stays IVE-only despite the event lineup", () => {
  const row = catalog.get("vC527sstWuw");
  assert.equal(row.group, "IVE");
  assert.deepEqual(row.members, ["리즈"]);
});

test("a description mention does not create a second group", () => {
  for (const [id, group] of [
    ["wJXlhjrz52g", "KiiiKiii"],
    ["frdrzjUPHAM", "KiiiKiii"],
    ["bqyipuSEN9k", "KiiiKiii"],
    ["gvNQVbvh7oc", "KiiiKiii"],
    ["bt-Mj-U9rgg", "IVE"],
  ]) {
    assert.equal(catalog.get(id).group, group, id);
    assert.deepEqual(catalog.get(id).members, [], id);
  }
});

test("mixed groups use one canonical order", () => {
  for (const row of catalog.values()) {
    if (row.group.includes(",")) assert.equal(row.group, "IVE, KiiiKiii", row.id);
  }
});

test("member-level evidence replaces a secondary group mention", () => {
  assert.deepEqual([catalog.get("pUo50062X2M").group, catalog.get("pUo50062X2M").members], ["KiiiKiii", ["이솔"]]);
  assert.deepEqual([catalog.get("qmz4goIuDlk").group, catalog.get("qmz4goIuDlk").members], ["KiiiKiii", ["수이"]]);
  assert.deepEqual([catalog.get("VOjRJdiwJi4").group, catalog.get("VOjRJdiwJi4").members], ["IVE", ["안유진"]]);
  assert.deepEqual([catalog.get("kY_dHHHdsp0").group, catalog.get("kY_dHHHdsp0").members], ["IVE, KiiiKiii", ["가을", "이솔"]]);
  assert.deepEqual([catalog.get("KOc-7BTOdL0").group, catalog.get("KOc-7BTOdL0").members], ["IVE, KiiiKiii", ["가을", "이솔"]]);
});

test("a group-only mention leaves the member list unresolved", () => {
  const row = catalog.get("bhL48hSseQ8");
  assert.equal(row.group, "KiiiKiii");
  assert.deepEqual(row.members, []);
});

test("reviewed classifications survive collector regeneration", () => {
  assert.ok(Object.keys(overrides.rows).length >= 146);
  for (const [id, expected] of Object.entries(overrides.rows)) {
    const row = catalog.get(id);
    assert.ok(row, id);
    assert.equal(row.group, expected.group, id);
    assert.deepEqual(row.members, expected.members, id);
  }
});


test("a tagged KiiiKiii fan edit does not acquire IVE or a member from a generic tag block", () => {
  const id = "JslqRRNOMY8";
  const row = catalog.get(id);
  assert.ok(row);
  assert.deepEqual([row.group, row.members, row.source_kind, row.fan_kind, row.duration], ["KiiiKiii", [], "fan", "edit", 27]);
  const source = loadArchiveContents().find(video => video.video_id === id);
  assert.ok(source);
  assert.deepEqual([source.group, source.member, source.source_kind, source.fan_kind, source.duration], ["KiiiKiii", "", "fan", "edit", 27]);
});

test("reviewed classification changes only classification fields without mutating source data", () => {
  const reviewed = readReviewedClassifications();
  const source = { video_id: "JslqRRNOMY8", group: "KiiiKiii, IVE", member: "장원영", duration: 27, title: "source title", source_kind: "fan" };
  const result = applyReviewedContent(source, reviewed);
  assert.deepEqual(result, { ...source, group: "KiiiKiii", member: "" });
  assert.equal(source.group, "KiiiKiii, IVE");
  const catalogRow = { ...source, id: source.video_id, members: ["장원영"] };
  assert.deepEqual(applyReviewedCatalog(catalogRow, reviewed), { ...catalogRow, group: "KiiiKiii", member: "", members: [] });
  assert.deepEqual(catalogRow.members, ["장원영"]);
});

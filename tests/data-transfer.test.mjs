import test from "node:test";
import assert from "node:assert/strict";
import { exportTransfer, parseTransfer, prepareImport, applyImport } from "../app/data-transfer.ts";

function storage(values = {}) {
  const entries = new Map(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
    entries,
  };
}
const source = () => storage({
  "archive-favorites": ["old-fav", "both"],
  "archive-watch-later": ["old-later"],
  "archive-recent": ["old-recent", "both"],
  "archive-recent-at": { "old-recent": 100, both: 200 },
  "archive-progress": { both: { time: 30, duration: 50 }, old: { time: 5, duration: 50 } },
  "archive-comments": { private: "never export" },
  secret: "never export",
});

test("export is read-only and allowlisted", () => {
  const src = source(), before = [...src.entries];
  const code = exportTransfer(src);
  assert.deepEqual([...src.entries], before);
  assert.equal(code.includes("never export"), false);
  assert.equal(Object.keys(parseTransfer(code)).length, 5);
});
test("preview is read-only; import merges and preserves destination conflicts", () => {
  const dst = storage({
    "archive-favorites": ["new-fav", "both"],
    "archive-recent": ["new-recent", "both"],
    "archive-recent-at": { both: 300 },
    "archive-progress": { both: { time: 12, duration: 50 } },
    "archive-comments": { private: "keep" },
  });
  const code = exportTransfer(source()), before = [...dst.entries];
  const plan = prepareImport(dst, code);
  assert.deepEqual([...dst.entries], before);
  assert.deepEqual(plan.counts, { favorites: 1, watchLater: 1, recent: 1, progress: 1 });
  applyImport(dst, code, plan);
  const result = parseTransfer(exportTransfer(dst));
  assert.deepEqual(result["archive-favorites"], ["new-fav", "both", "old-fav"]);
  assert.deepEqual(result["archive-recent"], ["new-recent", "both", "old-recent"]);
  assert.equal(result["archive-recent-at"].both, 300);
  assert.equal(result["archive-progress"].both.time, 12);
  assert.equal(dst.getItem("archive-comments"), JSON.stringify({ private: "keep" }));
  const repeat = prepareImport(dst, code);
  assert.deepEqual(repeat.changes, []);
});
test("recent limit does not remove destination records", () => {
  const current = Array.from({length:50}, (_, index) => "new-" + index);
  const dst = storage({ "archive-recent": current });
  const plan = prepareImport(dst, exportTransfer(source()));
  assert.deepEqual(plan.merged["archive-recent"], current);
  assert.equal(plan.skippedRecent, 2);
});
test("malformed, unapproved or stale data never writes", () => {
  const dst = storage();
  const code = exportTransfer(source());
  for (const invalid of ["bad", '{"format":"wrong","data":{}}', code.replace('"old-fav"', 'null'), code.replace('"old-fav"', '"__proto__"'), "x".repeat(1000001)]) {
    assert.throws(() => prepareImport(dst, invalid));
  }
  const plan = prepareImport(dst, code);
  dst.setItem("archive-favorites", '["new"]');
  assert.throws(() => applyImport(dst, code, plan));
  assert.deepEqual([...dst.entries], [["archive-favorites", '["new"]']]);
  dst.setItem("archive-favorites", "malformed");
  assert.throws(() => prepareImport(dst, code));
  assert.equal(dst.getItem("archive-favorites"), "malformed");
});
test("partial storage failure restores previous records without clearing other keys", () => {
  const dst = storage({ "archive-favorites": ["new"], secret: "keep" });
  const original = [...dst.entries];
  const code = exportTransfer(source());
  const plan = prepareImport(dst, code);
  const set = dst.setItem;
  dst.setItem = (key, value) => {
    if (key === "archive-watch-later") throw new Error("quota");
    set(key, value);
  };
  assert.throws(() => applyImport(dst, code, plan), /되돌렸습니다/);
  assert.deepEqual([...dst.entries], original);
});

import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hook = registerHooks({
  resolve(s, c, n) {
    if (s.startsWith("./") && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { loadCatalog } = await import("../app/catalog.ts");
hook.deregister();

const catalog = new Map(loadCatalog().map((row) => [row.id, row]));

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

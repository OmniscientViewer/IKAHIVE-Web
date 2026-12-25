// Run against a built local review export only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";

const directory = process.argv[2];
if (!directory || process.argv.length !== 3) throw Error("Usage: node scripts/smoke-code-review.mjs <built export folder>");
const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(resolve(directory, "EXPORT-MANIFEST.json"), "utf8"));
assert.equal(manifest.purpose, "local-source-review-only");
assert.equal(manifest.publishApproved, false);
const address = "http://127.0.0.1:39147";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "39147"], {
  cwd: directory, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "inherit",
});
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error("Review server exited before startup");
    try {
      const response = await fetch(address + "/api/pulse", { signal: AbortSignal.timeout(1500) });
      if (response.ok) { await response.json(); ready = true; break; }
    } catch { /* wait for startup */ }
    await delay(250);
  }
  assert.equal(ready, true, "local review server failed to start");
  for (const tab of ["contents", "shorts", "youtube", "berriz", "music", "awards"]) {
    const response = await fetch(address + "/?tab=" + tab, { signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, tab);
    const html = await response.text();
    assert.match(html, /IKAHIVE/);
    assert.doesNotMatch(html, /data-next-error-message|PRODUCTION_DATA_OR_SECRET_SENTINEL/);
    console.log("HTTP 200:", tab);
  }
  const fixtures = {
    "/api/pulse": {series:[], version:"source-review"},
    "/api/caption-tracks?v=demo0000000": {tracks:[]},
    "/api/mobile-aspect?v=demo0000000": {width:null, height:null},
    "/api/shorts-aspect?v=demo0000000": {width:null, height:null, landscape:false},
  };
  for (const [route, expected] of Object.entries(fixtures)) {
    const response = await fetch(address + route, { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200, route);
    assert.deepEqual(await response.json(), expected);
    console.log("Local fixture API:", route);
  }
  const logo = await fetch(address + "/logo.png", { signal: AbortSignal.timeout(5000) });
  assert.equal(logo.status, 200);
  assert.match(logo.headers.get("content-type"), /image\/png/);
  console.log("Review export smoke passed.");
} finally {
  server.kill("SIGTERM");
}

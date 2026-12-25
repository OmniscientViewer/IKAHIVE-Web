import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { UA } from "../tests/chrome-cdp.mjs";

const root = path.resolve(import.meta.dirname, "..");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
assert.ok(existsSync(path.join(root, ".next", "BUILD_ID")), "Run npm run build first.");

async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

const port = await freePort();
const base = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: root, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", chunk => { serverLog = (serverLog + chunk).slice(-16000); });
}
let spawnError;
child.on("error", error => { spawnError = error; });
const closed = once(child, "close").catch(() => []);

async function request(route, userAgent, timeoutMs = 45000) {
  return fetch(base + route, {
    headers: userAgent ? { "User-Agent": userAgent } : {},
    redirect: "error", signal: AbortSignal.timeout(timeoutMs),
  });
}

try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null || child.signalCode !== null) throw new Error("Production server exited before startup.");
    try {
      const response = await request("/manifest.webmanifest", undefined, 1000);
      if (response.ok) {
        const manifest = await response.json();
        assert.match(String(manifest.name), /IKAHIVE/i);
        ready = true;
        break;
      }
    } catch {
      // Next may still be starting. Retry within a bounded interval.
    }
    await delay(250);
  }
  assert.ok(ready, "Production server did not become ready.");
  const manifest = await (await request("/manifest.webmanifest")).json();
  assert.deepEqual(manifest.icons.map(i=>i.sizes), ["192x192","512x512"]);
  for (const size of [64,180,192,512]) {
    const res = await request("/brand-icon?size=" + size + "&v=2");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /image\/png/);
    const png = Buffer.from(await res.arrayBuffer());
    assert.equal(png.subarray(0,8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
  const results = [];
  for (const [profile, userAgent] of Object.entries({ pc: UA.pc, mobile: UA.mobile, androidUA: UA.androidApp })) {
    const response = await request("/", userAgent);
    assert.equal(response.status, 200, profile + ": invalid HTTP response");
    assert.match(response.headers.get("content-type") ?? "", /text\/html/i);
    assert.match(response.headers.get("content-security-policy") ?? "", /object-src 'none'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    const body = await response.text();
    assert.match(body, /IKAHIVE/i);
    assert.match(body, /brand-icon\?size=64/);
    assert.equal(body.includes("data-mobile-app-guide"), profile === "mobile", profile + ": app guide visibility");
    if (profile === "mobile") {
      const archive = await request("/?view=archive", userAgent);
      assert.equal(archive.status, 200);
      assert.equal((await archive.text()).includes("data-mobile-app-guide"), false);
    }
    results.push({ profile, status: response.status, htmlBytes: Buffer.byteLength(body) });
  }
  // The owner reached this route on the live domain and got a 404, so the route
  // is checked on every profile: 200, real markup, and never a QA or LAB file.
  const download = [];
  for (const profile of ["pc", "mobile", "androidUA"]) {
    const response = await request("/download", UA[profile]);
    assert.equal(response.status, 200, "download (" + profile + "): invalid HTTP response");
    assert.match(response.headers.get("content-type") ?? "", /text\/html/i);
    const body = await response.text();
    assert.match(body, /IKAHIVE 앱 다운로드/);
    assert.match(body, /운영 앱/);
    assert.doesNotMatch(body, /-qa\.apk|\.lab\.apk|versionCode/i, "download (" + profile + "): a QA or LAB build leaked onto the public page");
    download.push({ profile, status: response.status, state: /준비 중/.test(body) ? "pending" : "approved" });
  }
  const shortsBrowser = process.env.IKAHIVE_SHORTS_BROWSER_CHECK === "1"
    ? await (await import("../tests/shorts-controls-browser.mjs")).verifyShortsControls(base)
    : null;
  console.log(JSON.stringify({ ok: true, manifest: "verified", profiles: results, download, browserRendering: shortsBrowser ? "Shorts controls verified" : "not tested", shortsBrowser }, null, 2));
} catch (error) {
  console.error("Web HTTP smoke failed:", error.message, "\n", serverLog);
  process.exitCode = 1;
} finally {
  if (child.exitCode === null && child.signalCode === null) child.kill();
  const stop = delay(5000, null, { ref: false }).then(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  });
  await Promise.race([closed, stop]);
}

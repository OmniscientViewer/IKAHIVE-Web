import assert from "node:assert/strict";

const BASE = process.env.IKAHIVE_BASE_URL || "http://localhost:12000";
const checks = [];

async function fetchOk(path) {
  const response = await fetch(new URL(path, BASE));
  return { status: response.status, text: await response.text(), response };
}

function pass(name, detail) {
  checks.push(name);
  console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
}

const home = await fetchOk("/moments");
assert.equal(home.status, 200);
assert.match(home.text, /IKAHIVE <span>MOMENTS/);
assert.match(home.text, /moments-hero/);
assert.match(home.text, /0\.1\.2 Preview/);
assert.match(home.text, /Preview — 실제 사진이 아닌 샘플 스틸/);
assert.ok(home.text.includes("/moments-media/"), "server HTML must reference local originals");
pass("GET /moments serves the split hero and preview strip", `${home.text.length} bytes`);

for (const [path, group] of [["/moments/IVE", "IVE"], ["/moments/KiiiKiii", "KiiiKiii"]]) {
  const page = await fetchOk(path);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes(`data-active-group="${group}"`), path);
  pass(`GET ${path} opens the ${group} archive`);
}

const missing = await fetch(new URL("/moments/UNKNOWN", BASE));
assert.equal(missing.status, 404);
pass("unknown group returns 404");

const version = JSON.parse((await fetchOk("/moments-version.json")).text);
const snapshotResponse = await fetchOk("/moments-snapshot.json");
const snapshot = JSON.parse(snapshotResponse.text);
assert.match(version.version, /^[0-9a-f]{40}$/);
assert.equal(snapshot.version, version.version);
assert.equal(version.posts, 27);
assert.equal(version.photos, 79);
assert.equal(version.data_mode, "preview");
assert.equal(snapshot.files.photos.posts.length, 27);
const ids = new Set(snapshot.files.photos.posts.map((post) => post.id));
assert.equal(ids.size, 27);
for (const post of snapshot.files.photos.posts) {
  assert.ok(post.media.length > 0);
  assert.equal(post.preview, true);
  assert.equal(post.post_url, null);
}
pass("snapshot and version agree", `${version.version} · ${version.posts} posts / ${version.photos} photos`);

const firstOriginal = snapshot.files.photos.posts[0].media[0].original;
const asset = await fetch(new URL(firstOriginal.path, BASE));
assert.equal(asset.status, 200);
const bytes = Buffer.from(await asset.arrayBuffer());
assert.equal(bytes.length, firstOriginal.bytes);
pass("original bytes are served without rewrite", `${firstOriginal.path} ${bytes.length} bytes`);

const head = await fetch(new URL("/moments", BASE), { method: "HEAD" });
assert.equal(head.status, 200);
pass("HEAD /moments is stable");

console.log(`\n${checks.length} HTTP checks passed against ${BASE}`);

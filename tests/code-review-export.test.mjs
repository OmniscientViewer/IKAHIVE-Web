import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { exportCodeReview, SOURCE_FILES, FIXTURES } from "../scripts/export-code-review.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = data => createHash("sha256").update(data).digest("hex");
const sentinel = "PRODUCTION_DATA_OR_SECRET_SENTINEL";
async function listFiles(dir, prefix = "") {
  const paths = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const relative = prefix + item.name;
    assert.equal(item.isSymbolicLink(), false, relative);
    if (item.isDirectory()) paths.push(...await listFiles(path.join(dir, item.name), relative + "/"));
    else paths.push(relative);
  }
  return paths.sort();
}
async function setup(t) {
  const parent = await mkdtemp(path.join(tmpdir(), "ikahive-export-test-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const source = path.join(parent, "source");
  await mkdir(source);
  for (const file of [...SOURCE_FILES, "package.json"]) {
    await mkdir(path.dirname(path.join(source, file)), { recursive: true });
    await cp(path.join(root, file), path.join(source, file));
  }
  return { source, output: path.join(parent, "output"), parent };
}

test("separate snapshot contains generated fixtures, not production files or history", async t => {
  const { source, output, parent } = await setup(t);
  for (const file of [
    ...Object.keys(FIXTURES), "public/logo.png", "public/avatars/member.webp",
    "public/covers/album.jpg", "ikahive-logo.png", ".description_cache.json",
    "shorts_ids.json", "audit_report.json", "token.txt", ".git/config",
    ".env.local", ".github/workflows/auto-sync.yml", "collect_external.py",
    "node_modules/example/index.js", "tsconfig.tsbuildinfo", "app/new-data.json",
    "app/new-unreviewed.ts", "src/new-unreviewed.ts",
  ]) {
    const dest = path.join(source, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, sentinel);
  }
  const before = await Promise.all(SOURCE_FILES.map(async p => digest(await readFile(path.join(source, p)))));
  const result = await exportCodeReview({ sourceRoot: source, outputDir: output });
  const manifest = JSON.parse(await readFile(path.join(output, "EXPORT-MANIFEST.json"), "utf8"));
  const expected = [...SOURCE_FILES, ...Object.keys(FIXTURES), "package.json", "README.md", ".gitignore",
    "public/logo.png", "app/youtube-sync.ts", "app/api/pulse/route.ts",
    "app/api/caption-tracks/route.ts", "app/api/mobile-aspect/route.ts",
    "app/api/shorts-aspect/route.ts", "app/sync-refresh.tsx", "EXPORT-MANIFEST.json"].sort();
  assert.deepEqual(await listFiles(output), expected);
  assert.equal(result.files.length, expected.length - 1);
  assert.equal(manifest.publishApproved, false);
  assert.equal(manifest.productionData, false);
  for (const entry of manifest.files) {
    const bytes = await readFile(path.join(output, entry.path));
    assert.equal(entry.sha256, digest(bytes), entry.path);
    assert.equal(entry.bytes, bytes.length);
    assert.equal(bytes.includes(Buffer.from(sentinel)), false, entry.path);
  }
  for (const [p, fixture] of Object.entries(FIXTURES)) {
    assert.deepEqual(JSON.parse(await readFile(path.join(output, p), "utf8")), fixture);
    assert.equal(await readFile(path.join(source, p), "utf8"), sentinel);
  }
  assert.deepEqual(await Promise.all(SOURCE_FILES.map(async p => digest(await readFile(path.join(source, p))))), before);
  for (const file of ["app/youtube-sync.ts", "app/sync-refresh.tsx", "app/api/pulse/route.ts",
    "app/api/caption-tracks/route.ts", "app/api/shorts-aspect/route.ts", "app/api/mobile-aspect/route.ts"]) {
    assert.doesNotMatch(await readFile(path.join(output, file), "utf8"), /fetch\s*\(|https?:\/\//);
  }
  assert.doesNotMatch(await readFile(path.join(output, "app/layout.tsx"), "utf8"), /<link\b|https?:\/\//);
  const packageJson = JSON.parse(await readFile(path.join(output, "package.json"), "utf8"));
  assert.equal(packageJson.private, true);
  assert.deepEqual(Object.keys(packageJson.scripts).sort(), ["build", "dev", "start", "typecheck"]);
  const png = await readFile(path.join(output, "public/logo.png"));
  assert.deepEqual([...png.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
  assert.equal(png.readUInt32BE(16), 128);
  assert.equal(png.readUInt32BE(20), 128);
  const other = path.join(parent, "another");
  await exportCodeReview({ sourceRoot: source, outputDir: other });
  assert.equal(await readFile(path.join(output, "EXPORT-MANIFEST.json"), "utf8"), await readFile(path.join(other, "EXPORT-MANIFEST.json"), "utf8"));
});

test("refuses existing and in-checkout destination without overwriting", async t => {
  const { source, output, parent } = await setup(t);
  await mkdir(output);
  await writeFile(path.join(output, "keep"), "untouched");
  await assert.rejects(exportCodeReview({ sourceRoot: source, outputDir: output }), { code: "EEXIST" });
  assert.equal(await readFile(path.join(output, "keep"), "utf8"), "untouched");
  await assert.rejects(exportCodeReview({ sourceRoot: source, outputDir: path.join(source, "export") }), /outside/);
  const alias = path.join(parent, "alias");
  await symlink(source, alias, "dir");
  await assert.rejects(exportCodeReview({ sourceRoot: source, outputDir: path.join(alias, "export") }), /outside/);
});

test("fails closed on symlink or missing allowlisted source; cleans attempted output", async t => {
  const { source, output, parent } = await setup(t);
  const selected = path.join(source, "app", "page.tsx");
  const external = path.join(parent, "outside.txt");
  await writeFile(external, sentinel);
  await rm(selected);
  await symlink(external, selected);
  await assert.rejects(exportCodeReview({ sourceRoot: source, outputDir: output }), /ordinary source file/);
  await assert.rejects(readdir(output), { code: "ENOENT" });
  await rm(selected);
  await assert.rejects(exportCodeReview({ sourceRoot: source, outputDir: output }), { code: "ENOENT" });
  await assert.rejects(readdir(output), { code: "ENOENT" });
  assert.equal(await readFile(external, "utf8"), sentinel);
});

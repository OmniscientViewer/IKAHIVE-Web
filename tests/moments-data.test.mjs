import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/app/")) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { buildCatalog, dedupePosts, imageDuplicateReport, catalogStats, filterPosts, DEFAULT_FILTERS } = await import("../app/moments/moments-catalog.ts");
const { buildSnapshot, computeVersion, policyRows } = await import("../app/moments/moments-snapshot.ts");
const { admitPost } = await import("../app/moments/moments-contract.ts");
hook.deregister();

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const dataset = read("data/moments/photos.json");
const registry = read("data/moments/permission-registry.json");
const sources = read("data/moments/sources.json");
const versionFile = read("public/moments-version.json");
const snapshotFile = read("public/moments-snapshot.json");
const cases = read("scripts/moments/fixtures/contract-cases.json");
const now = new Date("2026-12-27T03:00:00Z");

const catalog = buildCatalog(dataset, registry, now);

test("the preview archive publishes 27 posts across both groups and three sources", () => {
  assert.equal(catalog.posts.length, 27);
  assert.equal(catalog.rejected.length, 0);
  assert.equal(catalog.stats.photos, 79);
  assert.deepEqual(catalog.stats.groups, { IVE: 13, KiiiKiii: 14 });
  assert.deepEqual(catalog.stats.sources, { instagram: 13, x: 8, berriz: 6 });
  assert.equal(catalog.stats.members.filter((member) => member.posts > 0).length, 11);
  assert.equal(catalog.dataMode, "preview");
});

test("every row carries both group and member counts that add up", () => {
  const perMember = catalog.stats.members.reduce((total, member) => total + member.posts, 0);
  assert.ok(perMember >= catalog.posts.length);
  for (const member of catalog.stats.members) {
    const rows = catalog.posts.filter((post) => post.members.includes(member.name));
    assert.equal(member.posts, rows.length, member.name);
    assert.equal(member.photos, rows.reduce((total, post) => total + post.media.length, 0));
  }
});

test("originals keep their recorded bytes and are never the thumbnail file", () => {
  for (const post of catalog.posts) {
    assert.ok(post.media.length > 0);
    for (const image of post.media) {
      for (const kind of ["original", "thumb"]) {
        const asset = image[kind];
        const file = new URL(`../public${asset.path}`, import.meta.url);
        assert.ok(existsSync(file), `${asset.path} must exist`);
        assert.equal(statSync(file).size, asset.bytes, `${asset.path} bytes`);
        assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), asset.sha256, `${asset.path} sha`);
        assert.match(asset.sha256, /^[0-9a-f]{64}$/);
        assert.ok(asset.width > 0 && asset.height > 0);
      }
      assert.notEqual(image.original.path, image.thumb.path);
      assert.notEqual(image.original.sha256, image.thumb.sha256);
      assert.equal(image.original.transcoded, false);
      assert.ok(image.thumb.width * image.thumb.height < image.original.width * image.original.height);
    }
  }
});

test("thumbnails and originals are unique across the archive", () => {
  assert.deepEqual(imageDuplicateReport(catalog.posts), []);
  const hashes = catalog.posts.flatMap((post) => post.media.flatMap((image) => [image.original.sha256, image.thumb.sha256]));
  assert.equal(new Set(hashes).size, hashes.length);
});

test("post identity merges carousels seen twice and reports real conflicts", () => {
  const base = catalog.posts[0];
  const clone = JSON.parse(JSON.stringify(base));
  clone.id = "mom-ive-ig-999";
  const merged = dedupePosts([base, clone]);
  assert.equal(merged.posts.length, 1);
  assert.equal(merged.posts[0].id, base.id);
  assert.ok(merged.merged[0].merged.includes("mom-ive-ig-999"));
  assert.equal(merged.posts[0].media.length, base.media.length);
  assert.equal(merged.conflicts.length, 0);

  const conflicting = JSON.parse(JSON.stringify(base));
  conflicting.id = "mom-ive-ig-998";
  conflicting.caption = "완전히 다른 설명";
  conflicting.media = [{ ...JSON.parse(JSON.stringify(base.media[0])), id: "img-other", original: { ...JSON.parse(JSON.stringify(base.media[0].original)), sha256: "c".repeat(64) } }];
  const report = dedupePosts([base, conflicting]);
  assert.equal(report.posts.length, 1);
  assert.equal(report.conflicts.length, 1);
  assert.equal(report.posts[0].media.length, base.media.length + 1);
});

test("filters respect group, member, source and sort order", () => {
  const kiii = filterPosts(catalog.posts, { ...DEFAULT_FILTERS, group: "KiiiKiii" });
  assert.equal(kiii.length, 14);
  assert.ok(kiii.every((post) => post.group === "KiiiKiii"));
  const wonyoung = filterPosts(catalog.posts, { ...DEFAULT_FILTERS, member: "장원영" });
  assert.ok(wonyoung.length > 0 && wonyoung.every((post) => post.members.includes("장원영")));
  const berriz = filterPosts(catalog.posts, { ...DEFAULT_FILTERS, source: "berriz" });
  assert.equal(berriz.length, 6);
  const oldest = filterPosts(catalog.posts, { ...DEFAULT_FILTERS, sort: "oldest" });
  assert.ok(oldest[0].posted_at <= oldest.at(-1).posted_at);
});

test("the snapshot is deterministic and the published version matches it", () => {
  const first = buildSnapshot(dataset, registry, sources, now);
  const second = buildSnapshot(dataset, registry, sources, new Date("2027-01-01T00:00:00Z"));
  assert.equal(first.snapshot.version, second.snapshot.version);
  assert.match(first.snapshot.version, /^[0-9a-f]{40}$/);
  assert.equal(computeVersion({ a: 1, b: [2] }), computeVersion({ b: [2], a: 1 }));
  assert.equal(versionFile.version, first.snapshot.version);
  assert.equal(versionFile.posts, 27);
  assert.equal(versionFile.photos, 79);
  assert.equal(snapshotFile.version, first.snapshot.version);
  assert.equal(snapshotFile.files.photos.posts.length, 27);
  assert.deepEqual(snapshotFile.files.photos.posts, first.snapshot.files.photos.posts);
});

test("the snapshot refuses refused rows and empty archives", () => {
  const broken = JSON.parse(JSON.stringify(dataset));
  broken.posts[0].caption = "";
  assert.throws(() => buildSnapshot(broken, registry, sources, now), /refused 1 row/);
  const empty = JSON.parse(JSON.stringify(dataset));
  empty.posts = [];
  assert.throws(() => buildSnapshot(empty, registry, sources, now), /no publishable posts/);
});

test("live mode cannot publish preview placeholders", () => {
  const live = JSON.parse(JSON.stringify(dataset));
  live.data_mode = "live";
  const result = buildCatalog(live, registry, now);
  assert.equal(result.posts.length, 0);
  assert.equal(result.rejected.length, 27);
  assert.ok(result.rejected.every((row) => row.reasons.length > 0));
});

test("the contract fixture reaches the same verdict in TypeScript", () => {
  for (const entry of cases.cases) {
    const result = admitPost(entry.post, { schema: 1, grants: entry.grants }, entry.mode, now);
    assert.equal(result.permission.status, entry.expected.permission, entry.name);
    assert.equal(result.admitted, entry.expected.admitted, entry.name);
  }
});

test("policy rows expose the six pending official accounts", () => {
  const rows = policyRows(registry);
  assert.equal(rows.length, 12);
  assert.equal(rows.filter((row) => row.status === "pending-review").length, 6);
  assert.equal(rows.filter((row) => row.basis === "preview-placeholder").length, 6);
  assert.ok(rows.filter((row) => row.basis === "official-account").every((row) => row.account_verified === false));
  assert.equal(sources.sources.length, 3);
  assert.ok(sources.sources.every((source) => source.official_accounts.length === 2));
});

test("catalog stats count only admitted posts", () => {
  const stats = catalogStats(catalog.posts.slice(0, 3));
  assert.equal(stats.posts, 3);
  assert.equal(stats.photos, catalog.posts.slice(0, 3).reduce((total, post) => total + post.media.length, 0));
});

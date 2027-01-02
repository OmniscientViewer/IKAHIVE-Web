import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";

const hook = registerHooks({
  resolve(s, c, n) {
    if (/^\.\.?\//.test(s) && !/\.[a-z]+$/i.test(s) && c.parentURL?.includes("/app/")) return n(s + ".ts", c);
    return n(s, c);
  },
});
const { GET } = await import("../app/api/archive/contents/route.ts");
const { unpackArchiveContents } = await import("../app/archive-transport.ts");
const { catalogContents, loadCatalog } = await import("../app/catalog.ts");
hook.deregister();

const root = path.resolve(import.meta.dirname, "..");
const call = (query = "") => GET(new Request(`http://localhost/api/archive/contents${query}`));

test("the shelf feed carries every contents row the page used to inline", async () => {
  const expected = catalogContents(loadCatalog());
  const response = await call();
  assert.equal(response.status, 200);
  const rows = unpackArchiveContents(await response.json());
  assert.equal(rows.length, expected.length);
  assert.equal(rows[0].video_id, expected[0].video_id);
  assert.equal(rows.at(-1).video_id, expected.at(-1).video_id);
  assert.ok(rows.length > 19000, `shelf shrank unexpectedly: ${rows.length}`);
});

test("a versioned request is cacheable forever and revalidates cheaply", async () => {
  const first = await call("?v=abc123");
  assert.equal(first.headers.get("cache-control"), "public, max-age=31536000, immutable");
  const etag = first.headers.get("etag");
  const second = await GET(
    new Request("http://localhost/api/archive/contents?v=abc123", { headers: { "if-none-match": etag } }),
  );
  assert.equal(second.status, 304);
  const unversioned = await call();
  assert.equal(unversioned.headers.get("cache-control"), "no-store");
});

test("the document ships only the newest rows, not the whole shelf", () => {
  const page = readFileSync(path.join(root, "app/page.tsx"), "utf8");
  assert.ok(!/contentsTransport/.test(page), "the page must not inline the packed shelf");
  assert.match(page, /contentsSeed=\{seedContents\(contents\)\}/);
  assert.match(page, /`\/archive-contents\.\$\{bundledVersion\.version\}\.json`/, "the shelf is a versioned static file");
  const seed = Number(page.match(/const SEED_ROWS = (\d+);/)?.[1]);
  assert.ok(seed > 0 && seed <= 100, `seed rows must stay small: ${seed}`);
});

test("the loader merges the shelf into the live feed instead of replacing it", () => {
  const loader = readFileSync(path.join(root, "app/gallery-loader.tsx"), "utf8");
  assert.match(loader, /replaceContents\(rows\)/);
  const hook = readFileSync(path.join(root, "app/use-live-content.ts"), "utf8");
  assert.match(hook, /current\.current = \{ \.\.\.current\.current, contents \}/, "a feed update must survive the shelf load");
});

test("the shelf is published as a versioned static file, not a function response", async () => {
  // A platform function response cannot carry 8 MB, so the payload ships as a
  // file whose name changes with the archive version and never goes stale.
  const { contentsPayloadName } = await import("../scripts/build_app_snapshot.mjs");
  assert.equal(contentsPayloadName("abc123"), "archive-contents.abc123.json");
  const config = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
  const rule = config.headers.find((entry) => entry.source.includes("archive-contents"));
  assert.ok(rule, "the shelf file needs a cache rule");
  assert.equal(rule.headers[0].value, "public, max-age=31536000, immutable");
  assert.ok(!/archive-contents/.test(config.ignoreCommand ?? ""), "the shelf file is content, not a build input");
});

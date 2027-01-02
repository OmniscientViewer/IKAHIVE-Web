import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
const hook = path.join(root, "scripts/vercel-ignore-build.sh");

/** The ignored-build hook decides with its exit code: 0 skips, 1 builds. */
function decides(branch) {
  try {
    execFileSync("bash", [hook], { env: { ...process.env, VERCEL_GIT_COMMIT_REF: branch }, encoding: "utf8" });
    return "skip";
  } catch (error) {
    if (error.status === 1) return "build";
    throw error;
  }
}

test("data-only branches never start a website preview build", () => {
  assert.equal(decides("beta-data"), "skip");
  assert.equal(decides("live-metrics"), "skip");
});

test("production and code branches still build", () => {
  assert.equal(decides("main"), "build");
  assert.equal(decides("fix/some-feature"), "build");
  assert.equal(decides(""), "build", "an unknown ref must not silence production");
});

test("the ignored-build hook is wired into the project config", () => {
  assert.equal(config.ignoreCommand, "bash scripts/vercel-ignore-build.sh");
  assert.equal(config.git.deploymentEnabled["beta-data"], false);
  assert.equal(config.git.deploymentEnabled["live-metrics"], false);
  assert.equal(config.buildCommand, "npm run build");
  assert.notEqual(config.git.deploymentEnabled["main"], false, "main must keep deploying");
});

test("the feed and metrics branches stay publishable outside Vercel", () => {
  // Both branches are read from GitHub, so skipping the website build changes
  // nothing for the publisher or the client feed.
  const feed = readFileSync(path.join(root, "scripts/publish_content_feed.sh"), "utf8");
  assert.match(feed, /^branch=beta-data$/m, "beta-data stays the publication surface");
  const publish = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts.build;
  assert.match(publish, /snapshot:app/, "the app snapshot still ships with every real build");
});

test("the data branches ship the filter in their own trees", () => {
  const feed = readFileSync(path.join(root, "scripts/publish_content_feed.sh"), "utf8");
  const pulse = readFileSync(path.join(root, "minute-sync.sh"), "utf8");
  assert.match(feed, /vercel\.json scripts\/vercel-ignore-build\.sh/, "the feed commit must carry vercel.json and its hook");
  assert.match(feed, /"\$archive:\$path"/, "both files come from the source main commit");
  assert.match(pulse, /100644 blob %s\\tvercel\.json/, "the metrics commit must carry its own vercel.json");
  assert.match(pulse, /ignoreCommand/, "that config skips the build for a log-only branch");
});

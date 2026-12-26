import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const workflow = readFileSync(path.join(root, ".github/workflows/beta-feed.yml"), "utf8");

// The beta feed is what a test device reads, so a feed that only rebuilds when a
// person pushes the branch is how the newest upload goes missing on that device
// while the archive already has it. The schedule is the fix; these pin it.
test("the beta feed refreshes itself instead of waiting for a push", () => {
  assert.match(workflow, /^\s{2}schedule:/m, "no schedule: the feed would freeze on the last manual publish");
  assert.match(workflow, /cron:\s*"\*\/\d+ \* \* \* \*"/, "the schedule has to repeat within the hour");
});

test("the feed is rebuilt from the archive on main", () => {
  const fetchMain = workflow.indexOf("git fetch --depth=1 origin main");
  const takeArchive = workflow.indexOf("git checkout \"$archive\"");
  const build = workflow.indexOf("build_app_snapshot.mjs");
  assert.ok(fetchMain > -1, "the job never reads main");
  assert.ok(takeArchive > -1, "the job never takes main's archive files");
  assert.ok(build > takeArchive, "the snapshot must be built after the archive is taken");
  assert.match(workflow, /for path in contents\.json videos\.json youtube_lives\.json/, "every archive file the snapshot reads has to come from main");
  assert.match(workflow, /shorts_ids\.json/, "the shorts list moves with the archive");
});

test("the snapshot keeps the beta stamp and the archive's provenance", () => {
  assert.match(workflow, /IKAHIVE_CHANNEL:\s*beta/, "the feed has to be stamped beta or the beta app refuses it");
  assert.match(workflow, /IKAHIVE_SOURCE_COMMIT:\s*\$\{\{\s*env\.ARCHIVE_COMMIT\s*\}\}/, "the snapshot records the archive commit it was built from");
});

test("an unchanged archive is not republished every half hour", () => {
  assert.match(workflow, /if \[ "\$next" = "\$PREVIOUS" \]/, "repeated runs would write a fresh seven megabyte commit each time");
  const guard = workflow.indexOf('if [ "$next" = "$PREVIOUS" ]');
  const push = workflow.indexOf("git push");
  assert.ok(guard > -1 && push > guard, "the version check has to run before the push");
});

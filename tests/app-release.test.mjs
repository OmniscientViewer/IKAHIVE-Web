import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const release = JSON.parse(readFileSync(path.join(root, "data", "app-release.json"), "utf8"));

// The download page prints whatever this file says, so an approved entry that
// disagrees with the shipped binary would advertise a hash nobody can match.
test("an approved release describes the APK this repository serves", () => {
  if (release.status !== "approved") return;
  const file = path.join(root, "public", "downloads", path.basename(new URL(release.url).pathname));
  assert.ok(existsSync(file), `missing published binary: ${file}`);
  const bytes = readFileSync(file);
  assert.equal(statSync(file).size, release.size_bytes, "published size matches the file");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), release.sha256, "published hash matches the file");
  assert.match(release.url, /^https:\/\/ikahive\.kr\/downloads\//, "the public page links the served copy");
});

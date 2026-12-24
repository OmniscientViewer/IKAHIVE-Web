import test from "node:test";
import assert from "node:assert/strict";
import { formatDuration } from "../app/archive-format.ts";

test("verified durations render in the YouTube style used by every thumbnail badge", () => {
  assert.equal(formatDuration(1), "0:01");
  assert.equal(formatDuration(2), "0:02");
  assert.equal(formatDuration(59), "0:59");
  assert.equal(formatDuration(60), "1:00");
  assert.equal(formatDuration(127), "2:07");
  assert.equal(formatDuration(3140), "52:20");
  assert.equal(formatDuration(3599), "59:59");
  assert.equal(formatDuration(3600), "1:00:00");
  assert.equal(formatDuration(3930), "1:05:30");
});

test("an unknown duration hides the badge instead of inventing a value", () => {
  assert.equal(formatDuration(null), null);
  assert.equal(formatDuration(Number.NaN), null);
});

test("a zero or negative duration is unknown, never a 0:00 badge", () => {
  assert.equal(formatDuration(0), null);
  assert.equal(formatDuration(-1), null);
  assert.equal(formatDuration(0.4), null);
});

test("the shared duration contract matches the python pipeline", () => {
  // same expectations as test_youtube_duration.py so web and collectors cannot drift
  const cases = { 2: "0:02", 127: "2:07", 3140: "52:20", 3930: "1:05:30", 1070: "17:50", 3288: "54:48" };
  for (const [seconds, expected] of Object.entries(cases)) {
    assert.equal(formatDuration(Number(seconds)), expected, seconds);
  }
});

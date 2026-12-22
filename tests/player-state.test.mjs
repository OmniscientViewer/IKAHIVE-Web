import test from "node:test";
import assert from "node:assert/strict";
import { adjacentVideo, playbackNeighbors } from "../app/player-state.ts";

const list = [{ video_id: "a" }, { video_id: "b" }, { video_id: "c" }];

test("manual adjacent navigation stays inside the filtered list", () => {
  assert.equal(adjacentVideo(list, "a", 1)?.video_id, "b");
  assert.equal(adjacentVideo(list, "b", -1)?.video_id, "a");
  assert.equal(adjacentVideo(list, "c", 1), null);
  assert.equal(adjacentVideo(list, "a", -1), null);
});

test("ended playback does not invent a next item", () => {
  const neighbors = playbackNeighbors(list, "c");
  assert.equal(neighbors.canPlayNext, false);
  assert.equal(neighbors.canPlayPrev, true);
});

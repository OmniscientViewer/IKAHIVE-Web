import test from "node:test";
import assert from "node:assert/strict";
import { miniCorner, clampMiniDrag } from "../app/mobile-pip-layout.ts";

test("mini player snaps to four corners in the UI order", () => {
  assert.equal(miniCorner(350, 650, 390, 800), 0);
  assert.equal(miniCorner(350, 100, 390, 800), 1);
  assert.equal(miniCorner(40, 100, 390, 800), 2);
  assert.equal(miniCorner(40, 650, 390, 800), 3);
});

test("dragging keeps the entire mini window on the screen", () => {
  const rect = { left: 122, top: 530, right: 382, bottom: 782 };
  assert.deepEqual(clampMiniDrag(rect, 500, 500, 390, 800), { x: 8, y: 18 });
  assert.deepEqual(clampMiniDrag(rect, -500, -900, 390, 800), { x: -122, y: -530 });
  assert.deepEqual(clampMiniDrag(rect, -50, -50, 390, 800), { x: -50, y: -50 });
});

test("small viewports cannot produce an inverted drag range", () => {
  assert.deepEqual(clampMiniDrag({ left: 0, top: 0, right: 250, bottom: 250 }, 20, 50, 200, 200), { x: 0, y: 0 });
});

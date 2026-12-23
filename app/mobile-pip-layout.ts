// Height/width, not width/height. Preserve YouTube's 200px minimum viewport
// while making a larger mini window increase the actual video canvas.
export const PIP_CHROME = 48;
export const PIP_EDGE = 0;
export const PIP_MARGIN = 8;
export const PIP_DOCK = 72;
export const PIP_WIDE = 9 / 16;
export const PIP_TALL = 16 / 9;
export const PIP_SQUARE = 1;
export const PIP_MIN_VIEWPORT = 200;
export type PipRect = { x: number; y: number; width: number };
export type PipBounds = { left: number; top: number; right: number; bottom: number };
export type PipSizeKey = "wide" | "tall";

export function pipSizeKey(ratio: number): PipSizeKey {
  return ratio > 1 ? "tall" : "wide";
}

export function validAspect(width: unknown, height: unknown): number | null {
  if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const ratio = height / width;
  // Common formats through ultrawide and narrow phone recordings.
  return ratio >= 0.35 && ratio <= 2.5 ? ratio : null;
}

export function pipVideoHeight(width: number, ratio: number) {
  return Math.max(PIP_MIN_VIEWPORT, (width - PIP_EDGE * 2) * ratio);
}
export function pipHeight(width: number, ratio: number) {
  return pipVideoHeight(width, ratio) + PIP_CHROME + PIP_EDGE;
}
export function maxPipWidth(bounds: PipBounds, ratio: number) {
  const availableHeight = bounds.bottom - bounds.top - PIP_CHROME - PIP_EDGE;
  if (availableHeight < PIP_MIN_VIEWPORT) return 0;
  return Math.max(0, Math.min(bounds.right - bounds.left, availableHeight / ratio + PIP_EDGE * 2));
}
export function clampPipRect(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const maxWidth = maxPipWidth(bounds, ratio);
  const minWidth = Math.min(PIP_MIN_VIEWPORT + PIP_EDGE * 2, maxWidth);
  const width = Math.min(maxWidth, Math.max(minWidth, rect.width));
  return {
    x: Math.min(Math.max(bounds.left, rect.x), Math.max(bounds.left, bounds.right - width)),
    y: Math.min(Math.max(bounds.top, rect.y), Math.max(bounds.top, bounds.bottom - pipHeight(width, ratio))),
    width,
  };
}
export function resizePip(rect: PipRect, width: number, bounds: PipBounds, ratio: number): PipRect {
  const fitted = clampPipRect({ ...rect, width }, bounds, ratio);
  return clampPipRect({
    width: fitted.width,
    x: rect.x + rect.width - fitted.width,
    y: rect.y + pipHeight(rect.width, ratio) - pipHeight(fitted.width, ratio),
  }, bounds, ratio);
}
export function snapPip(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const right = bounds.right - rect.width;
  const bottom = bounds.bottom - pipHeight(rect.width, ratio);
  const x = Math.abs(rect.x - bounds.left) <= 20 ? bounds.left : Math.abs(rect.x - right) <= 20 ? right : rect.x;
  const y = Math.abs(rect.y - bounds.top) <= 20 ? bounds.top : Math.abs(rect.y - bottom) <= 20 ? bottom : rect.y;
  return clampPipRect({ ...rect, x, y }, bounds, ratio);
}

/** Corner order matches the mobile player's CSS anchors. */
export function miniCorner(centerX: number, centerY: number, viewportWidth: number, viewportHeight: number): 0 | 1 | 2 | 3 {
  const left = centerX < viewportWidth / 2;
  const top = centerY < viewportHeight / 2;
  return top ? (left ? 2 : 1) : (left ? 3 : 0);
}

export function clampMiniDrag(rect: { left: number; top: number; right: number; bottom: number }, dx: number, dy: number, viewportWidth: number, viewportHeight: number) {
  const clamp = (value: number, min: number, max: number) =>
    max < min ? 0 : Math.max(min, Math.min(max, value));
  return {
    x: clamp(dx, -rect.left, viewportWidth - rect.right),
    y: clamp(dy, -rect.top, viewportHeight - rect.bottom),
  };
}

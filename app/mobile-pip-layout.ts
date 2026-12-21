// Height/width, not width/height. Preserve YouTube's 200px minimum viewport
// while making a larger mini window increase the actual video canvas.
// The controls stay outside the iframe. Compact windows get a separate title
// row rather than shrinking text or squeezing the four touch targets together.
export const PIP_CHROME = 48;
export const PIP_COMPACT_CHROME = 72;
export const PIP_COMPACT_WIDTH = 300;
export const PIP_EDGE = 4;
export const PIP_MARGIN = 8;
export const PIP_DOCK = 72;
export const PIP_WIDE = 9 / 16;
export const PIP_TALL = 16 / 9;
export const PIP_SQUARE = 1;
export const PIP_MIN_VIEWPORT = 200;
export type PipRect = { x: number; y: number; width: number };
export type PipBounds = { left: number; top: number; right: number; bottom: number };
export type PipSizeKey = "wide" | "square" | "tall";

export function pipSizeKey(ratio: number): PipSizeKey {
  return ratio > 1.12 ? "tall" : ratio < 0.89 ? "wide" : "square";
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
export function pipChromeHeight(width: number) {
  return width < PIP_COMPACT_WIDTH ? PIP_COMPACT_CHROME : PIP_CHROME;
}
export function pipHeight(width: number, ratio: number) {
  return pipVideoHeight(width, ratio) + pipChromeHeight(width) + PIP_EDGE;
}
function maxWidthForChrome(bounds: PipBounds, ratio: number, chrome: number) {
  const availableHeight = bounds.bottom - bounds.top - chrome - PIP_EDGE;
  if (availableHeight < PIP_MIN_VIEWPORT) return 0;
  return Math.max(0, Math.min(bounds.right - bounds.left, availableHeight / ratio + PIP_EDGE * 2));
}
export function maxPipWidth(bounds: PipBounds, ratio: number) {
  const wide = maxWidthForChrome(bounds, ratio, PIP_CHROME);
  if (wide >= PIP_COMPACT_WIDTH) return wide;
  return Math.min(PIP_COMPACT_WIDTH - 0.01, maxWidthForChrome(bounds, ratio, PIP_COMPACT_CHROME));
}
export function clampPipRect(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const maxWidth = maxPipWidth(bounds, ratio);
  const minWidth = Math.min(PIP_MIN_VIEWPORT + PIP_EDGE * 2, maxWidth);
  let width = Math.min(maxWidth, Math.max(minWidth, rect.width));
  if (width < PIP_COMPACT_WIDTH && maxWidth >= PIP_COMPACT_WIDTH) {
    const compactMax = Math.min(PIP_COMPACT_WIDTH - 0.01, maxWidthForChrome(bounds, ratio, PIP_COMPACT_CHROME));
    // Short landscape windows may fit a single-row header but not two rows.
    if (compactMax < minWidth) width = PIP_COMPACT_WIDTH;
    else if (width > compactMax) width = width - compactMax < PIP_COMPACT_WIDTH - width ? compactMax : PIP_COMPACT_WIDTH;
  }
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
  const x = Math.abs(rect.x - bounds.left) <= Math.abs(rect.x - right) ? bounds.left : right;
  const y = Math.abs(rect.y - bounds.top) <= Math.abs(rect.y - bottom) ? bounds.top : bottom;
  return clampPipRect({ ...rect, x, y }, bounds, ratio);
}

export function preferredPipRect(bounds: PipBounds, ratio: number, fraction: number | null, corner: { right: boolean; bottom: boolean }): PipRect | null {
  const max = maxPipWidth(bounds, ratio);
  if (max < PIP_MIN_VIEWPORT + PIP_EDGE * 2) return null;
  const width = fraction !== null
    ? max * fraction
    : Math.min(max, (bounds.right - bounds.left) * (pipSizeKey(ratio) === "wide" ? 0.97 : 0.75), 520);
  const fitted = clampPipRect({ x: bounds.left, y: bounds.top, width }, bounds, ratio);
  return clampPipRect({
    x: corner.right ? bounds.right - fitted.width : bounds.left,
    y: corner.bottom ? bounds.bottom - pipHeight(fitted.width, ratio) : bounds.top,
    width: fitted.width,
  }, bounds, ratio);
}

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

// Web-only geometry: preserve the existing YouTube minimum viewport and
// retain enough width for five independent 44px toolbar targets.

export const WEB_MINI_MIN_WIDTH = 224;
export type MiniPreference = { width: number; x: number; y: number };
export type MiniPoint = { x: number; y: number };
const unit = (n: number) => Math.max(0, Math.min(1, n));

export function miniPreference(value: unknown): MiniPreference | null {
  if (!value || typeof value !== "object") return null;
  const { width, x, y } = value as Partial<MiniPreference>;
  if (typeof width !== "number" || typeof x !== "number" || typeof y !== "number" ||
      !Number.isFinite(width) || !Number.isFinite(x) || !Number.isFinite(y) ||
      width < WEB_MINI_MIN_WIDTH || width > 2048 || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { width, x, y };
}

export function canFitWebMini(bounds: PipBounds, ratio: number) {
  return maxPipWidth(bounds, ratio) >= WEB_MINI_MIN_WIDTH;
}

export function fitWebMini(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  return clampPipRect({ ...rect, width: Math.max(WEB_MINI_MIN_WIDTH, rect.width) }, bounds, ratio);
}

export function rememberWebMini(rect: PipRect, bounds: PipBounds, ratio: number): MiniPreference {
  const dx = bounds.right - bounds.left - rect.width;
  const dy = bounds.bottom - bounds.top - pipHeight(rect.width, ratio);
  return { width: rect.width, x: dx > 0 ? unit((rect.x - bounds.left) / dx) : 1,
    y: dy > 0 ? unit((rect.y - bounds.top) / dy) : 1 };
}

export function restoreWebMini(preference: MiniPreference | null, bounds: PipBounds, ratio: number): PipRect {
  const width = Math.min(maxPipWidth(bounds, ratio),
    Math.max(WEB_MINI_MIN_WIDTH, preference?.width ?? Math.min(280, (bounds.right - bounds.left) * 0.66)));
  return fitWebMini({ width, x: bounds.left + (bounds.right - bounds.left - width) * (preference?.x ?? 1),
    y: bounds.top + (bounds.bottom - bounds.top - pipHeight(width, ratio)) * (preference?.y ?? 1) }, bounds, ratio);
}

export function resizeWebMini(rect: PipRect, width: number, bounds: PipBounds, ratio: number): PipRect {
  const next = fitWebMini({ ...rect, width }, bounds, ratio);
  return fitWebMini({ width: next.width, x: rect.x + rect.width - next.width,
    y: rect.y + pipHeight(rect.width, ratio) - pipHeight(next.width, ratio) }, bounds, ratio);
}

export function pinchWebMini(rect: PipRect, start: [MiniPoint, MiniPoint], end: [MiniPoint, MiniPoint], bounds: PipBounds, ratio: number): PipRect {
  const distance = (a: MiniPoint, b: MiniPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const prior = distance(...start);
  if (prior < 8) return rect;
  const from = { x: (start[0].x + start[1].x) / 2, y: (start[0].y + start[1].y) / 2 };
  const to = { x: (end[0].x + end[1].x) / 2, y: (end[0].y + end[1].y) / 2 };
  const size = fitWebMini({ ...rect, width: rect.width * distance(...end) / prior }, bounds, ratio);
  return fitWebMini({
    width: size.width,
    x: to.x - (from.x - rect.x) * size.width / rect.width,
    y: to.y - (from.y - rect.y) * pipHeight(size.width, ratio) / pipHeight(rect.width, ratio),
  }, bounds, ratio);
}

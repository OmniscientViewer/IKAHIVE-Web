// Height/width, not width/height. One standard popup adapts to the
// video and viewport. Resize, restore and close stay outside the visible iframe.
// Preserve YouTube's existing 200px minimum viewport.
export const PIP_CHROME = 48;
export const PIP_EDGE = 4;
export const PIP_MARGIN = 8;
export const PIP_DOCK = 72;
export const PIP_WIDE = 9 / 16;
export const PIP_TALL = 16 / 9;
export const PIP_SQUARE = 1;
export const PIP_MIN_VIEWPORT = 200;
export const PIP_SIDE_WIDTH = 56;
export type PipLayout = "top" | "side";
export type PipRect = { x: number; y: number; width: number; layout?: PipLayout };
export type PipBounds = { left: number; top: number; right: number; bottom: number };


export type PipCorner = { right: boolean; bottom: boolean };
export function readPipCorner(value: unknown): PipCorner | null {
  if (typeof value !== "object" || value === null || !("corner" in value)) return null;
  const corner = value.corner;
  if (typeof corner !== "object" || corner === null || !("right" in corner) || !("bottom" in corner)) return null;
  return typeof corner.right === "boolean" && typeof corner.bottom === "boolean" ? { right: corner.right, bottom: corner.bottom } : null;
}

export function automaticPipRatio(known: number | undefined, title: string): number {
  if (known !== undefined && Number.isFinite(known) && known >= 0.35 && known <= 2.5) return known;
  if (/(?:세로\s*(?:캠|화면|영상|형|ver)|\bvertical\b|\bportrait\b)/i.test(title)) return PIP_TALL;
  if (/(?:정사각형|\bsquare\s*(?:video|ver\.?))/i.test(title)) return PIP_SQUARE;
  return PIP_WIDE;
}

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

export function pipRailWidth(layout: PipLayout = "top") {
  return layout === "side" ? PIP_SIDE_WIDTH : 0;
}
export function pipVideoWidth(width: number, layout: PipLayout = "top") {
  return Math.max(0, width - PIP_EDGE * 2 - pipRailWidth(layout));
}
export function pipVideoHeight(width: number, ratio: number, layout: PipLayout = "top") {
  return Math.max(PIP_MIN_VIEWPORT, pipVideoWidth(width, layout) * ratio);
}
export function pipChromeHeight(layout: PipLayout = "top") {
  return layout === "side" ? 0 : PIP_CHROME;
}
export function pipHeight(width: number, ratio: number, layout: PipLayout = "top") {
  return pipVideoHeight(width, ratio, layout) + pipChromeHeight(layout) + PIP_EDGE;
}
function maxWidthForChrome(bounds: PipBounds, ratio: number, chrome: number, rail = 0) {
  const availableHeight = bounds.bottom - bounds.top - chrome - PIP_EDGE;
  if (availableHeight < PIP_MIN_VIEWPORT) return 0;
  return Math.max(0, Math.min(bounds.right - bounds.left, availableHeight / ratio + PIP_EDGE * 2 + rail));
}
function rawMaxPipWidth(bounds: PipBounds, ratio: number, layout: PipLayout = "top") {
  return maxWidthForChrome(bounds, ratio, pipChromeHeight(layout), pipRailWidth(layout));
}
// Ordinary popups must leave room for browsing. In short/landscape viewports,
// relax the height budget as needed to keep the actual 200x200 player visible.
// If the minimum cannot fit, return to the regular visible watch view.
export function maxPipWidth(bounds: PipBounds, ratio: number, layout: PipLayout = "top") {
  const hardMax = rawMaxPipWidth(bounds, ratio, layout);
  const min = PIP_MIN_VIEWPORT + PIP_EDGE * 2 + pipRailWidth(layout);
  if (hardMax < min) return hardMax;
  const height = bounds.bottom - bounds.top;
  const wideSpace = bounds.right - bounds.left > height * 1.1;
  const capped = rawMaxPipWidth({ ...bounds, bottom: bounds.top + height * (wideSpace ? 0.90 : 0.66) }, ratio, layout);
  return Math.min(hardMax, Math.max(min, capped));
}
export function clampPipRect(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const maxWidth = maxPipWidth(bounds, ratio, rect.layout);
  const minWidth = Math.min(PIP_MIN_VIEWPORT + PIP_EDGE * 2 + pipRailWidth(rect.layout), maxWidth);
  const width = Math.min(maxWidth, Math.max(minWidth, rect.width));
  return {
    ...rect,
    x: Math.min(Math.max(bounds.left, rect.x), Math.max(bounds.left, bounds.right - width)),
    y: Math.min(Math.max(bounds.top, rect.y), Math.max(bounds.top, bounds.bottom - pipHeight(width, ratio, rect.layout))),
    width,
  };
}
export function snapPip(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const right = bounds.right - rect.width;
  const bottom = bounds.bottom - pipHeight(rect.width, ratio, rect.layout);
  const x = Math.abs(rect.x - bounds.left) <= Math.abs(rect.x - right) ? bounds.left : right;
  const y = Math.abs(rect.y - bounds.top) <= Math.abs(rect.y - bottom) ? bounds.top : bottom;
  return clampPipRect({ ...rect, x, y }, bounds, ratio);
}

// Direct drag: only recent motion influences the corner chosen at release.
// A stationary pause, slow precision drag or cancelled gesture does not fling.
export type PipMotionSample = { x: number; y: number; t: number };
export function trackPipMotion(samples: PipMotionSample[], point: PipMotionSample): PipMotionSample[] {
  if (![point.x, point.y, point.t].every(Number.isFinite)) return samples;
  const last = samples.at(-1);
  if (last && point.t < last.t) return [point];
  return [...samples.filter(p => point.t - p.t <= 100).slice(-15), point];
}
export function releasePipMotion(rect: PipRect, bounds: PipBounds, ratio: number, samples: PipMotionSample[]): PipRect {
  const end = samples.at(-1);
  const start = samples[0];
  if (!end || !start || end.t - start.t < 12 || end.t - start.t > 100) return snapPip(rect, bounds, ratio);
  const dt = end.t - start.t;
  const vx = (end.x - start.x) / dt;
  const vy = (end.y - start.y) / dt;
  const project = (speed: number) => Number.isFinite(speed) && Math.abs(speed) >= 0.45 ? Math.max(-210, Math.min(210, speed * 170)) : 0;
  const x = rect.x + project(vx);
  const y = rect.y + project(vy);
  // Project only the destination, never change the size or let the player
  // leave the viewport. A flick never closes or dismisses the popup.
  return snapPip({ ...rect, x, y }, bounds, ratio);
}

// A resize is a numeric preference within the same standard popup, never a
// separate viewing mode. Ignore legacy width preferences unless explicitly
// saved by this version.
export type PipSizes = Record<PipSizeKey, number | null>;
export function readPipSizes(value: unknown): PipSizes {
  const sizes: PipSizes = { wide: null, square: null, tall: null };
  if (typeof value !== "object" || value === null || !("sizes" in value)) return sizes;
  const stored = value.sizes;
  if (typeof stored !== "object" || stored === null) return sizes;
  for (const key of ["wide", "square", "tall"] as const) {
    const fraction = (stored as Record<string, unknown>)[key];
    if (typeof fraction === "number" && Number.isFinite(fraction) && fraction > 0 && fraction <= 1) sizes[key] = fraction;
  }
  return sizes;
}
export function pipWidthFraction(rect: PipRect, bounds: PipBounds, ratio: number): number | null {
  const rail = pipRailWidth(rect.layout);
  const max = maxPipWidth(bounds, ratio, rect.layout) - rail;
  return max > 0 ? Math.min(1, Math.max(0, (rect.width - rail) / max)) : null;
}
export function resizePip(rect: PipRect, width: number, bounds: PipBounds, ratio: number, corner: PipCorner): PipRect {
  const fitted = clampPipRect({ ...rect, width }, bounds, ratio);
  return clampPipRect({
    ...fitted,
    x: corner.right ? rect.x + rect.width - fitted.width : rect.x,
    y: corner.bottom ? rect.y + pipHeight(rect.width, ratio, rect.layout) - pipHeight(fitted.width, ratio, fitted.layout) : rect.y,
  }, bounds, ratio);
}
export function resizePipByDrag(rect: PipRect, dx: number, dy: number, bounds: PipBounds, ratio: number, corner: PipCorner): PipRect {
  const delta = ((corner.right ? -dx : dx) + (corner.bottom ? -dy : dy) * ratio) / (1 + ratio * ratio);
  return resizePip(rect, rect.width + delta, bounds, ratio, corner);
}

// Auto aspect and default standard geometry remain unchanged. Explicit size
// adjustment is proportionally restored after rotation and repeated opening.
export function standardPipRect(bounds: PipBounds, ratio: number, corner: PipCorner, previousLayout: PipLayout = "top", fraction: number | null = null): PipRect | null {
  function candidate(layout: PipLayout): PipRect | null {
    const rail = pipRailWidth(layout);
    const max = maxPipWidth(bounds, ratio, layout);
    if (max < PIP_MIN_VIEWPORT + PIP_EDGE * 2 + rail) return null;
    const usableWidth = bounds.right - bounds.left - rail;
    const usableHeight = bounds.bottom - bounds.top - pipChromeHeight(layout) - PIP_EDGE;
    const shape = pipSizeKey(ratio);
    const widthShare = shape === "wide" ? 0.92 : 0.75;
    const heightShare = shape === "wide" ? 1 : 0.76;
    const target = Math.min(usableWidth * widthShare, usableHeight * heightShare / ratio + PIP_EDGE * 2, 520) + rail;
    const width = typeof fraction === "number" && Number.isFinite(fraction) && fraction > 0 && fraction <= 1
      ? (max - rail) * fraction + rail : Math.min(max, target);
    const fitted = clampPipRect({ x: bounds.left, y: bounds.top, width, layout }, bounds, ratio);
    return clampPipRect({
      ...fitted,
      x: corner.right ? bounds.right - fitted.width : bounds.left,
      y: corner.bottom ? bounds.bottom - pipHeight(fitted.width, ratio, layout) : bounds.top,
    }, bounds, ratio);
  }
  const top = candidate("top");
  const wideSpace = bounds.right - bounds.left > (bounds.bottom - bounds.top) * 1.1;
  // Wide usable space, not device name or the video's aspect, determines
  // where controls can fit. Retain the current layout around the crossover.
  const side = wideSpace || !top ? candidate("side") : null;
  if (!top) return side;
  if (!side) return top;
  const renderedArea = (r: PipRect) => {
    const width = Math.min(pipVideoWidth(r.width, r.layout), pipVideoHeight(r.width, ratio, r.layout) / ratio);
    return width * width * ratio;
  };
  return renderedArea(side) > renderedArea(top) * (previousLayout === "side" ? 0.95 : 1.12) ? side : top;
}

export const WATCH_SIDE_RAIL = 92;
// The regular watch view can use the otherwise empty side space. Metadata
// remains below the same iframe; no orientation locking or player remount.
export function regularWatchLayout(bounds: PipBounds) {
  const width = Math.max(0, bounds.right - bounds.left);
  const height = Math.max(0, bounds.bottom - bounds.top);
  const videoWidth = Math.floor(Math.min(820, width - WATCH_SIDE_RAIL * 2, height * 16 / 9));
  if (width <= height * 1.1 || videoWidth < 240 || height < 104) return null;
  return { videoWidth, stageWidth: videoWidth + WATCH_SIDE_RAIL * 2, rail: WATCH_SIDE_RAIL };
}

// Height/width, not width/height. Preserve YouTube's 200px minimum viewport
// while making a larger mini window increase the actual video canvas.
// The controls stay outside the iframe. Narrow windows keep four full-size
// controls and a dedicated drag grip; the title uses a second row only when necessary.
export const PIP_CHROME = 48;
export const PIP_COMPACT_CHROME = 72;
export const PIP_COMPACT_WIDTH = 248;
export const PIP_FULL_TITLE_WIDTH = 300;
export const PIP_EDGE = 4;
export const PIP_MARGIN = 8;
export const PIP_DOCK = 72;
export const PIP_WIDE = 9 / 16;
export const PIP_TALL = 16 / 9;
export const PIP_SQUARE = 1;
export const PIP_MIN_VIEWPORT = 200;
export const PIP_SIDE_WIDTH = 104;
export type PipLayout = "top" | "side";
export type PipRect = { x: number; y: number; width: number; layout?: PipLayout };
export type PipBounds = { left: number; top: number; right: number; bottom: number };
export type PipSizeKey = "wide" | "square" | "tall";
export type PipPreset = "standard" | "custom";

export function automaticPipRatio(known: number | undefined, title: string): number {
  if (known !== undefined && Number.isFinite(known) && known >= 0.35 && known <= 2.5) return known;
  if (/(?:세로\s*(?:캠|화면|영상|형|ver)|\bvertical\b|\bportrait\b)/i.test(title)) return PIP_TALL;
  if (/(?:정사각형|\bsquare\s*(?:video|ver\.?))/i.test(title)) return PIP_SQUARE;
  return PIP_WIDE;
}

// Listening is a temporary, visible compact video layout. It never
// overwrites the user's regular viewing-size preference.
export function viewingPipPreset(preset: PipPreset, fraction: number | null, listening: boolean) {
  return {
    fraction: !listening && preset === "custom" ? fraction : null,
    preset: listening ? "compact" as const : "standard" as const,
  };
}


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
export function pipChromeHeight(width: number, layout: PipLayout = "top") {
  return layout === "side" ? 0 : width < PIP_COMPACT_WIDTH ? PIP_COMPACT_CHROME : PIP_CHROME;
}
export function pipHeight(width: number, ratio: number, layout: PipLayout = "top") {
  return pipVideoHeight(width, ratio, layout) + pipChromeHeight(width, layout) + PIP_EDGE;
}
function maxWidthForChrome(bounds: PipBounds, ratio: number, chrome: number, rail = 0) {
  const availableHeight = bounds.bottom - bounds.top - chrome - PIP_EDGE;
  if (availableHeight < PIP_MIN_VIEWPORT) return 0;
  return Math.max(0, Math.min(bounds.right - bounds.left, availableHeight / ratio + PIP_EDGE * 2 + rail));
}
function rawMaxPipWidth(bounds: PipBounds, ratio: number, layout: PipLayout = "top") {
  if (layout === "side") return maxWidthForChrome(bounds, ratio, 0, PIP_SIDE_WIDTH);
  const wide = maxWidthForChrome(bounds, ratio, PIP_CHROME);
  if (wide >= PIP_COMPACT_WIDTH) return wide;
  return Math.min(PIP_COMPACT_WIDTH - 0.01, maxWidthForChrome(bounds, ratio, PIP_COMPACT_CHROME));
}
// Ordinary popups must leave room for browsing. In short/landscape viewports,
// relax the height budget as needed to keep the actual 200x200 player visible.
// Never pretend a smaller-than-minimum canvas is an audio-only player.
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
  let width = Math.min(maxWidth, Math.max(minWidth, rect.width));
  if (rect.layout !== "side" && width < PIP_COMPACT_WIDTH && maxWidth >= PIP_COMPACT_WIDTH) {
    const compactMax = Math.min(PIP_COMPACT_WIDTH - 0.01, maxWidthForChrome(bounds, ratio, PIP_COMPACT_CHROME));
    if (compactMax < minWidth) width = PIP_COMPACT_WIDTH;
    else if (width > compactMax) width = width - compactMax < PIP_COMPACT_WIDTH - width ? compactMax : PIP_COMPACT_WIDTH;
  }
  return {
    ...rect,
    x: Math.min(Math.max(bounds.left, rect.x), Math.max(bounds.left, bounds.right - width)),
    y: Math.min(Math.max(bounds.top, rect.y), Math.max(bounds.top, bounds.bottom - pipHeight(width, ratio, rect.layout))),
    width,
  };
}
export function resizePip(rect: PipRect, width: number, bounds: PipBounds, ratio: number): PipRect {
  const fitted = clampPipRect({ ...rect, width }, bounds, ratio);
  return clampPipRect({
    ...fitted,
    x: rect.x + rect.width - fitted.width,
    y: rect.y + pipHeight(rect.width, ratio, rect.layout) - pipHeight(fitted.width, ratio, fitted.layout),
  }, bounds, ratio);
}
export function snapPip(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const right = bounds.right - rect.width;
  const bottom = bounds.bottom - pipHeight(rect.width, ratio, rect.layout);
  const x = Math.abs(rect.x - bounds.left) <= Math.abs(rect.x - right) ? bounds.left : right;
  const y = Math.abs(rect.y - bounds.top) <= Math.abs(rect.y - bottom) ? bounds.top : bottom;
  return clampPipRect({ ...rect, x, y }, bounds, ratio);
}

// Keep the remembered video-size fraction independent of toolbar placement.
export function pipWidthFraction(rect: PipRect, bounds: PipBounds, ratio: number) {
  const rail = pipRailWidth(rect.layout);
  const max = maxPipWidth(bounds, ratio, rect.layout) - rail;
  return max > 0 ? Math.min(1, Math.max(0, (rect.width - rail) / max)) : null;
}

export function preferredPipRect(bounds: PipBounds, ratio: number, fraction: number | null, corner: { right: boolean; bottom: boolean }, previousLayout: PipLayout = "top", preset: "standard" | "compact" = "standard"): PipRect | null {
  function candidate(layout: PipLayout): PipRect | null {
    const rail = pipRailWidth(layout);
    const max = maxPipWidth(bounds, ratio, layout);
    if (max < PIP_MIN_VIEWPORT + PIP_EDGE * 2 + rail) return null;
    // Standard is sized for watching while browsing. Compact is the smallest
    // practical window, constrained by the embedded player's 200px canvas.
    // Portrait/square footage also gets a height budget so it cannot swallow
    // the page at the default size. Drag can resize within the browsing budget.
    const usableWidth = bounds.right - bounds.left - rail;
    const usableHeight = bounds.bottom - bounds.top - pipChromeHeight(max, layout) - PIP_EDGE;
    const shape = pipSizeKey(ratio);
    const widthShare = preset === "compact" ? 0.55 : shape === "wide" ? 0.92 : 0.75;
    const heightShare = preset === "compact" ? 0.45 : shape === "wide" ? 1 : 0.76;
    let target = Math.min(usableWidth * widthShare, usableHeight * heightShare / ratio + PIP_EDGE * 2, preset === "compact" ? 300 : 520) + rail;
    // Do not make a wide compact popup taller merely to accommodate a
    // second toolbar row. Prefer the smallest single-row width when it fits.
    if (preset === "compact" && shape === "wide" && layout === "top" && max >= PIP_COMPACT_WIDTH) {
      target = Math.max(PIP_COMPACT_WIDTH, target);
    }
    const width = fraction !== null ? (max - rail) * fraction + rail : Math.min(max, target);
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

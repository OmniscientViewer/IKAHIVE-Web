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
// Omitted height = auto-fit; explicit height = independently resized frame.
export type PipRect = { x: number; y: number; width: number; height?: number; layout?: PipLayout };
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
export function rectPipHeight(rect: PipRect, ratio: number) {
  return typeof rect.height === "number" && Number.isFinite(rect.height) ? rect.height : pipHeight(rect.width, ratio, rect.layout);
}
export function rectPipVideoHeight(rect: PipRect, ratio: number) {
  return rectPipHeight(rect, ratio) - pipChromeHeight(rect.layout) - PIP_EDGE;
}

// Independent canvas bounds with the same safe areas and browsing budget.
// The YouTube player receives a rectangular viewport and fits its own video;
// no crop, stretch, zoom or overlay is applied to the iframe.
export function freePipLimits(bounds: PipBounds, layout: PipLayout = "top") {
  const minWidth = PIP_MIN_VIEWPORT + 2 * PIP_EDGE + pipRailWidth(layout);
  const minHeight = PIP_MIN_VIEWPORT + PIP_EDGE + pipChromeHeight(layout);
  const maxWidth = bounds.right - bounds.left;
  const availableHeight = bounds.bottom - bounds.top;
  if (maxWidth < minWidth || availableHeight < minHeight) return null;
  const wideSpace = maxWidth > availableHeight * 1.1;
  const maxHeight = Math.min(availableHeight, Math.max(minHeight, availableHeight * (wideSpace ? .90 : .66)));
  return { minWidth, minHeight, maxWidth, maxHeight };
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
  const free = typeof rect.height === "number" && Number.isFinite(rect.height) ? freePipLimits(bounds, rect.layout) : null;
  if (free) {
    const width = Math.min(free.maxWidth, Math.max(free.minWidth, rect.width));
    const height = Math.min(free.maxHeight, Math.max(free.minHeight, rect.height!));
    return { ...rect, width, height,
      x: Math.min(Math.max(bounds.left, rect.x), bounds.right - width),
      y: Math.min(Math.max(bounds.top, rect.y), bounds.bottom - height) };
  }
  const maxWidth = maxPipWidth(bounds, ratio, rect.layout);
  const minWidth = Math.min(PIP_MIN_VIEWPORT + PIP_EDGE * 2 + pipRailWidth(rect.layout), maxWidth);
  const width = Math.min(maxWidth, Math.max(minWidth, rect.width));
  return {
    ...rect,
    ...(rect.height !== undefined ? { height: undefined } : {}),
    x: Math.min(Math.max(bounds.left, rect.x), Math.max(bounds.left, bounds.right - width)),
    y: Math.min(Math.max(bounds.top, rect.y), Math.max(bounds.top, bounds.bottom - pipHeight(width, ratio, rect.layout))),
    width,
  };
}
export function snapPip(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const right = bounds.right - rect.width;
  const bottom = bounds.bottom - rectPipHeight(rect, ratio);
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
// Precision drags may rest anywhere; only nearby edges attract the popup.
// A deliberate flick docks the axis that actually moved, not both axes.
export function magnetPip(rect: PipRect, bounds: PipBounds, ratio: number): PipRect {
  const fitted = clampPipRect(rect, bounds, ratio);
  const right = bounds.right - fitted.width;
  const bottom = bounds.bottom - rectPipHeight(fitted, ratio);
  const near = (value: number, lo: number, hi: number) => {
    const a = Math.abs(value - lo), b = Math.abs(value - hi);
    return Math.min(a, b) <= 20 ? (a <= b ? lo : hi) : value;
  };
  return clampPipRect({...fitted, x: near(fitted.x, bounds.left, right), y: near(fitted.y, bounds.top, bottom)}, bounds, ratio);
}
export function releasePipMotion(rect: PipRect, bounds: PipBounds, ratio: number, samples: PipMotionSample[]): PipRect {
  const end = samples.at(-1);
  const start = samples[0];
  if (!end || !start || end.t - start.t < 12 || end.t - start.t > 100) return magnetPip(rect, bounds, ratio);
  const dt = end.t - start.t;
  const vx = (end.x - start.x) / dt;
  const vy = (end.y - start.y) / dt;
  const dock = (speed: number, current: number, lo: number, hi: number) => Number.isFinite(speed) && Math.abs(speed) >= .45 ? (speed > 0 ? hi : lo) : current;
  return magnetPip({...rect,
    x: dock(vx, rect.x, bounds.left, bounds.right - rect.width),
    y: dock(vy, rect.y, bounds.top, bounds.bottom - rectPipHeight(rect, ratio)),
  }, bounds, ratio);
}

export type PipPosition = { x: number; y: number };
const unit = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
export function readPipPosition(value: unknown): PipPosition | null {
  if (typeof value !== "object" || value === null || !("position" in value) || typeof value.position !== "object" || value.position === null || !("x" in value.position) || !("y" in value.position)) return null;
  const {x, y} = value.position;
  return unit(x) && unit(y) ? {x, y} : null;
}
export function pipPosition(rect: PipRect, bounds: PipBounds, ratio: number, previous: PipPosition): PipPosition {
  const travelX = bounds.right - bounds.left - rect.width;
  const travelY = bounds.bottom - bounds.top - rectPipHeight(rect, ratio);
  const fraction = (position: number, travel: number, fallback: number) => travel > 1 ? Math.max(0, Math.min(1, position / travel)) : fallback;
  return { x: fraction(rect.x - bounds.left, travelX, previous.x), y: fraction(rect.y - bounds.top, travelY, previous.y) };
}
export function placePip(rect: PipRect, bounds: PipBounds, ratio: number, position: PipPosition | null): PipRect {
  if (!position) return rect;
  return clampPipRect({...rect,
    x: bounds.left + Math.max(0, bounds.right - bounds.left - rect.width) * position.x,
    y: bounds.top + Math.max(0, bounds.bottom - bounds.top - rectPipHeight(rect, ratio)) * position.y,
  }, bounds, ratio);
}

export type PipPoint = { x: number; y: number };
export type PipPinch = { rect: PipRect; distance: number; midpoint: PipPoint };
const midpoint = (a: PipPoint, b: PipPoint): PipPoint => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const separation = (a: PipPoint, b: PipPoint) => Math.hypot(a.x-b.x,a.y-b.y);
export function startPipPinch(rect: PipRect, a: PipPoint, b: PipPoint): PipPinch {
  return { rect, distance: Math.max(12, separation(a,b)), midpoint: midpoint(a,b) };
}
// Pinch scales the current canvas about the fingers' midpoint. Chrome remains
// at its accessible fixed size. Independent corner resize still changes shape.
// If one dimension reaches the 200px minimum, the other can keep shrinking;
// enlargement stops at the largest visible picture the safe area can fit,
// avoiding growth of unused black bars when the image itself cannot grow.
export function pinchPip(pinch: PipPinch, a: PipPoint, b: PipPoint, bounds: PipBounds, ratio: number): PipRect {
  const {rect} = pinch;
  const limits = freePipLimits(bounds,rect.layout);
  if (!limits) return rect;
  const width = pipVideoWidth(rect.width,rect.layout);
  const height = rectPipVideoHeight(rect,ratio);
  const wChrome = rect.width-width, hChrome = rectPipHeight(rect,ratio)-height;
  const scale = separation(a,b)/pinch.distance;
  if (!Number.isFinite(scale)) return rect;
  // Cap enlargement at the largest *actual* picture, not the first frame
  // edge: for a wide video in a tall frame the limiting width may still grow.
  const pictureWidth = Math.min(width, height / ratio);
  const maxPictureWidth = Math.min(limits.maxWidth-wChrome, (limits.maxHeight-hChrome)/ratio);
  const maxScale = Math.max(1, maxPictureWidth / pictureWidth);
  const fitted = clampPipRect({...rect,width:wChrome+width*Math.min(scale,maxScale),height:hChrome+height*Math.min(scale,maxScale)},bounds,ratio);
  const center = midpoint(a,b);
  const fx = Math.max(0,Math.min(1,(pinch.midpoint.x-rect.x)/rect.width));
  const fy = Math.max(0,Math.min(1,(pinch.midpoint.y-rect.y)/rectPipHeight(rect,ratio)));
  return clampPipRect({...fitted,
    x:rect.x+(center.x-pinch.midpoint.x)-(fitted.width-rect.width)*fx,
    y:rect.y+(center.y-pinch.midpoint.y)-(rectPipHeight(fitted,ratio)-rectPipHeight(rect,ratio))*fy,
  },bounds,ratio);
}

export function resizePipShape(rect: PipRect, width: number, height: number, bounds: PipBounds, ratio: number, corner: PipCorner): PipRect {
  if (!freePipLimits(bounds, rect.layout)) return rect;
  const fitted = clampPipRect({ ...rect, width, height }, bounds, ratio);
  return clampPipRect({
    ...fitted,
    x: corner.right ? rect.x + rect.width - fitted.width : rect.x,
    y: corner.bottom ? rect.y + rectPipHeight(rect, ratio) - rectPipHeight(fitted, ratio) : rect.y,
  }, bounds, ratio);
}
// One-axis drag changes only that axis. Diagonal drag changes both.
// A tiny dead zone suppresses incidental cross-axis finger wobble.
export function resizePipByDrag(rect: PipRect, dx: number, dy: number, bounds: PipBounds, ratio: number, corner: PipCorner): PipRect {
  const clean = (delta: number) => Math.abs(delta) < 6 ? 0 : delta;
  const width = rect.width + clean(corner.right ? -dx : dx);
  const height = rectPipHeight(rect, ratio) + clean(corner.bottom ? -dy : dy);
  return resizePipShape(rect, width, height, bounds, ratio, corner);
}

// Store independent viewport fractions for individual recently adjusted videos.
// New videos always start from automatic source-aspect geometry.
export type PipFramePreference = { width: number; height: number };
export type PipFrames = Record<string, PipFramePreference>;
const validVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);
const validFraction = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1;
export function readPipFrames(value: unknown): PipFrames {
  const frames: PipFrames = Object.create(null);
  if (typeof value !== "object" || value === null || !("frames" in value) || typeof value.frames !== "object" || value.frames === null) return frames;
  for (const [id, entry] of Object.entries(value.frames).slice(-24)) {
    if (!validVideoId(id) || typeof entry !== "object" || entry === null || !("width" in entry) || !("height" in entry)) continue;
    if (validFraction(entry.width) && validFraction(entry.height)) frames[id] = { width: entry.width, height: entry.height };
  }
  return frames;
}
export function rememberPipFrame(frames: PipFrames, id: string, frame: PipFramePreference | null): PipFrames {
  const next = { ...frames };
  if (!validVideoId(id)) return next;
  delete next[id];
  if (frame && validFraction(frame.width) && validFraction(frame.height)) next[id] = frame;
  return Object.fromEntries(Object.entries(next).slice(-24));
}
export function pipFramePreference(rect: PipRect, bounds: PipBounds, ratio: number): PipFramePreference | null {
  const limits = freePipLimits(bounds, rect.layout);
  if (!limits) return null;
  const hChrome = pipChromeHeight(rect.layout) + PIP_EDGE;
  const wChrome = pipRailWidth(rect.layout) + 2 * PIP_EDGE;
  return {
    width: Math.min(1, (rect.width - wChrome) / (limits.maxWidth - wChrome)),
    height: Math.min(1, (rectPipHeight(rect, ratio) - hChrome) / (limits.maxHeight - hChrome)),
  };
}

// Automatic starting geometry follows source aspect and viewport.
export function standardPipRect(bounds: PipBounds, ratio: number, corner: PipCorner, previousLayout: PipLayout = "top"): PipRect | null {
  function candidate(layout: PipLayout): PipRect | null {
    const rail = pipRailWidth(layout);
    const max = maxPipWidth(bounds, ratio, layout);
    if (max < PIP_MIN_VIEWPORT + PIP_EDGE * 2 + rail) {
      const limits = freePipLimits(bounds, layout);
      if (!limits) return null;
      // Tall video on a short landscape screen: retain a visible player
      // instead of failing the popup just because the natural aspect cannot fit.
      return clampPipRect({
        x: corner.right ? bounds.right - limits.minWidth : bounds.left,
        y: corner.bottom ? bounds.bottom - limits.maxHeight : bounds.top,
        width: limits.minWidth, height: limits.maxHeight, layout,
      }, bounds, ratio);
    }
    const usableWidth = bounds.right - bounds.left - rail;
    const usableHeight = bounds.bottom - bounds.top - pipChromeHeight(layout) - PIP_EDGE;
    const shape = pipSizeKey(ratio);
    const widthShare = shape === "wide" ? 0.84 : 0.75;
    const heightShare = shape === "wide" ? 1 : 0.76;
    const target = Math.min(usableWidth * widthShare, usableHeight * heightShare / ratio + PIP_EDGE * 2, 520) + rail;
    const width = Math.min(max, target);
    const fitted = clampPipRect({ x: bounds.left, y: bounds.top, width, layout }, bounds, ratio);
    return clampPipRect({
      ...fitted,
      x: corner.right ? bounds.right - fitted.width : bounds.left,
      y: corner.bottom ? bounds.bottom - rectPipHeight(fitted, ratio) : bounds.top,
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
    const width = Math.min(pipVideoWidth(r.width, r.layout), rectPipVideoHeight(r, ratio) / ratio);
    return width * width * ratio;
  };
  return renderedArea(side) > renderedArea(top) * (previousLayout === "side" ? 0.95 : 1.12) ? side : top;
}

// A new video starts auto-fit. A manually adjusted video restores its frame,
// proportionally translated into the current safe-area rectangle on rotation.
export function adaptivePipRect(bounds: PipBounds, ratio: number, corner: PipCorner, previousLayout: PipLayout = "top", preference: PipFramePreference | null = null): PipRect | null {
  const auto = standardPipRect(bounds, ratio, corner, previousLayout);
  if (!auto || !preference || !validFraction(preference.width) || !validFraction(preference.height)) return auto;
  const limits = freePipLimits(bounds, auto.layout);
  if (!limits) return auto;
  const xChrome = 2 * PIP_EDGE + pipRailWidth(auto.layout);
  const yChrome = PIP_EDGE + pipChromeHeight(auto.layout);
  const width = xChrome + (limits.maxWidth - xChrome) * preference.width;
  const height = yChrome + (limits.maxHeight - yChrome) * preference.height;
  return resizePipShape(auto, width, height, bounds, ratio, corner);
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

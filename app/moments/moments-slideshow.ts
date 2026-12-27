export type SlideDirection = -1 | 1;

export interface SlideState {
  index: number;
  count: number;
  hasPrev: boolean;
  hasNext: boolean;
  label: string;
}

export function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(length) || length <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), length - 1);
}

export function stepIndex(index: number, length: number, delta: number): number {
  if (length <= 0) return 0;
  const size = Math.trunc(length);
  return ((clampIndex(index, size) + Math.trunc(delta)) % size + size) % size;
}

/** Arrow/Home/End handling for the photo viewer; unknown keys return null. */
export function navigationForKey(index: number, length: number, key: string): number | null {
  switch (key) {
    case "ArrowLeft":
      return stepIndex(index, length, -1);
    case "ArrowRight":
      return stepIndex(index, length, 1);
    case "Home":
      return 0;
    case "End":
      return clampIndex(length - 1, length);
    default:
      return null;
  }
}

export function slideState(index: number, length: number): SlideState {
  const current = clampIndex(index, length);
  return {
    index: current,
    count: Math.max(0, Math.trunc(length)),
    hasPrev: length > 1,
    hasNext: length > 1,
    label: length > 0 ? `${current + 1} / ${length}` : "0 / 0",
  };
}

export function preloadIndices(index: number, length: number, radius = 1): number[] {
  const indices: number[] = [clampIndex(index, length)];
  for (let step = 1; step <= radius; step += 1) {
    if (length > 1) {
      indices.push(stepIndex(index, length, step), stepIndex(index, length, -step));
    }
  }
  return [...new Set(indices)].filter((value) => value >= 0 && value < length);
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return MIN_ZOOM;
  return Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
}

export function zoomBy(current: number, direction: SlideDirection): number {
  const index = ZOOM_STEPS.findIndex((step) => step >= current - 0.001);
  const next = (index < 0 ? ZOOM_STEPS.length - 1 : index) + direction;
  return clampZoom(ZOOM_STEPS[Math.min(Math.max(next, 0), ZOOM_STEPS.length - 1)]);
}

/** A pointer drag of at least 48px changes the slide. */
export function swipeDirection(deltaX: number, threshold = 48): SlideDirection | null {
  if (Math.abs(deltaX) < threshold) return null;
  return deltaX < 0 ? 1 : -1;
}

/**
 * Longest side vision models typically work at. Larger images are shrunk to
 * about this before being read, and small text shrinks away with them.
 */
const MODEL_IMAGE_SIDE = 1568;
const MAX_SCALE = 3;

/** Enlarges notes so they stay legible after display scaling and downsizing. */
export function noteScale(
  capture: { width: number; height: number },
  pixelRatio: number,
): number {
  const downsizing = Math.max(capture.width, capture.height) / MODEL_IMAGE_SIDE;
  return Math.min(MAX_SCALE, Math.max(1, pixelRatio, downsizing));
}

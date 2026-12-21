/**
 * Measures how busy each part of a capture is, so note labels can settle over
 * flat areas instead of covering text and controls.
 */

import type { Box } from './noteLayout';

/** Longest side of the analysed thumbnail; enough to tell text from blank. */
const SAMPLE_SIZE = 256;
/** Luminance step between neighbours that counts as an edge (0-255). */
const EDGE_THRESHOLD = 10;
/** Distance from the background that makes even a flat area count as content. */
const CONTENT_THRESHOLD = 40;
const LUMINANCE_BINS = 32;

export type DetailMap = (box: Box) => number;

/** Most common brightness: in a screenshot, the page behind everything. */
function backgroundLuminance(luminance: Float32Array): number {
  const binSize = 256 / LUMINANCE_BINS;
  const counts = new Uint32Array(LUMINANCE_BINS);
  for (const value of luminance) counts[Math.min(LUMINANCE_BINS - 1, Math.floor(value / binSize))] += 1;
  return (counts.indexOf(Math.max(...counts)) + 0.5) * binSize;
}

/** Builds a content-density lookup from RGBA pixels. */
export function buildDetailMap(
  pixels: Uint8ClampedArray,
  columns: number,
  rows: number,
  scale: number,
): DetailMap {
  const luminance = new Float32Array(columns * rows);
  for (let index = 0; index < luminance.length; index += 1) {
    const offset = index * 4;
    luminance[index] =
      0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
  }

  const background = backgroundLuminance(luminance);

  // Summed-area table: any box can then be averaged in constant time, which
  // matters because each layout scores hundreds of candidate positions.
  const stride = columns + 1;
  const sums = new Uint32Array(stride * (rows + 1));
  for (let row = 0; row < rows; row += 1) {
    let rowSum = 0;
    for (let column = 0; column < columns; column += 1) {
      const value = luminance[row * columns + column];
      const nextX = column + 1 < columns ? luminance[row * columns + column + 1] : value;
      const nextY = row + 1 < rows ? luminance[(row + 1) * columns + column] : value;
      const isEdge = Math.abs(nextX - value) + Math.abs(nextY - value) > EDGE_THRESHOLD;
      // Solid buttons and images have few edges but still matter.
      if (isEdge || Math.abs(value - background) > CONTENT_THRESHOLD) rowSum += 1;
      sums[(row + 1) * stride + column + 1] = sums[row * stride + column + 1] + rowSum;
    }
  }

  return (box) => {
    const left = Math.max(0, Math.min(columns, Math.floor(box.x * scale)));
    const top = Math.max(0, Math.min(rows, Math.floor(box.y * scale)));
    const right = Math.max(left, Math.min(columns, Math.ceil((box.x + box.width) * scale)));
    const bottom = Math.max(top, Math.min(rows, Math.ceil((box.y + box.height) * scale)));
    const area = (right - left) * (bottom - top);
    if (area === 0) return 0;
    const occupied =
      sums[bottom * stride + right] -
      sums[top * stride + right] -
      sums[bottom * stride + left] +
      sums[top * stride + left];
    return occupied / area;
  };
}

export function createDetailMap(image: HTMLImageElement | HTMLCanvasElement): DetailMap {
  if (image.width === 0 || image.height === 0) return () => 0;
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(image.width, image.height));
  const columns = Math.max(1, Math.round(image.width * scale));
  const rows = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return () => 0;
  context.drawImage(image, 0, 0, columns, rows);
  return buildDetailMap(context.getImageData(0, 0, columns, rows).data, columns, rows, scale);
}

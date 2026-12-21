/**
 * Turns a loose pointer gesture into a clean mark.
 *
 * People mark things two ways: dragging corner to corner, or circling the
 * target by hand. Both are read from the same stroke, so the user never picks
 * a shape before pointing at something.
 */

export type MarkShape = 'rect' | 'ellipse';

export interface Mark {
  shape: MarkShape;
  x: number;
  y: number;
  width: number;
  height: number;
  /** True once the stroke bends enough that its ink is worth previewing. */
  isCurved: boolean;
}

/** Share of the bounding box a stroke must sweep before it can be a loop. */
const LOOP_MIN_FILL = 0.4;
/** A loop ends near its start, relative to the bounding box diagonal. */
const LOOP_MAX_OPENING = 0.45;
/** A circle fills ~79% of its box; above this the user drew a box by hand. */
const BOX_MIN_FILL = 0.9;
const CURVE_MIN_FILL = 0.15;

/** Area enclosed by the stroke once closed back to its start (shoelace). */
function enclosedArea(path: readonly number[]): number {
  let doubled = 0;
  for (let index = 0; index < path.length; index += 2) {
    const next = (index + 2) % path.length;
    doubled += path[index] * path[next + 1] - path[next] * path[index + 1];
  }
  return Math.abs(doubled) / 2;
}

/** Resolves a flat [x0, y0, x1, y1, ...] stroke into the mark it describes. */
export function resolveMark(path: readonly number[]): Mark {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < path.length; index += 2) {
    minX = Math.min(minX, path[index]);
    maxX = Math.max(maxX, path[index]);
    minY = Math.min(minY, path[index + 1]);
    maxY = Math.max(maxY, path[index + 1]);
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const startX = path[0];
  const startY = path[1];
  const endX = path[path.length - 2];
  const endY = path[path.length - 1];

  const boxArea = width * height;
  const fill = boxArea > 0 ? enclosedArea(path) / boxArea : 0;
  const opening = Math.hypot(endX - startX, endY - startY) / (Math.hypot(width, height) || 1);

  if (fill >= LOOP_MIN_FILL && opening <= LOOP_MAX_OPENING) {
    return {
      shape: fill >= BOX_MIN_FILL ? 'rect' : 'ellipse',
      x: minX,
      y: minY,
      width,
      height,
      isCurved: true,
    };
  }

  return {
    shape: 'rect',
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
    isCurved: fill >= CURVE_MIN_FILL,
  };
}

/**
 * Finds the areas a freehand stroke closes off.
 *
 * A stroke closes when it crosses itself or either end comes back near it. One
 * stroke may close several areas, and tails past the crossing are ignored, so
 * nobody has to land exactly where they began.
 */

/** Stroke detail kept, relative to its size; hand tremor falls below it. */
const SAMPLE_STEP = 0.01;
const MIN_SAMPLE_PX = 2;
/** Loops thinner than this are flourishes, not areas being pointed at. */
const MIN_LOOP_SIDE_PX = 24;
/** Loops far smaller than the main one are accidental crossings. */
const MIN_RELATIVE_AREA = 0.05;
/** How far apart the two ends may stay and still count as closed. */
const MAX_OPENING = 0.2;
const MIN_CLOSING_PX = 20;
/** Share of its bounding box a nearly closed stroke must cover. */
const MIN_FILL = 0.2;

interface Point {
  x: number;
  y: number;
}

interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function extentOf(points: readonly Point[]): Extent {
  const extent = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { x, y } of points) {
    extent.minX = Math.min(extent.minX, x);
    extent.minY = Math.min(extent.minY, y);
    extent.maxX = Math.max(extent.maxX, x);
    extent.maxY = Math.max(extent.maxY, y);
  }
  return extent;
}

function areaOf(loop: readonly Point[]): number {
  let doubled = 0;
  loop.forEach((point, index) => {
    const next = loop[(index + 1) % loop.length];
    doubled += point.x * next.y - next.x * point.y;
  });
  return Math.abs(doubled) / 2;
}

function samplePoints(flat: readonly number[]): Point[] {
  const points: Point[] = [];
  for (let index = 0; index + 1 < flat.length; index += 2) {
    points.push({ x: flat[index], y: flat[index + 1] });
  }
  if (points.length < 3) return points;

  const { minX, minY, maxX, maxY } = extentOf(points);
  const step = Math.max(MIN_SAMPLE_PX, Math.hypot(maxX - minX, maxY - minY) * SAMPLE_STEP);
  const last = points[points.length - 1];
  const sampled = [points[0]];
  for (const point of points) {
    const previous = sampled[sampled.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= step) sampled.push(point);
  }
  if (sampled[sampled.length - 1] !== last) sampled.push(last);
  return sampled;
}

/** Crossing point of segments ab and cd, or null when they do not meet. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const cdX = d.x - c.x;
  const cdY = d.y - c.y;
  const denominator = abX * cdY - abY * cdX;
  if (denominator === 0) return null;
  const alongAb = ((c.x - a.x) * cdY - (c.y - a.y) * cdX) / denominator;
  const alongCd = ((c.x - a.x) * abY - (c.y - a.y) * abX) / denominator;
  if (alongAb < 0 || alongAb > 1 || alongCd < 0 || alongCd > 1) return null;
  return { x: a.x + abX * alongAb, y: a.y + abY * alongAb };
}

/** Cuts every self-crossing loop out of a path, returning what remains. */
function cutCrossings(points: readonly Point[]): { loops: Point[][]; rest: Point[] } {
  const loops: Point[][] = [];
  const rest: Point[] = [];

  for (const point of points) {
    // The segment right before the new one always shares its endpoint, so the
    // search starts one further back.
    for (let index = rest.length - 3; index >= 0; index -= 1) {
      const meeting = crossing(rest[index], rest[index + 1], rest[rest.length - 1], point);
      if (!meeting) continue;
      loops.push([meeting, ...rest.splice(index + 1)]);
      rest.push(meeting);
    }
    rest.push(point);
  }
  return { loops, rest };
}

function isNearlyClosed(path: readonly Point[], minimumOpening = 0): boolean {
  if (path.length < 3) return false;
  const { minX, minY, maxX, maxY } = extentOf(path);
  const start = path[0];
  const end = path[path.length - 1];
  const opening = Math.hypot(end.x - start.x, end.y - start.y);
  const allowed = Math.max(minimumOpening, Math.hypot(maxX - minX, maxY - minY) * MAX_OPENING);
  return opening <= allowed && areaOf(path) >= (maxX - minX) * (maxY - minY) * MIN_FILL;
}

/**
 * Closes a path that never crosses itself. Circling something more than once
 * can run alongside the first turn, so either end may meet any other part of
 * the stroke, and the largest area wins.
 */
function closeByProximity(path: readonly Point[]): Point[] | null {
  if (isNearlyClosed(path, MIN_CLOSING_PX)) return [...path];

  let largest: Point[] | null = null;
  let largestArea = 0;
  for (let index = 1; index < path.length - 1; index += 1) {
    for (const part of [path.slice(index), path.slice(0, index + 1)]) {
      const area = areaOf(part);
      if (area > largestArea && isNearlyClosed(part)) {
        largest = part;
        largestArea = area;
      }
    }
  }
  return largest;
}

function findClosedLoops(flat: readonly number[]): number[][] {
  const { loops, rest } = cutCrossings(samplePoints(flat));
  const nearlyClosed = closeByProximity(rest);
  if (nearlyClosed) loops.push(nearlyClosed);

  const largest = Math.max(0, ...loops.map(areaOf));
  return loops
    .filter((loop) => {
      const { minX, minY, maxX, maxY } = extentOf(loop);
      return (
        Math.min(maxX - minX, maxY - minY) >= MIN_LOOP_SIDE_PX &&
        areaOf(loop) >= largest * MIN_RELATIVE_AREA
      );
    })
    .map((loop) => loop.flatMap(({ x, y }) => [x, y]));
}

const cache = new WeakMap<readonly number[], number[][]>();

/**
 * Closed areas of a flat [x0, y0, x1, y1, ...] stroke, as flat polygons.
 * Cached per points array, which the scene replaces whenever a stroke changes.
 */
export function closedLoops(points: readonly number[]): number[][] {
  let loops = cache.get(points);
  if (!loops) {
    loops = findClosedLoops(points);
    cache.set(points, loops);
  }
  return loops;
}

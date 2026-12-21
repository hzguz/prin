/**
 * Automatic placement of note labels.
 *
 * Every candidate position is scored and the cheapest wins: next to its mark,
 * inside the image, away from other marks and labels, and over the emptiest
 * pixels available. When nothing inside the image is acceptable the layout
 * reports how much extra room it needs instead of covering the content.
 *
 * A spot is chosen once, with space for the text to grow, and then kept: text
 * grows from a fixed anchor and only moves again when the spot stops working.
 *
 * Pure geometry: text measurement and image analysis are injected.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Size {
  width: number;
  height: number;
}

export interface MeasuredText extends Size {
  /** Wrapped lines; the size covers them plus the label padding. */
  lines: string[];
}

export type LabelSide = 'below' | 'above' | 'right' | 'left' | 'free' | 'pinned';

export interface NoteInput {
  id: string;
  mark: Box;
  /** Text to lay out; an empty string means the note has no label. */
  text: string;
  fontSize: number;
  strokeWidth: number;
  /** Text still being typed, so the spot needs space for more of it. */
  isEditing?: boolean;
  /** Label position relative to the mark, once the user has dragged it. */
  pinnedOffset: { x: number; y: number } | null;
}

/** Connector from mark to label, as [x1, y1, x2, y2]. */
type Leader = [number, number, number, number];

export interface NoteLabel extends Box {
  fontSize: number;
  lines: string[];
  side: LabelSide;
  /** Connector from mark to label, when the two are not adjacent. */
  leader: Leader | null;
}

/** The spot chosen for a label, independent of how much text is in it. */
export interface Placement {
  side: LabelSide;
  /** Edge of the mark the label lines up with. */
  align: 'start' | 'end';
  fontSize: number;
  /** Longest line allowed, in em. */
  lineEm: number;
  /** Area a free label may slide within, relative to its mark. */
  lane: { x: number; y: number; width: number } | null;
  /** Collisions accepted when the spot was chosen. */
  collision: number;
  /** False when no good spot existed; retried once the frame changes. */
  isSettled: boolean;
  frame: Size;
}

/** Extra pixels needed around the image. `top` is the alternative to `bottom`. */
export interface RoomRequest {
  right: number;
  bottom: number;
  top: number;
}

export interface NoteLayoutInput {
  notes: NoteInput[];
  /** Other annotations a label should not cover. */
  obstacles: Box[];
  /** Numbers already tie marks to labels, so connectors may be left out. */
  isNumbered?: boolean;
  /** Areas no label may cover, such as the number badges. */
  reserved?: Box[];
  frame: Size;
  /** Part of the frame showing the screenshot; the rest is added margin. */
  content: Box;
  measure: (text: string, fontSize: number, maxWidth: number) => MeasuredText;
  /** Visual busyness under a box, 0 (flat) to 1 (dense). */
  detailAt: (box: Box) => number;
  /** Spots from the last layout, kept for as long as they work. */
  previous?: ReadonlyMap<string, Placement>;
}

export interface NoteLayoutResult {
  labels: Map<string, NoteLabel>;
  placements: Map<string, Placement>;
  room: RoomRequest | null;
}

/** Font reductions tried when full size does not fit, with their cost. */
const FONT_SCALES = [
  { scale: 1, cost: 0 },
  { scale: 0.85, cost: 6 },
  { scale: 0.7, cost: 14 },
  { scale: 0.55, cost: 50 },
] as const;
const SMALLEST_SCALE = 0.45;

/** Line lengths tried, in em, with their cost. */
const LINE_WIDTHS = [
  // The whole capture first: long notes stay in as few lines as possible.
  { em: Infinity, cost: 0 },
  { em: 34, cost: 1 },
  { em: 24, cost: 2 },
  { em: 16, cost: 3 },
  { em: 10, cost: 6 },
] as const;
/** Lines of space kept free for a text being typed, with the cost of having none. */
const HEADROOM = [
  { lines: 1, cost: 0 },
  { lines: 0, cost: 10 },
] as const;
const NO_HEADROOM = { lines: 0, cost: 0 } as const;
const NARROWEST_LINE_EM = 16;
/** Lines a label may take beside its mark before using all its space. */
const MAX_COLUMN_LINES = 3;

const MARGIN_EM = 0.4;
const GAP_EM = 0.35;

const SIDE_COST = { below: 0, above: 1.5, right: 2, left: 3 } as const;
const ALTERNATE_ALIGN_COST = 0.5;
const SAME_SIDE_BONUS = 3;
/** New collisions a kept label tolerates; sitting inside a grouping is fine. */
const COLLISION_TOLERANCE = 8;
const DETAIL_COST = 60;
/** Keeps a uniformly busy capture, such as a photo, from always needing room. */
const MAX_DETAIL_COST = 38;
const FREE_BASE_COST = 16;
const FREE_DISTANCE_COST = 40;
/** Beyond this cost the label would hide content, so ask for room instead. */
const ROOM_THRESHOLD = 45;
/** Overlaps smaller than this are touching edges, not collisions. */
const OVERLAP_TOLERANCE = 0.005;
const SCAN_COLUMNS = 12;
const SCAN_ROWS = 10;

/** Space to look for: the text itself, or a lane it can grow in. */
interface PlannedSize extends Size {
  fontSize: number;
  lineEm: number;
  cost: number;
}

interface Candidate {
  box: Box;
  side: LabelSide;
  align: Placement['align'];
  size: PlannedSize;
  cost: number;
}

interface Choice {
  candidate: Candidate | null;
  cost: number;
  collision: number;
}

/** Spacing for one note, derived from its type size. */
interface Spacing {
  margin: number;
  gap: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function contains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** Intersection area relative to the smaller box, 0..1. */
function overlapRatio(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  return (width * height) / Math.min(a.width * a.height, b.width * b.height);
}

function gapBetween(a: Box, b: Box): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
  return Math.hypot(dx, dy);
}

/** Endpoints joining two spans on one axis, centred on any shared stretch. */
function connectAxis(from: number, fromSize: number, to: number, toSize: number) {
  if (to >= from + fromSize) return [from + fromSize, to];
  if (to + toSize <= from) return [from, to + toSize];
  const middle = (Math.max(from, to) + Math.min(from + fromSize, to + toSize)) / 2;
  return [middle, middle];
}

function connect(mark: Box, label: Box): [number, number, number, number] {
  const [startX, endX] = connectAxis(mark.x, mark.width, label.x, label.width);
  const [startY, endY] = connectAxis(mark.y, mark.height, label.y, label.height);
  return [startX, startY, endX, endY];
}

/** The visible extent of a mark: distances count from its outline. */
function outlineOf(note: NoteInput): Box {
  return {
    x: note.mark.x - note.strokeWidth / 2,
    y: note.mark.y - note.strokeWidth / 2,
    width: note.mark.width + note.strokeWidth,
    height: note.mark.height + note.strokeWidth,
  };
}

function collisionCost(box: Box, target: Box, otherMarks: Box[], placed: Box[]): number {
  let cost = 0;

  const ownOverlap = overlapRatio(box, target);
  if (ownOverlap > OVERLAP_TOLERANCE) cost += 30 + 30 * ownOverlap;

  for (const other of otherMarks) {
    const overlap = overlapRatio(box, other);
    if (overlap <= OVERLAP_TOLERANCE) continue;
    // A mark drawn around this one is a grouping, not something to avoid, as
    // long as the label does not cut across its outline.
    if (contains(other, target)) cost += contains(other, box) ? 8 : 30;
    else cost += 15 + 50 * overlap;
  }

  for (const label of placed) {
    const overlap = overlapRatio(box, label);
    if (overlap > OVERLAP_TOLERANCE) cost += 100 + 100 * overlap;
  }

  return cost;
}

/** Every distinct size worth trying that fits inside the frame. */
function sizeOptions(note: NoteInput, input: NoteLayoutInput, margin: number): PlannedSize[] {
  const maxWidth = input.frame.width - margin * 2;
  const maxHeight = input.frame.height - margin * 2;
  const options: PlannedSize[] = [];

  for (const { scale, cost: scaleCost } of FONT_SCALES) {
    const fontSize = note.fontSize * scale;
    const seen = new Set<string>();
    for (const { em: lineEm, cost: widthCost } of LINE_WIDTHS) {
      const lineWidth = Math.min(maxWidth, lineEm * fontSize);
      const text = input.measure(note.text, fontSize, lineWidth);
      const width = note.isEditing ? Math.max(lineWidth, text.width) : text.width;
      for (const headroom of note.isEditing ? HEADROOM : [NO_HEADROOM]) {
        const height = text.height + headroom.lines * lineHeightOf(text);
        const key = `${width}x${height}`;
        if (seen.has(key) || width > maxWidth || height > maxHeight) continue;
        seen.add(key);
        const cost = scaleCost + widthCost + headroom.cost;
        options.push({ width, height, fontSize, lineEm, cost });
      }
    }
  }
  return options;
}

/** Close enough for reserving space: includes a share of the padding. */
function lineHeightOf(text: MeasuredText): number {
  return text.height / Math.max(1, text.lines.length);
}

/** Positions touching the mark on each of its four sides. */
function adjacentCandidates(
  size: PlannedSize,
  target: Box,
  frame: Size,
  { margin, gap }: Spacing,
): Candidate[] {
  const { width, height } = size;
  const maxX = frame.width - width - margin;
  const maxY = frame.height - height - margin;
  const right = target.x + target.width;
  const bottom = target.y + target.height;
  const columns = [target.x, right - width].map((x) => clamp(x, margin, maxX));
  const row = clamp(target.y, margin, maxY);

  const candidates: Candidate[] = [];
  const add = (side: keyof typeof SIDE_COST, x: number, y: number, alternate: number) => {
    if (x < margin || y < margin || x > maxX || y > maxY) return;
    const cost = size.cost + SIDE_COST[side] + alternate * ALTERNATE_ALIGN_COST;
    const align = alternate ? 'end' : 'start';
    candidates.push({ side, align, size, cost, box: { x, y, width, height } });
  };

  columns.forEach((x, alternate) => {
    add('below', x, bottom + gap, alternate);
    add('above', x, target.y - gap - height, alternate);
  });
  add('right', right + gap, row, 0);
  add('left', target.x - gap - width, row, 0);
  return candidates;
}

/** Positions anywhere in the frame, for when every spot by the mark is taken. */
function freeCandidates(
  size: PlannedSize,
  target: Box,
  frame: Size,
  { margin }: Spacing,
): Candidate[] {
  const { width, height } = size;
  const spanX = frame.width - width - margin * 2;
  const spanY = frame.height - height - margin * 2;
  const diagonal = Math.hypot(frame.width, frame.height);
  const columns = [
    clamp(target.x, margin, margin + spanX),
    ...Array.from({ length: SCAN_COLUMNS }, (_, i) => margin + (spanX * i) / (SCAN_COLUMNS - 1)),
  ];
  const rows = Array.from({ length: SCAN_ROWS }, (_, i) => margin + (spanY * i) / (SCAN_ROWS - 1));

  return rows.flatMap((y) =>
    columns.map((x): Candidate => {
      const box = { x, y, width, height };
      const distance = Math.min(1, gapBetween(target, box) / diagonal);
      return {
        side: 'free',
        align: 'start',
        size,
        box,
        cost: size.cost + FREE_BASE_COST + FREE_DISTANCE_COST * distance,
      };
    }),
  );
}

function pickCheapest(
  candidates: Candidate[],
  score: (candidate: Candidate) => Omit<Choice, 'candidate'>,
): Choice {
  let best: Choice = { candidate: null, cost: Infinity, collision: 0 };
  for (const candidate of candidates) {
    // Collisions only ever add cost, so a worse start cannot win.
    if (candidate.cost - SAME_SIDE_BONUS >= best.cost) continue;
    const scored = score(candidate);
    if (scored.cost < best.cost) best = { candidate, ...scored };
  }
  return best;
}

/** Square root: covering even one small control matters more than its area. */
function detailCost(detail: number): number {
  return Math.min(MAX_DETAIL_COST, DETAIL_COST * Math.sqrt(detail));
}

function marksAround(note: NoteInput, input: NoteLayoutInput): Box[] {
  return [
    ...input.obstacles,
    ...input.notes.filter((other) => other.id !== note.id).map((other) => other.mark),
  ];
}

/** Finds the best automatic position, near the mark first, then anywhere. */
function chooseCandidate(
  note: NoteInput,
  input: NoteLayoutInput,
  sizes: PlannedSize[],
  placed: Box[],
  spacing: Spacing,
): Choice {
  const target = outlineOf(note);
  const otherMarks = marksAround(note, input);
  const previousSide = input.previous?.get(note.id)?.side;
  const score = (candidate: Candidate) => {
    const collision = collisionCost(candidate.box, target, otherMarks, placed);
    const isSameSide = candidate.side === previousSide && candidate.side !== 'free';
    const cost =
      candidate.cost +
      collision +
      detailCost(input.detailAt(candidate.box)) -
      (isSameSide ? SAME_SIDE_BONUS : 0);
    return { cost, collision };
  };

  const adjacent = pickCheapest(
    sizes.flatMap((size) => adjacentCandidates(size, target, input.frame, spacing)),
    score,
  );
  if (adjacent.cost <= FREE_BASE_COST) return adjacent;

  const free = pickCheapest(
    sizes.flatMap((size) => freeCandidates(size, target, input.frame, spacing)),
    score,
  );
  return free.cost < adjacent.cost ? free : adjacent;
}

/** Room that would let the label sit in a margin outside the screenshot. */
function requestRoom(
  note: NoteInput,
  { frame, content, measure }: NoteLayoutInput,
  placed: Box[],
  margin: number,
): RoomRequest {
  const lineWidth = Math.max(frame.width - margin * 2, NARROWEST_LINE_EM * note.fontSize);
  const text = measure(note.text, note.fontSize, lineWidth);
  const { width } = text;
  // One line ahead of the typing, so the margin is there before it is needed.
  const height = text.height + (note.isEditing ? lineHeightOf(text) : 0);

  // Labels already sitting in the margin push the next one further out.
  const contentBottom = content.y + content.height;
  let lowest = contentBottom;
  let highest = content.y;
  for (const label of placed) {
    if (label.y >= contentBottom) lowest = Math.max(lowest, label.y + label.height);
    if (label.y + label.height <= content.y) highest = Math.min(highest, label.y);
  }

  return {
    right: Math.max(0, width + margin * 2 - frame.width),
    bottom: Math.max(0, lowest + height + margin * 2 - frame.height),
    top: Math.max(0, height + margin * 2 - highest),
  };
}

/** Turns a winning candidate into a spot that can outlive the current text. */
function placementOf({ candidate, cost, collision }: Choice, note: NoteInput, frame: Size) {
  if (!candidate) return null;
  const { side, align, size, box } = candidate;
  const placement: Placement = {
    side,
    align,
    fontSize: size.fontSize,
    lineEm: size.lineEm,
    lane:
      side === 'free'
        ? {
            x: box.x - note.mark.x,
            y: box.y - note.mark.y,
            // A full-width lane keeps up with the margin as it widens.
            width: size.lineEm === Infinity && note.isEditing ? Infinity : box.width,
          }
        : null,
    collision,
    isSettled: cost <= ROOM_THRESHOLD,
    frame: { width: frame.width, height: frame.height },
  };
  return placement;
}

/** Horizontal space a spot offers, from the frame or its neighbours. */
function laneOf(
  { side, align, lane, lineEm, fontSize }: Placement,
  note: NoteInput,
  frame: Size,
  { margin, gap }: Spacing,
): { x: number; width: number } {
  const target = outlineOf(note);
  const limit = frame.width - margin;
  const lineWidth = Math.max(1, Math.min(limit - margin, lineEm * fontSize));

  if (side === 'right') {
    const x = target.x + target.width + gap;
    return { x, width: Math.max(1, Math.min(lineWidth, limit - x)) };
  }
  if (side === 'left') {
    const right = target.x - gap;
    const width = Math.max(1, Math.min(lineWidth, right - margin));
    return { x: right - width, width };
  }
  if (side === 'free' && lane) {
    const width = Math.min(limit - margin, Math.max(1, lane.width));
    return { x: clamp(note.mark.x + lane.x, margin, limit - width), width };
  }
  const start = align === 'start' ? target.x : target.x + target.width - lineWidth;
  return { x: clamp(start, margin, limit - lineWidth), width: lineWidth };
}

/**
 * Fits the text into its spot without moving it sideways while it is typed.
 *
 * Lines start at a fixed edge close to the mark. Only a text that grows past a
 * few lines there spreads over the whole lane, in a single step.
 */
function fitText(
  placement: Placement,
  note: NoteInput,
  { frame, measure }: NoteLayoutInput,
  spacing: Spacing,
): { text: MeasuredText; x: number; width: number } {
  const { side, align, fontSize } = placement;
  const target = outlineOf(note);
  const lane = laneOf(placement, note, frame, spacing);
  const laneRight = lane.x + lane.width;
  const narrowest = Math.min(lane.width, NARROWEST_LINE_EM * fontSize);
  const growsLeft = side === 'left' || align === 'end';

  let start = clamp(growsLeft ? laneRight : target.x, lane.x, laneRight - narrowest);
  let text = measure(note.text, fontSize, laneRight - start);
  if (text.lines.length > MAX_COLUMN_LINES && start > lane.x) {
    start = lane.x;
    text = measure(note.text, fontSize, lane.width);
  }

  // The label hugs its text beside the mark, unless that would shift the
  // first letter while more is being typed.
  const hugged = growsLeft ? laneRight - text.width : target.x;
  const x = clamp(hugged, start, Math.max(start, laneRight - text.width));
  if (!note.isEditing || x === start) return { text, x, width: text.width };
  return { text, x: start, width: Math.max(text.width, narrowest) };
}

interface PlacedLabel {
  placement: Placement;
  text: MeasuredText;
  box: Box;
}

function fillPlacement(
  placement: Placement,
  note: NoteInput,
  input: NoteLayoutInput,
  spacing: Spacing,
): PlacedLabel {
  if (note.pinnedOffset) return fillPinned(placement, note, note.pinnedOffset, input, spacing);

  const { frame } = input;
  const { margin, gap } = spacing;
  const target = outlineOf(note);
  const { text, x, width } = fitText(placement, note, input, spacing);
  const { height } = text;
  const inFrame = (y: number) => clamp(y, margin, frame.height - height - margin);
  const y = {
    below: target.y + target.height + gap,
    above: target.y - gap - height,
    right: inFrame(target.y),
    left: inFrame(target.y),
    free: inFrame(note.mark.y + (placement.lane?.y ?? 0)),
    pinned: 0,
  }[placement.side];
  return { placement, text, box: { x, y, width, height } };
}

/** Keeps a hand-placed label where the user put it, but always in frame. */
function fillPinned(
  placement: Placement,
  note: NoteInput,
  offset: { x: number; y: number },
  { frame, measure }: NoteLayoutInput,
  { margin }: Spacing,
): PlacedLabel {
  const { fontSize, lineEm } = placement;
  const maxWidth = Math.max(1, frame.width - margin * 2);
  const text = measure(note.text, fontSize, Math.min(maxWidth, lineEm * fontSize));
  const { width, height } = text;
  const box = {
    x: clamp(note.mark.x + offset.x, margin, frame.width - width - margin),
    y: clamp(note.mark.y + offset.y, margin, frame.height - height - margin),
    width,
    height,
  };
  return { placement, text, box };
}

/** The label in its previous spot, or null when that no longer works. */
function keepPlacement(
  note: NoteInput,
  input: NoteLayoutInput,
  placed: Box[],
  spacing: Spacing,
): PlacedLabel | null {
  const previous = input.previous?.get(note.id);
  if (!previous || previous.side === 'pinned') return null;
  const { frame } = input;
  const isSameFrame =
    previous.frame.width === frame.width && previous.frame.height === frame.height;
  if (!previous.isSettled && !isSameFrame) return null;

  const label = fillPlacement(previous, note, input, spacing);
  if (!contains({ x: 0, y: 0, ...frame }, label.box)) return null;
  if (!previous.isSettled) return label;

  const collision = collisionCost(label.box, outlineOf(note), marksAround(note, input), placed);
  return collision <= previous.collision + COLLISION_TOLERANCE ? label : null;
}

/** Margin for the next line of a label that already reaches outside the content. */
function requestNextLine(
  label: PlacedLabel,
  note: NoteInput,
  input: NoteLayoutInput,
  placed: Box[],
  margin: number,
): RoomRequest | null {
  const { content, frame } = input;
  const { box, text } = label;
  const isBelow = box.y + box.height > content.y + content.height;
  const isAbove = !isBelow && box.y < content.y;
  if (!note.isEditing || (!isBelow && !isAbove)) return null;

  const needed = lineHeightOf(text) + margin;
  const spare = isBelow ? frame.height - box.y - box.height : box.y;
  const right = text.lines.length > 1 ? requestRoom(note, input, placed, margin).right : 0;
  const missing = Math.max(0, needed - spare);
  if (missing === 0 && right === 0) return null;
  // The opposite side is ruled out: the label must not change ends mid-word.
  return {
    right,
    bottom: isBelow ? missing : Infinity,
    top: isBelow ? Infinity : missing,
  };
}

/** Last resort while nothing fits: the smallest type, in the corner. */
function fallbackPlacement(note: NoteInput, frame: Size, margin: number): Placement {
  return {
    side: 'free',
    align: 'start',
    fontSize: note.fontSize * SMALLEST_SCALE,
    lineEm: Infinity,
    lane: { x: margin - note.mark.x, y: margin - note.mark.y, width: Infinity },
    collision: 0,
    isSettled: false,
    frame: { width: frame.width, height: frame.height },
  };
}

/** Keeps the shape a label had before it was dragged. */
function pinnedPlacement(note: NoteInput, input: NoteLayoutInput): Placement {
  const { lineEm, fontSize } = input.previous?.get(note.id) ?? {
    lineEm: Infinity,
    fontSize: note.fontSize,
  };
  return { ...fallbackPlacement(note, input.frame, 0), side: 'pinned', lineEm, fontSize };
}

function placeLabel(
  note: NoteInput,
  input: NoteLayoutInput,
  placed: Box[],
  spacing: Spacing,
): PlacedLabel {
  if (note.pinnedOffset) {
    return fillPlacement(pinnedPlacement(note, input), note, input, spacing);
  }
  const kept = keepPlacement(note, input, placed, spacing);
  if (kept) return kept;

  const sizes = sizeOptions(note, input, spacing.margin);
  const choice = chooseCandidate(note, input, sizes, placed, spacing);
  const placement =
    placementOf(choice, note, input.frame) ?? fallbackPlacement(note, input.frame, spacing.margin);
  return fillPlacement(placement, note, input, spacing);
}

/** Whether a segment passes through a box (Liang-Barsky clipping). */
function crossesBox([x1, y1, x2, y2]: Leader, box: Box): boolean {
  const deltaX = x2 - x1;
  const deltaY = y2 - y1;
  let enter = 0;
  let exit = 1;
  const edges = [
    [-deltaX, x1 - box.x],
    [deltaX, box.x + box.width - x1],
    [-deltaY, y1 - box.y],
    [deltaY, box.y + box.height - y1],
  ];
  for (const [direction, distance] of edges) {
    if (direction === 0) {
      if (distance < 0) return false;
    } else if (direction < 0) {
      enter = Math.max(enter, distance / direction);
    } else {
      exit = Math.min(exit, distance / direction);
    }
  }
  return enter < exit;
}

/** Drops connectors that would strike through other annotations. */
function dropCrossingLeaders(labels: Map<string, NoteLabel>, input: NoteLayoutInput): void {
  for (const [id, label] of labels) {
    const { leader } = label;
    if (!leader) continue;
    const others = [
      ...input.obstacles,
      ...input.notes.filter((note) => note.id !== id).map((note) => note.mark),
      ...[...labels].filter(([otherId]) => otherId !== id).map(([, other]) => other),
    ];
    if (others.some((box) => crossesBox(leader, box))) labels.set(id, { ...label, leader: null });
  }
}

/** Lays out every note label, in order, around the ones already placed. */
export function layoutNotes(input: NoteLayoutInput): NoteLayoutResult {
  const labels = new Map<string, NoteLabel>();
  const placements = new Map<string, Placement>();
  const placed: Box[] = [...(input.reserved ?? [])];
  let room: RoomRequest | null = null;

  for (const note of input.notes) {
    if (note.text.length === 0) continue;

    const spacing = { margin: note.fontSize * MARGIN_EM, gap: note.fontSize * GAP_EM };
    const label = placeLabel(note, input, placed, spacing);
    const { placement, text, box } = label;

    if (placement.side !== 'pinned') {
      room ??= placement.isSettled
        ? requestNextLine(label, note, input, placed, spacing.margin)
        : requestRoom(note, input, placed, spacing.margin);
    }

    const target = outlineOf(note);
    placed.push(box);
    placements.set(note.id, placement);
    labels.set(note.id, {
      ...box,
      fontSize: placement.fontSize,
      lines: text.lines,
      side: placement.side,
      leader: gapBetween(target, box) > spacing.gap * 2 ? connect(target, box) : null,
    });
  }

  if (input.isNumbered) dropCrossingLeaders(labels, input);
  return { labels, placements, room };
}

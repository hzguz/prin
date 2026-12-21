import { describe, expect, it } from 'vitest';
import { Box, MeasuredText, NoteInput, NoteLayoutInput, layoutNotes } from './noteLayout';

/** Monospaced stand-in for real text measurement: 0.5em per character. */
function measure(text: string, fontSize: number, maxWidth: number): MeasuredText {
  const perLine = Math.max(1, Math.floor(maxWidth / (fontSize * 0.5)));
  const lines: string[] = [];
  for (let index = 0; index < text.length; index += perLine) {
    lines.push(text.slice(index, index + perLine));
  }
  const widest = Math.max(...lines.map((line) => line.length));
  return { width: widest * fontSize * 0.5, height: lines.length * fontSize * 1.5, lines };
}

function note(id: string, mark: Box, text = 'short note'): NoteInput {
  return { id, mark, text, fontSize: 20, strokeWidth: 2, pinnedOffset: null };
}

function layout(notes: NoteInput[], overrides: Partial<NoteLayoutInput> = {}) {
  const frame = overrides.frame ?? { width: 1000, height: 600 };
  return layoutNotes({
    notes,
    obstacles: [],
    frame,
    content: { x: 0, y: 0, ...frame },
    measure,
    detailAt: () => 0,
    ...overrides,
  });
}

function intersects(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  );
}

function isInside(box: Box, frame: { width: number; height: number }): boolean {
  return (
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= frame.width &&
    box.y + box.height <= frame.height
  );
}

const frame = { width: 1000, height: 600 };

describe('layoutNotes', () => {
  it('puts the label right below its mark when there is space', () => {
    const { labels, room } = layout([note('a', { x: 100, y: 100, width: 200, height: 100 })]);
    const label = labels.get('a')!;
    expect(label.side).toBe('below');
    expect(label.y).toBeGreaterThan(200);
    expect(label.leader).toBeNull();
    expect(room).toBeNull();
  });

  it('moves above a mark that touches the bottom edge', () => {
    const { labels } = layout([note('a', { x: 100, y: 480, width: 200, height: 115 })]);
    expect(labels.get('a')!.side).toBe('above');
  });

  it('keeps long text inside the image from any corner', () => {
    const text = 'x'.repeat(300);
    for (const [x, y] of [[0, 0], [900, 0], [0, 520], [900, 520]]) {
      const mark = { x, y, width: 100, height: 80 };
      const label = layout([note('a', mark, text)]).labels.get('a')!;
      expect(isInside(label, frame)).toBe(true);
      expect(intersects(label, mark)).toBe(false);
      expect(label.lines.join('')).toBe(text);
    }
  });

  it('never overlaps labels of neighbouring marks', () => {
    const notes = Array.from({ length: 6 }, (_, index) =>
      note(String(index), { x: 100 + index * 60, y: 250, width: 50, height: 50 }, 'a longer note'),
    );
    const boxes = [...layout(notes).labels.values()];
    boxes.forEach((box, index) =>
      boxes.slice(index + 1).forEach((other) => expect(intersects(box, other)).toBe(false)),
    );
  });

  it('avoids busy pixels when a flat side is free', () => {
    const { labels } = layout([note('a', { x: 300, y: 200, width: 200, height: 100 })], {
      detailAt: (box) => (box.y > 300 ? 1 : 0),
    });
    expect(labels.get('a')!.side).toBe('above');
  });

  it('asks for room when the mark fills the image, and uses it once granted', () => {
    const small = { width: 400, height: 120 };
    const notes = [note('a', { x: 5, y: 5, width: 390, height: 110 })];
    const { room } = layout(notes, { frame: small });
    expect(room!.bottom).toBeGreaterThan(0);

    const grown = { width: 400 + room!.right, height: 120 + room!.bottom };
    const after = layout(notes, { frame: grown, content: { x: 0, y: 0, ...small } });
    expect(after.room).toBeNull();
    expect(after.labels.get('a')!.y).toBeGreaterThanOrEqual(115);
  });

  it('starts beside its mark and spreads out once the text gets long', () => {
    const labelFor = (length: number) =>
      layout([note('a', { x: 600, y: 100, width: 200, height: 100 }, 'x'.repeat(length))]).labels.get(
        'a',
      )!;
    expect(labelFor(60).x).toBeCloseTo(599);
    expect(labelFor(150).lines).toHaveLength(2);
    expect(labelFor(150).x).toBeLessThan(20);
  });

  it('keeps labels off reserved areas', () => {
    const reserved = [{ x: 100, y: 200, width: 60, height: 60 }];
    const { labels } = layout([note('a', { x: 100, y: 100, width: 200, height: 100 })], {
      reserved,
    });
    expect(intersects(labels.get('a')!, reserved[0])).toBe(false);
  });

  it('widens a capture too narrow for a readable line', () => {
    const tiny = { width: 90, height: 40 };
    const notes = [note('a', { x: 2, y: 2, width: 86, height: 36 }, 'x'.repeat(80))];
    const { room } = layout(notes, { frame: tiny });
    expect(room!.right).toBeGreaterThan(0);

    const grown = { width: 90 + room!.right, height: 40 + room!.bottom };
    const after = layout(notes, { frame: grown, content: { x: 0, y: 0, ...tiny } });
    expect(after.room).toBeNull();
    expect(isInside(after.labels.get('a')!, grown)).toBe(true);
  });

  it('honours a dragged label but keeps it in frame', () => {
    const mark = { x: 100, y: 100, width: 100, height: 100 };
    const pinned = { ...note('a', mark), pinnedOffset: { x: 5000, y: 200 } };
    const label = layout([pinned]).labels.get('a')!;
    expect(label.side).toBe('pinned');
    expect(label.y).toBe(300);
    expect(isInside(label, frame)).toBe(true);
    expect(label.leader).not.toBeNull();
  });

  it('drops a numbered connector that would strike through something else', () => {
    const mark = { x: 100, y: 50, width: 100, height: 50 };
    const pinned = { ...note('a', mark), pinnedOffset: { x: 0, y: 400 } };
    const obstacles = [{ x: 50, y: 200, width: 300, height: 100 }];
    const leaderOf = (overrides: Partial<NoteLayoutInput>) =>
      layout([pinned], overrides).labels.get('a')!.leader;

    expect(leaderOf({ obstacles, isNumbered: true })).toBeNull();
    expect(leaderOf({ obstacles })).not.toBeNull();
    expect(leaderOf({ isNumbered: true })).not.toBeNull();
  });

  it('stays in its spot while text is typed, wherever the mark is', () => {
    // Content on the left, so spots differ in quality as the text grows.
    const detailAt = (box: Box) => (box.x < 450 ? 0.4 : 0);
    for (const x of [10, 300, 600, 860]) {
      for (const y of [10, 200, 400]) {
        let previous: NoteLayoutInput['previous'];
        const spots = new Set<string>();
        const lefts = new Set<number>();
        for (let length = 1; length <= 90; length += 1) {
          const typed = { ...note('a', { x, y, width: 120, height: 50 }, 'x'.repeat(length)) };
          const result = layout([{ ...typed, isEditing: true }], { detailAt, previous });
          const { side, fontSize, lineEm } = result.placements.get('a')!;
          spots.add([side, fontSize, lineEm].join());
          lefts.add(result.labels.get('a')!.x);
          previous = result.placements;
        }
        expect(spots.size).toBe(1);
        // At most one step sideways, when a long text spreads out.
        expect(lefts.size).toBeLessThanOrEqual(2);
      }
    }
  });

  it('grows the margin ahead of the text instead of shrinking the type', () => {
    const small = { width: 190, height: 75 };
    let frame = { ...small };
    let previous: NoteLayoutInput['previous'];
    const typed = { ...note('a', { x: 12, y: 8, width: 166, height: 58 }), isEditing: true };
    const tops = new Set<number>();
    for (let length = 1; length <= 100; length += 1) {
      const content = { x: 0, y: 0, ...small };
      const notes = [{ ...typed, text: 'x'.repeat(length) }];
      // Room is granted after each keystroke, as the capture window does.
      for (let pass = 0; pass < 5; pass += 1) {
        const result = layout(notes, { frame, content, previous });
        previous = result.placements;
        if (!result.room) break;
        frame = {
          width: frame.width + result.room.right,
          height: frame.height + result.room.bottom,
        };
      }
      const label = layout(notes, { frame, content, previous }).labels.get('a')!;
      expect(label.fontSize).toBe(20);
      tops.add(label.y);
    }
    expect(tops.size).toBe(1);
  });

  it('leaves a finished label alone when another note is added', () => {
    const first = note('a', { x: 100, y: 100, width: 200, height: 100 });
    const before = layout([first]);
    const second = note('b', { x: 600, y: 100, width: 200, height: 100 });
    const after = layout([first, second], { previous: before.placements });
    expect(after.labels.get('a')).toEqual(before.labels.get('a'));
  });

  it('moves a label once something is marked underneath it', () => {
    const first = note('a', { x: 100, y: 100, width: 200, height: 100 });
    const before = layout([first]);
    const covered = before.labels.get('a')!;
    const second = note('b', { ...covered, height: covered.height + 40 });
    const after = layout([first, second], { previous: before.placements });
    expect(intersects(after.labels.get('a')!, second.mark)).toBe(false);
  });

  it('gives no label to a note without text', () => {
    expect(layout([note('a', { x: 0, y: 0, width: 50, height: 50 }, '')]).labels.size).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { resolveMark } from './markGesture';

/** Samples part of an ellipse as a flat stroke. */
function arc(turns: number, radiusX = 100, radiusY = 50): number[] {
  const steps = 40;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = (step / steps) * turns * Math.PI * 2;
    return [200 + Math.cos(angle) * radiusX, 200 + Math.sin(angle) * radiusY];
  }).flat();
}

describe('resolveMark', () => {
  it('reads a straight drag as a rectangle between its ends', () => {
    expect(resolveMark([10, 20, 60, 50, 110, 80])).toMatchObject({
      shape: 'rect',
      x: 10,
      y: 20,
      width: 100,
      height: 60,
      isCurved: false,
    });
  });

  it('normalises a drag toward the top left', () => {
    expect(resolveMark([110, 80, 10, 20])).toMatchObject({ x: 10, y: 20, width: 100, height: 60 });
  });

  it('fits an ellipse to a hand-drawn circle, even left slightly open', () => {
    const mark = resolveMark(arc(0.93));
    expect(mark.shape).toBe('ellipse');
    expect(mark.width).toBeCloseTo(200, 0);
    expect(mark.height).toBeCloseTo(100, 0);
  });

  it('reads a hand-drawn box as a rectangle', () => {
    const mark = resolveMark([0, 0, 100, 0, 100, 60, 0, 60, 0, 4]);
    expect(mark).toMatchObject({ shape: 'rect', x: 0, y: 0, width: 100, height: 60 });
  });

  it('keeps a drag that shrinks back along its path as a rectangle', () => {
    expect(resolveMark([0, 0, 200, 200, 80, 82])).toMatchObject({
      shape: 'rect',
      width: 80,
      height: 82,
    });
  });

  it('does not mistake an L-shaped drag for a loop', () => {
    expect(resolveMark([0, 0, 100, 0, 100, 100])).toMatchObject({ shape: 'rect', width: 100 });
  });
});

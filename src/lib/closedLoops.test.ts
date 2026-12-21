import { describe, expect, it } from 'vitest';
import { closedLoops } from './closedLoops';

/** Samples `turns` of a circle as a flat stroke. */
function circle(centerX: number, centerY: number, radius: number, turns = 1): number[] {
  const steps = 60;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = (step / steps) * turns * Math.PI * 2;
    return [centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius];
  }).flat();
}

function widthOf(loop: number[]): number {
  const xs = loop.filter((_, index) => index % 2 === 0);
  return Math.max(...xs) - Math.min(...xs);
}

describe('closedLoops', () => {
  it('closes a stroke that ends near its start', () => {
    const loops = closedLoops(circle(200, 200, 100, 0.95));
    expect(loops).toHaveLength(1);
    expect(widthOf(loops[0])).toBeCloseTo(200, -1);
  });

  it('leaves open strokes alone', () => {
    expect(closedLoops([0, 0, 100, 100, 200, 0, 300, 100])).toEqual([]);
    expect(closedLoops(circle(200, 200, 100, 0.6))).toEqual([]);
    expect(closedLoops([5, 5])).toEqual([]);
  });

  it('ignores the tails past the point where the stroke crosses itself', () => {
    // A box whose first and last strokes overshoot far beyond the crossing.
    const loops = closedLoops([0, 100, 400, 100, 400, 300, 100, 300, 100, -200]);
    expect(loops).toHaveLength(1);
    expect(widthOf(loops[0])).toBeCloseTo(300, 0);
  });

  it('finds every area of a stroke that closes more than one', () => {
    const loops = closedLoops([
      ...circle(100, 100, 80, 1.05),
      500, 130,
      ...circle(500, 100, 80, 1.05),
    ]);
    expect(loops).toHaveLength(2);
  });

  it('closes a spiral that runs alongside its first turn', () => {
    const spiral = Array.from({ length: 80 }, (_, step) => {
      const angle = (step / 79) * 1.3 * Math.PI * 2;
      const radius = 100 + step * 0.3;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    }).flat();
    const loops = closedLoops(spiral);
    expect(loops).toHaveLength(1);
    expect(widthOf(loops[0])).toBeGreaterThan(190);
  });

  it('leaves a wavy line open', () => {
    const wave = Array.from({ length: 80 }, (_, step) => [step * 5, Math.sin(step / 4) * 30]);
    expect(closedLoops(wave.flat())).toEqual([]);
  });

  it('drops tiny accidental crossings', () => {
    expect(closedLoops([0, 0, 100, 0, 100, 10, 90, 10, 90, -200])).toEqual([]);
  });
});

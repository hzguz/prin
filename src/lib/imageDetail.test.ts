import { describe, expect, it } from 'vitest';
import { buildDetailMap } from './imageDetail';

describe('buildDetailMap', () => {
  it('scores a striped half as busy and a flat half as empty', () => {
    const size = 20;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size / 2; column += 2) {
        pixels.fill(0, (row * size + column) * 4, (row * size + column) * 4 + 3);
      }
    }
    // Scale 0.5: the analysed thumbnail is half the size of the image.
    const detailAt = buildDetailMap(pixels, size, size, 0.5);
    expect(detailAt({ x: 0, y: 0, width: 16, height: 40 })).toBe(1);
    expect(detailAt({ x: 22, y: 0, width: 16, height: 40 })).toBe(0);
    expect(detailAt({ x: 500, y: 500, width: 10, height: 10 })).toBe(0);
  });

  it('counts a solid block as content even though it has no edges inside', () => {
    const size = 20;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let row = 0; row < 8; row += 1) pixels.fill(60, row * size * 4, (row * size + 8) * 4);
    const detailAt = buildDetailMap(pixels, size, size, 1);
    expect(detailAt({ x: 1, y: 1, width: 5, height: 5 })).toBe(1);
    expect(detailAt({ x: 10, y: 10, width: 8, height: 8 })).toBe(0);
  });
});

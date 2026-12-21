import { describe, expect, it } from 'vitest';
import { COLOR_SWATCHES } from '../types/annotations';
import { contrastRatio, labelColors } from './color';

describe('labelColors', () => {
  it('reads clearly for every swatch', () => {
    for (const swatch of COLOR_SWATCHES) {
      const { background, ink } = labelColors(swatch);
      expect(contrastRatio(background, ink)).toBeGreaterThanOrEqual(7);
    }
  });

  it('keeps a colour that is already legible', () => {
    expect(labelColors('#000000').background).toBe('#000000');
  });

  it('survives a half-typed colour', () => {
    expect(labelColors('#ef4')).toEqual({ background: '#111114', ink: '#ffffff' });
  });
});

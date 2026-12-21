import { describe, expect, it } from 'vitest';
import { noteScale } from './noteScale';

describe('noteScale', () => {
  it('leaves ordinary captures alone', () => {
    expect(noteScale({ width: 800, height: 600 }, 1)).toBe(1);
  });

  it('follows the display scale so type looks the same size on screen', () => {
    expect(noteScale({ width: 800, height: 600 }, 1.5)).toBe(1.5);
  });

  it('compensates for the shrinking a large capture goes through', () => {
    expect(noteScale({ width: 3136, height: 1000 }, 1)).toBe(2);
    expect(noteScale({ width: 20000, height: 1000 }, 1)).toBe(3);
  });
});

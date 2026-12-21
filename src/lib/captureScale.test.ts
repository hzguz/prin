import { describe, expect, it } from 'vitest';
import { captureScale } from './captureScale';

describe('captureScale', () => {
  it('keeps the reported ratio outside macOS', () => {
    expect(captureScale({ naturalWidth: 1366 }, 1093, 1.25, false)).toBe(1.25);
  });

  it('measures the captured frame on macOS', () => {
    expect(captureScale({ naturalWidth: 3024 }, 1512, 2, true)).toBe(2);
    expect(captureScale({ naturalWidth: 1512 }, 1512, 2, true)).toBe(1);
  });

  it('falls back to the reported ratio before a frame or viewport exists', () => {
    expect(captureScale(null, 1512, 2, true)).toBe(2);
    expect(captureScale({ naturalWidth: 0 }, 1512, 2, true)).toBe(2);
    expect(captureScale({ naturalWidth: 3024 }, 0, 2, true)).toBe(2);
  });
});

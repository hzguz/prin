import { describe, expect, it } from 'vitest';
import { NO_ROOM, expandRegion, growRoom } from './captureRoom';

const viewport = { width: 1000, height: 800 };
const request = { right: 0, bottom: 60, top: 50 };

describe('growRoom', () => {
  it('grows downward first, converting to CSS pixels', () => {
    const region = { x: 100, y: 100, width: 300, height: 200 };
    const room = growRoom(region, NO_ROOM, request, viewport, 1.5);
    expect(room).toEqual({ ...NO_ROOM, bottom: 40 });
    expect(expandRegion(region, room).height).toBe(240);
  });

  it('grows upward when the region touches the bottom of the screen', () => {
    const region = { x: 100, y: 600, width: 300, height: 200 };
    expect(growRoom(region, NO_ROOM, request, viewport, 1)).toEqual({ ...NO_ROOM, top: 50 });
  });

  it('grows left when the region touches the right of the screen', () => {
    const region = { x: 900, y: 100, width: 100, height: 100 };
    const room = growRoom(region, NO_ROOM, { ...request, right: 80 }, viewport, 1);
    expect(room).toEqual({ ...NO_ROOM, bottom: 60, left: 80 });
  });

  it('returns the same room when a fullscreen capture has nothing to give', () => {
    const region = { x: 0, y: 0, width: 1000, height: 800 };
    expect(growRoom(region, NO_ROOM, request, viewport, 1)).toBe(NO_ROOM);
  });
});

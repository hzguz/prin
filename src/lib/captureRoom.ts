/**
 * Margin added around a capture when a note has nowhere to go inside it.
 *
 * The margin is blank rather than more of the screen: the user chose what the
 * capture shows, and widening it could reveal something left out on purpose.
 */

import type { RoomRequest } from './noteLayout';
import type { Rect, Viewport } from './toolbarPlacement';

/** Added margin per side, in CSS pixels. */
export interface CaptureRoom {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_ROOM: CaptureRoom = { top: 0, right: 0, bottom: 0, left: 0 };

export function expandRegion(region: Rect, room: CaptureRoom): Rect {
  return {
    x: region.x - room.left,
    y: region.y - room.top,
    width: region.width + room.left + room.right,
    height: region.height + room.top + room.bottom,
  };
}

/**
 * Grows the margin to satisfy a request, on whichever side the screen allows.
 * Returns the same object when the screen has no space left to give.
 */
export function growRoom(
  region: Rect,
  room: CaptureRoom,
  request: RoomRequest,
  viewport: Viewport,
  pixelRatio: number,
): CaptureRoom {
  const frame = expandRegion(region, room);
  const toCss = (pixels: number) => Math.ceil(pixels / pixelRatio);
  const right = toCss(request.right);
  const bottom = toCss(request.bottom);
  const top = toCss(request.top);
  const next = { ...room };

  if (frame.y + frame.height + bottom <= viewport.height) next.bottom += bottom;
  else if (frame.y - top >= 0) next.top += top;
  else return room;

  if (frame.x + frame.width + right <= viewport.width) next.right += right;
  else if (frame.x - right >= 0) next.left += right;
  else return room;

  const isUnchanged =
    next.top === room.top &&
    next.bottom === room.bottom &&
    next.left === room.left &&
    next.right === room.right;
  return isUnchanged ? room : next;
}

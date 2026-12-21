/** Typography shared by the note label, its editor and the layout. */

import Konva from 'konva';
import { MeasuredText } from '../../lib/noteLayout';

export const NOTE_FONT_FAMILY = 'Segoe UI, Arial, sans-serif';
export const NOTE_FONT_WEIGHT = 'bold';
export const NOTE_LINE_HEIGHT = 1.25;
/** Corner rounding of the label, relative to its type size. */
export const NOTE_CORNER_EM = 0.3;

const CACHE_LIMIT = 2000;

export function notePadding(fontSize: number): { x: number; y: number } {
  return { x: fontSize * 0.5, y: fontSize * 0.3 };
}

/** Space the note's number takes ahead of the text. */
export function noteNumberWidth(fontSize: number): number {
  return fontSize * 1.4;
}

let measuringNode: Konva.Text | null = null;
const cache = new Map<string, MeasuredText>();

/** Wraps text to a maximum outer width and reports the box that hugs it. */
export function measureNoteText(text: string, fontSize: number, maxWidth: number): MeasuredText {
  const key = `${fontSize}|${maxWidth}|${text}`;
  const cached = cache.get(key);
  if (cached) return cached;

  measuringNode ??= new Konva.Text({
    fontFamily: NOTE_FONT_FAMILY,
    fontStyle: NOTE_FONT_WEIGHT,
    lineHeight: NOTE_LINE_HEIGHT,
  });
  const padding = notePadding(fontSize);
  measuringNode.setAttrs({
    fontSize,
    text,
    width: Math.max(fontSize, maxWidth - padding.x * 2),
  });

  const lines = measuringNode.textArr.map((line) => line.text);
  const measured: MeasuredText = {
    // Spare pixels absorb the rounding gap between canvas and DOM text.
    width: Math.min(maxWidth, Math.ceil(measuringNode.getTextWidth()) + 2 + padding.x * 2),
    height: Math.max(1, lines.length) * fontSize * NOTE_LINE_HEIGHT + padding.y * 2,
    lines,
  };

  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, measured);
  return measured;
}

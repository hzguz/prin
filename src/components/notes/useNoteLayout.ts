/** Connects the pure note layout to the live scene. */

import { useEffect, useMemo, useRef } from 'react';
import { closedLoops } from '../../lib/closedLoops';
import { createDetailMap } from '../../lib/imageDetail';
import { Box, NoteLayoutResult, Placement, layoutNotes } from '../../lib/noteLayout';
import { noteScale } from '../../lib/noteScale';
import { Annotation, NoteAnnotation, TEXT_LINE_HEIGHT } from '../../types/annotations';
import { measureNoteText, noteNumberWidth } from './noteText';

interface NoteLayoutOptions {
  annotations: Annotation[];
  image: HTMLImageElement | HTMLCanvasElement;
  /** Screenshot area within the image, excluding added margin. */
  content: Box;
  /** Physical pixels per CSS pixel. */
  pixelRatio: number;
  editingId: string | null;
  /** Annotation still being drawn; labels ignore it until it is finished. */
  draftId: string | null;
  placeholder: string;
}

/** Numbered dot tying a mark to its label. */
export interface NoteBadge {
  number: number;
  x: number;
  y: number;
  radius: number;
}

export interface SceneNoteLayout extends NoteLayoutResult {
  /** Present only when there are several notes to tell apart. */
  badges: Map<string, NoteBadge>;
  /** Multiplier applied to note type and strokes for this capture. */
  scale: number;
}

const BADGE_RADIUS_EM = 0.65;
/** Where the top-left diagonal meets an ellipse, as a share of its box. */
const ELLIPSE_DIAGONAL = (1 - Math.SQRT1_2) / 2;

function boundsOfPoints(points: readonly number[], originX: number, originY: number): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < points.length; index += 2) {
    minX = Math.min(minX, points[index]);
    maxX = Math.max(maxX, points[index]);
    minY = Math.min(minY, points[index + 1]);
    maxY = Math.max(maxY, points[index + 1]);
  }
  return { x: originX + minX, y: originY + minY, width: maxX - minX, height: maxY - minY };
}

/** Bounds of annotations a label should avoid; sparse strokes are ignored. */
function obstacleBounds(annotation: Annotation): Box[] {
  switch (annotation.type) {
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'highlight':
      return [annotation];
    case 'pen':
      return closedLoops(annotation.points).map((loop) =>
        boundsOfPoints(loop, annotation.x, annotation.y),
      );
    case 'counter':
      return [
        {
          x: annotation.x - annotation.radius,
          y: annotation.y - annotation.radius,
          width: annotation.radius * 2,
          height: annotation.radius * 2,
        },
      ];
    case 'text':
      return [
        {
          x: annotation.x,
          y: annotation.y,
          width: annotation.width,
          height:
            annotation.text.split('\n').length * annotation.style.fontSize * TEXT_LINE_HEIGHT,
        },
      ];
    default:
      return [];
  }
}

/** Seats a badge on the top-left of a mark's outline, always in frame. */
function placeBadge(
  note: NoteAnnotation,
  number: number,
  scale: number,
  frame: { width: number; height: number },
): NoteBadge {
  const radius = note.style.fontSize * scale * BADGE_RADIUS_EM;
  const inset = note.shape === 'ellipse' ? ELLIPSE_DIAGONAL : 0;
  const clamp = (value: number, size: number) =>
    Math.max(radius * 1.1, Math.min(value, size - radius * 1.1));
  return {
    number,
    radius,
    x: clamp(note.x + note.width * inset, frame.width),
    y: clamp(note.y + note.height * inset, frame.height),
  };
}

export function useNoteLayout({
  annotations,
  image,
  content,
  pixelRatio,
  editingId,
  draftId,
  placeholder,
}: NoteLayoutOptions): SceneNoteLayout {
  const placementsRef = useRef<Map<string, Placement>>(new Map());
  const detailAt = useMemo(() => createDetailMap(image), [image]);
  const { x, y, width, height } = content;

  const layout = useMemo((): SceneNoteLayout => {
    const scale = noteScale({ width, height }, pixelRatio);
    const frame = { width: image.width, height: image.height };
    const settled = annotations.filter((item) => item.visible && item.id !== draftId);
    const notes = settled.filter((item): item is NoteAnnotation => item.type === 'note');
    const labelled = notes.filter((note) => note.text || note.id === editingId);

    const isNumbered = labelled.length > 1;
    // Reserved from the first note on, so a second one does not push it away.
    const badges = new Map(
      labelled.map((note, index) => [
        note.id,
        placeBadge(note, index + 1, scale, frame),
      ]),
    );

    const result = layoutNotes({
      notes: notes.map((note) => ({
        id: note.id,
        mark: note,
        text: note.text || (note.id === editingId ? placeholder : ''),
        fontSize: note.style.fontSize * scale,
        strokeWidth: note.style.strokeWidth * scale,
        isEditing: note.id === editingId,
        pinnedOffset: note.labelOffset,
      })),
      obstacles: settled.flatMap(obstacleBounds),
      isNumbered,
      reserved: [...badges.values()].map((badge) => ({
        x: badge.x - badge.radius,
        y: badge.y - badge.radius,
        width: badge.radius * 2,
        height: badge.radius * 2,
      })),
      frame,
      content: { x, y, width, height },
      measure: (text, fontSize, maxWidth) => {
        const numberWidth = isNumbered ? noteNumberWidth(fontSize) : 0;
        const measured = measureNoteText(text, fontSize, maxWidth - numberWidth);
        return { ...measured, width: measured.width + numberWidth };
      },
      detailAt,
      previous: placementsRef.current,
    });
    return { ...result, badges: isNumbered ? badges : new Map(), scale };
  }, [
    annotations,
    image,
    x,
    y,
    width,
    height,
    pixelRatio,
    editingId,
    draftId,
    placeholder,
    detailAt,
  ]);

  useEffect(() => {
    placementsRef.current = layout.placements;
  }, [layout]);

  return layout;
}

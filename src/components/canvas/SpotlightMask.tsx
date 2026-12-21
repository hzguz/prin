import { Ellipse, Layer, Line, Rect } from 'react-konva';
import { closedLoops } from '../../lib/closedLoops';
import {
  Annotation,
  EllipseAnnotation,
  NoteAnnotation,
  PenAnnotation,
  RectAnnotation,
} from '../../types/annotations';

type SpotlightAnnotation =
  | EllipseAnnotation
  | NoteAnnotation
  | PenAnnotation
  | (RectAnnotation & { type: 'rect' | 'highlight' });

interface SpotlightMaskProps {
  annotations: Annotation[];
  width: number;
  height: number;
}

/** Smoothing of a freehand opening, matching the stroke drawn around it. */
const PEN_TENSION = 0.4;

/** Closed annotations that can open a focus window through the mask. */
export function isSpotlightShape(annotation: Annotation): annotation is SpotlightAnnotation {
  if (!annotation.visible || !annotation.style.spotlight) return false;
  switch (annotation.type) {
    case 'rect':
    case 'ellipse':
    case 'highlight':
    case 'note':
      return annotation.width !== 0 && annotation.height !== 0;
    case 'pen':
      return closedLoops(annotation.points).length > 0;
    default:
      return false;
  }
}

/**
 * Darkens the screenshot once and opens a window through it for every focused
 * shape. One shared layer keeps any number of focuses equally bright, even
 * where they overlap.
 */
export function SpotlightMask({ annotations, width, height }: SpotlightMaskProps) {
  const shapes = annotations.filter(isSpotlightShape);
  if (shapes.length === 0) return null;

  return (
    <Layer listening={false}>
      <Rect width={width} height={height} fill="rgba(0, 0, 0, 0.62)" />
      {shapes.map((annotation) => (
        <FocusWindow key={annotation.id} annotation={annotation} />
      ))}
    </Layer>
  );
}

function FocusWindow({ annotation }: { annotation: SpotlightAnnotation }) {
  const eraseProps = {
    fill: '#000000',
    globalCompositeOperation: 'destination-out' as const,
    rotation: annotation.rotation,
  };

  if (annotation.type === 'pen') {
    return closedLoops(annotation.points).map((loop, index) => (
      <Line
        key={index}
        {...eraseProps}
        x={annotation.x}
        y={annotation.y}
        points={loop}
        tension={PEN_TENSION}
        closed
      />
    ));
  }

  // Drafts keep signed dimensions until the pointer is released.
  const x = Math.min(annotation.x, annotation.x + annotation.width);
  const y = Math.min(annotation.y, annotation.y + annotation.height);
  const width = Math.abs(annotation.width);
  const height = Math.abs(annotation.height);
  const isEllipse =
    annotation.type === 'ellipse' ||
    (annotation.type === 'note' && annotation.shape === 'ellipse');

  if (isEllipse) {
    return (
      <Ellipse
        {...eraseProps}
        x={x}
        y={y}
        radiusX={width / 2}
        radiusY={height / 2}
        offsetX={-width / 2}
        offsetY={-height / 2}
      />
    );
  }

  return (
    <Rect
      {...eraseProps}
      x={x}
      y={y}
      width={width}
      height={height}
      cornerRadius={annotation.style.cornerRadius}
    />
  );
}

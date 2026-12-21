/** Canvas rendering of a placed note label and its connector. */

import { Circle, Group, Line, Rect, Text } from 'react-konva';
import Konva from 'konva';
import { labelColors } from '../../lib/color';
import { NoteLabel } from '../../lib/noteLayout';
import { NoteAnnotation } from '../../types/annotations';
import {
  NOTE_CORNER_EM,
  NOTE_FONT_FAMILY,
  NOTE_FONT_WEIGHT,
  NOTE_LINE_HEIGHT,
  noteNumberWidth,
  notePadding,
} from './noteText';

/** Konva attribute carrying the owning note's id on a label group. */
export const NOTE_ID_ATTRIBUTE = 'noteId';

interface NoteLabelShapeProps {
  note: NoteAnnotation;
  label: NoteLabel;
  /** Shown when several notes need telling apart. */
  number?: number;
  /** Stroke of the connector, matching the mark. */
  strokeWidth: number;
  /** The DOM editor paints the text while editing; only the leader stays. */
  isEditing: boolean;
  isDraggable: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onEdit: (id: string) => void;
  onBeginGesture: () => void;
  onMove: (id: string, offset: { x: number; y: number }) => void;
  onCommit: () => void;
}

export function NoteLabelShape({
  note,
  label,
  number,
  strokeWidth,
  isEditing,
  isDraggable,
  onSelect,
  onEdit,
  onBeginGesture,
  onMove,
  onCommit,
}: NoteLabelShapeProps) {
  const color = note.style.strokeColor;
  const { background, ink } = labelColors(color);
  const padding = notePadding(label.fontSize);
  const numberWidth = number === undefined ? 0 : noteNumberWidth(label.fontSize);
  const textProps = {
    y: padding.y,
    fontSize: label.fontSize,
    fontFamily: NOTE_FONT_FAMILY,
    fontStyle: NOTE_FONT_WEIGHT,
    lineHeight: NOTE_LINE_HEIGHT,
    fill: ink,
    listening: false,
  };

  const reportMove = (event: Konva.KonvaEventObject<DragEvent>) =>
    onMove(note.id, { x: event.target.x() - note.x, y: event.target.y() - note.y });

  return (
    <>
      {label.leader && (
        <Group listening={false}>
          <Line
            points={label.leader}
            stroke={color}
            strokeWidth={strokeWidth}
            lineCap="round"
          />
          <Circle
            x={label.leader[0]}
            y={label.leader[1]}
            radius={strokeWidth * 1.5}
            fill={color}
          />
        </Group>
      )}

      {!isEditing && (
        <Group
          {...{ [NOTE_ID_ATTRIBUTE]: note.id }}
          x={label.x}
          y={label.y}
          draggable={isDraggable}
          onMouseDown={(event) => {
            if (!isDraggable) return;
            event.cancelBubble = true;
            onSelect(note.id, event.evt.shiftKey);
          }}
          onDblClick={() => onEdit(note.id)}
          onDragStart={onBeginGesture}
          onDragMove={reportMove}
          onDragEnd={(event) => {
            reportMove(event);
            onCommit();
          }}
        >
          <Rect
            width={label.width}
            height={label.height}
            cornerRadius={label.fontSize * NOTE_CORNER_EM}
            fill={background}
            shadowColor="#000000"
            shadowOpacity={0.28}
            shadowBlur={label.fontSize * 0.5}
            shadowOffsetY={label.fontSize * 0.1}
          />
          {number !== undefined && <Text {...textProps} x={padding.x} text={`${number}.`} />}
          <Text
            {...textProps}
            x={padding.x + numberWidth}
            text={label.lines.join('\n')}
            wrap="none"
          />
        </Group>
      )}
    </>
  );
}

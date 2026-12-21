/** Number on a mark, matching the one on its label. */

import { Circle, Group, Text } from 'react-konva';
import { labelColors } from '../../lib/color';
import { NOTE_FONT_FAMILY } from './noteText';
import type { NoteBadge } from './useNoteLayout';

interface NoteBadgeShapeProps {
  badge: NoteBadge;
  color: string;
}

export function NoteBadgeShape({ badge, color }: NoteBadgeShapeProps) {
  const { background, ink } = labelColors(color);
  const size = badge.radius * 2;
  return (
    <Group x={badge.x} y={badge.y} listening={false}>
      <Circle
        radius={badge.radius}
        fill={background}
        stroke="#ffffff"
        strokeWidth={badge.radius * 0.14}
      />
      <Text
        text={String(badge.number)}
        width={size}
        height={size}
        offsetX={badge.radius}
        offsetY={badge.radius}
        align="center"
        verticalAlign="middle"
        fontSize={badge.radius * 1.25}
        fontFamily={NOTE_FONT_FAMILY}
        fontStyle="bold"
        fill={ink}
      />
    </Group>
  );
}

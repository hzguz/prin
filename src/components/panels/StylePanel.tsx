/**
 * Every adjustable property of the current tool or selection.
 *
 * Rows derive from TOOL_PROPERTIES, so exposing a property on a tool needs no
 * change here.
 */

import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconArrowNarrowRight,
  IconArrowsHorizontal,
  IconBold,
  IconBorderCornerPill,
  IconBorderCornerRounded,
  IconBorderCornerSquare,
  IconItalic,
  IconLineDashed,
  IconMinus,
} from '@tabler/icons-react';
import { useI18n } from '../../i18n';
import { useEditorStore } from '../../store/editorStore';
import {
  AnnotationStyle,
  ArrowHead,
  LineStyle,
  StyleProperty,
  TextAlign,
  ToolId,
} from '../../types/annotations';
import { ColorField } from '../controls/ColorField';
import { NumberField } from '../controls/NumberField';
import { Switch } from '../controls/Switch';
import { ToggleGroup } from '../controls/ToggleGroup';

const ICON_PROPS = { size: 15, stroke: 1.75 } as const;
/** Backing colour given to a text box that has none yet. */
const DEFAULT_TEXT_BOX_FILL = '#111827';

interface StylePanelProps {
  tool: ToolId;
  style: AnnotationStyle;
  properties: readonly StyleProperty[];
}

export function StylePanel({ tool, style, properties }: StylePanelProps) {
  const applyStyle = useEditorStore((state) => state.applyStyle);
  const has = (property: StyleProperty) => properties.includes(property);

  return (
    <div className="flex w-72 flex-col gap-3 p-3.5">
      <ColorRows tool={tool} style={style} has={has} onApply={applyStyle} />
      <NumberRows style={style} has={has} />
      <OptionRows style={style} has={has} onApply={applyStyle} />
      <SwitchRows style={style} has={has} onApply={applyStyle} />
    </div>
  );
}

interface RowsProps {
  style: AnnotationStyle;
  has: (property: StyleProperty) => boolean;
  onApply: (patch: Partial<AnnotationStyle>) => void;
}

function ColorRows({ tool, style, has, onApply }: RowsProps & { tool: ToolId }) {
  const t = useI18n((state) => state.t);
  return (
    <>
      {has('strokeColor') && (
        <ColorField
          label={tool === 'text' ? t.toolbar.textColor : t.toolbar.strokeColor}
          value={style.strokeColor}
          onChange={(strokeColor) => onApply({ strokeColor })}
        />
      )}
      {has('fillColor') && (tool !== 'text' || style.textBox) && (
        <ColorField
          label={t.toolbar.fillColor}
          value={style.fillColor}
          allowTransparent
          onChange={(fillColor) => onApply({ fillColor })}
        />
      )}
    </>
  );
}

function NumberRows({ style, has }: Omit<RowsProps, 'onApply'>) {
  const applyTransient = useEditorStore((state) => state.applyStyleTransient);
  const onBegin = useEditorStore((state) => state.beginTransient);
  const onCommit = useEditorStore((state) => state.commitTransient);
  const t = useI18n((state) => state.t);
  const gesture = { onBegin, onCommit };

  return (
    <>
      {has('fontSize') && (
        <NumberField
          {...gesture}
          label={t.toolbar.fontSize}
          value={style.fontSize}
          min={8}
          max={200}
          sliderMax={80}
          onChange={(fontSize) => applyTransient({ fontSize })}
        />
      )}
      {has('strokeWidth') && (
        <NumberField
          {...gesture}
          label={t.toolbar.strokeWidth}
          value={style.strokeWidth}
          min={1}
          max={64}
          sliderMax={24}
          onChange={(strokeWidth) => applyTransient({ strokeWidth })}
        />
      )}
      {has('blurIntensity') && (
        <NumberField
          {...gesture}
          label={t.toolbar.blur}
          value={style.blurIntensity}
          min={2}
          max={40}
          onChange={(blurIntensity) => applyTransient({ blurIntensity })}
        />
      )}
      {has('opacity') && (
        <NumberField
          {...gesture}
          label={t.toolbar.opacity}
          value={Math.round(style.opacity * 100)}
          min={5}
          max={100}
          suffix="%"
          onChange={(percent) => applyTransient({ opacity: percent / 100 })}
        />
      )}
    </>
  );
}

function OptionRows({ style, has, onApply }: RowsProps) {
  const t = useI18n((state) => state.t);

  /** Builds mutually exclusive options for one style property. */
  const choices = <Value extends string | number>(
    current: Value,
    apply: (value: Value) => void,
    options: ReadonlyArray<readonly [Value, typeof IconMinus, string]>,
  ) =>
    options.map(([value, Icon, title]) => ({
      id: String(value),
      title,
      icon: <Icon {...ICON_PROPS} />,
      isActive: current === value,
      onClick: () => apply(value),
    }));

  return (
    <>
      {(has('fontWeight') || has('fontStyle')) && (
        <ToggleGroup
          label={t.toolbar.style}
          options={[
            {
              id: 'bold',
              title: t.toolbar.bold,
              icon: <IconBold {...ICON_PROPS} />,
              isActive: style.fontWeight === 'bold',
              onClick: () =>
                onApply({ fontWeight: style.fontWeight === 'bold' ? 'normal' : 'bold' }),
            },
            {
              id: 'italic',
              title: t.toolbar.italic,
              icon: <IconItalic {...ICON_PROPS} />,
              isActive: style.fontStyle === 'italic',
              onClick: () =>
                onApply({ fontStyle: style.fontStyle === 'italic' ? 'normal' : 'italic' }),
            },
          ]}
        />
      )}
      {has('textAlign') && (
        <ToggleGroup
          label={t.toolbar.align}
          options={choices<TextAlign>(style.textAlign, (textAlign) => onApply({ textAlign }), [
            ['left', IconAlignLeft, t.toolbar.alignLeft],
            ['center', IconAlignCenter, t.toolbar.alignCenter],
            ['right', IconAlignRight, t.toolbar.alignRight],
          ])}
        />
      )}
      {has('arrowHead') && (
        <ToggleGroup
          label={t.toolbar.arrowHead}
          options={choices<ArrowHead>(style.arrowHead, (arrowHead) => onApply({ arrowHead }), [
            ['none', IconMinus, t.toolbar.arrowNone],
            ['end', IconArrowNarrowRight, t.toolbar.arrowEnd],
            ['both', IconArrowsHorizontal, t.toolbar.arrowBoth],
          ])}
        />
      )}
      {has('lineStyle') && (
        <ToggleGroup
          label={t.toolbar.lineStyle}
          options={choices<LineStyle>(style.lineStyle, (lineStyle) => onApply({ lineStyle }), [
            ['solid', IconMinus, t.toolbar.lineSolid],
            ['dashed', IconLineDashed, t.toolbar.lineDashed],
          ])}
        />
      )}
      {has('cornerRadius') && (
        <ToggleGroup
          label={t.toolbar.corners}
          options={choices<number>(
            style.cornerRadius,
            (cornerRadius) => onApply({ cornerRadius }),
            [
              [0, IconBorderCornerSquare, t.toolbar.cornerSharp],
              [4, IconBorderCornerRounded, t.toolbar.cornerSoft],
              [16, IconBorderCornerPill, t.toolbar.cornerRound],
            ],
          )}
        />
      )}
    </>
  );
}

function SwitchRows({ style, has, onApply }: RowsProps) {
  const t = useI18n((state) => state.t);
  return (
    <>
      {has('textBox') && (
        <SwitchRow
          label={t.toolbar.textBox}
          checked={style.textBox}
          onChange={(textBox) =>
            onApply({
              textBox,
              ...(textBox && style.fillColor === 'transparent'
                ? { fillColor: DEFAULT_TEXT_BOX_FILL }
                : {}),
            })
          }
        />
      )}
      {has('shadow') && (
        <SwitchRow
          label={t.toolbar.shadow}
          checked={style.shadow}
          onChange={(shadow) => onApply({ shadow })}
        />
      )}
    </>
  );
}

interface SwitchRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SwitchRow({ label, checked, onChange }: SwitchRowProps) {
  return (
    <div className="flex h-7 items-center justify-between">
      <span className="text-xs text-content-secondary">{label}</span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

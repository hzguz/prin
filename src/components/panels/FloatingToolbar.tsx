/**
 * Toolbar anchored to the selection.
 *
 * One row: tools, the current style behind a single button, history, and the
 * ways out. Related shapes share a slot so the row stays short.
 */

import { useState } from 'react';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconChevronDown,
  IconCopy,
  IconDeviceFloppy,
  IconFocus2,
  IconGripVertical,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useI18n } from '../../i18n';
import { primaryModifierLabel } from '../../lib/platform';
import { useEditorStore } from '../../store/editorStore';
import { TOOL_PROPERTIES, ToolId } from '../../types/annotations';
import { TOOL_GROUPS, ToolDefinition } from '../../types/tools';
import { Popover } from '../controls/Popover';
import { StylePanel } from './StylePanel';

const ICON_PROPS = { size: 18, stroke: 1.75 } as const;

interface FloatingToolbarProps {
  onCopy: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDragPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => void;
}

export function FloatingToolbar({
  onCopy,
  onSave,
  onCancel,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerUp,
}: FloatingToolbarProps) {
  const hasSelection = useEditorStore((state) => state.selectedIds.length > 0);
  const removeSelected = useEditorStore((state) => state.removeSelected);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const canUndo = useEditorStore((state) => state.past.length > 0);
  const canRedo = useEditorStore((state) => state.future.length > 0);
  const t = useI18n((state) => state.t);
  const mod = primaryModifierLabel();

  return (
    <div
      role="toolbar"
      className="flex w-max items-center rounded-2xl border border-white/10 bg-surface-800 p-1.5 shadow-panel"
      // The toolbar is chrome: clicks here must never reach the canvas.
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        title={t.toolbar.dragToMove}
        aria-label={t.toolbar.moveToolbarAria}
        onPointerDown={onDragPointerDown}
        onPointerMove={onDragPointerMove}
        onPointerUp={onDragPointerUp}
        onPointerCancel={onDragPointerUp}
        className="flex h-9 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-content-muted transition-colors hover:text-content-primary active:cursor-grabbing"
      >
        <IconGripVertical size={15} stroke={1.75} />
      </button>

      <div className="flex gap-0.5">
        {TOOL_GROUPS.map((tools) => (
          <ToolSlot key={tools[0].id} tools={tools} />
        ))}
      </div>

      <StyleButton />
      <FocusButton />
      <Divider />

      <IconButton onClick={undo} disabled={!canUndo} title={t.toolbar.undo(mod)}>
        <IconArrowBackUp {...ICON_PROPS} />
      </IconButton>
      <IconButton onClick={redo} disabled={!canRedo} title={t.toolbar.redo(mod)}>
        <IconArrowForwardUp {...ICON_PROPS} />
      </IconButton>
      <IconButton onClick={removeSelected} disabled={!hasSelection} title={t.toolbar.delete}>
        <IconTrash {...ICON_PROPS} />
      </IconButton>

      <Divider />

      <IconButton onClick={onCancel} title={t.toolbar.cancel}>
        <IconX {...ICON_PROPS} />
      </IconButton>
      <IconButton onClick={onSave} title={t.toolbar.save(mod)}>
        <IconDeviceFloppy {...ICON_PROPS} />
      </IconButton>
      <button
        type="button"
        onClick={onCopy}
        title={t.toolbar.copyWithEnter(mod)}
        className="ml-1.5 flex h-9 shrink-0 items-center gap-2 rounded-xl bg-accent px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-accent-hover"
      >
        <IconCopy size={16} stroke={2} />
        {t.toolbar.copyButton}
      </button>
    </div>
  );
}

interface ToolSlotProps {
  tools: readonly ToolDefinition[];
}

/** One toolbar slot; a slot with several tools remembers the last one used. */
function ToolSlot({ tools }: ToolSlotProps) {
  const activeTool = useEditorStore((state) => state.activeTool);
  const setActiveTool = useEditorStore((state) => state.setActiveTool);
  const [lastUsedId, setLastUsedId] = useState<ToolId>(tools[0].id);

  const activeMember = tools.find((tool) => tool.id === activeTool);
  // Shortcuts change the tool from outside, so the memory follows the store.
  if (activeMember && activeMember.id !== lastUsedId) setLastUsedId(activeMember.id);
  const shown = activeMember ?? tools.find((tool) => tool.id === lastUsedId) ?? tools[0];

  if (tools.length === 1) {
    return (
      <ToolButton
        tool={shown}
        isActive={activeMember !== undefined}
        onClick={() => setActiveTool(shown.id)}
      />
    );
  }

  return (
    <Popover
      trigger={({ toggle }) => (
        <ToolButton
          tool={shown}
          isActive={activeMember !== undefined}
          hasMore
          onClick={() => {
            setActiveTool(shown.id);
            toggle();
          }}
        />
      )}
    >
      {(close) => (
        <div className="flex gap-0.5 p-1">
          {tools.map((tool) => (
            <ToolButton
              key={tool.id}
              tool={tool}
              isActive={tool.id === activeTool}
              onClick={() => {
                setActiveTool(tool.id);
                close();
              }}
            />
          ))}
        </div>
      )}
    </Popover>
  );
}

interface ToolButtonProps {
  tool: ToolDefinition;
  isActive: boolean;
  /** Marks a slot that offers further tools. */
  hasMore?: boolean;
  onClick: () => void;
}

function ToolButton({ tool, isActive, hasMore = false, onClick }: ToolButtonProps) {
  const label = useI18n((state) => state.t.tools[tool.id]);
  const Icon = tool.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${label} (${tool.shortcut})`}
      aria-label={label}
      aria-pressed={isActive}
      className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${
        isActive
          ? 'bg-content-primary text-surface-900'
          : 'text-content-secondary hover:bg-surface-600 hover:text-content-primary'
      }`}
    >
      <Icon {...ICON_PROPS} />
      {hasMore && (
        <IconChevronDown size={9} stroke={3} className="absolute right-0.5 bottom-0.5 opacity-70" />
      )}
    </button>
  );
}

/** Shows the current colour and size; opens everything else that applies. */
function StyleButton() {
  const activeTool = useEditorStore((state) => state.activeTool);
  const draftStyle = useEditorStore((state) => state.draftStyle);
  const annotations = useEditorStore((state) => state.annotations);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const t = useI18n((state) => state.t);

  const selected = annotations.filter((item) => selectedIds.includes(item.id));
  // A selection dictates which controls are relevant; otherwise the active
  // tool does. Mixed selections fall back to the shared 'select' set.
  const contextTool: ToolId =
    selected.length === 1 ? selected[0].type : selected.length > 1 ? 'select' : activeTool;
  const style = selected.length === 1 ? selected[0].style : draftStyle;
  const properties = TOOL_PROPERTIES[contextTool];

  if (properties.length === 0) return null;

  return (
    <>
      <Divider />
      <Popover
        trigger={({ isOpen, toggle }) => (
          <button
            type="button"
            onClick={toggle}
            title={t.toolbar.style}
            aria-label={t.toolbar.style}
            aria-expanded={isOpen}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-content-secondary transition-colors hover:bg-surface-600 hover:text-content-primary ${
              isOpen ? 'bg-surface-600 text-content-primary' : ''
            }`}
          >
            {properties.includes('strokeColor') ? (
              <span
                className="h-4.5 w-4.5 rounded-full ring-1 ring-white/25 ring-inset"
                style={{ backgroundColor: style.strokeColor }}
              />
            ) : (
              <span className="text-xs font-medium">{t.toolbar.style}</span>
            )}
            <IconChevronDown size={12} stroke={2.25} />
          </button>
        )}
      >
        {() => <StylePanel tool={contextTool} style={style} properties={properties} />}
      </Popover>
    </>
  );
}

/** Focus mode: dims everything outside the focused shapes. */
function FocusButton() {
  const activeTool = useEditorStore((state) => state.activeTool);
  const draftStyle = useEditorStore((state) => state.draftStyle);
  const annotations = useEditorStore((state) => state.annotations);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const toggleSpotlight = useEditorStore((state) => state.toggleSpotlight);
  const t = useI18n((state) => state.t);

  const focusable = annotations.filter(
    (item) =>
      selectedIds.includes(item.id) && TOOL_PROPERTIES[item.type].includes('spotlight'),
  );
  if (focusable.length === 0 && !TOOL_PROPERTIES[activeTool].includes('spotlight')) return null;

  const isActive =
    focusable.length > 0 ? focusable.every((item) => item.style.spotlight) : draftStyle.spotlight;

  return (
    <button
      type="button"
      onClick={toggleSpotlight}
      title={t.toolbar.focus}
      aria-label={t.toolbar.focus}
      aria-pressed={isActive}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${
        isActive
          ? 'bg-accent-soft text-accent-bright'
          : 'text-content-secondary hover:bg-surface-600 hover:text-content-primary'
      }`}
    >
      <IconFocus2 {...ICON_PROPS} />
    </button>
  );
}

function Divider() {
  return <div className="mx-1.5 h-5 w-px shrink-0 bg-white/10" />;
}

interface IconButtonProps {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
  disabled?: boolean;
}

function IconButton({ onClick, title, children, disabled }: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-content-secondary transition-colors enabled:hover:bg-surface-600 enabled:hover:text-content-primary disabled:opacity-30"
    >
      {children}
    </button>
  );
}

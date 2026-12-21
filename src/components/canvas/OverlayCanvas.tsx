/**
 * Annotation canvas positioned directly over the selected region.
 *
 * Unlike a windowed editor, this draws at 1:1 with no fit-to-viewport scaling:
 * the canvas sits exactly where the user made the selection, so annotations
 * land on the pixels being pointed at.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image as KonvaImage, Layer, Line, Stage, Transformer } from 'react-konva';
import Konva from 'konva';
import { useI18n } from '../../i18n';
import { resolveMark } from '../../lib/markGesture';
import { Box, RoomRequest } from '../../lib/noteLayout';
import { useEditorStore } from '../../store/editorStore';
import { Annotation, NoteAnnotation } from '../../types/annotations';
import { NoteBadgeShape } from '../notes/NoteBadgeShape';
import { NoteEditor } from '../notes/NoteEditor';
import { NOTE_ID_ATTRIBUTE, NoteLabelShape } from '../notes/NoteLabelShape';
import { useNoteLayout } from '../notes/useNoteLayout';
import { AnnotationShape } from './AnnotationShape';
import { BlurRegion } from './BlurRegion';
import { TextEditorOverlay } from './TextEditorOverlay';
import { createAnnotation, extendAnnotation, finaliseDraft } from './annotationFactory';
import { isTransformerTarget, TRANSFORMER_NAME } from './transformerTarget';
import { SpotlightMask } from './SpotlightMask';

/**
 * Pointer travel, in stage pixels, before a press becomes a drag.
 *
 * Large enough to absorb the hand tremor of a deliberate click, small enough
 * that an intentional nudge still registers on the first movement.
 */
const DRAG_THRESHOLD_PX = 4;

/** The plain shape a note's mark is drawn as. */
function noteMark(note: NoteAnnotation, scale: number): Annotation {
  return {
    ...note,
    type: note.shape,
    style: { ...note.style, strokeWidth: note.style.strokeWidth * scale },
  } as Annotation;
}

interface OverlayCanvasProps {
  /** Cropped screenshot of the selected region, at physical resolution. */
  image: HTMLImageElement | HTMLCanvasElement;
  /** Selection bounds in CSS pixels, used to place the stage on screen. */
  bounds: { x: number; y: number; width: number; height: number };
  /** Physical pixels per CSS pixel, so the stage renders sharp. */
  pixelRatio: number;
  stageRef: React.RefObject<Konva.Stage | null>;
  /** Screenshot area inside the image, which may carry extra margin. */
  content: Box;
  /** Asks for margin a note needs, or null once no note is left. */
  onRequestRoom: (request: RoomRequest | null) => void;
}

export function OverlayCanvas({
  image,
  bounds,
  pixelRatio,
  stageRef,
  content,
  onRequestRoom,
}: OverlayCanvasProps) {
  const transformerRef = useRef<Konva.Transformer>(null);
  const draftIdRef = useRef<string | null>(null);
  /**
   * Mirrors `draftIdRef` into state so the Transformer stays hidden while a
   * pen stroke or shape is actively being drawn, and attaches with fresh
   * bounds only once the user releases the pointer.
   */
  const [draftId, setDraftId] = useState<string | null>(null);
  /** Raw stroke of the note mark being drawn, as [x0, y0, x1, y1, ...]. */
  const [markPath, setMarkPath] = useState<number[]>([]);
  /** Same stroke, always current: moves can outpace renders. */
  const markPathRef = useRef<number[]>([]);
  const updateMarkPath = (path: number[]) => {
    markPathRef.current = path;
    setMarkPath(path);
  };
  const editingTextId = useEditorStore((state) => state.editingTextId);
  const setEditingTextId = useEditorStore((state) => state.setEditingTextId);
  const [hoveringShape, setHoveringShape] = useState(false);
  /**
   * The stage's DOM container, held in state rather than read from the ref
   * during render. A ref assignment does not trigger a re-render, so reading
   * `stageRef.current` inline can hand `null` to children on the render that
   * matters and never correct it.
   */
  const [stageContainer, setStageContainer] = useState<HTMLDivElement | null>(null);
  const [editingTextDraft, setEditingTextDraft] = useState<string | null>(null);
  const [editingTextWidth, setEditingTextWidth] = useState<number | null>(null);
  const [editingTextHeight, setEditingTextHeight] = useState<number | null>(null);
  /** Anchor currently being dragged, recorded for text resize semantics. */
  const activeAnchorRef = useRef<string | null>(null);

  const annotations = useEditorStore((state) => state.annotations);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const activeTool = useEditorStore((state) => state.activeTool);
  const draftStyle = useEditorStore((state) => state.draftStyle);
  const setSelection = useEditorStore((state) => state.setSelection);
  const addAnnotation = useEditorStore((state) => state.addAnnotation);
  const updateTransient = useEditorStore((state) => state.updateAnnotationTransient);
  const commitTransient = useEditorStore((state) => state.commitTransient);
  const beginTransient = useEditorStore((state) => state.beginTransient);
  const undo = useEditorStore((state) => state.undo);
  const t = useI18n((state) => state.t);

  const noteLayout = useNoteLayout({
    annotations,
    image,
    content,
    pixelRatio,
    editingId: editingTextId,
    draftId,
    placeholder: t.overlay.notePlaceholder,
  });
  const hasNoteLabels = noteLayout.labels.size > 0;

  useEffect(() => {
    if (draftId) return;
    if (noteLayout.room) onRequestRoom(noteLayout.room);
    else if (!hasNoteLabels) onRequestRoom(null);
  }, [draftId, hasNoteLabels, noteLayout.room, onRequestRoom]);

  // Editing cannot outlive this canvas: a stale id would suppress every
  // keyboard shortcut for the rest of the capture.
  useEffect(() => () => useEditorStore.getState().setEditingTextId(null), []);

  // Publish the stage container once it exists, so children that position
  // themselves against it render on the very next pass instead of waiting for
  // an unrelated state change to happen to re-render this component.
  useEffect(() => {
    setStageContainer(stageRef.current?.container() ?? null);
  }, [stageRef, bounds.width, bounds.height]);

  // Rebinding the transformer mid-gesture aborts the drag, so this must not
  // react to the transient updates a transform emits on every pointer move.
  // Only selection changes, draft completion, and node creation/removal can
  // invalidate the list.
  const annotationIds = annotations.map((item) => item.id).join(',');

  // Blur is the only annotation that renders no Konva node while its draft is
  // still 0x0. Its id already exists at that point, so annotationIds alone
  // cannot tell the binding effect that the node appeared on the first drag.
  // Track only the renderable transition, not dimensions, or every resize
  // frame would rebind the transformer and interrupt the gesture.
  const selectedRenderableBlurIds = annotations
    .filter(
      (item) =>
        item.type === 'blur' &&
        item.width !== 0 &&
        item.height !== 0 &&
        selectedIds.includes(item.id),
    )
    .map((item) => item.id)
    .join(',');

  // An auto-width text node measures itself from its glyphs, so its bounds
  // change whenever the content or typography does. The transformer caches
  // what it measured at bind time and would otherwise keep the old box.
  const selectedTextMetrics = annotations
    .filter((item) => item.type === 'text' && selectedIds.includes(item.id))
    .map((item) =>
      item.type === 'text'
        ? JSON.stringify([
            item.text,
            item.style.fontSize,
            item.style.fontFamily,
            item.style.fontWeight,
            item.style.fontStyle,
            item.autoWidth,
            item.width,
            item.id === editingTextId ? editingTextDraft : null,
            item.id === editingTextId ? editingTextWidth : null,
            item.id === editingTextId ? editingTextHeight : null,
          ])
        : '',
    )
    .join(',');

  // Text needs a different anchor set from the other shapes.
  const selectedIsText =
    selectedIds.length === 1 &&
    annotations.find((item) => item.id === selectedIds[0])?.type === 'text';
  // Labels are laid out around upright marks, so notes do not rotate.
  const selectionHasNote = annotations.some(
    (item) => item.type === 'note' && selectedIds.includes(item.id),
  );

  useLayoutEffect(() => {
    const transformer = transformerRef.current;
    const stage = stageRef.current;
    if (!transformer || !stage) return;

    // Never show resize/rotate handles on a shape while the user is still
    // actively drawing it, and never show resize handles on freehand pen strokes.
    const visibleSelectedIds = selectedIds.filter((id) => {
      if (id === draftId) return false;
      const item = annotations.find((annotation) => annotation.id === id);
      // While notes are being made back to back, handles around the last mark
      // would only clutter the capture and swallow the start of the next one.
      if (item?.type === 'note' && activeTool === 'note') return false;
      return item !== undefined && item.type !== 'pen';
    });

    const nodes = visibleSelectedIds
      .map((id) => stage.findOne<Konva.Node>(`#${id}`))
      .filter((node): node is Konva.Node => Boolean(node));

    transformer.nodes(nodes);
    transformer.forceUpdate();
    transformer.getLayer()?.batchDraw();
  }, [
    activeTool,
    selectedIds,
    draftId,
    annotationIds,
    selectedRenderableBlurIds,
    selectedTextMetrics,
    stageRef,
  ]);

  const handleEditingDraftChange = useCallback((value: string, width: number, height: number) => {
    setEditingTextDraft(value);
    setEditingTextWidth(width);
    setEditingTextHeight(height);
  }, []);

  const closeTextEditor = useCallback(() => {
    setEditingTextDraft(null);
    setEditingTextWidth(null);
    setEditingTextHeight(null);
    setEditingTextId(null);
  }, [setEditingTextId]);

  const openNoteEditor = useCallback(
    (id: string) => {
      // Rewording is one undo step, however many keystrokes it takes.
      beginTransient();
      setSelection([id]);
      setEditingTextId(id);
    },
    [beginTransient, setEditingTextId, setSelection],
  );

  const closeNoteEditor = useCallback(() => {
    const { editingTextId: noteId, annotations: current } = useEditorStore.getState();
    const note = current.find((item) => item.id === noteId);
    if (note?.type === 'note' && note.text !== note.text.trim()) {
      updateTransient(note.id, { text: note.text.trim() } as Partial<Annotation>);
    }
    commitTransient();
    setEditingTextId(null);
  }, [commitTransient, setEditingTextId, updateTransient]);

  const moveNoteLabel = useCallback(
    (id: string, labelOffset: { x: number; y: number }) =>
      updateTransient(id, { labelOffset } as Partial<Annotation>),
    [updateTransient],
  );

  /** Pointer position in image space (physical pixels of the capture). */
  const getPointerPosition = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;

    // getPointerPosition reports screen pixels relative to the container; the
    // inverse stage transform converts that into image space, which differs
    // whenever the display scale is not 1.
    return stage.getAbsoluteTransform().copy().invert().point(pointer);
  }, [stageRef]);

  /** Any tool other than select places new content on press. */
  const isDrawingToolActive = activeTool !== 'select';

  const finishDraft = useCallback(() => {
    const currentDraftId = draftIdRef.current;
    if (!currentDraftId) return;
    draftIdRef.current = null;
    setDraftId(null);
    setMarkPath([]);

    const currentAnnotations = useEditorStore.getState().annotations;
    const draft = currentAnnotations.find((item) => item.id === currentDraftId);
    if (!draft) return;

    const outcome = finaliseDraft(draft);
    if (outcome.action === 'discard') {
      undo();
      return;
    }
    if (outcome.patch) {
      updateTransient(currentDraftId, outcome.patch);
    }
    // The mark is only half of a note: typing starts right away.
    if (draft.type === 'note') setEditingTextId(draft.id);
  }, [setEditingTextId, undo, updateTransient]);

  /** Stretches the shape being drawn to where the pointer is. */
  const extendDraft = useCallback(
    (event: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage || !draftIdRef.current) return;
      stage.setPointersPositions(event);
      const pointer = getPointerPosition();
      const draft = useEditorStore
        .getState()
        .annotations.find((item) => item.id === draftIdRef.current);
      if (!pointer || !draft) return;
      // The pointer may be past the edge of the capture by now.
      const position = {
        x: Math.max(0, Math.min(pointer.x, image.width)),
        y: Math.max(0, Math.min(pointer.y, image.height)),
      };

      if (draft.type === 'note') {
        const nextPath = [...markPathRef.current, position.x, position.y];
        const { shape, x, y, width, height } = resolveMark(nextPath);
        updateMarkPath(nextPath);
        updateTransient(draft.id, { shape, x, y, width, height } as Partial<Annotation>);
        return;
      }

      const patch = extendAnnotation(draft, position);
      if (patch) updateTransient(draft.id, patch);
    },
    [getPointerPosition, image, stageRef, updateTransient],
  );

  // The region handles sit above the stage and swallow its events, so a stroke
  // passing over them, or released there, is followed from the window.
  useEffect(() => {
    if (!draftId) return;
    const handleMove = (event: PointerEvent) => {
      if (!stageRef.current?.container().contains(event.target as Node)) extendDraft(event);
    };
    const handleUp = (event: PointerEvent) => {
      // Pen strokes are left out: a repeated point would hide a single tap.
      if (activeTool !== 'pen') extendDraft(event);
      finishDraft();
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', finishDraft);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', finishDraft);
    };
  }, [activeTool, draftId, extendDraft, finishDraft, stageRef]);

  const handlePointerDown = (event: Konva.KonvaEventObject<PointerEvent>) => {
    const clickedEmpty =
      event.target === event.target.getStage() || event.target.name() === 'backdrop';

    // Transformer anchors live inside the same listening layer as annotations,
    // so their pointerdown bubbles to this Stage handler too. A drawing tool
    // must never interpret that UI gesture as the start of another shape.
    if (isTransformerTarget(event.target)) {
      event.cancelBubble = true;
      return;
    }

    // A click that ends text editing only dismisses the editor. The stage
    // handler runs before the editor's own document listener, so without this
    // the same press would also start a second text box wherever it landed,
    // which reads as the one being edited jumping to the pointer.
    // Notes are the exception, so several marks can be made back to back.
    const isEditingNote =
      annotations.find((item) => item.id === editingTextId)?.type === 'note';
    if (editingTextId && !(isEditingNote && activeTool === 'note')) return;
    if (isEditingNote) closeNoteEditor();

    if (activeTool === 'select') {
      if (clickedEmpty) setSelection([]);
      return;
    }

    if (activeTool === 'note') {
      const noteId: unknown = event.target.getParent()?.getAttr(NOTE_ID_ATTRIBUTE);
      if (typeof noteId === 'string') {
        event.evt.preventDefault();
        openNoteEditor(noteId);
        return;
      }
    }

    // A drawing tool draws wherever it is pointed, including on top of an
    // existing annotation: layering a label over a highlighted box is the
    // common case, and refusing it leaves no way to annotate a busy capture.
    // Reaching for a shape underneath is what the select tool is for.
    const position = getPointerPosition();
    if (!position) return;

    const annotation = createAnnotation(activeTool, position, draftStyle, annotations);
    if (!annotation) return;

    addAnnotation(annotation);

    // Text is created at full size and goes straight to editing.
    if (annotation.type === 'text') {
      // Suppress the default pointer behaviour, which moves focus to the
      // stage container. Without this the textarea is focused on mount and
      // then immediately loses it, so the box needs a second click before it
      // accepts input.
      event.evt.preventDefault();
      setEditingTextId(annotation.id);
    } else if (annotation.type !== 'counter') {
      draftIdRef.current = annotation.id;
      setDraftId(annotation.id);
      if (annotation.type === 'note') updateMarkPath([position.x, position.y]);
    }
  };

  const handlePointerMove = (event: Konva.KonvaEventObject<PointerEvent>) => {
    // Signal draggability on hover: a crosshair over a movable shape reads as
    // "this will draw", which is the opposite of what a click does there.
    // With a drawing tool active the press does draw, so the crosshair stays.
    const overShape =
      event.target !== event.target.getStage() && event.target.name() !== 'backdrop';
    setHoveringShape(overShape && !draftIdRef.current && !isDrawingToolActive);

    extendDraft(event.evt);
  };

  /**
   * Selecting an existing annotation works with any tool active.
   *
   * The active tool governs what a click on empty canvas does, not what
   * happens on top of something already drawn — clicking a shape to grab it
   * is what every editor does, and requiring a trip to the select tool first
   * makes repositioning feel broken.
   */
  const handleSelect = useCallback(
    (id: string, additive: boolean) => {
      setSelection(additive ? [...new Set([...selectedIds, id])] : [id]);
    },
    [selectedIds, setSelection],
  );

  const editingAnnotation = annotations.find(
    (item): item is Extract<Annotation, { type: 'text' }> =>
      item.id === editingTextId && item.type === 'text',
  );
  const editingNote = annotations.find(
    (item): item is NoteAnnotation => item.id === editingTextId && item.type === 'note',
  );
  const editingNoteLabel = editingNote && noteLayout.labels.get(editingNote.id);
  const showMarkStroke = markPath.length > 2 && resolveMark(markPath).isCurved;

  const shapeHandlers = {
    isDraggable: true,
    isDrawingToolActive,
    onSelect: handleSelect,
    onChange: updateTransient,
    onCommit: commitTransient,
    onBeginGesture: beginTransient,
  };

  return (
    <div
      className="absolute"
      style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
    >
      <Stage
        ref={stageRef}
        width={bounds.width}
        height={bounds.height}
        // Render at physical resolution so annotations stay crisp on a
        // scaled display and export at full capture quality.
        scaleX={1 / pixelRatio}
        scaleY={1 / pixelRatio}
        // Konva defaults to 0, which makes a plain click a complete drag: a
        // click landing inside the transformer's box would teleport the
        // selected shape to the pointer. Requiring real movement keeps a
        // click a click, so clicking away only clears the selection.
        dragDistance={DRAG_THRESHOLD_PX}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        style={{ cursor: hoveringShape ? 'move' : activeTool === 'select' ? 'default' : 'crosshair' }}
      >
        <Layer listening={false}>
          <KonvaImage image={image} width={image.width} height={image.height} />
        </Layer>

        <SpotlightMask annotations={annotations} width={image.width} height={image.height} />

        <Layer>
          {annotations.map((annotation) =>
            // Blur needs the source image to filter real pixels, so it takes
            // a dedicated component rather than the generic shape switch.
            annotation.type === 'blur' ? (
              <BlurRegion
                key={annotation.id}
                annotation={annotation}
                image={image}
                {...shapeHandlers}
              />
            ) : annotation.type === 'note' ? (
              // A note's mark is an ordinary shape; only its label is special.
              <AnnotationShape
                key={annotation.id}
                annotation={noteMark(annotation, noteLayout.scale)}
                {...shapeHandlers}
                onEditText={openNoteEditor}
              />
            ) : (
              <AnnotationShape
                key={annotation.id}
                annotation={annotation}
                {...shapeHandlers}
                onEditText={setEditingTextId}
                activeAnchorRef={activeAnchorRef}
                isEditingText={annotation.id === editingTextId}
                textDraft={annotation.id === editingTextId ? editingTextDraft : null}
                textDraftWidth={annotation.id === editingTextId ? editingTextWidth : null}
                textDraftHeight={annotation.id === editingTextId ? editingTextHeight : null}
              />
            ),
          )}

          {showMarkStroke && (
            <Line
              points={markPath}
              stroke={draftStyle.strokeColor}
              strokeWidth={draftStyle.strokeWidth * noteLayout.scale}
              opacity={0.45}
              lineCap="round"
              lineJoin="round"
              listening={false}
            />
          )}

          {/* Above every shape: a label exists to be read. */}
          {annotations.map((annotation) => {
            const label = noteLayout.labels.get(annotation.id);
            if (annotation.type !== 'note' || !label) return null;
            return (
              <NoteLabelShape
                key={annotation.id}
                note={annotation}
                label={label}
                number={noteLayout.badges.get(annotation.id)?.number}
                strokeWidth={annotation.style.strokeWidth * noteLayout.scale}
                isEditing={annotation.id === editingTextId}
                isDraggable={!isDrawingToolActive}
                onSelect={handleSelect}
                onEdit={openNoteEditor}
                onBeginGesture={beginTransient}
                onMove={moveNoteLabel}
                onCommit={commitTransient}
              />
            );
          })}

          {annotations.map((annotation) => {
            const badge = noteLayout.badges.get(annotation.id);
            if (!badge) return null;
            return (
              <NoteBadgeShape
                key={annotation.id}
                badge={badge}
                color={annotation.style.strokeColor}
              />
            );
          })}

          <Transformer
            ref={transformerRef}
            name={TRANSFORMER_NAME}
            // Rotated text is nearly always accidental in a screenshot, and a
            // tilted label is harder to read than the thing it annotates.
            rotateEnabled={!selectedIsText && !selectionHasNote}
            // Konva applies this only to corner drags; the explicitly enabled
            // middle handles still resize text width freely. Keeping corner
            // proportions here avoids stretched glyphs without rewriting font
            // geometry on every pointer frame (which made anchors jump).
            keepRatio={Boolean(selectedIsText)}
            // Recorded on start and deliberately not cleared on end: Konva
            // fires transformend on both the transformer and the node without
            // a guaranteed order, so clearing here could blank the value
            // before the shape's own handler reads it.
            onTransformStart={() => {
              activeAnchorRef.current = transformerRef.current?.getActiveAnchor() ?? null;
            }}
            // Text scales its glyphs from the corners and reflows from the
            // sides. Vertical anchors are left out for text specifically:
            // its height follows the line count, so dragging top or bottom
            // has nothing meaningful to change.
            enabledAnchors={
              selectedIsText
                ? [
                    'top-left',
                    'top-right',
                    'bottom-left',
                    'bottom-right',
                    'middle-left',
                    'middle-right',
                  ]
                : undefined
            }
            borderStroke="#6366f1"
            borderStrokeWidth={1.5}
            anchorStroke="#6366f1"
            anchorFill="#ffffff"
            anchorSize={9}
            anchorCornerRadius={4}
            // Prevent inverted or degenerate shapes from a fast drag.
            boundBoxFunc={(oldBox, newBox) =>
              newBox.width < 8 || newBox.height < 8 ? oldBox : newBox
            }
          />
        </Layer>
      </Stage>

      {editingNote && editingNoteLabel && (
        <NoteEditor
          key={editingNote.id}
          note={editingNote}
          label={editingNoteLabel}
          number={noteLayout.badges.get(editingNote.id)?.number}
          scale={1 / pixelRatio}
          placeholder={t.overlay.notePlaceholder}
          onTextChange={(text) =>
            updateTransient(editingNote.id, { text } as Partial<Annotation>)
          }
          onClose={closeNoteEditor}
        />
      )}

      {editingAnnotation && (
        <TextEditorOverlay
          annotation={editingAnnotation}
          scale={1 / pixelRatio}
          stageElement={stageContainer}
          onDraftChange={handleEditingDraftChange}
          onClose={closeTextEditor}
        />
      )}
    </div>
  );
}

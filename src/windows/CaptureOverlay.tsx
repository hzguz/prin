/**
 * Single-window capture flow: select a region, annotate it in place, export.
 *
 * States:
 *   idle       → frozen desktop, waiting for a drag
 *   selecting  → drag in progress, region being sized
 *   annotating → region fixed, canvas and toolbar live over it
 *
 * Annotation happens on the overlay itself rather than in a separate editor
 * window, so a capture never leaves the screen it was taken from.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import Konva from 'konva';
import { OverlayCanvas } from '../components/canvas/OverlayCanvas';
import { FloatingToolbar } from '../components/panels/FloatingToolbar';
import { RegionHandles } from '../components/overlay/RegionHandles';
import { useI18n } from '../i18n';
import { captureScale } from '../lib/captureScale';
import { copyToClipboard, cropCapture, loadImage, saveToFile } from '../lib/exportImage';
import { CaptureRoom, NO_ROOM, expandRegion, growRoom } from '../lib/captureRoom';
import { shouldSuppressShortcuts } from '../lib/keyboardGuard';
import type { RoomRequest } from '../lib/noteLayout';
import { scheduleReveal } from '../lib/scheduleReveal';
import {
  TOOLBAR_GAP,
  TOOLBAR_HEIGHT,
  TOOLBAR_WIDTH,
  computeToolbarPosition,
} from '../lib/toolbarPlacement';
import { useEditorStore } from '../store/editorStore';
import { TOOL_SHORTCUTS } from '../types/tools';

type Phase = 'idle' | 'selecting' | 'annotating';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PreparedCapture {
  url: string;
  image: HTMLImageElement;
}

/** Below this size a drag is treated as a stray click, not a selection. */
const MIN_SELECTION_SIZE = 8;
/** Smallest region where the note hint does not smother the content. */
const HINT_MIN_WIDTH = 360;
const HINT_MIN_HEIGHT = 160;

export function CaptureOverlay() {
  const [capture, setCapture] = useState<PreparedCapture | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [selection, setSelection] = useState<Rect | null>(null);
  const [croppedImage, setCroppedImage] = useState<HTMLCanvasElement | HTMLImageElement | null>(
    null,
  );
  /** Blank margin around the selection, grown when notes need space. */
  const [room, setRoom] = useState<CaptureRoom>(NO_ROOM);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  /** True while a region handle is being dragged, before the recrop lands. */
  const [isResizingRegion, setIsResizingRegion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const closingRef = useRef(false);
  const [toolbarOverride, setToolbarOverride] = useState<{ x: number; y: number } | null>(null);
  const [toolbarSize, setToolbarSize] = useState({ width: TOOLBAR_WIDTH, height: TOOLBAR_HEIGHT });

  const originRef = useRef<{ x: number; y: number } | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  /** Blob URL of the capture, revoked on unmount to release its bytes. */
  const objectUrlRef = useRef<string | null>(null);
  const croppedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const preparingRef = useRef(false);
  const prepareGenerationRef = useRef(0);
  const cropGenerationRef = useRef(0);
  const lastDomEscapeAtRef = useRef(0);
  /** Region represented by croppedImage and the annotations' coordinates. */
  const croppedRegionRef = useRef<Rect | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const toolbarDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(
    null,
  );
  const selectionRef = useRef<Rect | null>(null);

  const activeTool = useEditorStore((state) => state.activeTool);
  const setActiveTool = useEditorStore((state) => state.setActiveTool);
  const toggleSpotlight = useEditorStore((state) => state.toggleSpotlight);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const removeSelected = useEditorStore((state) => state.removeSelected);
  const duplicateSelected = useEditorStore((state) => state.duplicateSelected);
  const setNodeSelection = useEditorStore((state) => state.setSelection);
  const resetScene = useEditorStore((state) => state.reset);
  const translateScene = useEditorStore((state) => state.translateScene);
  const t = useI18n((state) => state.t);
  const isSceneEmpty = useEditorStore((state) => state.annotations.length === 0);

  const pixelRatio = captureScale(capture?.image ?? null);

  const releaseCroppedCanvas = useCallback(() => {
    if (croppedCanvasRef.current) {
      croppedCanvasRef.current.width = 0;
      croppedCanvasRef.current.height = 0;
      croppedCanvasRef.current = null;
    }
  }, []);

  const resetCapture = useCallback(() => {
    cropGenerationRef.current += 1;
    croppedRegionRef.current = null;
    releaseCroppedCanvas();
    resetScene();
    setCapture(null);
    setPhase('idle');
    setSelection(null);
    setCroppedImage(null);
    setRoom(NO_ROOM);
    setPointer(null);
    setIsResizingRegion(false);
    setError(null);
    setToolbarOverride(null);
    originRef.current = null;
    selectionRef.current = null;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, [releaseCroppedCanvas, resetScene]);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    preparingRef.current = false;
    exportingRef.current = false;
    prepareGenerationRef.current += 1;
    // Hide the native OS window first while the frozen screenshot is still
    // rendered, then clear the React scene once the window is invisible so
    // the screen never flashes an empty background frame on close.
    invoke('close_overlay')
      .catch((reason) => {
        setError(String(reason));
      })
      .finally(() => {
        resetCapture();
        closingRef.current = false;
      });
  }, [resetCapture]);

  const prepareCapture = useCallback(
    async (skipRequestCheck = false) => {
      if (preparingRef.current) return;

      const generation = ++prepareGenerationRef.current;
      try {
        if (!skipRequestCheck) {
          // Keep the backend request latched until the overlay is revealed. This
          // prevents a second hotkey press during PNG transfer/decode from
          // starting a request whose event would be ignored by preparingRef.
          const requested = await invoke<boolean>('overlay_capture_requested');
          if (!requested || preparingRef.current || generation !== prepareGenerationRef.current) {
            return;
          }
        }
        preparingRef.current = true;
        resetCapture();

        // Raw IPC skips JSON and base64 for this large payload.
        const response = await invoke<ArrayBuffer | Uint8Array>('take_capture');
        if (generation !== prepareGenerationRef.current) return;

        const incoming = response instanceof ArrayBuffer ? new Uint8Array(response) : response;
        const png = new Uint8Array(incoming.byteLength);
        png.set(incoming);
        const objectUrl = URL.createObjectURL(new Blob([png.buffer], { type: 'image/png' }));
        objectUrlRef.current = objectUrl;

        // Decode before revealing so the persistent window never shows a blank
        // frame while the browser prepares the PNG texture.
        const image = await loadImage(objectUrl);
        if ('decode' in image && typeof image.decode === 'function') {
          await image.decode().catch(() => {});
        }
        if (generation !== prepareGenerationRef.current) return;

        setCapture({ url: objectUrl, image });
      } catch (reason) {
        if (generation === prepareGenerationRef.current) {
          setError(String(reason));
        }
      } finally {
        if (generation === prepareGenerationRef.current) {
          preparingRef.current = false;
        }
      }
    },
    [resetCapture],
  );

  const dismissActiveTextEditorIfAny = useCallback((): boolean => {
    const state = useEditorStore.getState();
    const editingId = state.editingTextId;
    if (editingId === null) return false;
    const item = state.annotations.find((annotation) => annotation.id === editingId);
    if (item && item.type === 'text' && item.text.trim().length === 0) {
      state.setSelection([editingId]);
      state.removeSelected();
    }
    // Closes the undo step a note opens while being reworded.
    useEditorStore.getState().commitTransient();
    useEditorStore.getState().setEditingTextId(null);
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    let disposeStart: (() => void) | null = null;
    let disposeCancel: (() => void) | null = null;

    void listen('start-capture', () => void prepareCapture(true)).then((unlisten) => {
      if (!active) {
        unlisten();
        return;
      }
      disposeStart = unlisten;
      // Claims requests made while this listener was still being installed.
      void prepareCapture(false);
    });

    void listen('cancel-capture', () => {
      // Ignore the hardware fallback if the WebView DOM already processed this
      // physical Escape press (e.g. dismissing the inline text editor).
      if (performance.now() - lastDomEscapeAtRef.current < 250) {
        return;
      }
      if (dismissActiveTextEditorIfAny()) {
        return;
      }
      close();
    }).then((unlisten) => {
      if (!active) {
        unlisten();
        return;
      }
      disposeCancel = unlisten;
    });

    return () => {
      active = false;
      disposeStart?.();
      disposeCancel?.();
      resetCapture();
    };
  }, [close, dismissActiveTextEditorIfAny, prepareCapture, resetCapture]);

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar || phase !== 'annotating') return;

    const updateToolbarSize = () => {
      const bounds = toolbar.getBoundingClientRect();
      const width = Math.ceil(bounds.width);
      const height = Math.ceil(bounds.height);
      setToolbarSize((current) => {
        if (current.width === width && current.height === height) return current;
        return { width, height };
      });
    };

    updateToolbarSize();

    const observer = new ResizeObserver(updateToolbarSize);
    observer.observe(toolbar);

    return () => observer.disconnect();
  }, [phase, activeTool]);

  // Prefer two frames for painting, but allow reveal when the hidden webview
  // suspends animation callbacks. The screenshot is already decoded here.
  //
  // The error path must reveal too, otherwise a failed capture leaves an
  // invisible window with no way for the user to learn what went wrong.
  useEffect(() => {
    if (!capture && !error) return;

    return scheduleReveal(() => {
      invoke('reveal_overlay')
        .then(() => {
          window.focus();
        })
        .catch((reason) => {
          console.error('Failed to reveal capture', reason);
          void invoke('close_overlay').catch((closeErr) =>
            console.error('Failed to close capture', closeErr),
          );
        });
    });
  }, [capture, error]);

  // The stage keeps drawing the old crop until React swaps in the new one, so
  // its memory can only be released after that commit.
  const displayedCropRef = useRef<HTMLCanvasElement | HTMLImageElement | null>(null);
  useEffect(() => {
    const previous = displayedCropRef.current;
    displayedCropRef.current = croppedImage;
    if (previous instanceof HTMLCanvasElement && previous !== croppedImage) {
      previous.width = 0;
      previous.height = 0;
    }
  }, [croppedImage]);

  /**
   * Crops the selection synchronously and moves into annotation mode.
   * `previousFrame` is the area existing annotations are positioned against.
   */
  const enterAnnotation = useCallback(
    (region: Rect, previousFrame?: Rect | null, nextRoom = NO_ROOM): number | null => {
      if (!capture) return null;
      const generation = ++cropGenerationRef.current;
      selectionRef.current = region;
      if (region.width < MIN_SELECTION_SIZE || region.height < MIN_SELECTION_SIZE) {
        selectionRef.current = null;
        setSelection(null);
        setPhase('idle');
        return generation;
      }

      try {
        const frame = expandRegion(region, nextRoom);
        const cropped = cropCapture(capture.image, region, pixelRatio, frame);
        if (generation !== cropGenerationRef.current) return generation;

        if (previousFrame) {
          translateScene(
            Math.round((previousFrame.x - frame.x) * pixelRatio),
            Math.round((previousFrame.y - frame.y) * pixelRatio),
          );
        }
        croppedCanvasRef.current = cropped;
        setCroppedImage(cropped);
        setRoom(nextRoom);
        croppedRegionRef.current = frame;
        setPhase('annotating');
      } catch (reason) {
        if (generation === cropGenerationRef.current) setError(String(reason));
      }
      return generation;
    },
    [capture, pixelRatio, translateScene],
  );

  const handleRequestRoom = useCallback(
    (request: RoomRequest | null) => {
      const region = selectionRef.current;
      if (!region) return;
      const next = request
        ? growRoom(
            region,
            room,
            request,
            { width: window.innerWidth, height: window.innerHeight },
            pixelRatio,
          )
        : NO_ROOM;
      if (next !== room) enterAnnotation(region, croppedRegionRef.current, next);
    },
    [enterAnnotation, pixelRatio, room],
  );

  /**
   * Recrops after the region handles change the capture area.
   */
  const handleRegionResize = useCallback((region: Rect) => {
    selectionRef.current = region;
    setIsResizingRegion(true);
    // Notes ask again for whatever margin the new area leaves them needing.
    setRoom(NO_ROOM);
    setSelection(region);
  }, []);

  const handleRegionResizeEnd = useCallback(() => {
    const region = selectionRef.current;
    if (!region) return;
    const previousRegion = croppedRegionRef.current;
    const generation = enterAnnotation(region, previousRegion);
    if (generation === cropGenerationRef.current) {
      setIsResizingRegion(false);
    }
  }, [enterAnnotation]);

  /**
   * Finishes a note still being typed and waits for the canvas to paint it,
   * since the export reads the pixels already on the stage.
   */
  const settleOpenNote = useCallback(async () => {
    const { editingTextId, annotations } = useEditorStore.getState();
    const isNote = annotations.find((item) => item.id === editingTextId)?.type === 'note';
    if (!isNote) return;
    dismissActiveTextEditorIfAny();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, [dismissActiveTextEditorIfAny]);

  const handleCopy = useCallback(async () => {
    if (exportingRef.current || closingRef.current || isResizingRegion) return;
    await settleOpenNote();
    if (exportingRef.current) return;

    // If the user pressed Enter or Ctrl+C while still holding the mouse button
    // at the end of a region drag, finalize the crop synchronously right now.
    if (originRef.current && selectionRef.current) {
      const region = selectionRef.current;
      originRef.current = null;
      if (region.width >= MIN_SELECTION_SIZE && region.height >= MIN_SELECTION_SIZE) {
        enterAnnotation(region);
      }
    }

    const stage = stageRef.current;
    const hasAnnotations = useEditorStore.getState().annotations.length > 0;
    const fastCanvas = !hasAnnotations ? croppedCanvasRef.current : null;

    if (!stage && !fastCanvas) return;

    exportingRef.current = true;
    try {
      await copyToClipboard(
        stage,
        { format: 'png', quality: 1, scale: 1 },
        undefined,
        fastCanvas,
      );
      await invoke('close_overlay');
      resetCapture();
    } catch (reason) {
      setError(String(reason));
    } finally {
      exportingRef.current = false;
    }
  }, [enterAnnotation, isResizingRegion, resetCapture, settleOpenNote]);

  const handleSave = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage || exportingRef.current || closingRef.current || isResizingRegion) return;
    await settleOpenNote();
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const saved = await saveToFile(stage, { format: 'png', quality: 1, scale: 1 });
      if (saved) {
        await invoke('close_overlay');
        resetCapture();
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [resetCapture, isResizingRegion, settleOpenNote]);

  useEffect(() => {
    const markDomEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        lastDomEscapeAtRef.current = performance.now();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (exportingRef.current || closingRef.current) {
        event.preventDefault();
        return;
      }
      // Never hijack keys while the user is typing into a field.
      const focused = document.activeElement as HTMLElement | null;
      const suppressed = shouldSuppressShortcuts({
        focusedTagName: focused?.tagName,
        focusedIsContentEditable: focused?.isContentEditable,
        isEditingText: useEditorStore.getState().editingTextId !== null,
      });

      if (event.key === 'Escape') {
        event.preventDefault();
        if (dismissActiveTextEditorIfAny()) {
          return;
        }
        close();
        return;
      }

      if (suppressed) return;

      const isModified = event.ctrlKey || event.metaKey;

      // Allow immediate copy (Enter / Ctrl+C) even if the user has not yet
      // released the mouse button at the end of a valid selection drag.
      const hasValidDragSelection =
        phase === 'selecting' &&
        selectionRef.current !== null &&
        selectionRef.current.width >= MIN_SELECTION_SIZE &&
        selectionRef.current.height >= MIN_SELECTION_SIZE;

      if (hasValidDragSelection) {
        if (event.key === 'Enter' || (isModified && event.key.toLowerCase() === 'c')) {
          event.preventDefault();
          void handleCopy();
        }
        return;
      }

      if (phase !== 'annotating') return;

      if (isModified && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
        return;
      }
      if (isModified && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (isModified && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        void handleCopy();
        return;
      }
      if (isModified && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSave();
        return;
      }
      if (isModified && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if (isModified && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setNodeSelection(useEditorStore.getState().annotations.map((item) => item.id));
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        removeSelected();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        void handleCopy();
        return;
      }

      if (event.key.toLowerCase() === 'f' && !isModified) {
        event.preventDefault();
        toggleSpotlight();
        return;
      }

      const tool = TOOL_SHORTCUTS[event.key.toLowerCase()];
      if (tool && !isModified) {
        event.preventDefault();
        setActiveTool(tool);
      }
    };

    window.addEventListener('keydown', markDomEscape, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', markDomEscape, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    close,
    dismissActiveTextEditorIfAny,
    duplicateSelected,
    handleCopy,
    handleSave,
    phase,
    redo,
    removeSelected,
    setActiveTool,
    setNodeSelection,
    toggleSpotlight,
    undo,
  ]);

  const handlePointerDown = (event: React.PointerEvent) => {
    if (phase === 'annotating') return;

    originRef.current = { x: event.clientX, y: event.clientY };
    const region = { x: event.clientX, y: event.clientY, width: 0, height: 0 };
    selectionRef.current = region;
    setSelection(region);
    setPhase('selecting');
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    setPointer({ x: event.clientX, y: event.clientY });

    const origin = originRef.current;
    if (phase !== 'selecting' || !origin) return;

    const region = {
      x: Math.min(origin.x, event.clientX),
      y: Math.min(origin.y, event.clientY),
      width: Math.abs(event.clientX - origin.x),
      height: Math.abs(event.clientY - origin.y),
    };
    selectionRef.current = region;
    setSelection(region);
  };

  const handlePointerUp = (event: React.PointerEvent) => {
    if (phase !== 'selecting') return;
    const origin = originRef.current;
    originRef.current = null;
    const finalRegion = origin
      ? {
          x: Math.min(origin.x, event.clientX),
          y: Math.min(origin.y, event.clientY),
          width: Math.abs(event.clientX - origin.x),
          height: Math.abs(event.clientY - origin.y),
        }
      : selectionRef.current ?? selection;
    if (!finalRegion) return;
    selectionRef.current = finalRegion;
    setSelection(finalRegion);
    enterAnnotation(finalRegion);
  };

  /** Everything that will be exported: the selection plus its margin. */
  const frame = selection && expandRegion(selection, room);

  const handleToolbarDragStart = (event: React.PointerEvent<HTMLButtonElement>) => {
    const initial =
      toolbarOverride ??
      (frame
        ? computeToolbarPosition(
            frame,
            { width: window.innerWidth, height: window.innerHeight },
            toolbarSize,
          )
        : { x: event.clientX, y: event.clientY });
    toolbarDragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - initial.x,
      offsetY: event.clientY - initial.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };

  const handleToolbarDragMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = toolbarDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const bounds = toolbarRef.current?.getBoundingClientRect();
    const width = bounds?.width ?? TOOLBAR_WIDTH;
    const height = bounds?.height ?? TOOLBAR_HEIGHT;
    const margin = TOOLBAR_GAP;
    setToolbarOverride({
      x: Math.min(
        Math.max(margin, event.clientX - drag.offsetX),
        Math.max(margin, window.innerWidth - width - margin),
      ),
      y: Math.min(
        Math.max(margin, event.clientY - drag.offsetY),
        Math.max(margin, window.innerHeight - height - margin),
      ),
    });
    event.preventDefault();
    event.stopPropagation();
  };

  const handleToolbarDragEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (toolbarDragRef.current?.pointerId !== event.pointerId) return;
    toolbarDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    event.stopPropagation();
  };

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-900/95">
        <div className="rounded-2xl border border-red-500/30 bg-surface-800 px-6 py-5 text-center">
          <p className="text-sm text-red-400">{t.overlay.captureError}</p>
          <p className="mt-1 max-w-md font-mono text-xs break-words text-content-muted">{error}</p>
          <button
            type="button"
            onClick={close}
            className="mt-4 rounded-lg bg-surface-700 px-4 py-1.5 text-xs text-content-secondary hover:text-content-primary"
          >
            {t.overlay.closeEsc}
          </button>
        </div>
      </div>
    );
  }

  // Fully transparent: the window stays hidden until the capture is painted,
  // so anything drawn here would only ever be a flash of the wrong colour.
  if (!capture) return <div className="h-screen w-screen bg-transparent" />;

  const computedToolbarPosition = frame
    ? computeToolbarPosition(
        frame,
        {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        toolbarSize,
      )
    : null;
  const toolbarPosition = toolbarOverride ?? computedToolbarPosition;

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden select-none ${
        phase === 'annotating' ? '' : 'cursor-crosshair'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {exporting && (
        <div className="absolute inset-0 z-50 flex cursor-wait items-center justify-center bg-black/10">
          <span className="rounded-lg bg-surface-900 px-4 py-2 text-sm text-content-primary">
            {t.overlay.exporting}
          </span>
        </div>
      )}
      <img
        src={capture.url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      <div className="pointer-events-none absolute inset-0 bg-black/45" />

      {/* Undimmed cut-out of the selected region. The Konva stage covers this
          during annotation, but it is what the user sees while dragging the
          initial selection and while the region handles are being moved. */}
      {selection && selection.width > 0 && (phase !== 'annotating' || isResizingRegion) && (
        <div
          className="pointer-events-none absolute overflow-hidden"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.width,
            height: selection.height,
          }}
        >
          <img
            src={capture.url}
            alt=""
            draggable={false}
            className="absolute h-screen w-screen max-w-none"
            style={{ left: -selection.x, top: -selection.y }}
          />
        </div>
      )}

      {/* Hidden mid-resize: the cropped image still has the old dimensions, so
          showing it stretched over the new bounds would look broken until the
          recrop lands. */}
      {phase === 'annotating' && croppedImage && frame && !isResizingRegion && (
        <OverlayCanvas
          image={croppedImage}
          bounds={frame}
          pixelRatio={pixelRatio}
          stageRef={stageRef}
          content={{
            x: room.left * pixelRatio,
            y: room.top * pixelRatio,
            width: selection.width * pixelRatio,
            height: selection.height * pixelRatio,
          }}
          onRequestRoom={handleRequestRoom}
        />
      )}

      {phase === 'annotating' && selection && (
        <RegionHandles
          region={selection}
          onResize={handleRegionResize}
          onResizeEnd={handleRegionResizeEnd}
        />
      )}

      {frame && frame.width > 0 && (
        <div
          className="pointer-events-none absolute outline outline-white/80"
          style={{
            left: frame.x,
            top: frame.y,
            width: frame.width,
            height: frame.height,
          }}
        />
      )}

      {/* Kept visible through annotation, not just while dragging: the region
          stays adjustable, so its size stays relevant. Reported in capture
          pixels, which is what the exported file will actually contain. */}
      {frame && frame.width > 0 && (
        <div
          // Below the region handles (z-30) and offset from the top-centre
          // handle, which would otherwise sit on top of the readout.
          className="pointer-events-none absolute z-20 rounded-md bg-surface-900/85 px-2 py-0.5 text-[11px] font-medium text-content-primary tabular-nums"
          style={{
            left: frame.x + 12,
            top: frame.y > 34 ? frame.y - 28 : frame.y + 12,
          }}
        >
          {Math.round(frame.width * pixelRatio)} × {Math.round(frame.height * pixelRatio)}
        </div>
      )}

      {phase === 'annotating' && toolbarPosition && (
        <div
          ref={toolbarRef}
          // Above the region handles: its popovers open upward and would be
          // clipped behind them otherwise.
          className="absolute z-40"
          style={{ left: toolbarPosition.x, top: toolbarPosition.y }}
        >
          <FloatingToolbar
            onCopy={handleCopy}
            onSave={handleSave}
            onCancel={close}
            onDragPointerDown={handleToolbarDragStart}
            onDragPointerMove={handleToolbarDragMove}
            onDragPointerUp={handleToolbarDragEnd}
          />
        </div>
      )}

      {phase === 'idle' && (
        <div
          className={`pointer-events-none rounded-lg bg-surface-900/90 px-3 py-2 text-xs text-content-primary ${
            pointer ? 'absolute' : 'fixed bottom-6 left-1/2 -translate-x-1/2'
          }`}
          style={pointer ? { left: pointer.x + 16, top: pointer.y + 16 } : undefined}
        >
          {t.overlay.dragToSelect}
          <span className="ml-2 text-content-secondary">Esc {t.overlay.cancels}</span>
        </div>
      )}

      {/* Teaches the note gesture, then gets out of the way for good. */}
      {phase === 'annotating' &&
        selection &&
        isSceneEmpty &&
        activeTool === 'note' &&
        !isResizingRegion &&
        selection.width >= HINT_MIN_WIDTH &&
        selection.height >= HINT_MIN_HEIGHT && (
          <div
            className="animate-fade-in pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg bg-surface-900/90 px-3 py-2 text-xs whitespace-nowrap text-content-primary"
            style={{ left: selection.x + selection.width / 2, top: selection.y + 16 }}
          >
            {t.overlay.noteHint}
          </div>
        )}
    </div>
  );
}

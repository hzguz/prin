/**
 * Inline note editor, laid exactly over the spot the label will occupy.
 *
 * Text goes straight to the store on every keystroke so the layout can follow
 * it live: what the user sees while typing is what gets exported.
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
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

interface NoteEditorProps {
  note: NoteAnnotation;
  label: NoteLabel;
  /** Shown when several notes need telling apart. */
  number?: number;
  /** CSS pixels per image pixel. */
  scale: number;
  placeholder: string;
  onTextChange: (text: string) => void;
  onClose: () => void;
}

export function NoteEditor({
  note,
  label,
  number,
  scale,
  placeholder,
  onTextChange,
  onClose,
}: NoteEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Latest closure, so the document listener below is registered only once.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Focus before paint so no keystroke is lost, and once more after the
  // pointer sequence that opened the editor has let go of the focus.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const focusAtEnd = () => {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    };
    focusAtEnd();
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== textarea) focusAtEnd();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!textareaRef.current?.contains(event.target as Node)) onCloseRef.current();
    };
    // Armed a frame late so the gesture that opened the editor cannot close it.
    const frame = requestAnimationFrame(() =>
      document.addEventListener('pointerdown', handlePointerDown),
    );
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  const padding = notePadding(label.fontSize);
  const numberWidth = number === undefined ? 0 : noteNumberWidth(label.fontSize);
  const { background, ink } = labelColors(note.style.strokeColor);
  const typography = {
    color: ink,
    fontFamily: NOTE_FONT_FAMILY,
    fontWeight: NOTE_FONT_WEIGHT,
    fontSize: label.fontSize * scale,
    lineHeight: NOTE_LINE_HEIGHT,
  };

  return (
    <>
      <textarea
        ref={textareaRef}
        value={note.text}
        placeholder={placeholder}
        aria-label={placeholder}
        spellCheck={false}
        rows={1}
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={(event) => {
          const isCommit =
            event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
          if (!isCommit && event.key !== 'Escape') return;
          event.preventDefault();
          // Contained so the overlay does not also copy or cancel the capture.
          event.stopPropagation();
          onClose();
        }}
        className="note-editor absolute z-10 resize-none overflow-hidden border-0"
        // Geometry follows the live layout, so it cannot come from classes.
        style={{
          left: label.x * scale,
          top: label.y * scale,
          width: label.width * scale,
          height: label.height * scale,
          padding: `${padding.y * scale}px ${padding.x * scale}px`,
          paddingLeft: (padding.x + numberWidth) * scale,
          borderRadius: label.fontSize * NOTE_CORNER_EM * scale,
          background,
          caretColor: ink,
          ...typography,
        }}
      />
      {number !== undefined && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-10"
          style={{
            left: (label.x + padding.x) * scale,
            top: (label.y + padding.y) * scale,
            ...typography,
          }}
        >
          {number}.
        </span>
      )}
    </>
  );
}

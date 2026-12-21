/** Slider paired with an exact number, for the style panel. */

import { useEffect, useState } from 'react';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Upper end of the slider when the full range would make it too coarse. */
  sliderMax?: number;
  suffix?: string;
  /** Wraps a gesture so it lands as a single undo step. */
  onBegin: () => void;
  onChange: (value: number) => void;
  onCommit: () => void;
}

export function NumberField({
  label,
  value,
  min,
  max,
  sliderMax = max,
  suffix,
  onBegin,
  onChange,
  onCommit,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));

  // External changes, such as selecting another shape, must refresh the field.
  useEffect(() => {
    setDraft(String(Math.round(value)));
  }, [value]);

  const applyOnce = (next: number) => {
    onBegin();
    onChange(Math.min(max, Math.max(min, next)));
    onCommit();
  };

  const commitDraft = () => {
    const parsed = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(parsed)) setDraft(String(Math.round(value)));
    else if (parsed !== Math.round(value)) applyOnce(parsed);
  };

  return (
    <div className="flex h-7 items-center gap-3">
      <span className="w-20 shrink-0 text-xs text-content-secondary">{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={sliderMax}
        value={Math.min(value, sliderMax)}
        onPointerDown={onBegin}
        onPointerUp={onCommit}
        onPointerCancel={onCommit}
        onKeyDown={onBegin}
        onKeyUp={onCommit}
        onBlur={onCommit}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-w-0 flex-1"
      />
      <label className="flex h-6 w-13 shrink-0 items-center rounded-md bg-surface-700 px-2 text-[11px]">
        <input
          type="text"
          inputMode="numeric"
          aria-label={label}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            // Contained so the overlay does not also act on typed keys.
            event.stopPropagation();
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              applyOnce(Math.round(value) + (event.key === 'ArrowUp' ? 1 : -1));
            }
          }}
          className="w-full min-w-0 bg-transparent text-content-primary tabular-nums outline-none"
        />
        {suffix && <span className="text-content-muted">{suffix}</span>}
      </label>
    </div>
  );
}

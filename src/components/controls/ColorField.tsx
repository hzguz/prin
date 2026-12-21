/** Swatch grid with a custom colour, for the style panel. */

import { IconCheck, IconDropletOff } from '@tabler/icons-react';
import { useI18n } from '../../i18n';
import { isLightColor } from '../../lib/color';
import { COLOR_SWATCHES } from '../../types/annotations';

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Adds a "no fill" option, used for shape backgrounds. */
  allowTransparent?: boolean;
}

export function ColorField({ label, value, onChange, allowTransparent = false }: ColorFieldProps) {
  const t = useI18n((state) => state.t);
  const isTransparent = value === 'transparent';

  return (
    <div role="group" aria-label={label}>
      <div className="mb-2 flex h-6 items-center justify-between">
        <span className="text-xs text-content-secondary">{label}</span>
        <div className="flex items-center gap-1.5">
          {allowTransparent && (
            <button
              type="button"
              onClick={() => onChange('transparent')}
              title={t.toolbar.noFill}
              aria-label={t.toolbar.noFill}
              aria-pressed={isTransparent}
              className={`grid h-6 w-6 place-items-center rounded-md transition-colors ${
                isTransparent
                  ? 'bg-content-primary text-surface-900'
                  : 'text-content-secondary hover:bg-surface-600 hover:text-content-primary'
              }`}
            >
              <IconDropletOff size={14} stroke={1.75} />
            </button>
          )}
          <input
            type="text"
            value={isTransparent ? '' : value}
            placeholder="—"
            onChange={(event) => onChange(event.target.value)}
            spellCheck={false}
            aria-label={t.toolbar.customColor}
            className="h-6 w-18 rounded-md bg-surface-700 px-2 text-right text-[11px] text-content-primary tabular-nums"
          />
          <input
            type="color"
            value={isTransparent ? '#000000' : value}
            onChange={(event) => onChange(event.target.value)}
            title={t.toolbar.customColor}
            aria-label={t.toolbar.customColor}
            className="h-6 w-6 shrink-0"
          />
        </div>
      </div>

      <div className="grid grid-cols-12 gap-1">
        {COLOR_SWATCHES.map((swatch) => {
          const isActive = value === swatch;
          return (
            <button
              key={swatch}
              type="button"
              title={swatch}
              aria-label={swatch}
              aria-pressed={isActive}
              onClick={() => onChange(swatch)}
              style={{ backgroundColor: swatch }}
              className="grid aspect-square place-items-center rounded-full ring-1 ring-white/15 transition-transform ring-inset hover:scale-115"
            >
              {isActive && (
                // Contrast against the swatch itself, not the panel.
                <IconCheck
                  size={12}
                  stroke={3}
                  className={isLightColor(swatch) ? 'text-black/75' : 'text-white'}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

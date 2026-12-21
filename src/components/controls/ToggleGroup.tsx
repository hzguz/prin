/** Segmented row of icon toggles, for the style panel. */

export interface ToggleOption {
  id: string;
  title: string;
  icon: React.ReactNode;
  isActive: boolean;
  onClick: () => void;
}

interface ToggleGroupProps {
  label: string;
  options: ToggleOption[];
}

export function ToggleGroup({ label, options }: ToggleGroupProps) {
  return (
    <div className="flex h-7 items-center justify-between" role="group" aria-label={label}>
      <span className="text-xs text-content-secondary">{label}</span>
      <div className="flex gap-0.5 rounded-lg bg-surface-700 p-0.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            title={option.title}
            aria-label={option.title}
            aria-pressed={option.isActive}
            onClick={option.onClick}
            className={`grid h-6 w-8 place-items-center rounded-md transition-colors ${
              option.isActive
                ? 'bg-surface-500 text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            {option.icon}
          </button>
        ))}
      </div>
    </div>
  );
}

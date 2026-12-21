/** Renders a shortcut label such as "Ctrl+Shift+X" as separate keys. */
export function ShortcutKeys({ shortcut }: { shortcut: string }) {
  return (
    <span className="flex items-center gap-1">
      {shortcut.split('+').map((key) => (
        <kbd
          key={key}
          className="grid h-7 min-w-7 place-items-center rounded-md border border-white/10 bg-surface-700 px-2 font-sans text-xs font-medium text-content-primary"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

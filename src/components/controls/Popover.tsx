/** Anchored panel that opens toward whichever side of the screen has space. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const VIEWPORT_MARGIN = 8;

interface PopoverProps {
  trigger: (controls: { isOpen: boolean; toggle: () => void }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}

export function Popover({ trigger, children }: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const close = () => setIsOpen(false);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Contained here so Escape closes the panel without also cancelling
      // the whole capture.
      event.stopPropagation();
      setIsOpen(false);
    };

    // Capture phase: the toolbar stops presses from bubbling this far.
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative flex shrink-0">
      {trigger({ isOpen, toggle: () => setIsOpen((current) => !current) })}
      {isOpen && <PopoverPanel anchorRef={containerRef}>{children(close)}</PopoverPanel>}
    </div>
  );
}

interface PopoverPanelProps {
  anchorRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

function PopoverPanel({ anchorRef, children }: PopoverPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [opensUp, setOpensUp] = useState(false);
  const [shiftX, setShiftX] = useState(0);

  useLayoutEffect(() => {
    const anchor = anchorRef.current?.getBoundingClientRect();
    const panel = panelRef.current;
    if (!anchor || !panel) return;

    const spaceBelow = window.innerHeight - anchor.bottom - VIEWPORT_MARGIN * 2;
    setOpensUp(panel.offsetHeight > spaceBelow && anchor.top > spaceBelow);

    const overflow = anchor.left + panel.offsetWidth + VIEWPORT_MARGIN - window.innerWidth;
    setShiftX(-Math.max(0, overflow));
  }, [anchorRef]);

  return (
    <div
      ref={panelRef}
      className={`animate-fade-in absolute left-0 z-40 rounded-xl border border-white/10 bg-surface-800 shadow-panel ${
        opensUp ? 'bottom-full mb-3' : 'top-full mt-3'
      }`}
      // Offset depends on the measured viewport overflow.
      style={{ marginLeft: shiftX }}
    >
      {children}
    </div>
  );
}

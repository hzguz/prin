import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconCapture } from '@tabler/icons-react';
import { NoteDemo } from '../components/home/NoteDemo';
import { ShortcutKeys } from '../components/home/ShortcutKeys';
import { TitleBar } from '../components/window/TitleBar';
import { useI18n } from '../i18n';
import { isMacPlatform } from '../lib/platform';
import { SettingsWindow } from './SettingsWindow';

export function HomeWindow() {
  const [error, setError] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const settingsRef = useRef<HTMLElement>(null);
  const t = useI18n((state) => state.t);

  // The tray's Settings entry lands on the panel itself, which is always here.
  useEffect(() => {
    const unlisten = listen('navigate-settings', () => settingsRef.current?.focus());
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  const refreshShortcut = useCallback(() => {
    invoke<string | null>('active_shortcut')
      .then(setShortcut)
      .catch(() => setShortcut(null));
  }, []);

  useEffect(refreshShortcut, [refreshShortcut]);

  const startCapture = useCallback(async () => {
    setCapturing(true);
    setError(null);
    try {
      await invoke('open_overlay');
    } catch (reason) {
      setError(String(reason));
    } finally {
      setCapturing(false);
    }
  }, []);

  // Conventional macOS window keys; Cmd+W comes from the native app menu.
  useEffect(() => {
    if (!isMacPlatform()) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void getCurrentWindow().hide();
      } else if (event.metaKey && event.key === ',') {
        event.preventDefault();
        settingsRef.current?.focus();
      } else if (event.metaKey && event.key === 'Enter') {
        event.preventDefault();
        void startCapture();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [startCapture]);

  return (
    <div
      className={`flex h-screen flex-col overflow-hidden bg-surface-900 ${
        isMacPlatform() ? 'rounded-xl border border-white/8' : ''
      }`}
    >
      <TitleBar />

      <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_20rem]">
        <section className="grid min-h-0 place-items-center overflow-y-auto px-10 py-8">
          <div className="w-full max-w-105">
            <NoteDemo />

            <h1 className="mt-8 max-w-md text-[26px] leading-tight font-bold tracking-tight text-balance text-content-primary">
              {t.home.title}
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-content-secondary">
              {t.home.subtitle}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => void startCapture()}
                disabled={capturing}
                className="flex h-11 items-center gap-2.5 rounded-xl bg-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-60"
              >
                <IconCapture size={18} stroke={1.9} />
                {capturing ? t.home.openingCapture : t.home.newCapture}
              </button>
              {shortcut && <ShortcutKeys shortcut={shortcut} />}
            </div>

            {error && (
              <p role="alert" className="mt-4 max-w-md text-xs break-words text-red-400">
                {error}
              </p>
            )}
          </div>
        </section>

        <aside
          ref={settingsRef}
          tabIndex={-1}
          aria-label={t.settings.title}
          className="min-h-0 overflow-y-auto border-l border-white/8 bg-surface-800 outline-none"
        >
          <SettingsWindow onShortcutChange={setShortcut} />
        </aside>
      </main>
    </div>
  );
}

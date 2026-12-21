/**
 * Settings panel: capture hotkey, launch-on-login, and interface language.
 *
 * Settings are owned by the Rust side — the hotkey because only it can ask the
 * OS to register a global binding, autostart because it writes to the OS login
 * items, and language so the native system tray menu stays localized.
 */

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { Switch } from '../components/controls/Switch';
import { ShortcutRecorder } from '../components/settings/ShortcutRecorder';
import { type Locale, SUPPORTED_LOCALES, useI18n } from '../i18n';
import { isMacPlatform } from '../lib/platform';

type SaveState = { tone: 'idle' | 'saved' | 'error'; message?: string };

interface SettingsWindowProps {
  /** Keeps the shortcut shown elsewhere in step with a new recording. */
  onShortcutChange: (label: string) => void;
}

export function SettingsWindow({ onShortcutChange }: SettingsWindowProps) {
  const [shortcut, setShortcut] = useState<string | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [loading, setLoading] = useState(true);
  const [save, setSave] = useState<SaveState>({ tone: 'idle' });

  const locale = useI18n((state) => state.locale);
  const t = useI18n((state) => state.t);
  const setLocale = useI18n((state) => state.setLocale);
  const isMac = isMacPlatform();

  useEffect(() => {
    Promise.all([
      invoke<string | null>('active_shortcut'),
      invoke<boolean>('autostart_enabled'),
    ])
      .then(([activeShortcut, autostartEnabled]) => {
        setShortcut(activeShortcut);
        setAutostart(autostartEnabled);
      })
      .catch((reason) => setSave({ tone: 'error', message: String(reason) }))
      .finally(() => setLoading(false));
  }, []);

  // Success is transient; a failure stays until the next attempt so it cannot
  // be missed.
  useEffect(() => {
    if (save.tone !== 'saved') return;
    const timer = window.setTimeout(() => setSave({ tone: 'idle' }), 2200);
    return () => window.clearTimeout(timer);
  }, [save]);

  const applyShortcut = useCallback(
    async (label: string) => {
      try {
        await invoke('set_capture_shortcut', { label });
        setShortcut(label);
        onShortcutChange(label);
        setSave({ tone: 'saved', message: useI18n.getState().t.settings.savedShortcut });
      } catch (reason) {
        // The old binding stays live on failure, so nothing is lost.
        setSave({ tone: 'error', message: String(reason) });
      }
    },
    [onShortcutChange],
  );

  const setShortcutRecording = useCallback(async (recording: boolean) => {
    try {
      await invoke('set_shortcut_recording', { recording });
    } catch (reason) {
      setSave({ tone: 'error', message: String(reason) });
      throw reason;
    }
  }, []);

  const toggleAutostart = useCallback(async (enabled: boolean) => {
    try {
      await invoke('set_autostart', { enabled });
      setAutostart(enabled);
      const currentT = useI18n.getState().t;
      setSave({
        tone: 'saved',
        message: enabled ? currentT.settings.savedAutostartOn : currentT.settings.savedAutostartOff,
      });
    } catch (reason) {
      setSave({ tone: 'error', message: String(reason) });
    }
  }, []);

  const changeLanguage = useCallback(
    async (nextLocale: Locale) => {
      if (nextLocale === locale) return;
      try {
        await setLocale(nextLocale);
        setSave({
          tone: 'saved',
          message: useI18n.getState().t.settings.savedLanguage,
        });
      } catch (reason) {
        setSave({ tone: 'error', message: String(reason) });
      }
    },
    [locale, setLocale],
  );

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-content-muted">{t.common.loading}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 px-6 py-6">
        <h2 className="text-sm font-semibold text-content-primary">{t.settings.title}</h2>

        <div className="mt-2 divide-y divide-white/8">
          <Setting
            title={t.settings.shortcutTitle}
            description={isMac ? t.settings.shortcutDescMac : t.settings.shortcutDescWindows}
          >
            <ShortcutRecorder
              value={shortcut}
              onRecord={applyShortcut}
              onRecordingChange={setShortcutRecording}
            />
          </Setting>

          <Setting
            title={t.settings.autostartTitle}
            description={t.settings.autostartDesc}
            aside={
              <Switch
                label={t.settings.autostartTitle}
                checked={autostart}
                onChange={(enabled) => void toggleAutostart(enabled)}
              />
            }
          />

          <Setting title={t.settings.languageTitle}>
            <div className="flex gap-0.5 rounded-lg bg-surface-700 p-0.5">
              {SUPPORTED_LOCALES.map((item) => {
                const isActive = locale === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => void changeLanguage(item.id)}
                    className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-surface-500 text-content-primary'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </Setting>
        </div>
      </div>

      <footer role="status" className="sticky bottom-0 flex min-h-10 items-center gap-2 bg-surface-800 px-6 py-3 text-xs">
        {save.tone === 'idle' ? (
          <span className="text-content-muted">{t.home.trayFooter}</span>
        ) : (
          <>
            {save.tone === 'error' ? (
              <IconAlertTriangle size={15} stroke={1.75} className="shrink-0 text-red-400" />
            ) : (
              <IconCheck size={15} stroke={2} className="shrink-0 text-emerald-400" />
            )}
            <span
              className={`min-w-0 break-words ${
                save.tone === 'error' ? 'text-red-400' : 'text-content-primary'
              }`}
            >
              {save.message}
            </span>
          </>
        )}
      </footer>
    </div>
  );
}

interface SettingProps {
  title: string;
  description?: string;
  /** Compact control placed beside the title. */
  aside?: React.ReactNode;
  children?: React.ReactNode;
}

function Setting({ title, description, aside, children }: SettingProps) {
  return (
    <section className="py-5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-[13px] font-medium text-content-primary">{title}</h3>
        {aside}
      </div>
      {description && (
        <p className="mt-1 text-xs leading-relaxed text-content-muted">{description}</p>
      )}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

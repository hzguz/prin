import { getCurrentWindow } from '@tauri-apps/api/window';
import { IconMinus, IconSquare, IconX } from '@tabler/icons-react';
import appIcon from '../../assets/app-icon.svg';
import { useI18n } from '../../i18n';
import { isMacPlatform } from '../../lib/platform';

export function TitleBar() {
  const appWindow = getCurrentWindow();
  const t = useI18n((state) => state.t);
  // macOS draws its own window buttons over the left end of the bar.
  const isMac = isMacPlatform();

  return (
    <header className="flex h-10 shrink-0 items-stretch border-b border-white/8 bg-surface-900">
      <div
        data-tauri-drag-region
        className={`flex min-w-0 flex-1 items-center gap-4 pr-4 ${isMac ? 'pl-24' : 'pl-4'}`}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest('button')) return;
          void appWindow.toggleMaximize();
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-2">
          <img
            data-tauri-drag-region
            src={appIcon}
            alt=""
            className="h-4.5 w-4.5"
          />
          <span data-tauri-drag-region className="text-[13px] font-semibold tracking-tight text-content-primary">
            prin
          </span>
        </div>
      </div>

      {!isMac && (
        <div className="flex shrink-0">
          <WindowButton label={t.titleBar.minimize} onClick={() => void appWindow.minimize()}>
            <IconMinus size={16} stroke={1.6} />
          </WindowButton>
          <WindowButton label={t.titleBar.maximize} onClick={() => void appWindow.toggleMaximize()}>
            <IconSquare size={13} stroke={1.6} />
          </WindowButton>
          <WindowButton label={t.titleBar.closeToTray} danger onClick={() => void appWindow.hide()}>
            <IconX size={17} stroke={1.6} />
          </WindowButton>
        </div>
      )}
    </header>
  );
}

interface WindowButtonProps {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}

function WindowButton({ label, onClick, children, danger = false }: WindowButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`grid w-12 place-items-center text-content-muted transition ${
        danger ? 'hover:bg-red-500 hover:text-white' : 'hover:bg-white/8 hover:text-content-primary'
      }`}
    >
      {children}
    </button>
  );
}

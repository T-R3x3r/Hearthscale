import { useAppData } from './app-data.tsx';
import { CloseIcon } from './icons.tsx';

/**
 * Settings, as far as they exist today: the layout from the design study with
 * every control in place but inert. The appearance picker and the switches
 * gain behavior when the settings surface is actually built — the theme
 * follows the system preference until then.
 */
export function SettingsModal() {
  const { settingsOpen, closeSettings } = useAppData();
  if (!settingsOpen) return null;

  return (
    <div
      onClick={closeSettings}
      className="fixed inset-0 z-60 flex items-center justify-center"
      style={{ background: 'rgba(4,9,18,.55)' }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-[460px] overflow-hidden rounded-(--r-lg) border"
        style={{
          borderColor: 'var(--line)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow)',
        }}
      >
        <div
          className="flex items-center border-b px-5 py-4"
          style={{ borderColor: 'var(--line)' }}
        >
          <p className="m-0 text-[15px] font-semibold">Settings</p>
          <button
            type="button"
            onClick={closeSettings}
            aria-label="Close settings"
            className="ml-auto grid size-7 cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover)"
            style={{ color: 'var(--fg2)' }}
          >
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="p-5">
          <p
            className="m-0 mb-2.5 font-mono text-[10px] tracking-[0.12em] uppercase"
            style={{ color: 'var(--fg3)' }}
          >
            Appearance
          </p>
          <div className="mb-[22px] flex gap-2">
            {(['System', 'Light', 'Dark'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className="flex-1 cursor-pointer rounded-(--r-sm) border p-2.5 text-[13.5px] hover:border-(--gold)"
                style={{ borderColor: 'var(--line2)', background: 'var(--panel2)' }}
              >
                {name}
              </button>
            ))}
          </div>
          <SettingRow
            title="Keep this machine available"
            detail="Stay online and answer chats after sign-out."
            on
          />
          <SettingRow
            title="Launch at login"
            detail="Start Hearthscale when this machine boots."
            on={false}
          />
        </div>
      </div>
    </div>
  );
}

function SettingRow({ title, detail, on }: { title: string; detail: string; on: boolean }) {
  return (
    <div className="flex items-center gap-3 border-t py-3.5" style={{ borderColor: 'var(--line)' }}>
      <div className="flex-1">
        <p className="m-0 text-[13.5px] font-medium">{title}</p>
        <p className="mt-[3px] mb-0 text-[12.5px]" style={{ color: 'var(--fg2)' }}>
          {detail}
        </p>
      </div>
      {on ? (
        <span
          className="flex h-[23px] w-10 shrink-0 items-center justify-end rounded-md p-0.5"
          style={{ background: 'linear-gradient(180deg,#ffd074,#ff9d2e)' }}
        >
          <span className="size-[19px] rounded" style={{ background: '#fff' }} />
        </span>
      ) : (
        <span
          className="flex h-[23px] w-10 shrink-0 items-center rounded-md border p-0.5"
          style={{ background: 'var(--bubble)', borderColor: 'var(--line2)' }}
        >
          <span className="size-[19px] rounded" style={{ background: 'var(--fg3)' }} />
        </span>
      )}
    </div>
  );
}

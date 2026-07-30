import { useAppData } from './app-data.tsx';
import { CheckIcon, CloseIcon } from './icons.tsx';
import { useThemeControl, type ThemePreference } from './theme.ts';

const APPEARANCE_OPTIONS: { name: string; value: ThemePreference }[] = [
  { name: 'System', value: 'system' },
  { name: 'Light', value: 'light' },
  { name: 'Dark', value: 'dark' },
];

/**
 * Settings. Appearance works; the availability switches are visibly disabled
 * until the machine-side settings surface exists to back them.
 */
export function SettingsModal() {
  const { settingsOpen, closeSettings } = useAppData();
  const { preference, setPreference } = useThemeControl();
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
            {APPEARANCE_OPTIONS.map(({ name, value }) => {
              const selected = preference === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPreference(value)}
                  aria-pressed={selected}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-(--r-sm) border p-2.5 text-[13.5px] hover:border-(--gold)"
                  style={{
                    borderColor: selected ? 'var(--gold)' : 'var(--line2)',
                    background: selected ? 'var(--panel)' : 'var(--panel2)',
                    fontWeight: selected ? 500 : 400,
                  }}
                >
                  {selected && <CheckIcon size={13} stroke="var(--gold)" />}
                  {name}
                </button>
              );
            })}
          </div>
          <SettingRow
            title="Keep this machine available"
            detail="Stay online and answer chats after sign-out."
          />
          <SettingRow title="Launch at login" detail="Start Hearthscale when this machine boots." />
        </div>
      </div>
    </div>
  );
}

/** A planned setting: visibly disabled until there is machinery behind it. */
function SettingRow({ title, detail }: { title: string; detail: string }) {
  return (
    <div
      className="flex items-center gap-3 border-t py-3.5 opacity-45 select-none"
      style={{ borderColor: 'var(--line)' }}
      aria-disabled="true"
      title="Coming soon"
    >
      <div className="flex-1">
        <p className="m-0 text-[13.5px] font-medium">{title}</p>
        <p className="mt-[3px] mb-0 text-[12.5px]" style={{ color: 'var(--fg2)' }}>
          {detail}
        </p>
      </div>
      <span
        className="flex h-[23px] w-10 shrink-0 items-center rounded-md border p-0.5"
        style={{ background: 'var(--bubble)', borderColor: 'var(--line2)' }}
      >
        <span className="size-[19px] rounded" style={{ background: 'var(--fg3)' }} />
      </span>
    </div>
  );
}

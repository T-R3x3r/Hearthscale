import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useAppData } from './app-data.tsx';
import { CheckIcon, CloseIcon } from './icons.tsx';
import { useIsMobile } from './media.ts';
import { useThemeControl, type ThemePreference } from './theme.ts';

const APPEARANCE_OPTIONS: { name: string; value: ThemePreference }[] = [
  { name: 'System', value: 'system' },
  { name: 'Light', value: 'light' },
  { name: 'Dark', value: 'dark' },
];

/**
 * Settings — a centered modal on desktop, a bottom sheet on phones (slides up
 * from the bottom edge; dragging it down closes it). Appearance works; the
 * availability switches are visibly disabled until the machine-side settings
 * surface exists to back them.
 */
export function SettingsModal() {
  const { settingsOpen, closeSettings } = useAppData();
  const isMobile = useIsMobile();
  if (!settingsOpen) return null;
  return isMobile ? (
    <SettingsSheet onClose={closeSettings} />
  ) : (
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
        <SettingsContent />
      </div>
    </div>
  );
}

/** The phone presentation: most of the screen, anchored to the bottom edge. */
function SettingsSheet({ onClose }: { onClose: () => void }) {
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);
  // The release handler needs the live drag distance; state alone can be a
  // render behind when move and up land in the same tick.
  const dragYRef = useRef(0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const close = () => {
    setClosing(true);
    setTimeout(onClose, 240);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragStart.current = event.clientY;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers can't be captured; the drag
      // still works while the pointer stays over the grab region.
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current === null) return;
    dragYRef.current = Math.max(0, event.clientY - dragStart.current);
    setDragY(dragYRef.current);
  };
  const onPointerUp = () => {
    if (dragStart.current === null) return;
    dragStart.current = null;
    if (dragYRef.current > 110) {
      close();
    } else {
      dragYRef.current = 0;
      setDragY(0);
    }
  };

  const offscreen = !entered || closing;
  return (
    <div
      onClick={close}
      className="fixed inset-0 z-60"
      style={{
        background: 'rgba(4,9,18,.55)',
        opacity: offscreen ? 0 : 1,
        transition: 'opacity 240ms ease',
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="fixed inset-x-0 bottom-0 flex h-[88dvh] flex-col overflow-hidden rounded-t-2xl border-x border-t"
        style={{
          borderColor: 'var(--line)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow)',
          transform: offscreen ? 'translateY(100%)' : `translateY(${dragY}px)`,
          transition:
            dragStart.current !== null ? 'none' : 'transform 240ms cubic-bezier(.4,0,.2,1)',
          touchAction: 'none',
        }}
      >
        {/* The grab region: handle pill + title row. Dragging it down closes. */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="shrink-0 cursor-grab select-none"
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <span className="h-1 w-9 rounded-full" style={{ background: 'var(--line2)' }} />
          </div>
          <div
            className="flex items-center border-b px-5 pt-1 pb-3.5"
            style={{ borderColor: 'var(--line)' }}
          >
            <p className="m-0 text-[15px] font-semibold">Settings</p>
            <button
              type="button"
              onClick={close}
              aria-label="Close settings"
              className="ml-auto grid size-7 cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover)"
              style={{ color: 'var(--fg2)' }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SettingsContent />
        </div>
      </div>
    </div>
  );
}

function SettingsContent() {
  const { preference, setPreference } = useThemeControl();
  return (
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

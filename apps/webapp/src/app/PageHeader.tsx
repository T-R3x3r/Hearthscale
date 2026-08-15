import type { ReactNode } from 'react';
import { useAppData } from './app-data.tsx';
import { MenuIcon, StatusDot } from '@hearthscale/ui';
import type { RelayStatus } from './chat/useRelay.ts';

const RELAY_TEXT: Record<RelayStatus, string> = {
  loading: 'Loading relay',
  unavailable: 'Relay not configured',
  connecting: 'Connecting to relay',
  connected: 'Relay connected',
  reconnecting: 'Reconnecting to relay',
  offline: 'Browser offline',
  unauthorized: 'Relay session rejected',
};

/** The mono, uppercase connection readout in every page header's right
 * corner. Phones keep the dot and drop the words. */
export function RelayIndicator() {
  const { relayStatus } = useAppData();
  return (
    <div
      className="ml-auto flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] uppercase"
      style={{ color: 'var(--fg3)' }}
    >
      <StatusDot size={6} on={relayStatus === 'connected'} />
      <span className="max-md:hidden">{RELAY_TEXT[relayStatus]}</span>
    </div>
  );
}

/**
 * The slim page header: title left, relay state right, and anything a page
 * wants beside its title (chat puts the device·model picker there) between.
 * `actions` sits past the relay readout, at the far right — that is where a
 * pane toggle belongs, because it acts on the whole screen rather than on the
 * page's content. On phones a two-stripe button leads, opening the sidebar.
 */
export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const { setSidebarOpen } = useAppData();
  return (
    <header
      className="flex shrink-0 items-center gap-2.5 border-b px-[18px] py-3 max-md:px-3"
      style={{ borderColor: 'var(--line)' }}
    >
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        title="Open sidebar"
        aria-label="Open sidebar"
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover) md:hidden"
        style={{ color: 'var(--fg2)' }}
      >
        <MenuIcon size={18} />
      </button>
      <p className="m-0 min-w-0 max-w-[280px] overflow-hidden text-[14.5px] font-semibold text-ellipsis whitespace-nowrap max-md:shrink">
        {title}
      </p>
      {children}
      <RelayIndicator />
      {actions}
    </header>
  );
}

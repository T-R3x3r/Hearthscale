import type { ReactNode } from 'react';
import { useAppData } from './app-data.tsx';
import { StatusDot } from './icons.tsx';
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

/** The mono, uppercase connection readout in every page header's right corner. */
export function RelayIndicator() {
  const { relayStatus } = useAppData();
  return (
    <div
      className="ml-auto flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] uppercase"
      style={{ color: 'var(--fg3)' }}
    >
      <StatusDot size={6} on={relayStatus === 'connected'} />
      {RELAY_TEXT[relayStatus]}
    </div>
  );
}

/**
 * The slim page header: title left, relay state right, and anything a page
 * wants beside its title (chat puts the device·model picker there) between.
 */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header
      className="flex shrink-0 items-center gap-2.5 border-b px-[18px] py-3"
      style={{ borderColor: 'var(--line)' }}
    >
      <p className="m-0 max-w-[280px] overflow-hidden text-[14.5px] font-semibold text-ellipsis whitespace-nowrap">
        {title}
      </p>
      {children}
      <RelayIndicator />
    </header>
  );
}

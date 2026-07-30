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

/** Slim page header for non-chat routes: title left, relay state right. */
export function PageHeader({ title }: { title: string }) {
  return (
    <header
      className="flex shrink-0 items-center gap-3 border-b px-[18px] py-3"
      style={{ borderColor: 'var(--line)' }}
    >
      <p className="m-0 text-[14.5px] font-semibold">{title}</p>
      <RelayIndicator />
    </header>
  );
}

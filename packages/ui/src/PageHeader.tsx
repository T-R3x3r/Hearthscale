import type { ReactNode } from 'react';
import { MenuIcon, StatusDot } from './icons.js';
import { IconButton } from './Button.js';

export type RelayStatus =
  | 'loading'
  | 'unavailable'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'unauthorized';

const RELAY_TEXT: Record<RelayStatus, string> = {
  loading: 'Loading relay',
  unavailable: 'Relay not configured',
  connecting: 'Connecting to relay',
  connected: 'Relay connected',
  reconnecting: 'Reconnecting to relay',
  offline: 'Browser offline',
  unauthorized: 'Relay session rejected',
};

/**
 * The mono, uppercase connection readout in every page header's right corner.
 * Phones keep the dot and drop the words.
 * @category Navigation
 */
export function RelayIndicator({ status }: { status: RelayStatus }) {
  return (
    <div
      data-state={status}
      className="hs-relay-indicator ml-auto flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] uppercase"
      style={{ color: 'var(--fg3)' }}
    >
      <StatusDot size={6} on={status === 'connected'} />
      <span className="max-md:hidden">{RELAY_TEXT[status]}</span>
    </div>
  );
}

export interface PageHeaderProps {
  title: string;
  /** Controls that belong beside the title — chat puts its model picker here. */
  children?: ReactNode;
  /** Connection state, rendered hard right. Omit on surfaces with no relay. */
  relayStatus?: RelayStatus;
  /** Opens the sidebar drawer. Supply it and the two-stripe button appears on phones. */
  onOpenSidebar?: () => void;
}

/**
 * The slim page header: title left, relay state right, and anything the page
 * wants beside its title between them.
 *
 * It is 44px of chrome and stays that height — never grow it with a second
 * row; put page-level headings in the body with `<PageTitle>`.
 * @category Navigation
 */
export function PageHeader({ title, children, relayStatus, onOpenSidebar }: PageHeaderProps) {
  return (
    <header
      className="hs-page-header flex shrink-0 items-center gap-2.5 border-b px-[18px] py-3 max-md:px-3"
      style={{ borderColor: 'var(--line)' }}
    >
      {onOpenSidebar && (
        <IconButton
          aria-label="Open sidebar"
          title="Open sidebar"
          onClick={onOpenSidebar}
          className="md:hidden"
        >
          <MenuIcon size={18} />
        </IconButton>
      )}
      <p className="m-0 max-w-[280px] min-w-0 overflow-hidden text-[14.5px] font-semibold text-ellipsis whitespace-nowrap max-md:shrink">
        {title}
      </p>
      {children}
      {relayStatus && <RelayIndicator status={relayStatus} />}
    </header>
  );
}

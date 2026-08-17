import { useEffect, type ReactNode } from 'react';
import { Button } from './Button.js';
import { MonoLabel } from './Typography.js';

export interface PermissionCardProps {
  /** A 20px icon from this library, saying what kind of reach is being asked for. */
  icon?: ReactNode;
  /** The mono header, e.g. "Permission · read + write". */
  label: string;
  /** The scope, in a sentence. Put the path or server in `<code>`-weight mono. */
  children: ReactNode;
  /** Extra body the agent supplied — its reason for asking. */
  detail?: string | undefined;
  acceptLabel?: string;
  declineLabel?: string;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * The gate: nothing the agent asked for has happened yet, and the dashed
 * border is the whole point — every other card in the transcript is solid,
 * because every other card describes something that already exists.
 *
 * Enter grants and Escape declines while the card is mounted. The keys are
 * bound on `window`, not the card, so the answer costs nothing even when the
 * composer has focus — which it will, because the user was typing.
 * @category Chat
 */
export function PermissionCard({
  icon,
  label,
  children,
  detail,
  acceptLabel = 'Allow',
  declineLabel = 'Not now',
  onAccept,
  onDecline,
}: PermissionCardProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        onAccept();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onDecline();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAccept, onDecline]);

  return (
    <div
      role="group"
      aria-label="Permission needed"
      className="hs-permission-card rounded-(--r-lg) border border-dashed px-4 pt-[15px] pb-3.5"
      style={{ borderColor: 'var(--line2)', background: 'var(--panel)' }}
    >
      <div className="flex items-center gap-[9px]">
        {icon}
        <MonoLabel>{label}</MonoLabel>
      </div>
      <p className="mt-[11px] mb-0 text-[14.5px] leading-[1.55]">{children}</p>
      {detail && (
        <p className="mt-2 mb-0 text-[13.5px] leading-[1.5]" style={{ color: 'var(--fg2)' }}>
          {detail}
        </p>
      )}
      <div
        className="mt-[15px] flex items-center gap-2 border-t border-dashed pt-[13px]"
        style={{ borderColor: 'var(--line)' }}
      >
        <div className="flex-1" />
        <Button variant="ghost" size="sm" onClick={onDecline}>
          {declineLabel}
          <KeyChip>Esc</KeyChip>
        </Button>
        <Button variant="gold" size="sm" onClick={onAccept}>
          {acceptLabel}
          <KeyChip on="gold">Enter</KeyChip>
        </Button>
      </div>
    </div>
  );
}

/** The keyboard hint inside a gate's buttons. `gold` drops the border and
 *  darkens the fill instead, because a `--line2` border is invisible on gold. */
function KeyChip({ children, on = 'ghost' }: { children: string; on?: 'ghost' | 'gold' }) {
  return (
    <span
      className="ml-[9px] rounded-[4px] px-[5px] py-px font-mono text-[10px]"
      style={
        on === 'gold'
          ? { background: 'rgba(0,0,0,.16)', color: 'var(--goldink)' }
          : { border: '1px solid var(--line2)', color: 'var(--fg3)' }
      }
    >
      {children}
    </span>
  );
}

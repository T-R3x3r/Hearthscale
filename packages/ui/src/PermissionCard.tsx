import { useEffect, type ReactNode } from 'react';
import { LockClosedGlyph } from './shell-icons.js';

export interface PermissionCardProps {
  /** The mono header, e.g. "PERMISSION · FILE WRITE". */
  label: string;
  /** What will happen, in a sentence. Put a path or a host in a mono chip. */
  children: ReactNode;
  /** A second paragraph: the reason the ask reached the user. */
  detail?: ReactNode;
  /** A third answer, drawn left of the two — a durable allowance. */
  extra?: ReactNode;
  acceptLabel?: string;
  declineLabel?: string;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * The gate: nothing the agent asked for has happened yet, and the dashed
 * border is the whole point — every other card in the transcript is solid,
 * because every other card describes something that already exists.
 * Inline-style on the shell token set; renders inside `.hs-shell`.
 *
 * Enter grants and Escape declines while the card is mounted. The keys are
 * bound on `window`, not the card, so the answer costs nothing even when the
 * composer has focus — which it will, because the user was typing.
 * @category Chat
 */
export function PermissionCard({
  label,
  children,
  detail,
  extra,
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
      className="hs-permission-card"
      style={{
        margin: '8px 0 2px',
        padding: '13px 15px',
        borderRadius: 'var(--r-card)',
        border: 'var(--bw) dashed var(--cardb)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <LockClosedGlyph size={13} style={{ color: 'var(--mut)' }} />
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-pip)',
            letterSpacing: '0.12em',
            color: 'var(--mut)',
          }}
        >
          {label}
        </span>
      </div>
      <span style={{ fontSize: 'var(--fs-row)', color: 'var(--text)', lineHeight: 1.6 }}>
        {children}
      </span>
      {detail && (
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)', lineHeight: 1.6 }}>
          {detail}
        </span>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {extra}
        <span style={{ flex: 1 }} />
        <span
          className="hs-glassbtn"
          onClick={onDecline}
          style={{
            padding: '5px 14px',
            fontSize: 'var(--fs-body)',
            color: 'var(--text)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          {declineLabel}
          <KeyChip>Esc</KeyChip>
        </span>
        <span
          onClick={onAccept}
          style={{
            padding: '5px 16px',
            borderRadius: 'var(--r-row)',
            fontSize: 'var(--fs-body)',
            fontWeight: 'var(--fw-semi)',
            color: 'var(--accent-ink)',
            cursor: 'pointer',
            userSelect: 'none',
            background: 'var(--accent-grad)',
            boxShadow: 'var(--accent-shadow)',
          }}
        >
          {acceptLabel}
          <KeyChip on="accent">Enter</KeyChip>
        </span>
      </div>
    </div>
  );
}

/** The keyboard hint inside a gate's button. On the accent the border would
 *  be invisible, so that chip darkens the fill instead. */
function KeyChip({ children, on = 'glass' }: { children: string; on?: 'glass' | 'accent' }) {
  return (
    <span
      style={{
        marginLeft: 9,
        padding: '1px 5px',
        borderRadius: 'var(--r-ctl)',
        fontFamily: 'var(--font-mono)',
        fontSize: 'var(--fs-pip)',
        ...(on === 'accent'
          ? { background: 'rgba(0,0,0,.16)' }
          : { border: 'var(--bw) solid var(--cardb)', color: 'var(--dim)' }),
      }}
    >
      {children}
    </span>
  );
}

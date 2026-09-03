/**
 * The transcript's live status line: a mark and a phrase with a subject
 * ("Reading store.ts"), swept by a soft highlight while the turn runs. The
 * phrase renders twice — a muted base and a bright copy under a moving
 * mask — so the text itself never moves. `meta` sits after it, outside the
 * sweep, for the ticking clock. Inline-style on the shell token set;
 * renders inside `.hs-shell`.
 */
import type { ReactNode } from 'react';

export interface LiveStatusProps {
  /** The mark for what is happening: the tool's glyph, or the thinking mark. */
  icon?: ReactNode;
  /** What is happening, with its subject. */
  label: string;
  /** Three rising dots after the label, for a phrase with no subject. */
  dots?: boolean;
  /** Elapsed time or a step count; ticks without touching the label. */
  meta?: ReactNode;
  /** Paints the phrase in the failure colour and stops the sweep. */
  failed?: boolean;
}

/** @category Chat */
export function LiveStatus({ icon, label, dots, meta, failed }: LiveStatusProps) {
  const phrase = (
    <>
      {icon && (
        <span
          style={{ display: 'grid', placeItems: 'center', width: 14, height: 14, flex: 'none' }}
        >
          {icon}
        </span>
      )}
      <span style={{ whiteSpace: 'nowrap' }}>
        {label}
        {dots && (
          <span className="hs-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        )}
      </span>
    </>
  );
  return (
    <div
      role="status"
      className="hs-live"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        margin: '6px 0 2px',
        fontSize: 12,
        lineHeight: '18px',
      }}
    >
      <span className="hs-shimmer" style={failed ? { color: 'var(--bad)' } : undefined}>
        {phrase}
        {!failed && (
          <span className="hs-shimmer-hi" aria-hidden="true">
            {phrase}
          </span>
        )}
      </span>
      {meta && (
        <span style={{ color: 'var(--dim)', fontVariantNumeric: 'tabular-nums', flex: 'none' }}>
          {meta}
        </span>
      )}
    </div>
  );
}

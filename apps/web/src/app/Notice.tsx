import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** The inline, bordered notice row used across chat states and transcripts. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-(--r) border px-[13px] py-[9px] text-[13px]"
      style={{ borderColor: 'var(--line)', color: 'var(--fg2)' }}
    >
      {children}
    </div>
  );
}

/** A gradient-text link, underlined in gold — the accent treatment for
 * actions that live inside body copy. */
export function GoldLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="hs-gold-text text-[13px] underline decoration-(--gold) underline-offset-3"
    >
      {children}
    </Link>
  );
}

/** Same treatment as GoldLink for onClick actions. */
export function GoldActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hs-gold-text cursor-pointer border-0 bg-transparent p-0 text-[13px] underline decoration-(--gold) underline-offset-3"
    >
      {children}
    </button>
  );
}

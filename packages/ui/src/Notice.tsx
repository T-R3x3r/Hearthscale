import type { ReactNode } from 'react';

/**
 * The inline, bordered notice row — how the product states a condition
 * ("no device paired", "relay reconnecting", "stopped") without stealing the
 * page. Compose the message from plain text plus a `GoldActionButton` for
 * its one remedy.
 * @category Surfaces
 */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      className="hs-notice inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-(--r-row) border px-[13px] py-[9px] text-[13px]"
      style={{ borderColor: 'var(--line)', color: 'var(--mut)' }}
    >
      {children}
    </div>
  );
}


/** A gradient-text action, underlined in the accent — the treatment for actions inside body copy. @category Actions */
export function GoldActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hs-gold-action-button hs-gold-text cursor-pointer border-0 bg-transparent p-0 text-[13px] underline decoration-(--accent) underline-offset-3"
    >
      {children}
    </button>
  );
}

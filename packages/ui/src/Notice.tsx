import type { MouseEventHandler, ReactNode } from 'react';

/**
 * The inline, bordered notice row — how the product states a condition
 * ("no device paired", "relay reconnecting", "stopped") without stealing the
 * page. Compose the message from plain text plus a `GoldLink` or
 * `GoldActionButton` for its one remedy.
 * @category Surfaces
 */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      className="hs-notice inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-(--r) border px-[13px] py-[9px] text-[13px]"
      style={{ borderColor: 'var(--line)', color: 'var(--fg2)' }}
    >
      {children}
    </div>
  );
}

export interface GoldLinkProps {
  href: string;
  children: string;
  /**
   * Intercept the navigation. This is how a client-side router adopts the
   * link without the library depending on one: `preventDefault()` and route.
   */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

/**
 * A gradient-text link, underlined in gold — the accent treatment for
 * actions that live inside body copy.
 * @category Actions
 */
export function GoldLink({ href, children, onClick }: GoldLinkProps) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="hs-gold-link hs-gold-text text-[13px] underline decoration-(--gold) underline-offset-3"
    >
      {children}
    </a>
  );
}

/** Same treatment as GoldLink for onClick actions. @category Actions */
export function GoldActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hs-gold-action-button hs-gold-text cursor-pointer border-0 bg-transparent p-0 text-[13px] underline decoration-(--gold) underline-offset-3"
    >
      {children}
    </button>
  );
}

import type { ReactNode } from 'react';

/**
 * The inline, bordered notice row — how the product states a condition
 * ("no device paired", "relay reconnecting", "stopped") without stealing the
 * page. Compose the message from plain text plus a `GoldActionButton` for
 * its one remedy.
 * @category Surfaces
 */
export function Notice({ children }: { children: ReactNode }) {
  return <div className="hs-notice">{children}</div>;
}

/** An action inside body copy, set as a link. @category Actions */
export function GoldActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="hs-gold-action-button hs-link">
      {children}
    </button>
  );
}

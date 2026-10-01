import type { ReactNode } from 'react';

/**
 * The inline, bordered notice row — how the product states a condition
 * ("no device paired", "relay reconnecting", "stopped") without stealing the
 * page. Compose the message from plain text plus one `hs-link` button for
 * its one remedy.
 * @category Surfaces
 */
export function Notice({ children }: { children: ReactNode }) {
  return <div className="hs-notice">{children}</div>;
}

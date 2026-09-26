/**
 * A key the person can press, as a small cap: "Enter", "Esc", "1". Its
 * whole look is `.hs-kbd` in the stylesheet.
 * @category Status
 */
import type { ReactNode } from 'react';

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="hs-kbd">{children}</kbd>;
}

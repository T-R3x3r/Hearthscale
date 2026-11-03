import type { ReactNode } from 'react';

/**
 * A mark with a smaller mark on its lower right corner, ringed in the
 * ground's colour so the two read apart.
 * @category Icons
 */
export function Badged({ children, badge }: { children: ReactNode; badge: ReactNode }) {
  return (
    <span className="hs-badged">
      {children}
      <span className="hs-badged-badge">{badge}</span>
    </span>
  );
}

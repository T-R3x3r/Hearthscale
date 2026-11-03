import type { ReactNode } from 'react';

/** @category Icons */
export function Badged({ children, badge }: { children: ReactNode; badge: ReactNode }) {
  return (
    <span className="hs-badged">
      {children}
      <span className="hs-badged-badge">{badge}</span>
    </span>
  );
}

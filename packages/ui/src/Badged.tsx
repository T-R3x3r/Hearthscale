import type { ReactNode } from 'react';

/** A mark with a smaller mark, or a few letters, on its lower right
 *  corner. @category Icons */
export function Badged({ children, badge }: { children: ReactNode; badge: ReactNode }) {
  return (
    <span className="hs-badged">
      {children}
      <span className="hs-badged-badge" {...(typeof badge === 'string' && { 'data-letters': '' })}>
        {badge}
      </span>
    </span>
  );
}

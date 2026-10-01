/**
 * The square button of a panel tab's own toolbar rows.
 */
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';

export function StripButton({
  onClick,
  children,
  boxed,
}: {
  onClick: (e: ReactMouseEvent<HTMLElement>) => void;
  children: ReactNode;
  boxed?: boolean;
}) {
  return (
    <span
      onClick={onClick}
      className={`hs-hovbox-ink hs-tipwrap hs-inkdim hs-panel-button${boxed ? ' hs-boxsel' : ''}`}
    >
      {children}
    </span>
  );
}

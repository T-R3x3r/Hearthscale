import type { ReactNode } from 'react';

export interface EmptyStateProps {
  /** A mark over the title, drawn in the dim ink. */
  icon?: ReactNode;
  title: ReactNode;
  /** What follows the title: the one action that fills the place. */
  children?: ReactNode;
}

/**
 * A place with nothing in it yet: a mark, a title and what fills it,
 * centred in the box it fills. Its look is `.hs-empty-view` in the
 * stylesheet.
 * @category Surfaces
 */
export function EmptyState({ icon, title, children }: EmptyStateProps) {
  return (
    <div className="hs-empty-view">
      {icon}
      <span className="hs-empty-view-title">{title}</span>
      {children}
    </div>
  );
}

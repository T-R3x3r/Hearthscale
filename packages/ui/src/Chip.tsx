/**
 * A small named thing inside a row or a card: a file, an agent, a right.
 * A mark may lead the words, and `title` carries what does not fit, such
 * as a file's whole path. Its whole look is `.hs-chip` in the stylesheet,
 * keyed on `data-tone`.
 * @category Status
 */
import type { MouseEvent, ReactNode } from 'react';

export type ChipTone = 'neutral' | 'info' | 'ok' | 'warn' | 'bad';

export interface ChipProps {
  children: ReactNode;
  tone?: ChipTone;
  icon?: ReactNode;
  title?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}

export function Chip({ children, tone = 'neutral', icon, title, onClick }: ChipProps) {
  const content = (
    <>
      {icon && <span className="hs-chip-mark">{icon}</span>}
      <span className="hs-chip-text">{children}</span>
    </>
  );
  return onClick ? (
    <button type="button" className="hs-chip" data-tone={tone} title={title} onClick={onClick}>
      {content}
    </button>
  ) : (
    <span className="hs-chip" data-tone={tone} title={title}>
      {content}
    </span>
  );
}

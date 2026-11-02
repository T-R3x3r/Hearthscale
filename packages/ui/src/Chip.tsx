import type { MouseEvent, ReactNode } from 'react';
import { useFloatingTips } from './ShellMenu.js';

export type ChipTone = 'neutral' | 'info' | 'ok' | 'warn' | 'bad';

export interface ChipProps {
  children: ReactNode;
  tone?: ChipTone;
  icon?: ReactNode;
  title?: string;
  /** Whether this choice is the chosen one; given, the chip is a choice. */
  selected?: boolean;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * A small named thing inside a row or a card: a file, an agent, a right.
 * A mark may lead the words, and `title` carries what does not fit, such
 * as a file's whole path. With `selected` it is one choice of a row of
 * chips instead, such as a filter: a press with no tone, on a plate while
 * it is the chosen one. Its whole look is `.hs-chip` in the stylesheet,
 * keyed on `data-tone`, or on `data-sel` for a choice.
 * @category Status
 */
export function Chip({ children, tone = 'neutral', icon, title, selected, onClick }: ChipProps) {
  const tips = useFloatingTips();
  const { hover, tip } = tips('chip', title);
  const content = (
    <>
      {icon && <span className="hs-chip-mark">{icon}</span>}
      <span
        className="hs-chip-text hs-cut"
        {...(selected !== undefined && typeof children === 'string' && { 'data-text': children })}
      >
        {children}
      </span>
      {tip}
    </>
  );
  if (selected !== undefined) {
    return (
      <button
        type="button"
        className="hs-chip"
        data-sel={selected ? 'true' : 'false'}
        aria-pressed={selected}
        onClick={onClick}
        {...hover}
      >
        {content}
      </button>
    );
  }
  return onClick ? (
    <button type="button" className="hs-chip" data-tone={tone} onClick={onClick} {...hover}>
      {content}
    </button>
  ) : (
    <span className="hs-chip" data-tone={tone} {...hover}>
      {content}
    </span>
  );
}

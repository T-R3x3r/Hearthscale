import type { CSSProperties, ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  /**
   * `panel` is the raised white/near-black surface a list or form sits on.
   * `muted` is the recessed one used for secondary prompts inside a page.
   */
  tone?: 'panel' | 'muted';
  /** Drop the inner padding — required when the card holds `ListRow`s. */
  flush?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The bordered surface every grouped block sits on: `--r-lg` corners, a
 * one-pixel `--line` border, and a themed fill.
 *
 * Cards never stack shadows — elevation is reserved for overlays.
 * @category Surfaces
 */
export function Card({ children, tone = 'panel', flush = false, className, style }: CardProps) {
  return (
    <div
      data-tone={tone}
      className={[
        'hs-card',
        'overflow-hidden rounded-(--r-lg) border',
        flush ? '' : 'px-5 py-4',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        borderColor: 'var(--line)',
        background: tone === 'panel' ? 'var(--panel)' : 'var(--panel2)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface ListRowProps {
  children: ReactNode;
  /** Hairline above the row — set on every row but the first in a card. */
  divided?: boolean;
  onClick?: () => void;
}

/**
 * One record inside a flush `Card` — a paired device, a saved item. Rows wrap
 * on narrow viewports rather than truncating, so give each block inside a
 * sensible `flex` basis.
 * @category Surfaces
 */
export function ListRow({ children, divided = false, onClick }: ListRowProps) {
  return (
    <div
      onClick={onClick}
      className={[
        'hs-list-row',
        'flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-[18px] max-md:px-4',
        onClick ? 'cursor-pointer hover:bg-(--hover)' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={divided ? { borderTop: '1px solid var(--line)' } : undefined}
    >
      {children}
    </div>
  );
}

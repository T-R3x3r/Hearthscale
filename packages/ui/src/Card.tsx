import type { CSSProperties, ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  /**
   * `panel` is the raised white/near-black surface a list or form sits on.
   * `muted` is the recessed one used for secondary prompts inside a page.
   */
  tone?: 'panel' | 'muted';
  className?: string;
  style?: CSSProperties;
}

/**
 * The bordered surface every grouped block sits on: `--r-card` corners, a
 * one-pixel `--line` border, and a themed fill.
 *
 * Cards never stack shadows — elevation is reserved for overlays.
 * @category Surfaces
 */
export function Card({ children, tone = 'panel', className, style }: CardProps) {
  return (
    <div
      data-tone={tone}
      className={[
        'hs-card',
        'overflow-hidden rounded-(--r-card) border px-5 py-4',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
    >
      {children}
    </div>
  );
}

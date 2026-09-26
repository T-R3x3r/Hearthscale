import type { CSSProperties, ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  /**
   * `solid` is the raised surface a block of content sits on, `glass` the
   * translucent one over the shell's frost, `gate` the opaque one a person
   * must answer before work goes on.
   */
  variant?: 'solid' | 'glass' | 'gate';
  /** The hue of a card that asks: a warning, or a question. */
  tone?: 'warn' | 'info';
  className?: string;
  /** Where the card sits in a page outside the shell's stylesheet rules;
   *  inside the shell its look is the stylesheet's alone. */
  style?: CSSProperties;
}

/**
 * The bordered surface every grouped block sits on. Its corners, inset,
 * border and fill are `.hs-card` in the stylesheet, keyed on
 * `data-variant`, so a theme reaches every card.
 * @category Surfaces
 */
export function Card({ children, variant = 'solid', tone, className, style }: CardProps) {
  return (
    <div
      data-variant={variant}
      data-tone={tone}
      className={className ? `hs-card ${className}` : 'hs-card'}
      style={style}
    >
      {children}
    </div>
  );
}

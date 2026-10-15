import type { CSSProperties } from 'react';
import type { IconName } from './icon-names.js';

/** Hearthscale's own marks, which the kit's sheet draws beside the font's:
 *  the sidebar open wide and folded narrow. */
export type OwnIconName = 'side-wide' | 'side-narrow';

const OWN = new Set<string>(['side-wide', 'side-narrow'] satisfies OwnIconName[]);

export interface IconProps {
  /** The icon's name on https://remixicon.com/, such as `mail-line`, or
   *  one of Hearthscale's own marks. */
  name: IconName | OwnIconName;
  /** The mark's size in pixels; without one, the font size around it. */
  size?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * A Remix Icon of the font the host loads into every view, or one of
 * Hearthscale's own marks, in the colour of the text around it. `hs-icon`
 * gives it the box of its size and the rules of the design system's drawn
 * marks: the dim ink in a picker or a search field, and the press of the
 * control it sits in.
 */
export function Icon({ name, size, className, style }: IconProps) {
  const mark = OWN.has(name) ? `hs-glyph-${name}` : `ri-${name}`;
  return (
    <i
      aria-hidden="true"
      className={`hs-icon ${mark}${className ? ` ${className}` : ''}`}
      style={size === undefined ? style : { fontSize: size, ...style }}
    />
  );
}

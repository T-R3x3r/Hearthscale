import type { CSSProperties } from 'react';
import type { IconName } from './icon-names.js';

export interface IconProps {
  /** The icon's name on https://remixicon.com/, such as `mail-line`. */
  name: IconName;
  /** The mark's size in pixels; without one, the font size around it. */
  size?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * A Remix Icon of the font the host loads into every view, in the colour
 * of the text around it. `hs-icon` gives it the box of its size and the
 * rules of the design system's drawn marks: the dim ink in a picker or a
 * search field, and the press of the control it sits in.
 */
export function Icon({ name, size, className, style }: IconProps) {
  return (
    <i
      aria-hidden="true"
      className={`hs-icon ri-${name}${className ? ` ${className}` : ''}`}
      style={size === undefined ? style : { fontSize: size, ...style }}
    />
  );
}

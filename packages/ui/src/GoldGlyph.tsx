/**
 * A glyph in the brand's gold: the glyph's shape, or the drop-in set's
 * picture for its role, masks a gold fill, the radial fade of the brand's
 * buttons, or the conic fade that runs around a ring. Its whole look is
 * `.hs-gold-glyph` in the stylesheet.
 * @category Icons
 */
import type { RemixGlyph } from './shell-icons.js';

export interface GoldGlyphProps {
  /** A glyph of the role tables, such as `DownloadGlyph`. */
  glyph: RemixGlyph;
  size: number;
  variant?: 'fade' | 'conic';
}

export function GoldGlyph({ glyph, size, variant = 'fade' }: GoldGlyphProps) {
  const mask = `url("${glyph.useImage()}")`;
  return (
    <span
      className="hs-gold-glyph"
      data-variant={variant}
      aria-hidden="true"
      style={{ width: size, height: size, WebkitMaskImage: mask, maskImage: mask }}
    />
  );
}

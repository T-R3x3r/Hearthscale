import { useEffect, useState } from 'react';
import { SWATCHES, type Swatch } from './SwatchPicker.js';

export interface PersonMarkProps {
  /** The person's name, or an address where no name is known. */
  name: string;
  /** The address of the person's picture. */
  picture?: string;
  size?: 'sm' | 'md' | 'lg';
  /** The colour of the initials' fill; by default one the name picks. */
  swatch?: Swatch;
}

/** The first letter of the first word and of the last, as one sees them:
 *  an accent or a sign made of several code points stays whole. Of an
 *  address, the words are those before its `@`. */
function initials(name: string): string {
  const trimmed = name.trim();
  const words = (/\s/.test(trimmed) ? trimmed : trimmed.split('@')[0]!)
    .split(/[\s._-]+/)
    .filter(Boolean);
  const ends = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  const segmenter = new Intl.Segmenter();
  return ends
    .map((word) => segmenter.segment(word)[Symbol.iterator]().next().value?.segment ?? '')
    .join('')
    .toLocaleUpperCase();
}

/** One of the twelve hues for a name, the same for the same name. */
function hueOf(name: string): Swatch {
  let hash = 0x811c9dc5;
  for (const char of name.toLocaleLowerCase()) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  }
  return SWATCHES[(hash >>> 0) % 12]!;
}

/**
 * A person as a small round mark: their picture, or their initials on a
 * soft fill of a colour that stays the same for the same name. A picture
 * that does not load shows the initials.
 * @category Status
 */
export function PersonMark({ name, picture, size = 'md', swatch }: PersonMarkProps) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [picture]);
  return (
    <span
      className="hs-person-mark"
      data-size={size}
      data-swatch={swatch ?? hueOf(name)}
      role="img"
      aria-label={name}
    >
      {picture && !broken ? (
        <img src={picture} alt="" onError={() => setBroken(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

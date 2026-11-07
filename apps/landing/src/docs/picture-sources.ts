import { pictures } from 'virtual:hearthscale-picture-sizes';
import { pictureSet } from '../pictures.ts';

/** A picture's size, which keeps its room on the page before it loads, and its
 *  smaller sources, for the width `shown` says it takes. */
export function pictureSources(src: string, shown: string) {
  const size = pictures[src];
  if (!size) return undefined;
  const [width, height] = size;
  return { width, height, srcSet: pictureSet(src, width), sizes: shown };
}

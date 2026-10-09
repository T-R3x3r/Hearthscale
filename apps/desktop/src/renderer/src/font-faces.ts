import type { FontSetData } from '../../shared/interface.ts';

/** The `@font-face` rules a font set's files need, for the shell's own
 *  document and every page it dresses. */
export function fontFaces(font: FontSetData): string {
  return font.faces
    .map(
      (face) =>
        `@font-face{font-family:${JSON.stringify(face.family)};font-weight:${face.weight};font-style:${face.style};src:url(${JSON.stringify(face.url)})}`,
    )
    .join('\n');
}

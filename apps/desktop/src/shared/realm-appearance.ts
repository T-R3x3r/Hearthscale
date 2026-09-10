import type { FontSetData } from './interface.ts';

export interface RealmAppearance {
  scheme: 'light' | 'dark';
  css: string;
  colourway: string;
  font: FontSetData | null;
  glass: number;
  chatSize: number;
  zoom: number;
}

export function fontFaces(font: FontSetData): string {
  return font.faces
    .map(
      (face) =>
        `@font-face{font-family:${JSON.stringify(face.family)};font-weight:${face.weight};font-style:${face.style};src:url(${JSON.stringify(face.url)})}`,
    )
    .join('\n');
}

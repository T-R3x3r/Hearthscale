/** The widths below its own that the build also writes each picture under
 *  `/shots` and `/docs/images` at, as WebP under `/pictures` at the
 *  picture's own path: `/docs/images/name.jpg` at 640 pixels wide is
 *  `/pictures/docs/images/name-640.webp`. */
export const PICTURE_WIDTHS = [640, 960, 1280, 1600, 1920];

/** A picture's sources for `srcset`: every smaller width the build wrote of
 *  it, and the file itself at its own `width`. */
export function pictureSet(src: string, width: number): string {
  const base = `/pictures${src.replace(/\.\w+$/, '')}`;
  return [
    ...PICTURE_WIDTHS.filter((w) => w < width).map((w) => `${base}-${w}.webp ${w}w`),
    `${src} ${width}w`,
  ].join(', ');
}

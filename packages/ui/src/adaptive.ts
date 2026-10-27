import { useEffect, type DependencyList, type RefObject } from 'react';

/**
 * A control drawn over whatever happens to be behind it — a picture, a
 * dark backdrop, a page — wears the glass for that ground rather than for
 * the theme: `data-on="light"` over a light ground, `data-on="dark"` over
 * a dark one, each with its own ink. The ground is read where the control
 * stands: the pixels of a picture under it, or else the first painted
 * background colour up the tree beneath it.
 */

/** Sets `data-on` on the element to the ground behind it, again whenever
 *  one of `deps` changes. */
export function useAdaptiveGlass(ref: RefObject<HTMLElement | null>, deps: DependencyList) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let live = true;
    void groundBehind(element).then((ground) => {
      if (live && ground) element.dataset.on = ground;
    });
    return () => {
      live = false;
    };
  }, deps);
}

/** The ground behind an element: `light` or `dark`, or null where nothing
 *  painted can be read beneath it. It is read along the element's middle
 *  at each share of its width in `across`, a square as tall as the
 *  element at each, and the ground most of them read stands. */
export async function groundBehind(
  element: HTMLElement,
  across: readonly number[] = [0.5],
): Promise<'light' | 'dark' | null> {
  const rect = element.getBoundingClientRect();
  let light = 0;
  let dark = 0;
  for (const share of across) {
    const x = rect.left + rect.width * share;
    const side = Math.min(rect.width, rect.height);
    const spot = new DOMRect(x - side / 2, rect.top, side, rect.height);
    const ground = await groundAt(element, spot);
    if (ground === 'light') light += 1;
    if (ground === 'dark') dark += 1;
  }
  if (light + dark === 0) return null;
  return light > dark ? 'light' : 'dark';
}

/** The ground under the middle of `spot`, below `element`. */
async function groundAt(element: HTMLElement, spot: DOMRect): Promise<'light' | 'dark' | null> {
  const beneath = document
    .elementsFromPoint(spot.left + spot.width / 2, spot.top + spot.height / 2)
    .filter((e) => e !== element && !element.contains(e));
  for (const under of beneath) {
    if (under instanceof HTMLImageElement) {
      const luminance = await pictureLuminance(under, spot);
      if (luminance !== null) return luminance > 0.55 ? 'light' : 'dark';
      continue;
    }
    const colour = parseColour(getComputedStyle(under).backgroundColor);
    if (colour && colour.alpha > 0.5) {
      return relativeLuminance(colour) > 0.5 ? 'light' : 'dark';
    }
  }
  return null;
}

/** The mean luminance of the part of a picture under `rect`, reading the
 *  picture as `object-fit: cover` draws it; null for a picture that has
 *  not loaded or that a canvas may not read. */
async function pictureLuminance(image: HTMLImageElement, rect: DOMRect): Promise<number | null> {
  if (!image.complete || image.naturalWidth === 0) return null;
  const box = image.getBoundingClientRect();
  const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const drawnWidth = image.naturalWidth * scale;
  const drawnHeight = image.naturalHeight * scale;
  const offsetX = (box.width - drawnWidth) / 2;
  const offsetY = (box.height - drawnHeight) / 2;
  // The sampled region, in the picture's own pixels.
  const sx = Math.max(0, (rect.left - box.left - offsetX) / scale);
  const sy = Math.max(0, (rect.top - box.top - offsetY) / scale);
  const sw = Math.min(image.naturalWidth - sx, rect.width / scale);
  const sh = Math.min(image.naturalHeight - sy, rect.height / scale);
  if (sw <= 0 || sh <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  if (!context) return null;
  try {
    context.drawImage(image, sx, sy, sw, sh, 0, 0, 8, 8);
    const pixels = context.getImageData(0, 0, 8, 8).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += relativeLuminance({ r: pixels[i]!, g: pixels[i + 1]!, b: pixels[i + 2]!, alpha: 1 });
    }
    return sum / (pixels.length / 4);
  } catch {
    return null;
  }
}

interface Colour {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

/** A computed `rgb()` or `rgba()` colour, or null for anything else. */
function parseColour(text: string): Colour | null {
  const match =
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (!match) return null;
  const alpha =
    match[4] === undefined
      ? 1
      : match[4].endsWith('%')
        ? parseFloat(match[4]) / 100
        : parseFloat(match[4]);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), alpha };
}

/** One sRGB channel, 0 to 255, as linear light, 0 to 1. */
export function linearChannel(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** The relative luminance of an sRGB colour, 0 for black and 1 for white. */
function relativeLuminance({ r, g, b }: Colour): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

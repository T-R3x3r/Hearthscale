import { useEffect, type DependencyList, type RefObject } from 'react';

/**
 * A control drawn over whatever happens to be behind it — a picture, a
 * dark backdrop, a page — wears the glass for that ground rather than for
 * the theme: `data-on="light"` over a light ground, `data-on="dark"` over
 * a dark one, each with its own ink. The ground is read where the control
 * stands: the pixels of a picture under it, or else the first painted
 * background up the tree beneath it — a colour or a gradient, of an
 * element or of a layer drawn over the whole of it.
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
 *  painted can be read beneath it. */
async function groundBehind(element: HTMLElement): Promise<'light' | 'dark' | null> {
  const rect = element.getBoundingClientRect();
  const read = await readBehind(element, rect);
  if (!read) return null;
  return read.luminance > (read.picture ? 0.55 : 0.5) ? 'light' : 'dark';
}

/** The mean luminance behind an element, 0 for black and 1 for white, read
 *  along its middle at each share of its width in `across`, a square as
 *  tall as the element at each, and seen through a veil of the colour
 *  `veil` where one is named; null where nothing painted can be read. */
export async function luminanceBehind(
  element: HTMLElement,
  across: readonly number[],
  veil?: string,
): Promise<number | null> {
  const rect = element.getBoundingClientRect();
  const side = Math.min(rect.width, rect.height);
  let sum = 0;
  let count = 0;
  for (const share of across) {
    const x = rect.left + rect.width * share;
    const read = await readBehind(element, new DOMRect(x - side / 2, rect.top, side, rect.height));
    if (read) {
      sum += read.luminance;
      count += 1;
    }
  }
  if (count === 0) return null;
  const ground = sum / count;
  const over = veil ? parseColour(veil) : null;
  if (!over) return ground;
  return over.alpha * relativeLuminance(over) + (1 - over.alpha) * ground;
}

/** The luminance under the middle of `spot`, below `element`: the layers
 *  painted there from the top down, each laid over what lies under it by
 *  its own opacity, down to a picture or an opaque layer; null where
 *  nothing painted can be read. */
async function readBehind(
  element: HTMLElement,
  spot: DOMRect,
): Promise<{ luminance: number; picture: boolean } | null> {
  const beneath = document
    .elementsFromPoint(spot.left + spot.width / 2, spot.top + spot.height / 2)
    .filter((e) => e !== element && !element.contains(e));
  // The light the layers read so far give, and the share of what lies under
  // them that they let through.
  let seen = 0;
  let through = 1;
  for (const under of beneath) {
    if (under instanceof HTMLImageElement) {
      const luminance = await pictureLuminance(under, spot);
      if (luminance === null) continue;
      return { luminance: seen + through * luminance, picture: true };
    }
    for (const layer of layersOf(under)) {
      seen += through * layer.alpha * layer.luminance;
      through *= 1 - layer.alpha;
    }
    if (through < 0.02) break;
  }
  if (through === 1) return null;
  return { luminance: seen / (1 - through), picture: false };
}

/** The layers an element paints over its whole box, from the top down:
 *  a layer drawn after or before its content that covers it, then its own
 *  background's gradients and colour. */
function layersOf(element: Element): { luminance: number; alpha: number }[] {
  const box = element.getBoundingClientRect();
  const layers: { luminance: number; alpha: number }[] = [];
  for (const pseudo of ['::after', '::before']) {
    const style = getComputedStyle(element, pseudo);
    if (style.content === 'none' || !/absolute|fixed/.test(style.position)) continue;
    if (parseFloat(style.width) < box.width * 0.9 || parseFloat(style.height) < box.height * 0.5) {
      continue;
    }
    layers.push(...backgroundLayers(style));
  }
  layers.push(...backgroundLayers(getComputedStyle(element)));
  return layers;
}

/** One box's background as layers: the mean of its gradients' colours over
 *  its colour, each dimmed by a `brightness()` filter on the box, and none
 *  that is all but clear. */
function backgroundLayers(style: CSSStyleDeclaration): { luminance: number; alpha: number }[] {
  const dim = /brightness\(([\d.]+)\)/.exec(style.filter);
  const k = dim ? parseFloat(dim[1]!) : 1;
  return [gradientColour(style.backgroundImage), parseColour(style.backgroundColor)]
    .filter((c): c is Colour => c !== null && c.alpha >= 0.02)
    .map((c) => ({
      luminance: relativeLuminance({ r: c.r * k, g: c.g * k, b: c.b * k, alpha: 1 }),
      alpha: c.alpha,
    }));
}

/** The mean of the colours a background's gradients run through, each
 *  weighted by its alpha, with the mean alpha; null where it names none. */
function gradientColour(image: string): Colour | null {
  const stops = [...image.matchAll(/(?:rgba?|oklch|oklab)\([^()]*\)/g)]
    .map((m) => parseColour(m[0]))
    .filter((c): c is Colour => c !== null);
  const weight = stops.reduce((sum, c) => sum + c.alpha, 0);
  if (stops.length === 0 || weight === 0) return null;
  const mean = (channel: 'r' | 'g' | 'b') =>
    stops.reduce((sum, c) => sum + c[channel] * c.alpha, 0) / weight;
  return { r: mean('r'), g: mean('g'), b: mean('b'), alpha: weight / stops.length };
}

/** The mean luminance of the part of a picture under `rect`, reading the
 *  picture as `object-fit: cover` draws it; null for a picture that has
 *  not loaded or that a canvas may not read. The part is cut out and
 *  scaled down by `createImageBitmap`, which decodes the picture off the
 *  main thread. */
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
    const whole = (n: number) => Math.max(1, Math.round(n));
    const part = await createImageBitmap(
      image,
      Math.floor(sx),
      Math.floor(sy),
      whole(sw),
      whole(sh),
      {
        resizeWidth: 8,
        resizeHeight: 8,
      },
    );
    context.drawImage(part, 0, 0, 8, 8);
    part.close();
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

/** A computed colour, `rgb()`, `rgba()`, `oklch()` or `oklab()`, or a hex
 *  token; null for anything else. */
function parseColour(text: string): Colour | null {
  const value = text.trim();
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1]!.length === 3 ? [...hex[1]!].map((d) => d + d).join('') : hex[1]!;
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      alpha: 1,
    };
  }
  const match = /^(rgba?|oklch|oklab)\(([^()]*)\)$/.exec(value);
  if (!match) return null;
  const [body, alphaPart] = match[2]!.split('/');
  const parts = body!.trim().split(/[\s,]+/);
  const number = (part: string | undefined, whole = 1) =>
    part === undefined || part === 'none'
      ? 0
      : part.endsWith('%')
        ? (parseFloat(part) / 100) * whole
        : parseFloat(part);
  const alpha =
    alphaPart !== undefined
      ? number(alphaPart.trim())
      : parts[3] !== undefined
        ? number(parts[3])
        : 1;
  if (match[1]!.startsWith('rgb')) {
    return { r: number(parts[0], 255), g: number(parts[1], 255), b: number(parts[2], 255), alpha };
  }
  if (match[1] === 'oklch') {
    const chroma = number(parts[1], 0.4);
    const hue = (number(parts[2]) * Math.PI) / 180;
    return {
      ...oklabToSrgb(number(parts[0]), chroma * Math.cos(hue), chroma * Math.sin(hue)),
      alpha,
    };
  }
  return { ...oklabToSrgb(number(parts[0]), number(parts[1], 0.4), number(parts[2], 0.4)), alpha };
}

/** An OKLab colour as sRGB channels, 0 to 255, clipped to the gamut. */
function oklabToSrgb(lightness: number, a: number, b: number): { r: number; g: number; b: number } {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (v: number) => {
    const c = Math.min(1, Math.max(0, v));
    return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  };
  return {
    r: encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

/** The relative luminance of a colour a token or a style names, 0 for
 *  black and 1 for white; null for a colour it cannot read. */
export function colourLuminance(text: string): number | null {
  const colour = parseColour(text);
  return colour ? relativeLuminance(colour) : null;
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

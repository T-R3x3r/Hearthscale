import { useEffect, useState } from 'react';
import { perScheme, type MarketEntry } from '@hearthscale/contract';
import { BRAND_SVG } from '../brand-svg.js';
import { pictureOf } from './MarketMark.js';

/**
 * The colours of an entry's picture, for the banner behind its name: the
 * picture is drawn small on a canvas and its coloured pixels are counted
 * by hue, weighted by how saturated they are. Up to three peaks come
 * back, strongest first, each with its share of the colour, where in the
 * picture it sits and how far it spreads; an empty list is a picture with
 * no colour of its own. A picture is read once per address.
 */

/** One colour of a picture: its hue, lightness and chroma in OKLCH, its
 *  share of all the colour, where its pixels centre (0–1 across and down)
 *  and how far they spread (0–1). */
export interface Swatch {
  hue: number;
  lightness: number;
  chroma: number;
  share: number;
  x: number;
  y: number;
  spreadX: number;
  spreadY: number;
}

/** What a picture's pixels say: its colours, and the mean lightness of
 *  everything opaque in it, which is all a picture without colour has. */
export interface Palette {
  swatches: Swatch[];
  lightness: number;
}

const BINS = 36;
const HUES = 4;
const SAMPLE = 32;
const read = new Map<string, Promise<Palette>>();

/** The picture's address, or null for an entry with no picture. */
function addressOf(entry: MarketEntry): string | null {
  const { brand, icon } = pictureOf(entry);
  if (brand) {
    const svg = BRAND_SVG[brand].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  return icon ? perScheme(icon).light : null;
}

const NONE: Palette = { swatches: [], lightness: 0.5 };

function paletteOf(address: string): Promise<Palette> {
  const held = read.get(address);
  if (held) return held;
  const reading = new Promise<Palette>((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onerror = () => resolve(NONE);
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE;
      canvas.height = SAMPLE;
      const context = canvas.getContext('2d');
      if (!context) return resolve(NONE);
      context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
      let pixels: Uint8ClampedArray;
      try {
        pixels = context.getImageData(0, 0, SAMPLE, SAMPLE).data;
      } catch {
        return resolve(NONE);
      }
      resolve(peaks(pixels));
    };
    image.src = address;
  });
  read.set(address, reading);
  return reading;
}

/** The hue peaks of the pixels, in OKLCH, which is the space the banner
 *  names its colours in: each bin's weight is the chroma of the pixels in
 *  it, and a peak is a bin heavier than its neighbours and at least an
 *  eighth as heavy as the heaviest. A peak's lightness and chroma are its
 *  pixels' means, and its place and spread the mean and the deviation of
 *  their positions. */
function peaks(pixels: Uint8ClampedArray): Palette {
  const weight = new Float64Array(BINS);
  const hueSum = new Float64Array(BINS);
  const lightSum = new Float64Array(BINS);
  const chromaSum = new Float64Array(BINS);
  const xSum = new Float64Array(BINS);
  const ySum = new Float64Array(BINS);
  const xSquares = new Float64Array(BINS);
  const ySquares = new Float64Array(BINS);
  let total = 0;
  let opaque = 0;
  let lightTotal = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]! / 255;
    if (alpha < 0.5) continue;
    const { lightness, chroma, hue } = oklch(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    opaque += 1;
    lightTotal += lightness;
    if (chroma < 0.04 || lightness < 0.1 || lightness > 0.97) continue;
    const pixel = i / 4;
    const x = (pixel % SAMPLE) / (SAMPLE - 1);
    const y = Math.floor(pixel / SAMPLE) / (SAMPLE - 1);
    const bin = Math.floor(hue / (360 / BINS)) % BINS;
    const w = chroma * alpha;
    weight[bin]! += w;
    hueSum[bin]! += hue * w;
    lightSum[bin]! += lightness * w;
    chromaSum[bin]! += chroma * w;
    xSum[bin]! += x * w;
    ySum[bin]! += y * w;
    xSquares[bin]! += x * x * w;
    ySquares[bin]! += y * y * w;
    total += w;
  }
  const mean = opaque === 0 ? 0.5 : lightTotal / opaque;
  const heaviest = Math.max(...weight);
  if (heaviest === 0) return { swatches: [], lightness: mean };
  const found: Swatch[] = [];
  for (let bin = 0; bin < BINS; bin++) {
    const w = weight[bin]!;
    const before = weight[(bin + BINS - 1) % BINS]!;
    const after = weight[(bin + 1) % BINS]!;
    if (w >= heaviest / 8 && w >= before && w > after) {
      const x = xSum[bin]! / w;
      const y = ySum[bin]! / w;
      found.push({
        hue: Math.round(hueSum[bin]! / w),
        lightness: lightSum[bin]! / w,
        chroma: chromaSum[bin]! / w,
        share: w / total,
        x,
        y,
        spreadX: Math.sqrt(Math.max(0, xSquares[bin]! / w - x * x)) * 2,
        spreadY: Math.sqrt(Math.max(0, ySquares[bin]! / w - y * y)) * 2,
      });
    }
  }
  return {
    swatches: found.sort((a, b) => b.share - a.share).slice(0, HUES),
    lightness: mean,
  };
}

/** One sRGB pixel in OKLCH: lightness 0–1, chroma, and the hue in degrees. */
function oklch(r8: number, g8: number, b8: number) {
  const linear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = linear(r8);
  const g = linear(g8);
  const b = linear(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return { lightness, chroma: Math.hypot(a, bb), hue };
}

/** The entry's picture read: null until it is, and a palette with no
 *  swatches for a picture without colour or for an entry with none. */
export function usePalette(entry: MarketEntry): Palette | null {
  const address = addressOf(entry);
  const [palette, setPalette] = useState<Palette | null>(address === null ? NONE : null);
  useEffect(() => {
    if (address === null) {
      setPalette(NONE);
      return;
    }
    let live = true;
    setPalette(null);
    void paletteOf(address).then((found) => live && setPalette(found));
    return () => {
      live = false;
    };
  }, [address]);
  return palette;
}

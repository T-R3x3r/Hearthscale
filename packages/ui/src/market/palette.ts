import { useEffect, useState } from 'react';
import { perScheme, type MarketEntry } from '@hearthscale/contract';
import { BRAND_SVG } from '../brand-svg.js';
import { pictureOf } from './MarketMark.js';

/**
 * The hues of an entry's picture, for the banner behind its name: the
 * picture is drawn small on a canvas and its coloured pixels are counted
 * by hue, weighted by how saturated they are. Up to three peaks come
 * back, strongest first; an empty list is a picture with no colour of its
 * own. A picture is read once per address.
 */

const BINS = 24;
const HUES = 3;
const SAMPLE = 32;
const read = new Map<string, Promise<number[]>>();

/** The picture's address, or null for an entry with no picture. */
function addressOf(entry: MarketEntry): string | null {
  const { brand, icon } = pictureOf(entry);
  if (brand) {
    const svg = BRAND_SVG[brand].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  return icon ? perScheme(icon).light : null;
}

function huesOf(address: string): Promise<number[]> {
  const held = read.get(address);
  if (held) return held;
  const reading = new Promise<number[]>((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onerror = () => resolve([]);
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE;
      canvas.height = SAMPLE;
      const context = canvas.getContext('2d');
      if (!context) return resolve([]);
      context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
      let pixels: Uint8ClampedArray;
      try {
        pixels = context.getImageData(0, 0, SAMPLE, SAMPLE).data;
      } catch {
        return resolve([]);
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
 *  it, and a peak is a bin heavier than its neighbours and at least a
 *  fifth as heavy as the heaviest. */
function peaks(pixels: Uint8ClampedArray): number[] {
  const weight = new Float64Array(BINS);
  const sum = new Float64Array(BINS);
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]! / 255;
    if (alpha < 0.5) continue;
    const { lightness, chroma, hue } = oklch(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    if (chroma < 0.04 || lightness < 0.1 || lightness > 0.97) continue;
    const bin = Math.floor(hue / (360 / BINS)) % BINS;
    weight[bin]! += chroma * alpha;
    sum[bin]! += hue * chroma * alpha;
  }
  const heaviest = Math.max(...weight);
  if (heaviest === 0) return [];
  const found: { hue: number; weight: number }[] = [];
  for (let bin = 0; bin < BINS; bin++) {
    const w = weight[bin]!;
    const before = weight[(bin + BINS - 1) % BINS]!;
    const after = weight[(bin + 1) % BINS]!;
    if (w >= heaviest / 5 && w >= before && w > after) {
      found.push({ hue: sum[bin]! / w, weight: w });
    }
  }
  return found
    .sort((a, b) => b.weight - a.weight)
    .slice(0, HUES)
    .map((f) => Math.round(f.hue));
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

/** The hues of the entry's picture once read, null until then, and an
 *  empty list for a picture with no colour or for an entry with none. */
export function usePalette(entry: MarketEntry): number[] | null {
  const address = addressOf(entry);
  const [hues, setHues] = useState<number[] | null>(address === null ? [] : null);
  useEffect(() => {
    if (address === null) {
      setHues([]);
      return;
    }
    let live = true;
    setHues(null);
    void huesOf(address).then((found) => live && setHues(found));
    return () => {
      live = false;
    };
  }, [address]);
  return hues;
}

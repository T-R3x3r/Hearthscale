/* The materials the specimen's painted surfaces share: seeded randomness,
   noise tiles that a surface samples per pixel, the fitting of a phrase into
   a box in the face, the light layers that make paint sit on a surface, the
   marks of a dry brush, and the hand-off of a finished picture. Nothing here holds page state, so any surface
   may bake from it in any order; the noise tiles are built on first use and
   kept for the life of the page. */

export const FAMILY = 'Hearthscale Rebellion';

/** The canvas font of the face at a size and weight. */
const fontOf = (px: number, weight = 400): string =>
  `${weight} ${px.toFixed(2)}px '${FAMILY}', 'Inter Variable', sans-serif`;

export type Rand = () => number;

/** A repeatable random stream: the same seed always gives the same numbers. */
export function rand(seed: number): Rand {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One seed from several numbers. */
export function seedOf(...parts: number[]): number {
  let h = 2166136261;
  for (const part of parts) {
    h ^= part | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return h | 0;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const smoothstep = (lo: number, hi: number, v: number): number => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A canvas that never joins the page. */
export function offscreen(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context2d(
  canvas: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings,
): CanvasRenderingContext2D {
  const c = canvas.getContext('2d', options);
  if (!c) throw new Error('A 2D canvas is not available.');
  return c;
}

/** Sets the face on a context with kerning on; a canvas shapes with calt. */
export function setType(c: CanvasRenderingContext2D, px: number, weight = 400): void {
  c.font = fontOf(px, weight);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fontKerning = 'normal';
}

/** The two ends of the mark's gold, read from the theme where `node` sits. */
export interface Gold {
  hi: string;
  lo: string;
}

export function goldOf(node: Element): Gold {
  const style = getComputedStyle(node);
  const hi = style.getPropertyValue('--mark-hi').trim();
  const lo = style.getPropertyValue('--mark-lo').trim();
  if (!hi || !lo) throw new Error('The theme sets no --mark-hi and --mark-lo.');
  return { hi, lo };
}

/** The mark's gold from `top` down to `bottom`, in the context's current space. */
export function goldFill(
  c: CanvasRenderingContext2D,
  gold: Gold,
  top: number,
  bottom: number,
): CanvasGradient {
  const fill = c.createLinearGradient(0, top, 0, bottom);
  fill.addColorStop(0, gold.hi);
  fill.addColorStop(1, gold.lo);
  return fill;
}

// ── noise tiles ─────────────────────────────────────────────────────────────

/** Side of the fine tile; a power of two, so a lookup wraps with a mask. */
export const TILE = 256;
export const TILE_MASK = TILE - 1;
/** Side of the soft tile. */
export const SOFT = 512;
export const SOFT_MASK = SOFT - 1;

interface Tiles {
  /** Layered noise from about 3 to 64 px, stretched to the full 0 to 1 range. */
  fbm: Float32Array;
  /** Only large shapes, for stains and streaks. */
  soft: Float32Array;
  /** Unrelated random values per pixel. */
  white: Float32Array;
}

function valueNoise(out: Float32Array, size: number, cells: number, weight: number, r: Rand): void {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = r();
  const lo = new Int32Array(size);
  const hi = new Int32Array(size);
  const fade = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const at = (i / size) * cells;
    const cell = Math.floor(at);
    const t = at - cell;
    lo[i] = cell;
    hi[i] = (cell + 1) % cells;
    fade[i] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < size; y++) {
    const y0 = lo[y]! * cells;
    const y1 = hi[y]! * cells;
    const fy = fade[y]!;
    for (let x = 0; x < size; x++) {
      const x0 = lo[x]!;
      const x1 = hi[x]!;
      const fx = fade[x]!;
      const a = lattice[y0 + x0]!;
      const b = lattice[y0 + x1]!;
      const c = lattice[y1 + x0]!;
      const d = lattice[y1 + x1]!;
      const top = a + (b - a) * fx;
      const bottom = c + (d - c) * fx;
      const index = y * size + x;
      out[index] = out[index]! + (top + (bottom - top) * fy) * weight;
    }
  }
}

function stretch(values: Float32Array): void {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  for (let i = 0; i < values.length; i++) values[i] = (values[i]! - lo) / span;
}

let shared: Tiles | null = null;

export function tiles(): Tiles {
  if (shared) return shared;
  const r = rand(90210);
  const fbm = new Float32Array(TILE * TILE);
  [4, 8, 16, 32, 64, 128].forEach((cells, i) => valueNoise(fbm, TILE, cells, 0.62 ** i, r));
  stretch(fbm);
  const soft = new Float32Array(SOFT * SOFT);
  [3, 6, 12, 24].forEach((cells, i) => valueNoise(soft, SOFT, cells, 0.55 ** i, r));
  stretch(soft);
  const white = new Float32Array(TILE * TILE);
  for (let i = 0; i < white.length; i++) white[i] = r();
  shared = { fbm, soft, white };
  return shared;
}

/**
 * Writes one pixel of a light layer, which is drawn `source-atop` over paint.
 * A value below 1 darkens with black and a value above 1 brightens with white.
 */
export function writeLight(data: Uint8ClampedArray, index: number, light: number): void {
  const at = index * 4;
  if (light < 1) {
    data[at] = 0;
    data[at + 1] = 0;
    data[at + 2] = 0;
    data[at + 3] = (1 - Math.max(0, light)) * 255;
  } else {
    data[at] = 255;
    data[at + 1] = 255;
    data[at + 2] = 255;
    data[at + 3] = Math.min(1, light - 1) * 255;
  }
}

// ── fitting a phrase ────────────────────────────────────────────────────────

export interface Fit {
  lines: { text: string; width: number }[];
  /** Font size in px. */
  size: number;
  /** Baseline distance as a share of the size. */
  leading: number;
}

/** The split of `words` into `count` lines whose longest line is the shortest. */
function bestSplit(
  words: readonly string[],
  count: number,
  measure: (s: string) => number,
): string[] {
  if (count <= 1 || words.length <= 1) return [words.join(' ')];
  let best: string[] = [words.join(' ')];
  let bestWidth = Infinity;
  const walk = (from: number, left: number, sofar: string[]): void => {
    if (left === 1) {
      const lines = [...sofar, words.slice(from).join(' ')];
      const width = Math.max(...lines.map(measure));
      if (width < bestWidth) {
        bestWidth = width;
        best = lines;
      }
      return;
    }
    for (let i = from + 1; i <= words.length - left + 1; i++) {
      walk(i, left - 1, [...sofar, words.slice(from, i).join(' ')]);
    }
  };
  walk(0, count, []);
  return best;
}

/** A measure of text at 100 px in the face, remembered per string. */
function measurer(c: CanvasRenderingContext2D): (s: string) => number {
  c.font = fontOf(100);
  c.fontKerning = 'normal';
  const memo = new Map<string, number>();
  return (s) => {
    const known = memo.get(s);
    if (known !== undefined) return known;
    const value = c.measureText(s).width || 1;
    memo.set(s, value);
    return value;
  };
}

/** The line breaks and size at which `text` is largest inside a box. */
export function fitPhrase(
  c: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  options: { maxLines?: number; leading?: number } = {},
): Fit {
  const leading = options.leading ?? 1.06;
  const measure = measurer(c);
  const words = text.trim().split(/\s+/).filter(Boolean);
  const maxLines = Math.min(options.maxLines ?? 3, Math.max(1, words.length));
  let best: Fit = { lines: [], size: 0, leading };
  for (let count = 1; count <= maxLines; count++) {
    const lines = bestSplit(words, count, measure);
    const widest = Math.max(1, ...lines.map(measure));
    const size = Math.min((width * 100) / widest, height / (count * leading));
    // A further line has to earn its place, so a phrase stays on fewer lines on a tie.
    if (size > best.size * 1.04) {
      best = {
        lines: lines.map((line) => ({ text: line, width: (measure(line) * size) / 100 })),
        size,
        leading,
      };
    }
  }
  return best;
}

interface StackedLine {
  text: string;
  size: number;
  width: number;
}

/**
 * Lines set the way a protest poster sets them: each one as wide as the box
 * allows, up to one shared size, with that size chosen so the stack fills the
 * height. Of the possible splits, the one that covers the most of the box wins.
 */
export function fitStack(
  c: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  options: { maxLines?: number; leading?: number } = {},
): StackedLine[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const leading = options.leading ?? 0.98;
  const measure = measurer(c);
  let best: StackedLine[] = [];
  let bestCover = -1;
  for (let count = 1; count <= Math.min(options.maxLines ?? 3, words.length); count++) {
    const lines = bestSplit(words, count, measure);
    const full = lines.map((line) => (width * 100) / measure(line));
    const stackAt = (cap: number): number =>
      full.reduce((sum, size) => sum + Math.min(size, cap), 0) * leading;
    let lo = 4;
    let hi = Math.max(...full);
    if (stackAt(hi) > height) {
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (stackAt(mid) > height) hi = mid;
        else lo = mid;
      }
    } else {
      lo = hi;
    }
    const set = lines.map((line, i) => {
      const size = Math.min(full[i] ?? lo, lo);
      return { text: line, size, width: (measure(line) * size) / 100 };
    });
    const cover = set.reduce((sum, line) => sum + line.width * line.size, 0);
    if (cover > bestCover) {
      bestCover = cover;
      best = set;
    }
  }
  return best;
}

// ── brush marks ─────────────────────────────────────────────────────────────

/**
 * The edge of a dry brush pulled left to right, as a CSS mask three times the
 * width of what it covers: solid on the left third, empty on the right third,
 * and uneven streaks in between that lean with the letters.
 */
export function brushMask(): string {
  const rows = 72;
  let edge = 'M0 0';
  for (let i = 0; i < rows; i++) {
    const lean = (rows / 2 - i) * 2.4;
    const fray = (Math.random() - 0.5) * 260 + (Math.random() < 0.18 ? 150 : 0);
    edge += `H${Math.round(1500 + lean + fray)}V${i + 1}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 ${rows}" preserveAspectRatio="none"><path d="${edge}H0Z"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * One broad stroke of a dry brush, painted into `canvas`. Bristle tracks
 * follow a slow wander along the stroke, the paint thins toward the far end
 * and the outer edges, and the ends fray instead of stopping square.
 */
export function paintDryBrush(
  canvas: HTMLCanvasElement,
  colour: readonly [number, number, number],
  seed: number,
): void {
  const c = context2d(canvas);
  const W = canvas.width;
  const H = canvas.height;
  const image = c.createImageData(W, H);
  const { fbm, soft } = tiles();
  const r = rand(seed);
  const shiftB = Math.floor(r() * SOFT);
  const wanderSize = H * 0.1;
  const bristle = 1 / Math.max(1.5, H / 110);
  // Where each bristle lifts off, so the far end frays track by track.
  const starts = new Float32Array(H);
  const stops = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    const edge = Math.abs(y / H - 0.5) * 2;
    const a = soft[((y * 3 + shiftB) & SOFT_MASK) * SOFT + 11]! * 0.16;
    const b = soft[((y * 4 + shiftB) & SOFT_MASK) * SOFT + 97]! * 0.3;
    starts[y] = a + edge * edge * 0.16;
    stops[y] = 1 - b - edge * edge * 0.2;
  }
  for (let y = 0; y < H; y++) {
    const across = Math.abs(y / H - 0.5) * 2;
    for (let x = 0; x < W; x++) {
      const along = x / W;
      if (along < starts[y]! || along > stops[y]!) continue;
      const wander = soft[((x >> 3) + shiftB) & SOFT_MASK]! - 0.5;
      const track = Math.floor((y + wander * wanderSize * 2) * bristle);
      // Each bristle reads its own unrelated row of noise, stretched along the stroke.
      const own = Math.imul(track + 7, 2654435761) >>> 20;
      const noise = fbm[(own & TILE_MASK) * TILE + (((x >> 3) + own) & TILE_MASK)]!;
      const load = (own >> 4) % 16;
      // The brush is loaded at the start and nearly dry by the end.
      const dry = 0.16 + along * 0.4 + across * across * 0.24 + (load - 8) * 0.012;
      const hold = smoothstep(dry, dry + 0.05, noise);
      if (hold <= 0) continue;
      const at = (y * W + x) * 4;
      image.data[at] = colour[0];
      image.data[at + 1] = colour[1];
      image.data[at + 2] = colour[2];
      image.data[at + 3] = hold * 255;
    }
  }
  c.putImageData(image, 0, 0);
}

/** Hands the person a picture to save. */
export function download(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

/**
 * Generating a colourway from one accent per scheme. The three bundled
 * colourways are the same palette with the hue rotated: every token sits at
 * a fixed lightness with a saturation that is a fixed share of the accent's,
 * so a seed plus that ladder reproduces one. The output is the same three
 * files a hand-authored colourway holds — `manifest.json`, `light.css` and
 * `dark.css` — on the same selector and token set. A sheet sets colours
 * only: the alphas, shadows, grain and gradient geometry are the theme's,
 * which reads the tints of its blobs, gloss and shadows from the colour
 * inputs set here.
 */

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

/** One token's place on the ladder: its lightness, and its saturation as a
 *  share of the accent's. */
interface Step {
  l: number;
  s: number;
}

const LADDER: Record<'light' | 'dark', Record<string, Step>> = {
  light: {
    bg: { l: 94, s: 0.47 },
    win: { l: 98.5, s: 0.43 },
    card: { l: 97, s: 0.68 },
    winb: { l: 87, s: 0.46 },
    cardb: { l: 87, s: 0.46 },
    line: { l: 92, s: 0.48 },
    text: { l: 10, s: 0.49 },
    mut: { l: 35, s: 0.26 },
    dim: { l: 53, s: 0.2 },
    capt: { l: 73, s: 0.27 },
  },
  dark: {
    bg: { l: 3.5, s: 0.5 },
    win: { l: 6.5, s: 0.41 },
    card: { l: 8.5, s: 0.41 },
    winb: { l: 16, s: 0.38 },
    cardb: { l: 16, s: 0.38 },
    line: { l: 12, s: 0.39 },
    text: { l: 93, s: 0.46 },
    mut: { l: 63, s: 0.22 },
    dim: { l: 42, s: 0.16 },
    capt: { l: 27, s: 0.24 },
  },
};

/** The status marks. Their hues are semantic — red, amber and green have to
 *  read as themselves whatever the accent is — so only the lightness follows
 *  the scheme. */
const STATUS: Record<'light' | 'dark', Record<'ok' | 'warn' | 'bad', Hsl>> = {
  light: {
    ok: { h: 131, s: 54, l: 40 },
    warn: { h: 36, s: 71, l: 42 },
    bad: { h: 9, s: 62, l: 47 },
  },
  dark: {
    ok: { h: 128, s: 49, l: 49 },
    warn: { h: 41, s: 72, l: 48 },
    bad: { h: 10, s: 64, l: 54 },
  },
};

export function parseHex(hex: string): Hsl {
  const clean = hex.replace('#', '');
  const to = (i: number) => parseInt(clean.slice(i, i + 2), 16) / 255;
  const [r, g, b] = [to(0), to(2), to(4)];
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  let h = 0;
  let s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

function rgb({ h, s, l }: Hsl): [number, number, number] {
  const sat = Math.min(100, Math.max(0, s)) / 100;
  const lig = Math.min(100, Math.max(0, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = lig - c / 2;
  const table: [number, number, number][] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = table[Math.floor(hp) % 6];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function hex(c: Hsl): string {
  return `#${rgb(c)
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}

function triplet(c: Hsl): string {
  return rgb(c).join(' ');
}

function rgba(c: Hsl, alpha: number): string {
  const [r, g, b] = rgb(c);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The least contrast body text keeps against the plate under it. */
const BODY_CONTRAST = 4.5;

/** WCAG's relative luminance of a colour, from 0 to 1. */
function luminance(c: Hsl): number {
  const [r, g, b] = rgb(c).map((n) => {
    const v = n / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two colours, from 1 to 21, by WCAG's relative
 *  luminance. */
function contrast(a: Hsl, b: Hsl): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour stops of the six blobs behind the shell, `--fade-1` to
 *  `--fade-6`: the accent hue in three tints, faint. */
function blobs(seed: Hsl, scheme: 'light' | 'dark'): string[] {
  const strong = scheme === 'light' ? 1 : 0.32;
  const stops = (tint: Hsl, peak: number, mid: number) =>
    `${rgba(tint, +(peak * strong).toFixed(3))} 0%, ${rgba(tint, +(mid * strong).toFixed(3))} 40%, ${rgba(tint, 0)} 85%`;
  const light = { ...seed, l: scheme === 'light' ? 68 : 60, s: Math.min(100, seed.s + 15) };
  const warm = { ...seed, h: seed.h - 8, l: scheme === 'light' ? 60 : 54 };
  const pale = { ...seed, h: seed.h + 10, l: scheme === 'light' ? 72 : 62 };
  return [
    stops(light, 0.55, 0.3),
    stops(warm, 0.3, 0.16),
    stops(pale, 0.4, 0.2),
    stops(light, 0.3, 0.14),
    stops(warm, 0.32, 0.16),
    stops(light, 0.34, 0.18),
  ];
}

/** The Marketplace front's banner: its four blobs, `--market-blob-1` to
 *  `--market-blob-4`, in the accent hue and its neighbours, over a wash of
 *  the ground from `--market-wash-top` to `--market-wash-foot`. The lead
 *  line reads in `--mut` over the blobs, so in dark no blob is brighter
 *  than a grey of its lightness: a yellow or a green blob is far brighter
 *  than a blue one at the same lightness. */
function marketHero(seed: Hsl, scheme: 'light' | 'dark'): string[] {
  const light = scheme === 'light';
  const s = light ? Math.min(100, seed.s + 10) : seed.s * 0.65;
  const tint = (turn: number, l: number, alpha: number) => {
    let c = { h: seed.h + turn, s, l };
    while (!light && c.l > 0 && luminance(c) > luminance({ h: 0, s: 0, l }))
      c = { ...c, l: c.l - 0.25 };
    return rgba(c, alpha);
  };
  return [
    `--market-blob-1: ${tint(0, light ? 74 : 40, light ? 0.68 : 0.6)};`,
    `--market-blob-2: ${tint(-30, light ? 80 : 38, light ? 0.58 : 0.52)};`,
    `--market-blob-3: ${tint(30, light ? 80 : 48, light ? 0.63 : 0.56)};`,
    `--market-blob-4: ${tint(15, light ? 74 : 36, light ? 0.72 : 0.64)};`,
    `--market-wash-top: ${hex({ ...seed, s: seed.s * 0.45, l: light ? 93 : 10 })};`,
    `--market-wash-foot: ${hex({ ...seed, h: seed.h - 15, s: seed.s * 0.35, l: light ? 95 : 7 })};`,
  ];
}

const ACCENT_OFFSETS = ['0%', '22%', '48%', '72%', '100%'];

/** The five stops of the accent's own ramp, in `ACCENT_OFFSETS` order:
 *  near-white, through the accent, into its shade. */
function accentStops(seed: Hsl): Hsl[] {
  const stop = (l: number, s: number): Hsl => ({ ...seed, s: Math.min(100, s), l });
  return [
    stop(89, seed.s * 0.6),
    stop(75, seed.s * 0.95),
    stop(61, seed.s + 10),
    stop(50, seed.s + 14),
    stop(40, seed.s + 8),
  ];
}

/** The accent's own gradient. Identical in both schemes, as the bundled
 *  colourways are. */
function accentGradient(seed: Hsl, muted: boolean): string {
  const stops = accentStops(seed).map(
    (c, i) => `${hex(muted ? { ...c, s: c.s * 0.55 } : c)} ${ACCENT_OFFSETS[i]}`,
  );
  return `radial-gradient(
    95% 130% at 50% 96%,
    ${stops.join(',\n    ')}
  )`;
}

function sheet(accentHex: string, scheme: 'light' | 'dark', name: string): string {
  const seed = parseHex(accentHex);
  const step = LADDER[scheme];
  const at = (token: string): Hsl => ({
    h: seed.h,
    s: seed.s * step[token].s,
    l: step[token].l,
  });
  const light = scheme === 'light';
  // The ink a translucent surface tints with: the text end of the ladder in
  // light, the paper end in dark.
  const ink = light ? { ...seed, s: seed.s * 0.5, l: 16 } : { ...seed, s: seed.s * 0.45, l: 79 };
  const glass = light ? { ...seed, s: seed.s * 0.5, l: 96.5 } : { ...seed, s: seed.s * 0.45, l: 7 };
  const tip = light ? { ...seed, s: seed.s * 0.4, l: 98 } : { ...seed, s: seed.s * 0.5, l: 10 };
  const white = { h: seed.h, s: 0, l: 100 };
  // The ink that sits on the accent fill: the accent's hue dropped almost to
  // black, so a label on it reads in either scheme. Where a label on the
  // plain accent would read below body text, the ink darkens towards black
  // first, and then the accent lightens.
  let accent = light ? { ...seed, l: Math.min(seed.l, 52) } : { ...seed, l: Math.max(seed.l, 58) };
  let accentInk = { ...seed, s: seed.s * 0.7, l: 8 };
  while (contrast(accentInk, accent) < BODY_CONTRAST && accentInk.l > 0)
    accentInk = { ...accentInk, l: Math.max(0, accentInk.l - 0.25) };
  while (contrast(accentInk, accent) < BODY_CONTRAST) accent = { ...accent, l: accent.l + 0.25 };
  // A link's ink: the accent, moved away from the window's lightness where
  // it would read below body text there. Every sheet names it, so a
  // colourway never wears the built-in palette's link.
  let link = accent;
  while (contrast(link, at('win')) < BODY_CONTRAST)
    link = { ...link, l: link.l + (light ? -0.25 : 0.25) };
  const status = STATUS[scheme];

  const lines = [
    `--bg: ${hex(at('bg'))};`,
    ...blobs(seed, scheme).map((stops, i) => `--fade-${i + 1}: ${stops};`),
    `--glassrgb: ${triplet(glass)};`,
    `--gloss-hi: ${rgba(light ? white : ink, light ? 0.55 : 0.08)};`,
    `--gloss-lo: ${rgba(light ? white : ink, light ? 0.2 : 0.02)};`,
    `--glossline: ${rgba(light ? white : ink, light ? 0.75 : 0.12)};`,
    `--text: ${hex(at('text'))};`,
    `--mut: ${hex(at('mut'))};`,
    `--dim: ${hex(at('dim'))};`,
    `--capt: ${hex(at('capt'))};`,
    `--win: ${hex(at('win'))};`,
    `--winb: ${hex(at('winb'))};`,
    `--line: ${hex(at('line'))};`,
    `--card: ${hex(at('card'))};`,
    `--cardb: ${hex(at('cardb'))};`,
    `--sline: ${light ? rgba(ink, 0.11) : hex(at('cardb'))};`,
    `--hov: ${rgba(accent, light ? 0.12 : 0.13)};`,
    `--act: ${light ? rgba(white, 0.55) : rgba(accent, 0.2)};`,
    `--btnhov: ${rgba(accent, 0.2)};`,
    `--ok: ${hex(status.ok)};`,
    `--warn: ${hex(status.warn)};`,
    `--bad: ${hex(status.bad)};`,
    `--scroll: ${rgba(ink, light ? 0.18 : 0.16)};`,
    `--scrollhov: ${rgba(ink, 0.34)};`,
    `--accent: ${hex(accent)};`,
    `--link: ${hex(link)};`,
    `--accent-grad: ${accentGradient(seed, false)};`,
    `--accent-grad-off: ${accentGradient(seed, true)};`,
    `--accent-ink: ${hex(accentInk)};`,
    `--accent-glow-tint: ${rgba(accent, 0.3)};`,
    `--accent-shadow-tint: ${rgba(accent, 0.35)};`,
    `--mark-hi: ${hex(accentStops(seed)[1]!)};`,
    `--mark-lo: ${hex(accentStops(seed)[3]!)};`,
    `--bubu: ${hex({ ...seed, s: seed.s * 0.45, l: light ? 11 : 96 })};`,
    `--bubut: ${hex({ ...seed, s: seed.s * 0.4, l: light ? 97 : 7 })};`,
    `--tiprgb: ${triplet(tip)};`,
    `--tipline: ${rgba(ink, light ? 0.12 : 0.16)};`,
    `--glimmer: ${rgba(light ? white : ink, light ? 0.95 : 0.5)};`,
    `--barbg: ${rgba(light ? at('capt') : at('bg'), light ? 0.3 : 0.32)};`,
    `--wshadow-near: ${light ? rgba(ink, 0.08) : 'rgba(0, 0, 0, 0.4)'};`,
    `--wshadow-far: ${light ? rgba(ink, 0.12) : 'rgba(0, 0, 0, 0.45)'};`,
    ...marketHero(seed, scheme),
  ];

  return `/* ${name}, ${scheme}: generated from ${accentHex}. Colours only. */
.hs-shell {
${lines.map((l) => `  ${l}`).join('\n')}
}
`;
}

export interface GeneratedColourway {
  manifest: string;
  light: string;
  dark: string;
}

/** The three files a colourway folder holds, from a name and one accent
 *  per scheme. */
export function generateColourway(
  name: string,
  lightAccent: string,
  darkAccent: string,
): GeneratedColourway {
  const manifest = {
    id: colourwayFolder(name),
    name,
    version: '1.0.0',
    description: `A colourway generated from ${lightAccent} and ${darkAccent}.`,
  };
  return {
    manifest: `${JSON.stringify(manifest, null, 0)}\n`,
    light: sheet(lightAccent, 'light', name),
    dark: sheet(darkAccent, 'dark', name),
  };
}

/** The folder a colourway's name becomes: its lowercase letters and digits
 *  with every run of anything else as one hyphen, which is a theme id. */
export function colourwayFolder(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A colourway name must become a non-empty folder name. */
export function validColourwayName(name: string): boolean {
  return name === name.trim() && name.length <= 40 && colourwayFolder(name).length > 0;
}

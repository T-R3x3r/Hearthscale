/**
 * The pictures of the Appearance page: a look drawn as a small shell, a
 * colourway's scheme as an orb, a colour as a swatch, and the strip a colour
 * channel is picked on. Each draws a palette the page is choosing between,
 * outside the shell's cascade, so its colours are set on the element.
 */
import { themeColor, themeValue } from '@hearthscale/contract';
import { MoonGlyph, SunGlyph } from '@hearthscale/ui';
import { BUILT_IN } from '../../../../../shared/palette.ts';

type Palette = (typeof BUILT_IN)['dark'];

/** The preview colours of one scheme: the sheet's literals where it sets
 *  them, the built-in look's where it does not. */
export function paletteOf(scheme: 'light' | 'dark', css: string | null): Palette {
  const base = BUILT_IN[scheme];
  if (!css) return base;
  const pick = (token: keyof Palette) => themeColor(css, token) ?? base[token];
  return {
    bg: pick('bg'),
    win: pick('win'),
    winb: pick('winb'),
    text: pick('text'),
    mut: pick('mut'),
    capt: pick('capt'),
    accent: pick('accent'),
  };
}

/** The corner, the depth and the grain a preview draws, as CSS values. */
interface Shape {
  radius: string;
  shadow: string;
  grain: string;
}

/** A token's value with the references to the sheet's own tokens resolved.
 *  A preview is drawn outside the sheet's cascade, where a `var()` in it
 *  would name nothing. */
function tokenValue(css: string, token: string, depth = 0): string | undefined {
  const value = themeValue(css, token);
  if (value === undefined || depth === 4) return value;
  return value.replace(
    /var\(\s*--([\w-]+)\s*\)/g,
    (reference, name: string) => tokenValue(css, name, depth + 1) ?? reference,
  );
}

/** The preview shape of a shape sheet: its own declarations where it makes
 *  them, the first of the tokens named that it sets, and the built-in
 *  look's — `packages/ui/src/theme.css` — where it sets none. A card's
 *  corner reads `--r-card`, which defaults to the one corner `--r`. */
export function shapeOf(css: string | null): Shape {
  const value = (tokens: string[], builtIn: string) =>
    (css
      ? tokens.map((token) => tokenValue(css, token)).find((v) => v !== undefined)
      : undefined) ?? builtIn;
  return {
    radius: value(['r-card', 'r'], '12px'),
    shadow: value(['shadow-modal'], '0 18px 48px rgba(0, 0, 0, 0.25)'),
    grain: value(['grain'], '0.016'),
  };
}

export function ShellPreview({ p, shape, clip }: { p: Palette; shape: Shape; clip?: string }) {
  // The window's own layout: the rail of app plates at the left edge, and
  // two tiles beside it, each a lane holding its breadcrumb above a panel:
  // a chat with its composer, and a page.
  const LANE = 10;
  const RAIL = '11%';
  const EDGE = 5;
  const GAP = 3;
  /** The left tile's share of the workspace. */
  const SHARE = 0.58;
  const workspace = `(100% - ${RAIL} - ${EDGE + GAP}px)`;
  const leftWidth = `calc(${workspace} * ${SHARE})`;
  /** Where the right tile begins. */
  const right = `${RAIL} + ${workspace} * ${SHARE} + ${GAP}px`;
  const bar = (
    left: number | string,
    top: number,
    width: number | string,
    colour: string,
    opacity: number,
    height = 3,
  ) => (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width,
        height,
        borderRadius: height / 2,
        background: colour,
        opacity,
      }}
    />
  );
  const plate = (top: number, active: boolean) => (
    <div
      style={{
        position: 'absolute',
        left: `calc(${RAIL} / 2 - 4px)`,
        top,
        width: 8,
        height: 8,
        borderRadius: 2.5,
        background: active ? p.mut : 'transparent',
        opacity: active ? 0.35 : 0.9,
        boxShadow: active ? undefined : `inset 0 0 0 1px ${p.winb}`,
      }}
    />
  );
  const crumb = (left: string, width: number) => (
    <div style={{ position: 'absolute', left, top: 0, height: LANE, width: width + 7 }}>
      <div
        style={{
          position: 'absolute',
          left: 2,
          top: 4,
          width: 3,
          height: 3,
          borderRadius: 1.5,
          background: p.text,
          opacity: 0.7,
        }}
      />
      {bar(7, 4, width, p.mut, 0.5)}
    </div>
  );
  const tile = {
    position: 'absolute',
    top: LANE,
    bottom: EDGE,
    borderRadius: shape.radius,
    background: p.win,
    border: `var(--bw) solid ${p.winb}`,
    boxShadow: shape.shadow,
    boxSizing: 'border-box',
    overflow: 'hidden',
  } as const;
  return (
    <div style={{ position: 'absolute', inset: 0, background: p.bg, clipPath: clip }}>
      <div
        style={{
          position: 'absolute',
          left: `calc(${RAIL} / 2 - 3px)`,
          top: 2,
          width: 6,
          height: 6,
          borderRadius: 1.5,
          background: p.accent,
        }}
      />
      {plate(LANE + 4, true)}
      {plate(LANE + 16, false)}
      {plate(LANE + 28, false)}

      {crumb(`calc(${RAIL} + 2px)`, 22)}
      <div style={{ ...tile, left: RAIL, width: leftWidth }}>
        {bar(8, 8, 28, p.text, 0.85, 4)}
        {bar(8, 16, '58%', p.mut, 0.5)}
        {bar(8, 22, '44%', p.mut, 0.5)}
        <div
          style={{
            position: 'absolute',
            right: 7,
            top: 31,
            width: '34%',
            height: 12,
            borderRadius: 4,
            background: p.capt,
            opacity: 0.55,
          }}
        />
        {bar(8, 50, '50%', p.mut, 0.4)}
        <div
          style={{
            position: 'absolute',
            left: 7,
            right: 7,
            bottom: 6,
            height: 15,
            borderRadius: 5,
            border: `var(--bw) solid ${p.winb}`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              right: 3,
              top: 3,
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: p.accent,
            }}
          />
        </div>
      </div>

      {crumb(`calc(${right} + 2px)`, 16)}
      <div style={{ ...tile, left: `calc(${right})`, right: EDGE }}>
        <div
          style={{
            position: 'absolute',
            left: 5,
            right: 5,
            top: 8,
            height: 9,
            borderRadius: 4,
            background: p.capt,
            opacity: 0.5,
          }}
        />
        {bar(5, 24, '70%', p.mut, 0.4)}
        {bar(5, 30, '55%', p.mut, 0.4)}
        {bar(5, 36, '62%', p.mut, 0.4)}
      </div>

      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: shape.grain,
          backgroundImage: 'var(--grain-image)',
          backgroundSize: '140px 140px',
        }}
      />
    </div>
  );
}

/** One scheme's palette as an orb: its accent fading through its window
 *  into its background, the way the shell wears them, with the scheme's mark
 *  at the corner. A selected orb carries the ring; nothing else does. */
export function Orb({
  p,
  scheme,
  selected,
  onPick,
}: {
  p: Palette;
  scheme: 'light' | 'dark';
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <span
      className="hs-orb"
      data-sel={selected ? 'true' : 'false'}
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
      aria-label={scheme === 'light' ? 'Light' : 'Dark'}
      style={{ background: `linear-gradient(135deg, ${p.accent} 0%, ${p.win} 52%, ${p.bg} 100%)` }}
    >
      <span
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 'var(--r-round)',
          background:
            'radial-gradient(120% 90% at 30% 0%, rgba(255,255,255,.4) 0%, rgba(255,255,255,0) 55%)',
        }}
      />
      <span className="hs-colourway-check">
        {scheme === 'light' ? <SunGlyph size={12} /> : <MoonGlyph size={12} />}
      </span>
    </span>
  );
}

/** A thin strip whose gradient names the channel; a click sets it. */
export function Strip({
  gradient,
  value,
  max,
  onPick,
}: {
  gradient: string;
  value: number;
  max: number;
  onPick: (next: number) => void;
}) {
  const set = (e: { currentTarget: HTMLElement; clientX: number }) => {
    const box = e.currentTarget.getBoundingClientRect();
    onPick(Math.min(max, Math.max(0, ((e.clientX - box.left) / box.width) * max)));
  };
  return (
    <span
      className="hs-colour-slider"
      onMouseDown={(e) => {
        set(e);
        const strip = e.currentTarget;
        const move = (ev: MouseEvent) => set({ currentTarget: strip, clientX: ev.clientX });
        const up = () => {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      }}
      style={{ background: gradient }}
    >
      <span className="hs-colour-slider-thumb" style={{ left: `${(value / max) * 100}%` }} />
    </span>
  );
}

/** One colour as a round swatch. */
export function Swatch({ colour }: { colour: string }) {
  return (
    <span
      style={{
        width: 30,
        height: 30,
        borderRadius: 'var(--r-round)',
        background: colour,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.5), inset 0 0 0 1px rgba(0,0,0,.16)',
        flex: 'none',
      }}
    />
  );
}

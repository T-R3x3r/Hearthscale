/**
 * The pictures of the Appearance page: a look drawn as a small shell, a
 * colourway's scheme as an orb, a colour as a swatch, and the strip a colour
 * channel is picked on. Each draws a palette the page is choosing between,
 * outside the shell's cascade, so its colours are set on the element.
 */
import { MoonGlyph, SunGlyph } from '@hearthscale/ui';
import { BUILT_IN, themeColor, themeValue } from '../../../../../shared/palette.ts';

export type Palette = (typeof BUILT_IN)['dark'];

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
export interface Shape {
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
 *  them, and the built-in look's — `packages/ui/src/theme.css` — where it
 *  does not. */
export function shapeOf(css: string | null): Shape {
  const value = (token: string, builtIn: string) =>
    (css ? tokenValue(css, token) : undefined) ?? builtIn;
  return {
    radius: value('r-card', '12px'),
    shadow: value('shadow-modal', '0 18px 48px rgba(0, 0, 0, 0.25)'),
    grain: value('grain', '0.016'),
  };
}

export function ShellPreview({ p, shape, clip }: { p: Palette; shape: Shape; clip?: string }) {
  // The window's own layout: an empty grab bar, the sidebar's rows with no
  // fill of their own, the main surface inset beside them, and the panel
  // column at the right edge.
  const BAR = 9;
  const SIDE = '25%';
  const RIGHT = '21%';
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
  const pill = (top: number, width: number, hollow: boolean) => (
    <div
      style={{
        position: 'absolute',
        left: 7,
        top,
        width,
        height: 6,
        borderRadius: 3,
        background: hollow ? 'transparent' : p.mut,
        opacity: hollow ? 0.9 : 0.35,
        boxShadow: hollow ? `inset 0 0 0 1px ${p.winb}` : undefined,
      }}
    />
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: p.bg, clipPath: clip }}>
      <div style={{ position: 'absolute', left: 0, top: BAR, bottom: 0, width: SIDE }}>
        {pill(4, 26, false)}
        {pill(14, 30, true)}
        {pill(24, 22, false)}
        {pill(34, 28, false)}
        {pill(44, 18, true)}
        {pill(54, 24, false)}
      </div>

      <div
        style={{
          position: 'absolute',
          left: `calc(${SIDE} + 3px)`,
          right: `calc(${RIGHT} + 8px)`,
          top: BAR,
          bottom: 5,
          borderRadius: shape.radius,
          background: p.win,
          border: `var(--bw) solid ${p.winb}`,
          boxShadow: shape.shadow,
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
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

      <div
        style={{
          position: 'absolute',
          right: 5,
          top: BAR,
          bottom: 5,
          width: RIGHT,
          borderRadius: shape.radius,
          background: p.win,
          border: `var(--bw) solid ${p.winb}`,
          boxSizing: 'border-box',
        }}
      >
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
      </div>

      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: shape.grain as unknown as number,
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
  size = 66,
}: {
  p: Palette;
  scheme: 'light' | 'dark';
  selected: boolean;
  onPick: () => void;
  size?: number;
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
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: 'var(--r-round)',
        background: `linear-gradient(135deg, ${p.accent} 0%, ${p.win} 52%, ${p.bg} 100%)`,
        boxShadow: selected
          ? `inset 0 1.5px 0 rgba(255,255,255,.5), inset 0 0 0 1px rgba(0,0,0,.16), 0 0 0 5px var(--card), 0 0 0 7px var(--accent)`
          : 'inset 0 1.5px 0 rgba(255,255,255,.5), inset 0 0 0 1px rgba(0,0,0,.16), 0 2px 8px rgba(0,0,0,.18)',
        cursor: selected ? undefined : 'pointer',
        flex: 'none',
      }}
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

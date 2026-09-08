/**
 * Scheme, theme, colourway, icon set, font, glass and text sizes. A scheme
 * tile draws the shell in that palette; a theme tile draws it in that
 * theme's shape and names the axes picking it will set; a colourway tile
 * shows its two palettes as orbs, each picked on its own. A colourway in the
 * making is picked one scheme at a time on the maker tile's orbs, previews
 * only the schemes it has picked, survives a change of scheme, and closes
 * unsaved on a press anywhere else. Every change applies in place.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  FolderGlyph,
  MoonGlyph,
  PlusGlyph,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  SunGlyph,
  TrashGlyph,
} from '@hearthscale/ui';
import { hex, parseHex, validColourwayName, type Hsl } from '../../../../../shared/colourway.ts';
import {
  BUILT_IN,
  CHAT_SIZE,
  GLASS,
  UI_SIZE,
  themeColor,
  themeValue,
} from '../../../../../shared/palette.ts';
import { applyAppearance, previewAppearance, useAppearance } from '../../../appearance.tsx';

type Palette = (typeof BUILT_IN)['dark'];

/** The preview colours of one scheme: the sheet's literals where it sets
 *  them, the built-in look's where it does not. */
function paletteOf(scheme: 'light' | 'dark', css: string | null): Palette {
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
 *  them, and the built-in look's — `packages/ui/src/theme.css` — where it
 *  does not. */
function shapeOf(css: string | null): Shape {
  const value = (token: string, builtIn: string) =>
    (css ? tokenValue(css, token) : undefined) ?? builtIn;
  return {
    radius: value('r-card', '12px'),
    shadow: value('shadow-modal', '0 18px 48px rgba(0, 0, 0, 0.25)'),
    grain: value('grain', '0.016'),
  };
}

function ShellPreview({ p, shape, clip }: { p: Palette; shape: Shape; clip?: string }) {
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

/** A picture of a look over its name: pressed to wear it, and — where the
 *  caller offers a preview — worn on the shell while the pointer or the
 *  keyboard is on it. A tile with nothing to pick takes neither. */
function Tile({
  selected,
  onClick,
  onPreview,
  label,
  sub,
  corner,
  children,
}: {
  selected: boolean;
  onClick?: () => void;
  onPreview?: (on: boolean) => void;
  label: string;
  sub?: string;
  corner?: ReactNode;
  children: ReactNode;
}) {
  const [ring, setRing] = useState(false);
  return (
    <div
      className="hs-tile hs-hovbox"
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (!onClick || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        onClick();
      }}
      onMouseEnter={() => onPreview?.(true)}
      onMouseLeave={() => onPreview?.(false)}
      onFocus={(e) => {
        // The tile's own outline is inline, so the ring the keyboard needs is
        // drawn here rather than by `:focus-visible`.
        setRing(e.currentTarget.matches(':focus-visible'));
        onPreview?.(true);
      }}
      onBlur={() => {
        setRing(false);
        onPreview?.(false);
      }}
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 8,
        borderRadius: 'var(--r-mark)',
        background: 'var(--card)',
        outline: selected ? '2px solid var(--accent)' : '1px solid var(--cardb)',
        outlineOffset: -1,
        boxShadow: ring ? 'var(--focus)' : undefined,
        cursor: onClick && !selected ? 'pointer' : undefined,
        userSelect: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          height: 104,
          borderRadius: 'var(--r-row)',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'center' }}>
        <span
          style={{
            fontSize: 'var(--fs-body)',
            fontWeight: selected ? 'var(--fw-strong)' : undefined,
            color: selected ? 'var(--text)' : 'var(--mut)',
          }}
        >
          {label}
        </span>
        {sub && (
          <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--dim)', wordBreak: 'break-word' }}>
            {sub}
          </span>
        )}
      </span>
      {corner}
    </div>
  );
}

/** One scheme's palette as an orb: its accent fading through its window
 *  into its background, the way the shell wears them, with the scheme's mark
 *  at the corner. A selected orb carries the ring; nothing else does. */
function Orb({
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
      title={scheme === 'light' ? 'Light' : 'Dark'}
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
      <span
        style={{
          position: 'absolute',
          right: -3,
          bottom: -3,
          display: 'grid',
          placeItems: 'center',
          width: 22,
          height: 22,
          borderRadius: 'var(--r-round)',
          background: 'var(--tipbg)',
          boxShadow: 'var(--ring)',
          color: 'var(--mut)',
        }}
      >
        {scheme === 'light' ? <SunGlyph size={12} /> : <MoonGlyph size={12} />}
      </span>
    </span>
  );
}

/** An empty orb: the maker's target for one scheme. */
function EmptyOrb({ scheme, onPick }: { scheme: 'light' | 'dark'; onPick: () => void }) {
  return (
    <span
      onClick={onPick}
      title={scheme === 'light' ? 'Pick a light colour' : 'Pick a dark colour'}
      className="hs-orb hs-hovink hs-inkmut"
      style={{
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        width: 66,
        height: 66,
        borderRadius: 'var(--r-round)',
        boxShadow: 'var(--ring)',
        cursor: 'pointer',
        flex: 'none',
      }}
    >
      <PlusGlyph size={22} />
      <span
        style={{
          position: 'absolute',
          right: -3,
          bottom: -3,
          display: 'grid',
          placeItems: 'center',
          width: 22,
          height: 22,
          borderRadius: 'var(--r-round)',
          background: 'var(--tipbg)',
          boxShadow: 'var(--ring)',
          color: 'var(--dim)',
        }}
      >
        {scheme === 'light' ? <SunGlyph size={12} /> : <MoonGlyph size={12} />}
      </span>
    </span>
  );
}

/** A colourway: its name over two orbs, each picked on its own. */
function ColourwayTile({
  label,
  children,
  corner,
  tileRef,
}: {
  label: string;
  children: ReactNode;
  corner?: ReactNode;
  tileRef?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div
      ref={tileRef}
      className="hs-waytile"
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '18px 8px 10px',
        borderRadius: 'var(--r-mark)',
        background: 'var(--card)',
        outline: '1px solid var(--cardb)',
        outlineOffset: -1,
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'center', gap: 22 }}>{children}</div>
      <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)', textAlign: 'center' }}>
        {label}
      </span>
      {corner}
    </div>
  );
}

/** A thin strip whose gradient names the channel; a click sets it. */
function Strip({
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
      style={{
        position: 'relative',
        display: 'block',
        height: 12,
        borderRadius: 'var(--r-ctl)',
        background: gradient,
        boxShadow: 'var(--ring)',
        cursor: 'pointer',
      }}
    >
      <span
        style={{
          position: 'absolute',
          left: `${(value / max) * 100}%`,
          top: -2,
          width: 6,
          height: 16,
          marginLeft: -3,
          borderRadius: 'var(--r-xs)',
          background: 'var(--win)',
          boxShadow: '0 0 0 1px rgba(0,0,0,.35)',
        }}
      />
    </span>
  );
}

/** Hue, saturation and lightness for one scheme's accent. */
function AccentPicker({
  title,
  value,
  onChange,
}: {
  title: string;
  value: Hsl;
  onChange: (next: Hsl) => void;
}) {
  const full = { ...value, s: 100, l: 50 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 0 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 'var(--r-round)',
            background: hex(value),
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.5), inset 0 0 0 1px rgba(0,0,0,.16)',
            flex: 'none',
          }}
        />
        <span
          style={{ fontSize: 'var(--fs-body)', color: 'var(--text)', fontWeight: 'var(--fw-semi)' }}
        >
          {title}
        </span>
        <span
          style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-cap)', color: 'var(--dim)' }}
        >
          {hex(value)}
        </span>
      </span>
      <Strip
        gradient="linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)"
        value={value.h}
        max={360}
        onPick={(h) => onChange({ ...value, h })}
      />
      <Strip
        gradient={`linear-gradient(90deg,${hex({ ...value, s: 0 })},${hex({ ...value, s: 100 })})`}
        value={value.s}
        max={100}
        onPick={(sat) => onChange({ ...value, s: sat })}
      />
      <Strip
        gradient={`linear-gradient(90deg,#000,${hex(full)},#fff)`}
        value={value.l}
        max={100}
        onPick={(l) => onChange({ ...value, l })}
      />
    </div>
  );
}

function Stepper({
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (next: number) => void;
}) {
  const button = (label: string, next: number, enabled: boolean) => (
    <span
      className={`hs-glassbtn hs-inktext${enabled ? ' hs-hovink' : ''}`}
      onClick={enabled ? () => onChange(next) : undefined}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 26,
        height: 26,
        fontSize: 'var(--fs-dialog)',
        cursor: enabled ? 'pointer' : 'default',
        opacity: enabled ? 1 : 0.4,
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {button('−', value - step, value - step >= min)}
      <span
        className="hs-setrow"
        style={{
          minWidth: 46,
          textAlign: 'center',
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-sm)',
          color: 'var(--text)',
        }}
      >
        {value}
        {unit}
      </span>
      {button('+', value + step, value + step <= max)}
    </span>
  );
}

const rowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  padding: '13px 2px',
} as const;

const gridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 12,
  margin: '8px 0 6px',
} as const;

type Scheme = 'light' | 'dark';

/** What picking a theme writes: its own folder on every axis one of its
 *  files supplies. The axes it brings nothing for are left alone. */
function themePick(t: ThemeData) {
  return {
    theme: t.folder,
    ...(t.light !== null && { light: t.folder }),
    ...(t.dark !== null && { dark: t.folder }),
    ...(t.icons && { icons: t.folder }),
    ...(t.font && { font: t.folder }),
  };
}

/** The same draft as a look, for the shell to wear while a tile is hovered
 *  or focused. */
function themeDraft(t: ThemeData) {
  return {
    theme: t,
    ...(t.light !== null && { light: t.light }),
    ...(t.dark !== null && { dark: t.dark }),
    ...(t.icons && { icons: t.icons }),
    ...(t.font && { font: t.font }),
  };
}

/** The axes a theme's files supply, named as the page names them. */
function themeAxes(t: ThemeData): string {
  return [
    t.css !== null && 'shape',
    (t.light !== null || t.dark !== null) && 'colours',
    t.icons && 'icons',
    t.font && 'font',
  ]
    .filter(Boolean)
    .join(', ');
}

/** A colourway in the making: an accent per scheme once that scheme's orb
 *  has been picked, and which of the two the picker is on. */
interface Draft {
  name: string;
  light: Hsl | null;
  dark: Hsl | null;
  editing: Scheme;
}

/** A scheme's accent starts on the built-in one, so the first move is a
 *  nudge rather than a blank slate. */
const startAccent = (scheme: Scheme) => parseHex(BUILT_IN[scheme].accent);

export function AppearancePage() {
  const { prefs, theme: worn, light: lightWay, dark: darkWay } = useAppearance();
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [made, setMade] = useState(0);
  const mine = new Set(window.hearthscale.userThemes());
  const themes = ((): ThemeData[] => {
    void made;
    return window.hearthscale.listThemes();
  })();
  // The files in a folder decide which picker offers it: a shape sheet makes
  // it a theme, both scheme sheets make it a colourway.
  const shapes = themes.filter((t) => t.css !== null);
  const colourways = themes.filter((t) => t.light !== null && t.dark !== null);
  const light = paletteOf('light', lightWay);
  const dark = paletteOf('dark', darkWay);
  const shellShape = shapeOf(worn?.css ?? null);
  const builtInShape = shapeOf(null);
  // A drop-in folder, then every theme that brings a set of its own under
  // its own folder's name. A theme whose sheets failed the lint is offered
  // on no axis, and a drop-in folder wins a name a theme also uses, which is
  // the order the loader resolves them in.
  const iconSets = window.hearthscale.listIconSets();
  const iconOptions = [
    ...iconSets.map((f) => ({ value: f, label: window.hearthscale.loadIconSet(f)?.name ?? f })),
    ...themes.flatMap((t) =>
      t.icons && t.problems.length === 0 && !iconSets.includes(t.folder)
        ? [{ value: t.folder, label: t.icons.name }]
        : [],
    ),
  ];
  const fontSets = window.hearthscale.listFontSets();
  const fontOptions = [
    ...fontSets.map((f) => ({ value: f, label: window.hearthscale.loadFontSet(f)?.name ?? f })),
    ...themes.flatMap((t) =>
      t.font && t.problems.length === 0 && !fontSets.includes(t.folder)
        ? [{ value: t.folder, label: t.font.name }]
        : [],
    ),
  ];

  // The sheets a draft would write, with the built-in accent standing in for
  // a scheme not yet picked; only picked schemes are previewed.
  const sheetsOf = (d: Draft) =>
    window.hearthscale.previewColourwayCss(
      d.name || 'Draft',
      hex(d.light ?? startAccent('light')),
      hex(d.dark ?? startAccent('dark')),
    );
  const preview = draft ? sheetsOf(draft) : null;
  // Every change to a draft paints the shell behind the sheet; nothing is
  // written until Save, and leaving the draft puts the saved look back.
  const setDraft = (next: Draft | null) => {
    setDraftState(next);
    const sheets = next ? sheetsOf(next) : null;
    previewAppearance({
      ...(next?.light && sheets && { light: sheets.light }),
      ...(next?.dark && sheets && { dark: sheets.dark }),
    });
  };
  const cancelDraft = () => setDraft(null);
  /** Opens the maker on one scheme, or moves the picker to it. */
  const draftScheme = (scheme: Scheme) =>
    setDraft({
      name: draft?.name ?? '',
      light: draft?.light ?? null,
      dark: draft?.dark ?? null,
      [scheme]: draft?.[scheme] ?? startAccent(scheme),
      editing: scheme,
    });
  const pick = (patch: Parameters<typeof applyAppearance>[0]) => {
    if (draft) cancelDraft();
    applyAppearance(patch);
  };
  // Leaving a previewed tile puts back what is saved, or the colourway in
  // the making where there is one.
  const restore = () => (draft ? setDraft(draft) : previewAppearance({}));
  /** Removes a folder and clears every axis that named it. */
  const removeTheme = (folder: string) => {
    applyAppearance({
      ...(prefs.theme === folder && { theme: null }),
      ...(prefs.light === folder && { light: null }),
      ...(prefs.dark === folder && { dark: null }),
      ...(prefs.icons === folder && { icons: null }),
      ...(prefs.font === folder && { font: null }),
    });
    window.hearthscale.deleteTheme(folder);
    setMade((n) => n + 1);
  };
  /** The remove control a folder under the user's themes folder carries. */
  const removeCorner = (t: ThemeData) =>
    mine.has(t.folder) ? (
      <span
        className="hs-hovink hs-inkbad"
        title={`Remove ${t.name}`}
        onClick={(e) => {
          e.stopPropagation();
          removeTheme(t.folder);
        }}
        style={{
          position: 'absolute',
          right: 5,
          top: 5,
          display: 'grid',
          placeItems: 'center',
          width: 22,
          height: 22,
          borderRadius: 'var(--r-row)',
          background: 'var(--tipbg)',
          cursor: 'pointer',
        }}
      >
        <TrashGlyph size={12} />
      </span>
    ) : undefined;

  // The maker is its tile and its card, and the scheme tiles belong with it
  // so a draft can be seen in both schemes; a press anywhere else abandons
  // the draft.
  const maker = useRef<(HTMLElement | null)[]>([null, null, null]);
  const drafting = draft !== null;
  useEffect(() => {
    if (!drafting) return;
    const onPress = (e: MouseEvent) => {
      const inside = maker.current.some((el) => el?.contains(e.target as Node));
      if (!inside) setDraft(null);
    };
    document.addEventListener('mousedown', onPress);
    return () => document.removeEventListener('mousedown', onPress);
  }, [drafting]);
  const complete = draft !== null && draft.light !== null && draft.dark !== null;
  const saveDraft = () => {
    if (!draft || !draft.light || !draft.dark || !validColourwayName(draft.name)) return;
    const folder = window.hearthscale.saveColourway(
      draft.name.trim(),
      hex(draft.light),
      hex(draft.dark),
    );
    setDraftState(null);
    setMade((n) => n + 1);
    applyAppearance({ light: folder, dark: folder });
  };

  const scheme = (id: 'system' | 'light' | 'dark', label: string, preview: ReactNode) => (
    <Tile
      key={id}
      label={label}
      selected={prefs.scheme === id}
      onClick={() => applyAppearance({ scheme: id })}
    >
      {preview}
    </Tile>
  );

  return (
    <>
      <SettingsTitle title="Appearance" />
      <span data-row="scheme" style={{ display: 'contents' }}>
        <SettingsSection first>Colour scheme</SettingsSection>
      </span>
      <div
        ref={(el) => {
          maker.current[2] = el;
        }}
        style={gridStyle}
      >
        {scheme(
          'system',
          'System',
          <>
            <ShellPreview p={light} shape={shellShape} clip="inset(0 50% 0 0)" />
            <ShellPreview p={dark} shape={shellShape} clip="inset(0 0 0 50%)" />
          </>,
        )}
        {scheme('light', 'Light', <ShellPreview p={light} shape={shellShape} />)}
        {scheme('dark', 'Dark', <ShellPreview p={dark} shape={shellShape} />)}
      </div>

      <SettingsSection
        action={
          <SettingsButton
            icon={<FolderGlyph size={13} />}
            label="Themes folder"
            onClick={() => void window.hearthscale.openPath(window.hearthscale.themesDir)}
          />
        }
      >
        <span data-row="theme">Theme</span>
      </SettingsSection>
      <div style={gridStyle}>
        <Tile
          label="Hearthscale"
          selected={prefs.theme === null}
          onClick={() => pick({ theme: null })}
          onPreview={(on) => (on ? previewAppearance({ theme: null }) : restore())}
        >
          <ShellPreview p={light} shape={builtInShape} clip="inset(0 50% 0 0)" />
          <ShellPreview p={dark} shape={builtInShape} clip="inset(0 0 0 50%)" />
        </Tile>
        {shapes.map((t) => {
          const failed = t.problems.length > 0;
          const shape = shapeOf(t.css);
          return (
            <Tile
              key={t.folder}
              label={t.name}
              sub={failed ? undefined : [themeAxes(t), t.author].filter(Boolean).join(' · ')}
              selected={prefs.theme === t.folder}
              onClick={failed ? undefined : () => pick(themePick(t))}
              onPreview={
                failed ? undefined : (on) => (on ? previewAppearance(themeDraft(t)) : restore())
              }
              corner={removeCorner(t)}
            >
              {failed ? (
                <span
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    padding: 8,
                    fontSize: 'var(--fs-sm)',
                    color: 'var(--bad)',
                    textAlign: 'center',
                    wordBreak: 'break-word',
                  }}
                >
                  {t.problems[0]}
                </span>
              ) : (
                <>
                  <ShellPreview
                    p={paletteOf('light', t.light ?? lightWay)}
                    shape={shape}
                    clip="inset(0 50% 0 0)"
                  />
                  <ShellPreview
                    p={paletteOf('dark', t.dark ?? darkWay)}
                    shape={shape}
                    clip="inset(0 0 0 50%)"
                  />
                </>
              )}
            </Tile>
          );
        })}
      </div>

      <SettingsSection>
        <span data-row="colourway">Colourways</span>
      </SettingsSection>
      <div style={gridStyle}>
        <ColourwayTile label="Hearthscale">
          <Orb
            p={BUILT_IN.light}
            scheme="light"
            selected={!draft && prefs.light === null}
            onPick={() => pick({ light: null })}
          />
          <Orb
            p={BUILT_IN.dark}
            scheme="dark"
            selected={!draft && prefs.dark === null}
            onPick={() => pick({ dark: null })}
          />
        </ColourwayTile>
        {colourways.map((c) => (
          <ColourwayTile key={c.folder} label={c.name} corner={removeCorner(c)}>
            {c.problems.length > 0 ? (
              <span
                style={{
                  fontSize: 'var(--fs-sm)',
                  color: 'var(--bad)',
                  textAlign: 'center',
                  wordBreak: 'break-word',
                }}
              >
                {c.problems[0]}
              </span>
            ) : (
              <>
                <Orb
                  p={paletteOf('light', c.light)}
                  scheme="light"
                  selected={!draft && prefs.light === c.folder}
                  onPick={() => pick({ light: c.folder })}
                />
                <Orb
                  p={paletteOf('dark', c.dark)}
                  scheme="dark"
                  selected={!draft && prefs.dark === c.folder}
                  onPick={() => pick({ dark: c.folder })}
                />
              </>
            )}
          </ColourwayTile>
        ))}
        <ColourwayTile
          label={draft?.name.trim() || 'New colourway'}
          tileRef={(el) => {
            maker.current[0] = el;
          }}
        >
          {(['light', 'dark'] as const).map((s) =>
            draft?.[s] && preview ? (
              <Orb
                key={s}
                p={paletteOf(s, preview[s])}
                scheme={s}
                selected={draft.editing === s}
                onPick={() => draftScheme(s)}
              />
            ) : (
              <EmptyOrb key={s} scheme={s} onPick={() => draftScheme(s)} />
            ),
          )}
        </ColourwayTile>
      </div>
      {draft && (
        <div
          ref={(el) => {
            maker.current[1] = el;
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            margin: '4px 0 8px',
            padding: 16,
            borderRadius: 'var(--r-card)',
            background: 'var(--card)',
            border: 'var(--bw) solid var(--cardb)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              className="hs-in"
              autoFocus
              value={draft.name}
              placeholder="Name"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              style={{
                width: 200,
                height: 30,
                padding: '0 10px',
                borderRadius: 'var(--r-row)',
                background: 'var(--hov)',
                border: 'var(--bw) solid var(--tipline)',
                outline: 'none',
                fontSize: 'var(--fs-row)',
                color: 'var(--text)',
              }}
            />
            <span style={{ flex: 1 }} />
            <SettingsButton label="Cancel" onClick={cancelDraft} />
            <span style={{ opacity: complete && validColourwayName(draft.name) ? 1 : 0.45 }}>
              <SettingsButton strong label="Save colourway" onClick={saveDraft} />
            </span>
          </span>
          <AccentPicker
            title={draft.editing === 'light' ? 'Light' : 'Dark'}
            value={draft[draft.editing] ?? startAccent(draft.editing)}
            onChange={(accent) => setDraft({ ...draft, [draft.editing]: accent })}
          />
          {(!validColourwayName(draft.name) || !complete) && (
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
              {[
                !validColourwayName(draft.name) &&
                  "A name is needed, and it becomes the folder's name.",
                !complete &&
                  `Pick the ${draft.light ? 'dark' : 'light'} orb too, so both schemes have a colour.`,
              ]
                .filter(Boolean)
                .join(' ')}
            </span>
          )}
        </div>
      )}

      <SettingsSection
        action={
          <>
            <SettingsButton
              icon={<FolderGlyph size={13} />}
              label="Icons folder"
              onClick={() => void window.hearthscale.openPath(window.hearthscale.iconsDir)}
            />
            <SettingsButton
              icon={<FolderGlyph size={13} />}
              label="Fonts folder"
              onClick={() => void window.hearthscale.openPath(window.hearthscale.fontsDir)}
            />
          </>
        }
      >
        Interface
      </SettingsSection>
      <div className="hs-setrow" data-row="icons" style={rowStyle}>
        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Icon set</span>
        <SettingsSelect
          value={prefs.icons ?? ''}
          options={[{ value: '', label: 'Default' }, ...iconOptions]}
          onPick={(icons) => applyAppearance({ icons: icons || null })}
        />
      </div>
      <div className="hs-setrow" data-row="font" style={rowStyle}>
        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Font</span>
        <SettingsSelect
          value={prefs.font ?? ''}
          options={[{ value: '', label: 'Default' }, ...fontOptions]}
          onPick={(font) => applyAppearance({ font: font || null })}
        />
      </div>

      <SettingsSection>Glass</SettingsSection>
      <div className="hs-setrow" data-row="glass" style={rowStyle}>
        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
          Glass opacity
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-sm)',
            color: 'var(--text)',
            minWidth: 40,
            textAlign: 'right',
          }}
        >
          {prefs.glass}%
        </span>
        <input
          type="range"
          className="hs-range"
          min={GLASS.min}
          max={GLASS.max}
          step={5}
          value={prefs.glass}
          onChange={(e) => applyAppearance({ glass: Number(e.target.value) })}
        />
      </div>

      <SettingsSection>Typography</SettingsSection>
      <div className="hs-setrow" data-row="uisize" style={rowStyle}>
        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
          Interface size
        </span>
        <Stepper
          value={prefs.uiSize}
          min={UI_SIZE.min}
          max={UI_SIZE.max}
          step={10}
          unit="%"
          onChange={(uiSize) => applyAppearance({ uiSize })}
        />
      </div>
      <div className="hs-setrow" data-row="chatsize" style={rowStyle}>
        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
          Chat text size
        </span>
        <Stepper
          value={prefs.chatSize}
          min={CHAT_SIZE.min}
          max={CHAT_SIZE.max}
          step={1}
          unit="px"
          onChange={(chatSize) => applyAppearance({ chatSize })}
        />
      </div>
    </>
  );
}

/**
 * Scheme, colourway, glass and text sizes. A scheme tile draws the shell in
 * that palette; a colourway tile shows its two palettes as swatches. Every
 * change applies in place.
 */
import { useState, type ReactNode } from 'react';
import {
  PlusGlyph,
  SettingsSection,
  SettingsButton,
  SettingsTitle,
  TrashGlyph,
} from '@hearthscale/ui';
import { hex, parseHex, validColourwayName, type Hsl } from '../../../../../shared/colourway.ts';
import {
  BUILT_IN,
  CHAT_SIZE,
  GLASS,
  UI_SIZE,
  themeColor,
  type Colourway,
} from '../../../../../shared/palette.ts';
import { applyAppearance, previewColourway, useAppearance } from '../../../appearance.tsx';

type Palette = (typeof BUILT_IN)['dark'];

/** The preview colours of one scheme: the colourway's literals where it sets
 *  them, the built-in look's where it does not. */
function paletteOf(scheme: 'light' | 'dark', colourway: Colourway | null): Palette {
  const base = BUILT_IN[scheme];
  const css = colourway?.[scheme];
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

function ShellPreview({ p, clip }: { p: Palette; clip?: string }) {
  // The window's own proportions: a grab bar across the top, the sidebar
  // under it with no fill of its own, and the main surface inset beside it.
  const BAR = 11;
  const SIDE = '27%';
  const bar = (left: number, top: number, width: number, colour: string, opacity: number) => (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width,
        height: 3,
        borderRadius: 1.5,
        background: colour,
        opacity,
      }}
    />
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: p.bg, clipPath: clip }}>
      <div style={{ position: 'absolute', left: 7, top: 4, display: 'flex', gap: 1 }}>
        {[3, 5, 4, 6].map((h, i) => (
          <span
            key={i}
            style={{ width: 1.5, height: h, borderRadius: 0.75, background: p.accent }}
          />
        ))}
      </div>
      {bar(17, 5, 16, p.text, 0.75)}

      <div style={{ position: 'absolute', left: 0, top: BAR, bottom: 0, width: SIDE }}>
        {bar(7, 4, 14, p.text, 0.7)}
        {bar(11, 13, 20, p.mut, 0.5)}
        {bar(11, 20, 15, p.mut, 0.5)}
        {bar(11, 27, 18, p.mut, 0.5)}
      </div>

      <div
        style={{
          position: 'absolute',
          left: `calc(${SIDE} + 4px)`,
          right: 6,
          top: BAR,
          bottom: 6,
          borderRadius: 7,
          background: p.win,
          border: `1px solid ${p.winb}`,
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        {bar(9, 9, 26, p.text, 0.8)}
        {bar(9, 16, 44, p.mut, 0.55)}
        {bar(9, 23, 36, p.mut, 0.55)}
        <div
          style={{
            position: 'absolute',
            right: 8,
            top: 34,
            width: 30,
            height: 11,
            borderRadius: 4,
            background: p.capt,
            opacity: 0.5,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 8,
            right: 8,
            bottom: 7,
            height: 15,
            borderRadius: 5,
            border: `1px solid ${p.winb}`,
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
    </div>
  );
}

function Tile({
  selected,
  onClick,
  label,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className="hs-tile hs-hovbox"
      onClick={onClick}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 8,
        borderRadius: 10,
        background: 'var(--card)',
        outline: selected ? '2px solid var(--accent)' : '1px solid var(--cardb)',
        outlineOffset: -1,
        cursor: selected ? undefined : 'pointer',
        userSelect: 'none',
      }}
    >
      <div style={{ position: 'relative', height: 104, borderRadius: 8, overflow: 'hidden' }}>
        {children}
      </div>
      <span
        style={{
          fontSize: 12.5,
          fontWeight: selected ? 620 : undefined,
          color: selected ? 'var(--text)' : 'var(--mut)',
          textAlign: 'center',
        }}
      >
        {label}
      </span>
    </div>
  );
}

/** One scheme's accent as the shell paints it, under a glass highlight. */
function Swatch({ colour, size = 54 }: { colour: string; size?: number }) {
  return (
    <span
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: '50%',
        background: colour,
        boxShadow:
          'inset 0 1.5px 0 rgba(255, 255, 255, 0.55), inset 0 0 0 1px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.18)',
        overflow: 'hidden',
        flex: 'none',
      }}
    >
      <span
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(120% 90% at 30% 0%, rgba(255,255,255,.45) 0%, rgba(255,255,255,0) 55%)',
        }}
      />
    </span>
  );
}

/** Which half of a colourway is which: light on the left, dark on the right. */
function SchemeMark() {
  return (
    <span
      style={{
        width: 15,
        height: 15,
        borderRadius: '50%',
        background: 'linear-gradient(90deg, #f4f4f6 0 50%, #17171b 50% 100%)',
        boxShadow: 'inset 0 0 0 1px var(--cardb)',
        flex: 'none',
      }}
    />
  );
}

/** The two orbs a colourway tile shows, with the light/dark mark between. */
function Orbs({ lightColour, darkColour }: { lightColour: string; darkColour: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        background: 'var(--hov)',
      }}
    >
      <Swatch colour={lightColour} />
      <SchemeMark />
      <Swatch colour={darkColour} />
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
        borderRadius: 6,
        background: gradient,
        boxShadow: 'inset 0 0 0 1px var(--cardb)',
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
          borderRadius: 3,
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
        <Swatch colour={hex(value)} size={30} />
        <span style={{ fontSize: 12.5, color: 'var(--text)', fontWeight: 600 }}>{title}</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--dim)' }}>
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
      className={enabled ? 'hs-glassbtn hs-hovink' : 'hs-glassbtn'}
      onClick={enabled ? () => onChange(next) : undefined}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 26,
        height: 26,
        borderRadius: 7,
        fontSize: 14,
        color: 'var(--text)',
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
        style={{
          minWidth: 46,
          textAlign: 'center',
          fontFamily: 'var(--font-mono)',
          fontSize: 12,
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
  borderBottom: '1px solid var(--line)',
} as const;

interface Draft {
  name: string;
  light: Hsl;
  dark: Hsl;
}

/** A new draft starts on the built-in accent, so the first move is a nudge
 *  rather than a blank slate. */
function newDraft(): Draft {
  return {
    name: '',
    light: parseHex(BUILT_IN.light.accent),
    dark: parseHex(BUILT_IN.dark.accent),
  };
}

export function AppearancePage() {
  const { prefs, colourway } = useAppearance();
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [made, setMade] = useState(0);
  const mine = new Set(window.hearthscale.userColourways());
  const folders = ((): string[] => {
    void made;
    return window.hearthscale.listColourways();
  })();
  const colourways = folders
    .map((folder) => window.hearthscale.loadColourway(folder))
    .filter((c): c is Colourway => c !== null);
  const light = paletteOf('light', colourway);
  const dark = paletteOf('dark', colourway);

  // Every change to a draft paints the shell behind the sheet; nothing is
  // written until Save, and leaving the draft puts the saved look back.
  const setDraft = (next: Draft | null) => {
    setDraftState(next);
    previewColourway(
      next
        ? window.hearthscale.previewColourwayCss(
            next.name || 'Draft',
            hex(next.light),
            hex(next.dark),
          )
        : null,
    );
  };
  const cancelDraft = () => setDraft(null);
  const saveDraft = () => {
    if (!draft || !validColourwayName(draft.name)) return;
    const folder = window.hearthscale.saveColourway(
      draft.name.trim(),
      hex(draft.light),
      hex(draft.dark),
    );
    setDraftState(null);
    setMade((n) => n + 1);
    applyAppearance({ theme: folder });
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
      <SettingsTitle
        title="Appearance"
        sub="How the shell looks. A colourway recolours it; the scheme picks its light or dark palette."
      />
      <span data-row="scheme" style={{ display: 'contents' }}>
        <SettingsSection first>Colour scheme</SettingsSection>
      </span>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          margin: '8px 0 6px',
        }}
      >
        {scheme(
          'system',
          'System',
          <>
            <ShellPreview p={light} clip="inset(0 50% 0 0)" />
            <ShellPreview p={dark} clip="inset(0 0 0 50%)" />
          </>,
        )}
        {scheme('light', 'Light', <ShellPreview p={light} />)}
        {scheme('dark', 'Dark', <ShellPreview p={dark} />)}
      </div>

      <SettingsSection>
        <span data-row="colourway">Colourways</span>
      </SettingsSection>
      <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
        A recolour of the shell with a light and a dark palette. Make one from a colour, or drop a
        folder holding manifest.json, light.css and dark.css into{' '}
        <span
          onClick={() => void window.hearthscale.openPath(window.hearthscale.themesDir)}
          style={{ color: 'var(--accent)', cursor: 'pointer' }}
        >
          the themes folder
        </span>
        .
      </span>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          margin: '8px 0 6px',
        }}
      >
        <Tile
          label="Hearthscale"
          selected={prefs.theme === null}
          onClick={() => applyAppearance({ theme: null })}
        >
          <Orbs lightColour={BUILT_IN.light.accent} darkColour={BUILT_IN.dark.accent} />
        </Tile>
        {colourways.map((c) => (
          <Tile
            key={c.folder}
            label={c.name}
            selected={prefs.theme === c.folder}
            onClick={() => applyAppearance({ theme: c.folder })}
          >
            <Orbs
              lightColour={paletteOf('light', c).accent}
              darkColour={paletteOf('dark', c).accent}
            />
            {mine.has(c.folder) && (
              <span
                className="hs-hovink"
                title={`Remove ${c.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (prefs.theme === c.folder) applyAppearance({ theme: null });
                  window.hearthscale.deleteColourway(c.folder);
                  setMade((n) => n + 1);
                }}
                style={{
                  position: 'absolute',
                  right: 5,
                  top: 5,
                  display: 'grid',
                  placeItems: 'center',
                  width: 22,
                  height: 22,
                  borderRadius: 7,
                  background: 'var(--tipbg)',
                  color: 'var(--bad)',
                  cursor: 'pointer',
                }}
              >
                <TrashGlyph size={12} />
              </span>
            )}
          </Tile>
        ))}
        <Tile label="New colourway" selected={false} onClick={() => setDraft(newDraft())}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              background: 'var(--hov)',
            }}
          >
            <span
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 54,
                height: 54,
                borderRadius: '50%',
                color: 'var(--mut)',
                boxShadow: 'inset 0 0 0 1px var(--cardb)',
              }}
            >
              <PlusGlyph size={20} />
            </span>
            <SchemeMark />
            <span
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 54,
                height: 54,
                borderRadius: '50%',
                color: 'var(--mut)',
                boxShadow: 'inset 0 0 0 1px var(--cardb)',
              }}
            >
              <PlusGlyph size={20} />
            </span>
          </div>
        </Tile>
      </div>
      {draft && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            margin: '4px 0 8px',
            padding: 16,
            borderRadius: 12,
            background: 'var(--card)',
            border: '1px solid var(--cardb)',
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
                borderRadius: 8,
                background: 'var(--hov)',
                border: '1px solid var(--tipline)',
                outline: 'none',
                fontSize: 13,
                color: 'var(--text)',
              }}
            />
            <span style={{ flex: 1 }} />
            <SettingsButton label="Cancel" onClick={cancelDraft} />
            <SettingsButton strong label="Save colourway" onClick={saveDraft} />
          </span>
          <div style={{ display: 'flex', gap: 22 }}>
            <AccentPicker
              title="Light"
              value={draft.light}
              onChange={(light) => setDraft({ ...draft, light })}
            />
            <AccentPicker
              title="Dark"
              value={draft.dark}
              onChange={(dark) => setDraft({ ...draft, dark })}
            />
          </div>
          {!validColourwayName(draft.name) && (
            <span style={{ fontSize: 12, color: 'var(--bad)' }}>
              A name is needed, and it becomes the folder's name.
            </span>
          )}
        </div>
      )}

      <SettingsSection>Glass</SettingsSection>
      <div className="hs-setrow" data-row="glass" style={rowStyle}>
        <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13.5, color: 'var(--text)' }}>Glass opacity</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>
            How solid menus, cards and the sheet are. {GLASS.default}% is the designed look.
          </span>
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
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
        <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13.5, color: 'var(--text)' }}>Interface size</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>
            Everything outside the conversation, as a share of the designed size
          </span>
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
        <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13.5, color: 'var(--text)' }}>Chat text size</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>The conversation body text</span>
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

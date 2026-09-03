/**
 * Scheme, colourway, glass and text sizes. A scheme tile draws the shell in
 * that palette; a colourway tile shows its two palettes as swatches. Every
 * change applies in place.
 */
import type { ReactNode } from 'react';
import { SettingsSection, SettingsButton, SettingsTitle } from '@hearthscale/ui';
import {
  BUILT_IN,
  CHAT_SIZE,
  GLASS,
  UI_SIZE,
  themeColor,
  type Colourway,
} from '../../../../../shared/palette.ts';
import { applyAppearance, useAppearance } from '../../../appearance.tsx';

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
  const bar = (width: string, top: number) => (
    <div
      style={{
        position: 'absolute',
        left: 10,
        top,
        width,
        height: 4,
        borderRadius: 2,
        background: p.mut,
        opacity: 0.55,
      }}
    />
  );
  return (
    <div style={{ position: 'absolute', inset: 0, background: p.bg, clipPath: clip }}>
      <div
        style={{
          position: 'absolute',
          left: 8,
          top: 16,
          bottom: 8,
          width: '24%',
          borderRadius: 4,
          background: p.win,
          opacity: 0.7,
        }}
      >
        {bar('60%', 8)}
        {bar('75%', 18)}
        {bar('50%', 28)}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 'calc(24% + 14px)',
          right: 8,
          top: 16,
          bottom: 8,
          borderRadius: 6,
          background: p.win,
          border: `1px solid ${p.winb}`,
          boxSizing: 'border-box',
        }}
      >
        {bar('55%', 12)}
        {bar('38%', 22)}
        <div
          style={{
            position: 'absolute',
            left: 10,
            right: 10,
            bottom: 8,
            height: 16,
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

function Swatch({ p }: { p: Palette }) {
  return (
    <span
      style={{
        width: 44,
        height: 44,
        borderRadius: '50%',
        background: `linear-gradient(135deg, ${p.accent}, ${p.bg} 72%)`,
        boxShadow: `inset 0 0 0 1px ${p.winb}`,
        flex: 'none',
      }}
    />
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

export function AppearancePage() {
  const { prefs, colourway } = useAppearance();
  const folders = window.hearthscale.listColourways();
  const colourways = folders
    .map((folder) => window.hearthscale.loadColourway(folder))
    .filter((c): c is Colourway => c !== null);
  const light = paletteOf('light', colourway);
  const dark = paletteOf('dark', colourway);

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

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }} data-row="colourway">
        <SettingsSection>Colourways</SettingsSection>
        <span style={{ flex: 1 }} />
        <span style={{ alignSelf: 'flex-end', marginBottom: 2 }}>
          <SettingsButton
            label="Add colourway…"
            onClick={() => void window.hearthscale.openPath(window.hearthscale.themesDir)}
          />
        </span>
      </div>
      <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
        A recolour of the shell with a light and a dark palette. Drop a folder holding
        manifest.json, light.css and dark.css into the themes folder to add one.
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
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              background: 'var(--hov)',
            }}
          >
            <Swatch p={BUILT_IN.light} />
            <Swatch p={BUILT_IN.dark} />
          </div>
        </Tile>
        {colourways.map((c) => (
          <Tile
            key={c.folder}
            label={c.name}
            selected={prefs.theme === c.folder}
            onClick={() => applyAppearance({ theme: c.folder })}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                background: 'var(--hov)',
              }}
            >
              <Swatch p={paletteOf('light', c)} />
              <Swatch p={paletteOf('dark', c)} />
            </div>
          </Tile>
        ))}
      </div>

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

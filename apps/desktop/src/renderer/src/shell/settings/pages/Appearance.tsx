/**
 * Scheme, theme, colourway, icon set, font, glass and text sizes. A scheme
 * tile draws the shell in that palette; a theme tile draws it in that
 * theme's shape, its name's tip says what the theme supplies, and picking
 * it wears the theme's whole look, the built-in one on each axis it supplies
 * nothing for; a colourway tile shows its two palettes as orbs, each
 * picked on its own. A colourway in the
 * making is picked one scheme at a time on the maker tile's orbs, previews
 * only the schemes it has picked, survives a change of scheme, and closes
 * unsaved on a press anywhere else. Every change applies in place.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Button,
  FolderGlyph,
  InfoRow,
  MoonGlyph,
  PlusGlyph,
  SettingsSection,
  SettingsSelect,
  SunGlyph,
  TextInput,
  TrashGlyph,
  useFloatingTips,
} from '@hearthscale/ui';
import { hex, parseHex, validColourwayName, type Hsl } from '../../../../../shared/colourway.ts';
import { BUILT_IN, CHAT_SIZE, GLASS, UI_SIZE } from '../../../../../shared/palette.ts';
import {
  applyAppearance,
  BUILT_IN_LOOK,
  previewAppearance,
  previewPick,
  themePick,
  useAppearance,
} from '../../../appearance.tsx';
import { themeChanged } from '../../telemetry.ts';
import { Orb, paletteOf, shapeOf, ShellPreview, Strip, Swatch } from './AppearancePreviews.tsx';

/** A picture of a look over its name: pressed to wear it, and — where the
 *  caller offers a preview — worn on the shell while the pointer or the
 *  keyboard is on it. A tile with nothing to pick takes neither. */
function Tile({
  selected,
  onClick,
  onPreview,
  label,
  about,
  corner,
  children,
}: {
  selected: boolean;
  onClick?: () => void;
  onPreview?: (on: boolean) => void;
  label: string;
  /** The tip of the name: what the look supplies, or why it fails. */
  about?: string;
  corner?: ReactNode;
  children: ReactNode;
}) {
  const { hover, tip } = useFloatingTips()('about', about);
  return (
    <div
      className="hs-tile hs-hovbox hs-appearance-tile"
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (!onClick || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        onClick();
      }}
      onMouseEnter={() => onPreview?.(true)}
      onMouseLeave={() => onPreview?.(false)}
      onFocus={() => onPreview?.(true)}
      onBlur={() => onPreview?.(false)}
      data-sel={selected ? 'true' : 'false'}
      data-interactive={onClick && !selected ? 'true' : 'false'}
    >
      <div className="hs-theme-preview">{children}</div>
      <span className="hs-theme-caption" {...hover}>
        <span className="hs-theme-name">{label}</span>
        {tip}
      </span>
      {corner}
    </div>
  );
}

/** An empty orb: the maker's target for one scheme. */
function EmptyOrb({ scheme, onPick }: { scheme: 'light' | 'dark'; onPick: () => void }) {
  return (
    <span
      onClick={onPick}
      aria-label={scheme === 'light' ? 'Pick a light colour' : 'Pick a dark colour'}
      className="hs-orb hs-hovink hs-inkmut hs-colourway-custom"
    >
      <PlusGlyph size={22} />
      <span className="hs-colourway-custom-check">
        {scheme === 'light' ? <SunGlyph size={12} /> : <MoonGlyph size={12} />}
      </span>
    </span>
  );
}

/** A colourway: its name over two orbs, each picked on its own. */
function ColourwayTile({
  label,
  about,
  children,
  corner,
  tileRef,
}: {
  label: string;
  /** The tip of the name: where the folder came from. */
  about?: string;
  children: ReactNode;
  corner?: ReactNode;
  tileRef?: (el: HTMLDivElement | null) => void;
}) {
  const { hover, tip } = useFloatingTips()('about', about);
  return (
    <div ref={tileRef} className="hs-waytile hs-colourway-tile">
      <div className="hs-colourway-orbs">{children}</div>
      <span className="hs-colourway-name" {...hover}>
        {label}
        {tip}
      </span>
      {corner}
    </div>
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
    <div className="hs-colour-editor">
      <span className="hs-colour-editor-label">
        <Swatch colour={hex(value)} />
        <span className="hs-colour-editor-name">{title}</span>
        <span className="hs-colour-editor-hex">{hex(value)}</span>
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
    <Button className="hs-size-step" disabled={!enabled} onClick={() => onChange(next)}>
      {label}
    </Button>
  );
  return (
    <span className="hs-size-picker">
      {button('−', value - step, value - step >= min)}
      <span className="hs-size-value">
        {value}
        {unit}
      </span>
      {button('+', value + step, value + step <= max)}
    </span>
  );
}

type Scheme = 'light' | 'dark';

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
  const tips = useFloatingTips();
  useEffect(() => window.hearthscale.onThemesChanged(() => setMade((n) => n + 1)), []);
  // The folders on disk, read when the page opens, after it adds or
  // removes one, and whenever the themes folder changes. A drop-in icon or font folder comes first, then every
  // theme that brings a set of its own under its own folder's name. A
  // theme whose sheets failed the lint is offered on no axis, and a
  // drop-in folder wins a name a theme also uses, which is the order the
  // loader resolves them in.
  const { mine, themes, broken, iconOptions, fontOptions } = useMemo(() => {
    const themes = window.hearthscale.listThemes();
    const broken = window.hearthscale.brokenThemes();
    const iconSets = window.hearthscale.listIconSets();
    const fontSets = window.hearthscale.listFontSets();
    return {
      mine: new Set([...window.hearthscale.userThemes(), ...broken.map((b) => b.folder)]),
      themes,
      broken,
      iconOptions: [
        ...iconSets.map((s) => ({ value: s.folder, label: s.name })),
        ...themes.flatMap((t) =>
          t.icons && t.problems.length === 0 && !iconSets.some((s) => s.folder === t.folder)
            ? [{ value: t.folder, label: t.icons.name }]
            : [],
        ),
      ],
      fontOptions: [
        ...fontSets.map((s) => ({ value: s.folder, label: s.name })),
        ...themes.flatMap((t) =>
          t.font && t.problems.length === 0 && !fontSets.some((s) => s.folder === t.folder)
            ? [{ value: t.folder, label: t.font.name }]
            : [],
        ),
      ],
    };
  }, [made]);
  // The files in a folder decide which picker offers it: a shape sheet makes
  // it a theme, both scheme sheets make it a colourway.
  const shapes = themes.filter((t) => t.css !== null);
  const colourways = themes.filter((t) => t.light !== null && t.dark !== null);
  const light = paletteOf('light', lightWay);
  const dark = paletteOf('dark', darkWay);
  const shellShape = shapeOf(worn?.css ?? null);
  const builtInShape = shapeOf(null);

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
    themeChanged('package_removed', folder);
    window.hearthscale.deleteTheme(folder);
    setMade((n) => n + 1);
  };
  /** The remove control a folder under the user's themes folder carries. */
  const removeCorner = (folder: string, name: string) => {
    if (!mine.has(folder)) return undefined;
    const { hover, tip } = tips(folder, `Remove ${name}`);
    return (
      <span
        className="hs-hovink hs-inkbad hs-theme-remove"
        aria-label={`Remove ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          removeTheme(folder);
        }}
        {...hover}
      >
        <TrashGlyph size={12} />
        {tip}
      </span>
    );
  };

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
  // The name's folder is the colourway's id, which no two themes share.
  const taken = draft !== null && window.hearthscale.colourwayTaken(draft.name);
  const saveDraft = () => {
    if (!draft || !draft.light || !draft.dark || !validColourwayName(draft.name) || taken) return;
    const folder = window.hearthscale.saveColourway(
      draft.name.trim(),
      hex(draft.light),
      hex(draft.dark),
    );
    setDraftState(null);
    setMade((n) => n + 1);
    themeChanged('package_installed', folder);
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
      <span data-row="scheme" className="hs-row-anchor">
        <SettingsSection first>Colour scheme</SettingsSection>
      </span>
      <div
        className="hs-appearance-grid hs-appearance-grid-schemes"
        ref={(el) => {
          maker.current[2] = el;
        }}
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
          <Button
            icon={<FolderGlyph size={13} />}
            onClick={() => void window.hearthscale.openPath(window.hearthscale.themesDir)}
          >
            Themes folder
          </Button>
        }
      >
        <span data-row="theme">Theme</span>
      </SettingsSection>
      <div className="hs-appearance-grid">
        <Tile
          label="Hearthscale"
          selected={prefs.theme === null}
          onClick={() => pick(BUILT_IN_LOOK)}
          onPreview={(on) => (on ? previewPick(BUILT_IN_LOOK) : restore())}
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
              about={
                failed
                  ? t.problems[0]
                  : [themeAxes(t), t.author && `by ${t.author}`, t.market && 'from the Marketplace']
                      .filter(Boolean)
                      .join(', ')
              }
              selected={prefs.theme === t.folder}
              onClick={failed ? undefined : () => pick(themePick(t))}
              onPreview={failed ? undefined : (on) => (on ? previewPick(themePick(t)) : restore())}
              corner={removeCorner(t.folder, t.name)}
            >
              {failed ? (
                <span className="hs-theme-problem-overlay">{t.problems[0]}</span>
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
        {broken.map((b) => (
          <Tile
            key={b.folder}
            label={b.folder}
            about={`From the Marketplace\n${b.problem}`}
            selected={prefs.theme === b.folder}
            corner={removeCorner(b.folder, b.folder)}
          >
            <span className="hs-theme-problem-overlay">{b.problem}</span>
          </Tile>
        ))}
      </div>

      <SettingsSection>
        <span data-row="colourway">Colourways</span>
      </SettingsSection>
      <div className="hs-appearance-grid">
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
          <ColourwayTile
            key={c.folder}
            label={c.name}
            {...(c.market && { about: 'From the Marketplace' })}
            corner={removeCorner(c.folder, c.name)}
          >
            {c.problems.length > 0 ? (
              <span className="hs-theme-problem">{c.problems[0]}</span>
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
          className="hs-colourway-editor"
          ref={(el) => {
            maker.current[1] = el;
          }}
        >
          <span className="hs-colourway-editor-toolbar">
            <TextInput
              autoFocus
              value={draft.name}
              placeholder="Name"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <Button className="hs-push-end" onClick={cancelDraft}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!complete || !validColourwayName(draft.name) || taken}
              onClick={saveDraft}
            >
              Save colourway
            </Button>
          </span>
          <AccentPicker
            title={draft.editing === 'light' ? 'Light' : 'Dark'}
            value={draft[draft.editing] ?? startAccent(draft.editing)}
            onChange={(accent) => setDraft({ ...draft, [draft.editing]: accent })}
          />
          {(!validColourwayName(draft.name) || taken || !complete) && (
            <span className="hs-colourway-error">
              {[
                !validColourwayName(draft.name) &&
                  "A name is needed; its lowercase form becomes the folder's name.",
                taken && 'A theme or a folder already uses this name; pick another.',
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
            <Button
              icon={<FolderGlyph size={13} />}
              onClick={() => void window.hearthscale.openPath(window.hearthscale.iconsDir)}
            >
              Icons folder
            </Button>
            <Button
              icon={<FolderGlyph size={13} />}
              onClick={() => void window.hearthscale.openPath(window.hearthscale.fontsDir)}
            >
              Fonts folder
            </Button>
          </>
        }
      >
        Interface
      </SettingsSection>
      <InfoRow
        id="icons"
        title="Icon set"
        value={
          <SettingsSelect
            value={prefs.icons ?? ''}
            options={[{ value: '', label: 'Default' }, ...iconOptions]}
            onPick={(icons) => applyAppearance({ icons: icons || null })}
          />
        }
      />
      <InfoRow
        id="font"
        title="Font"
        value={
          <SettingsSelect
            value={prefs.font ?? ''}
            options={[{ value: '', label: 'Default' }, ...fontOptions]}
            onPick={(font) => applyAppearance({ font: font || null })}
          />
        }
      />

      <SettingsSection>Glass</SettingsSection>
      <InfoRow
        id="glass"
        title="Glass opacity"
        value={
          <span className="hs-range-value">
            {prefs.glass}%
            <input
              type="range"
              className="hs-range"
              aria-label="Glass opacity"
              min={GLASS.min}
              max={GLASS.max}
              step={5}
              value={prefs.glass}
              onChange={(e) => applyAppearance({ glass: Number(e.target.value) })}
            />
          </span>
        }
      />

      <SettingsSection>Typography</SettingsSection>
      <InfoRow
        id="uisize"
        title="Interface size"
        value={
          <Stepper
            value={prefs.uiSize}
            min={UI_SIZE.min}
            max={UI_SIZE.max}
            step={10}
            unit="%"
            onChange={(uiSize) => applyAppearance({ uiSize })}
          />
        }
      />
      <InfoRow
        id="chatsize"
        title="Chat text size"
        value={
          <Stepper
            value={prefs.chatSize}
            min={CHAT_SIZE.min}
            max={CHAT_SIZE.max}
            step={1}
            unit="px"
            onChange={(chatSize) => applyAppearance({ chatSize })}
          />
        }
      />
      <InfoRow
        id="replies"
        title="Replies appear"
        value={
          <SettingsSelect
            value={prefs.replies}
            options={[
              { value: 'tokens', label: 'Word by word' },
              { value: 'blocks', label: 'A paragraph at a time' },
            ]}
            onPick={(replies) =>
              applyAppearance({ replies: replies === 'blocks' ? 'blocks' : 'tokens' })
            }
          />
        }
      />
    </>
  );
}

/**
 * The appearance vocabulary every process shares: the preference shape, the
 * ranges of its numeric fields, the built-in look's frame colours, and the
 * reader that lifts a literal colour out of a colourway stylesheet. Pure —
 * no filesystem — so the renderer imports it too.
 */
export type Scheme = 'system' | 'light' | 'dark';

/** The two interface icon sets: the shell's own solid marks, or Lucide. */
export type IconSet = 'hearthscale' | 'lucide';

/** The two font stacks: the designed one, or the system stack T3 Code
 *  uses (Segoe UI on Windows, with the system's monospace). */
export type FontStack = 'hearthscale' | 'system';

export const FONTS: Record<FontStack, { app: string; mono: string }> = {
  hearthscale: {
    app: "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
  },
  system: {
    app: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
    mono: "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
  },
};

export interface Appearance {
  scheme: Scheme;
  /** The colourway folder whose light palette the light scheme wears, or
   *  null for the built-in look. */
  light: string | null;
  /** The same for the dark scheme; the two are chosen independently. */
  dark: string | null;
  /** How solid the frosted surfaces are, in percent; 70 is the designed look. */
  glass: number;
  /** The interface size, in percent of the designed size. */
  uiSize: number;
  /** The conversation body text size, in pixels. */
  chatSize: number;
  /** Which set every interface glyph is drawn from. */
  icons: IconSet;
  /** Which font stack the interface and its code are set in. */
  font: FontStack;
}

/** One colourway: a display name and a token stylesheet per scheme. */
export interface Colourway {
  folder: string;
  name: string;
  light: string;
  dark: string;
}

export const GLASS = { min: 40, max: 100, default: 70 };
export const UI_SIZE = { min: 80, max: 130, default: 100 };
export const CHAT_SIZE = { min: 12, max: 19, default: 15 };

/** The built-in look's colours per scheme, for the frame that paints before
 *  the stylesheet applies and for the previews on the Appearance page. */
export const BUILT_IN = {
  dark: {
    bg: '#0b0b0c',
    win: '#131316',
    winb: '#26262c',
    text: '#ebedf2',
    mut: '#9aa0ae',
    capt: '#46484e',
    accent: '#ff9d2e',
  },
  light: {
    bg: '#eef0f2',
    win: '#ffffff',
    winb: '#e7e1d6',
    text: '#15181f',
    mut: '#4c5260',
    capt: '#b0b5be',
    accent: '#cf7514',
  },
};

/** The literal value a colourway stylesheet assigns to a token, for
 *  consumers outside the CSS cascade (window background, caption-button
 *  overlay, preview tiles). Only plain colour literals are found; a token
 *  built from var() chains yields undefined. The last assignment wins,
 *  matching the cascade within one stylesheet. */
export function themeColor(css: string, token: string): string | undefined {
  const matches = [
    ...css.matchAll(new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{3,8}|rgba?\\([^)]*\\))`, 'g')),
  ];
  return matches.at(-1)?.[1];
}

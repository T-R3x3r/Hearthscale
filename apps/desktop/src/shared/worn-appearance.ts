import { readFontSet, readIconSet, type FontSetData, type IconSetData } from './interface.ts';
import type { Appearance } from './palette.ts';
import { readTheme, type ThemeData } from './theme.ts';

export interface WornAppearance {
  theme: ThemeData | null;
  light: string | null;
  dark: string | null;
  icons: IconSetData | null;
  font: FontSetData | null;
}

export function readWornAppearance(
  prefs: Appearance,
  themeDirs: string[],
  iconDirs: string[],
  fontDirs: string[],
): WornAppearance {
  const sound = (folder: string): ThemeData | null => {
    const theme = readTheme(themeDirs, folder);
    return theme && theme.problems.length === 0 ? theme : null;
  };
  return {
    theme: prefs.theme ? sound(prefs.theme) : null,
    light: prefs.light ? (sound(prefs.light)?.light ?? null) : null,
    dark: prefs.dark ? (sound(prefs.dark)?.dark ?? null) : null,
    icons: prefs.icons ? readIconSet(iconDirs, themeDirs, prefs.icons) : null,
    font: prefs.font ? readFontSet(fontDirs, themeDirs, prefs.font) : null,
  };
}

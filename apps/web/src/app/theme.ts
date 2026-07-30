import { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark';
export type ThemePreference = 'system' | AppTheme;

const THEME_KEY = 'hs-theme';

function storedPreference(): ThemePreference {
  const raw = localStorage.getItem(THEME_KEY);
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

/**
 * The app's appearance: the OS preference by default, overridable from the
 * settings modal. The choice is per-browser (localStorage) — appearance is a
 * device concern, not an account one.
 */
export function useThemePreference(): {
  theme: AppTheme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(storedPreference);
  const [systemTheme, setSystemTheme] = useState<AppTheme>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) =>
      setSystemTheme(event.matches ? 'dark' : 'light');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next);
    if (next === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, next);
    }
  };

  return {
    theme: preference === 'system' ? systemTheme : preference,
    preference,
    setPreference,
  };
}

interface ThemeControl {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

/** Lets the settings modal reach the shell's theme state. */
export const ThemeContext = createContext<ThemeControl>({
  preference: 'system',
  setPreference: () => undefined,
});

export function useThemeControl(): ThemeControl {
  return useContext(ThemeContext);
}

import { useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark';

/**
 * The app follows the operating system's appearance, live. There is no user
 * override yet — that control ships with the settings page; until then the
 * inert picker in SettingsModal documents the intent.
 */
export function useSystemTheme(): AppTheme {
  const [theme, setTheme] = useState<AppTheme>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setTheme(event.matches ? 'dark' : 'light');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return theme;
}

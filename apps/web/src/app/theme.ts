import { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark';
export type ThemePreference = 'system' | AppTheme;

const THEME_KEY = 'hs-theme';

/**
 * Where the preference lives.
 *
 * A cookie, not `localStorage`, and for one reason: `localStorage` is scoped to
 * an origin, so a choice made on `app.hearthscale.com` was invisible to
 * `admin.hearthscale.com` and the console silently fell back to the OS
 * setting. Scoping the cookie to the apex is the same trick the session cookie
 * already uses to reach `broker.` — it costs no request and no extra render,
 * because reading `document.cookie` is synchronous exactly like the old read.
 *
 * Host-only anywhere that is not a `hearthscale.com` subdomain. `localhost`
 * cannot carry a shared parent domain (browsers refuse `Domain=localhost` from
 * `app.localhost`), and it does not need one: local development serves every
 * surface from a single origin.
 */
function cookieDomain(): string {
  const { hostname } = window.location;
  return hostname === 'hearthscale.com' || hostname.endsWith('.hearthscale.com')
    ? '; domain=.hearthscale.com'
    : '';
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function writeCookie(value: string | null): void {
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  const base = `${THEME_KEY}=`;
  document.cookie =
    value === null
      ? `${base}; path=/${cookieDomain()}; max-age=0${secure}; samesite=lax`
      : // A year: appearance is a set-and-forget choice, and an expiry short
        // enough to lapse mid-use would look like the setting resetting itself.
        `${base}${encodeURIComponent(value)}; path=/${cookieDomain()}; max-age=31536000${secure}; samesite=lax`;
}

function isTheme(value: string | null): value is AppTheme {
  return value === 'light' || value === 'dark';
}

/**
 * The stored choice, preferring the cookie and adopting a pre-existing
 * `localStorage` value once.
 *
 * The migration matters: without it, everyone who had already picked an
 * appearance would silently get bounced back to the system default the first
 * time they loaded a build with this change.
 */
function storedPreference(): ThemePreference {
  const cookie = readCookie(THEME_KEY);
  if (isTheme(cookie)) return cookie;

  const legacy = localStorage.getItem(THEME_KEY);
  if (isTheme(legacy)) {
    writeCookie(legacy);
    localStorage.removeItem(THEME_KEY);
    return legacy;
  }
  return 'system';
}

/**
 * The app's appearance: the OS preference by default, overridable from the
 * settings modal, and shared across every Hearthscale surface on the browser
 * that set it. Still a device concern rather than an account one — nothing
 * here touches the database.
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
    writeCookie(next === 'system' ? null : next);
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

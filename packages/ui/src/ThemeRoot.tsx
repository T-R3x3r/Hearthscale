import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeRootProps {
  children?: ReactNode;
  /** `system` follows the OS setting; `light`/`dark` pin the palette. */
  theme?: ThemePreference;
  /** A community theme's stylesheet, injected after the base theme so its
   *  rules win the cascade at equal specificity. */
  themeCss?: string;
  /** The built-in palette the community theme extends. When set it pins
   *  `data-theme`, overriding `theme` — the stylesheet must always sit on
   *  the palette it was written for. */
  themeBase?: 'light' | 'dark';
  className?: string;
  style?: CSSProperties;
}

function systemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * The theme scope every Hearthscale surface must be rendered inside.
 *
 * Each palette variable (`--bg`, `--fg`, `--gold`, `--grad`, `--line`, …) is
 * defined on `.hs-app`, so a component rendered outside this root inherits
 * nothing and paints unstyled. Wrap the whole app once, at the top.
 *
 * ```tsx
 * <ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
 *   <App />
 * </ThemeRoot>
 * ```
 * @category Theme
 */
export function ThemeRoot({
  children,
  theme = 'system',
  themeCss,
  themeBase,
  className,
  style,
}: ThemeRootProps) {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() =>
    theme === 'system' ? systemTheme() : theme,
  );

  useEffect(() => {
    if (theme !== 'system') {
      setResolved(theme);
      return;
    }
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setResolved(query.matches ? 'dark' : 'light');
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [theme]);

  return (
    <div
      className={className ? `hs-app ${className}` : 'hs-app'}
      data-theme={themeBase ?? resolved}
      style={style}
    >
      {themeCss ? <style>{themeCss}</style> : null}
      {children}
    </div>
  );
}

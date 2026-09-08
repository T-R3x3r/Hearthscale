import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeRootProps {
  children?: ReactNode;
  /** `system` follows the OS setting; `light`/`dark` pin the palette. */
  theme?: ThemePreference;
  /** The worn theme's shape sheet, injected into the `hs.theme` layer: it
   *  beats the base whatever the selectors say, and a colourway beats it. */
  themeCss?: string;
  /** A token stylesheet per scheme, from whichever colourway each scheme
   *  wears. The one for the resolved scheme is injected into the
   *  `hs.colourway` layer, which beats the base and a theme whatever the
   *  selectors say. */
  palettes?: { light?: string; dark?: string };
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
  palettes,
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
      data-theme={resolved}
      style={style}
    >
      {themeCss ? <style>{`@layer hs.theme { ${themeCss} }`}</style> : null}
      {palettes?.[resolved] ? (
        <style>{`@layer hs.colourway { ${palettes[resolved]} }`}</style>
      ) : null}
      {children}
    </div>
  );
}

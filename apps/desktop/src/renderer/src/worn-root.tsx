/**
 * The theme root of a window of the client's own that is not the shell's:
 * it wears the look the shell's window wears, as the shell hands it to
 * its views, with its scheme, its theme, its colourway and its fonts.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ViewAppearance } from '@hearthscale/contract';
import { ThemeRoot } from '@hearthscale/ui';

export function WornRoot({
  appearance: a,
  className,
  children,
}: {
  appearance: ViewAppearance | null;
  className: string;
  children: ReactNode;
}) {
  const fonts = {
    ...(a?.fontApp && { '--font-app': a.fontApp }),
    ...(a?.fontMono && { '--font-mono': a.fontMono }),
  } as CSSProperties;
  return (
    <ThemeRoot
      theme={a?.scheme ?? 'system'}
      themeCss={a?.theme}
      palettes={a ? { [a.scheme]: a.colourway } : undefined}
      className={className}
      style={fonts}
    >
      {a && a.fontFaces !== '' && <style>{a.fontFaces}</style>}
      {children}
    </ThemeRoot>
  );
}

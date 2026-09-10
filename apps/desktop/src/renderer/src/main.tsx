import { StrictMode, useEffect, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { setChatIconSet, setIconSet, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { GLASS } from '../../shared/palette.ts';
import { useAppearance } from './appearance.tsx';
import { fontFaces } from '../../shared/realm-appearance.ts';
import { Shell } from './shell/Shell.tsx';

function App() {
  const { prefs, theme, light, dark, icons, font } = useAppearance();
  useEffect(() => {
    window.hearthscale.setZoom(prefs.uiSize / 100);
  }, [prefs.uiSize]);
  useEffect(() => {
    setIconSet(icons?.icons ?? null);
    setChatIconSet(icons?.chat ?? null);
  }, [icons]);
  // The glass factor runs -1..1 around the designed look at the range's
  // default; the shell's surface tokens read it.
  const glassFactor = (prefs.glass - GLASS.default) / (GLASS.max - GLASS.default);
  return (
    <ThemeRoot
      theme={prefs.scheme}
      themeCss={theme?.css ?? undefined}
      palettes={{ ...(light && { light }), ...(dark && { dark }) }}
      style={
        {
          height: '100vh',
          '--gs': String(glassFactor),
          '--chat-size': `${prefs.chatSize}px`,
          ...(font && { '--font-app': font.app }),
          ...(font?.mono && { '--font-mono': font.mono }),
        } as CSSProperties
      }
    >
      {font && font.faces.length > 0 && <style>{fontFaces(font)}</style>}
      <Shell />
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

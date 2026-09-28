import { StrictMode, useEffect, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { setChatIconSet, setIconSet, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { glassFactor } from '../../shared/palette.ts';
import { useAppearance } from './appearance.tsx';
import { fontFaces } from '../../shared/font-faces.ts';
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
  return (
    <ThemeRoot
      theme={prefs.scheme}
      themeCss={theme?.css ?? undefined}
      palettes={{ ...(light && { light }), ...(dark && { dark }) }}
      style={
        {
          height: '100vh',
          '--gs': String(glassFactor(prefs.glass)),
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

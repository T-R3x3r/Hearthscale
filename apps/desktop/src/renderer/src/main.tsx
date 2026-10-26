import { StrictMode, useEffect, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { setChatIconSet, setIconSet, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { glassFactor } from '../../shared/palette.ts';
import { useAppearance, useViewAppearance } from './appearance.tsx';
import { fontFaces } from './font-faces.ts';
import { Shell } from './shell/Shell.tsx';

/** Gives the main process the look the window wears, which the apps' notes
 *  over other programs wear. */
function OverlayLook() {
  const appearance = useViewAppearance();
  useEffect(() => window.hearthscale.wearOverlays(appearance), [appearance]);
  return null;
}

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
      <OverlayLook />
      <Shell />
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

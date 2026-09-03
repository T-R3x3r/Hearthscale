import { StrictMode, useEffect, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { setIconSet, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { FONTS, GLASS } from '../../shared/palette.ts';
import { useAppearance } from './appearance.tsx';
import { Shell } from './shell/Shell.tsx';

function App() {
  const { prefs, light, dark } = useAppearance();
  useEffect(() => {
    window.hearthscale.setZoom(prefs.uiSize / 100);
  }, [prefs.uiSize]);
  useEffect(() => setIconSet(prefs.icons), [prefs.icons]);
  // The glass factor runs -1..1 around the designed look at the range's
  // default; the shell's surface tokens read it.
  const glassFactor = (prefs.glass - GLASS.default) / (GLASS.max - GLASS.default);
  return (
    <ThemeRoot
      theme={prefs.scheme}
      palettes={{ ...(light && { light: light.light }), ...(dark && { dark: dark.dark }) }}
      style={
        {
          height: '100vh',
          '--gs': String(glassFactor),
          '--chat-size': `${prefs.chatSize}px`,
          '--font-app': FONTS[prefs.font].app,
          '--font-mono': FONTS[prefs.font].mono,
        } as CSSProperties
      }
    >
      <Shell />
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

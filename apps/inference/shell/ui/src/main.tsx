import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { get, loadToken } from './daemon.ts';

interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  /** The light scheme's colourway sheet, or null for the built-in look. */
  light: string | null;
  /** The dark scheme's colourway sheet, or null for the built-in look. */
  dark: string | null;
}

/** The machine-shared appearance, read from the daemon's local plane the
 *  way the client reads the same file, and read again while the window is
 *  open — so a scheme or colourway chosen in the client reaches this
 *  window too, and a window that painted before the daemon answered picks
 *  the appearance up when it does. */
function Root() {
  const [worn, setWorn] = useState<Appearance>({ scheme: 'system', light: null, dark: null });

  useEffect(() => {
    let live = true;
    const read = () =>
      get<Appearance>('/local/appearance')
        .then((a) => live && setWorn(a))
        .catch(() => undefined);
    void read();
    const timer = setInterval(read, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <ThemeRoot
      theme={worn.scheme}
      palettes={{ ...(worn.light && { light: worn.light }), ...(worn.dark && { dark: worn.dark }) }}
      style={{ height: '100vh' }}
    >
      <App />
    </ThemeRoot>
  );
}

void (async () => {
  await loadToken();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
})();

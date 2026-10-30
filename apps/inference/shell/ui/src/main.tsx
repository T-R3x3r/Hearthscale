import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { get, loadToken } from './daemon.ts';
import { ServerPictures } from './pictures.tsx';

/** The colourway a scheme wears: its folder, and that scheme's sheet where
 *  the person's themes folder holds the folder. */
interface Worn {
  folder: string;
  sheet: string | null;
}

interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  /** The light scheme's colourway, or null for the built-in look. */
  light: Worn | null;
  /** The dark scheme's colourway, or null for the built-in look. */
  dark: Worn | null;
}

/** The colourways that ship with the client, read at build time from the
 *  client's own folder of them, which the client reads at run time. */
const SHIPPED = import.meta.glob<string>('../../../../desktop/resources/themes/*/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The sheet a scheme wears, as the client finds it: the person's own
 *  folder of that name first, then the colourway of that name that ships
 *  with the client. */
function sheetOf(worn: Worn | null, scheme: 'light' | 'dark'): string | null {
  if (!worn) return null;
  return (
    worn.sheet ??
    SHIPPED[`../../../../desktop/resources/themes/${worn.folder}/${scheme}.css`] ??
    null
  );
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

  const light = sheetOf(worn.light, 'light');
  const dark = sheetOf(worn.dark, 'dark');
  return (
    <ThemeRoot
      theme={worn.scheme}
      palettes={{
        ...(light && { light }),
        ...(dark && { dark }),
      }}
      style={{ height: '100vh' }}
    >
      <ServerPictures>
        <App />
      </ServerPictures>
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

/**
 * The dashboard with its look, for any window that names its host first:
 * the Server's own window, and a window of Hearthscale on another
 * computer that manages the Server.
 */
import { useEffect, useState } from 'react';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { host, type Appearance, type Worn } from './host.ts';
import { ServerPictures } from './pictures.tsx';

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

/** The appearance the host reads, read again while the window is open, so
 *  a scheme or colourway chosen in the client reaches this window too, and
 *  a window that painted before its host answered picks it up when it
 *  does. */
export function Dashboard() {
  const [worn, setWorn] = useState<Appearance>({ scheme: 'system', light: null, dark: null });

  useEffect(() => {
    let live = true;
    const read = () =>
      host()
        .appearance()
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

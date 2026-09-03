import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { bootPlugins } from './plugins.tsx';

interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  /** The light scheme's colourway sheet, or null for the built-in look. */
  light: string | null;
  /** The dark scheme's colourway sheet, or null for the built-in look. */
  dark: string | null;
}

/** The machine-shared appearance, from the daemon's local plane. A daemon
 *  that is not up yet answers nothing; the shell then opens on the
 *  defaults, exactly like a machine with no preference set. */
async function appearance(): Promise<Appearance> {
  try {
    return (await (await fetch('http://127.0.0.1:7283/local/appearance')).json()) as Appearance;
  } catch {
    return { scheme: 'system', light: null, dark: null };
  }
}

void (async () => {
  const a = await appearance();
  void bootPlugins();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeRoot
        theme={a.scheme}
        palettes={{ ...(a.light && { light: a.light }), ...(a.dark && { dark: a.dark }) }}
        style={{ minHeight: '100vh' }}
      >
        <App />
      </ThemeRoot>
    </StrictMode>,
  );
})();

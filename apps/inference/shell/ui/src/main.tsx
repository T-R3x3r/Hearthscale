import { StrictMode } from 'react';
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

/** The machine-shared appearance, from the daemon's local plane. A daemon
 *  that is not up yet answers nothing; the shell then opens on the
 *  defaults, exactly like a machine with no preference set. */
async function appearance(): Promise<Appearance> {
  try {
    return await get<Appearance>('/local/appearance');
  } catch {
    return { scheme: 'system', light: null, dark: null };
  }
}

void (async () => {
  await loadToken();
  const a = await appearance();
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

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';
import { bootPlugins } from './plugins.tsx';

interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  theme: { name: string; base: 'light' | 'dark'; css: string } | null;
}

/** The machine-shared appearance, from the daemon's local plane. A daemon
 *  that is not up yet answers nothing; the shell then opens on the
 *  defaults, exactly like a machine with no preference set. */
async function appearance(): Promise<Appearance> {
  try {
    return (await (
      await fetch('http://127.0.0.1:7283/local/appearance')
    ).json()) as Appearance;
  } catch {
    return { scheme: 'system', theme: null };
  }
}

void (async () => {
  const a = await appearance();
  void bootPlugins();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeRoot
        theme={a.scheme}
        themeCss={a.theme?.css}
        themeBase={a.theme?.base}
        style={{ minHeight: '100vh' }}
      >
        <App />
      </ThemeRoot>
    </StrictMode>,
  );
})();

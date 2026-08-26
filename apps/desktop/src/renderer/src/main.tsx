import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { bootPlugins } from './plugins.tsx';
import { Shell } from './shell/Shell.tsx';

void bootPlugins();

const { appearance } = window.hearthscale;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot
      theme={appearance.scheme}
      themeCss={appearance.theme?.css}
      themeBase={appearance.theme?.base}
      style={{ height: '100vh' }}
    >
      <Shell />
    </ThemeRoot>
  </StrictMode>,
);

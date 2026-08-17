import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';

const { appearance } = window.hearthscale;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot
      theme={appearance.scheme}
      themeCss={appearance.theme?.css}
      themeBase={appearance.theme?.base}
      style={{ minHeight: '100vh' }}
    >
      <App />
    </ThemeRoot>
  </StrictMode>,
);

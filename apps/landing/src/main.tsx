import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import './site.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot theme="dark" className="site" style={{ minHeight: '100dvh' }}>
      <App />
    </ThemeRoot>
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot theme="dark" style={{ minHeight: '100vh' }}>
      <App />
    </ThemeRoot>
  </StrictMode>,
);

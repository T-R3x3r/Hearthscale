import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import './installer.css';
import { App } from './App.tsx';

// Nothing of ours is installed yet, so there is no machine-shared
// appearance to read: the window follows the system scheme.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeRoot theme="system" style={{ height: '100vh' }}>
      <App />
    </ThemeRoot>
  </StrictMode>,
);

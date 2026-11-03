import '@hearthscale/ui/ui.css';
import '../site.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Lockup, ThemeRoot } from '@hearthscale/ui';
import { Setup } from './Setup.tsx';

function Page() {
  return (
    <ThemeRoot className="site" style={{ minHeight: '100dvh' }}>
      <div className="site-field" aria-hidden="true">
        <div className="site-tint" />
      </div>
      <div className="site-grain" aria-hidden="true" />
      <span className="site-signin-brand">
        <Lockup />
      </span>
      <main>
        <Setup />
      </main>
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);

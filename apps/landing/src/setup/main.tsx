import '@hearthscale/ui/ui.css';
import '../site.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Lockup, ThemeRoot } from '@hearthscale/ui';
import { Setup } from './Setup.tsx';

type Scheme = 'light' | 'dark';

/** The visitor's colour scheme, followed as it changes. */
function useScheme(): Scheme {
  const query = matchMedia('(prefers-color-scheme: dark)');
  const [scheme, setScheme] = useState<Scheme>(query.matches ? 'dark' : 'light');
  useEffect(() => {
    const sync = () => setScheme(query.matches ? 'dark' : 'light');
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return scheme;
}

/** The setup page in the frame of the site's pages that stand alone: the
 *  field and its grain, and the lockup in the corner. */
function Page() {
  return (
    <ThemeRoot theme={useScheme()} className="site" style={{ minHeight: '100dvh' }}>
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

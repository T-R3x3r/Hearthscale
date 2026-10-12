import './zod-jitless.ts';
import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@hearthscale/ui/ui.css';
import './site.css';
import { pageAt, Site, type Page } from './App.tsx';
import { startAnalytics } from './analytics.ts';

// A built page arrives with its HTML already in place, named on the root,
// and is hydrated; the dev server serves the empty shell at every path and
// the page is read from the address.
const root = document.getElementById('root')!;
const built = root.dataset.page as Page | undefined;
const site = (
  <StrictMode>
    <Site page={built ?? pageAt(location.pathname)} path={location.pathname} />
  </StrictMode>
);
if (root.firstElementChild) hydrateRoot(root, site);
else createRoot(root).render(site);
startAnalytics();

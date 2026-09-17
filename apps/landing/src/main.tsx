import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@hearthscale/ui/ui.css';
import './site.css';
import { Site } from './App.tsx';

// A built page arrives with its HTML already in place, named on the root,
// and is hydrated; the dev server serves the empty shell and renders the
// front page from nothing.
const root = document.getElementById('root')!;
const site = (
  <StrictMode>
    <Site page={root.dataset.page === 'not-found' ? 'not-found' : 'home'} />
  </StrictMode>
);
if (root.firstElementChild) hydrateRoot(root, site);
else createRoot(root).render(site);

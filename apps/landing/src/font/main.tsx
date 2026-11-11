import '@hearthscale/ui/ui.css';
import './font.css';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { FontSite } from './FontSite.tsx';

// A painted word starts once the brush face is in, or has failed to load.
void document.fonts.load("1em 'Hearthscale Rebellion'").finally(() => {
  document.documentElement.dataset.brush = 'ready';
});

// The built page arrives rendered and is hydrated; the dev server's is
// rendered here.
const root = document.getElementById('root')!;
if (root.firstElementChild) hydrateRoot(root, <FontSite />);
else createRoot(root).render(<FontSite />);

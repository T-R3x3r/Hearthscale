import './zod-jitless.ts';
import { StrictMode, startTransition } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { pageAt, preload, Site, type Page } from './App.tsx';
import { startAnalytics } from './analytics.ts';

/**
 * Starts the page in its root. A built page arrives with its HTML already
 * in place, named on the root, and is hydrated as a transition, which
 * React breaks into short tasks; the dev server serves the empty shell at
 * every path and the page is read from the address. The analytics start
 * once the browser is idle after that, in a browser that can say so.
 */
export function mount(root: HTMLElement): void {
  const built = root.dataset.page as Page | undefined;
  const page = built ?? pageAt(location.pathname);
  preload(page);
  const site = (
    <StrictMode>
      <Site page={page} path={location.pathname} />
    </StrictMode>
  );
  if (root.firstElementChild) startTransition(() => void hydrateRoot(root, site));
  else createRoot(root).render(site);
  if ('requestIdleCallback' in window) requestIdleCallback(startAnalytics);
  else startAnalytics();
}

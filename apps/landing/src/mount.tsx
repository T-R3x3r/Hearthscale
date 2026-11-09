import './zod-jitless.ts';
import { StrictMode, startTransition } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { preload, Site } from './App.tsx';
import { startAnalytics } from './analytics.ts';
import { localeAt, messages } from './locales.ts';
import { pageAt, type Page } from './pages.ts';

/**
 * Starts the page in its root. A built page arrives with its HTML already
 * in place, named on the root, and is hydrated as a transition, which
 * React breaks into short tasks; the dev server serves the empty shell at
 * every path and the page is read from the address. The locale is the
 * folder the address starts with, and its words arrive before the page
 * starts. The analytics start once the browser is idle after that, in a
 * browser that can say so.
 */
export async function mount(root: HTMLElement): Promise<void> {
  const { locale, path } = localeAt(location.pathname);
  const page = (root.dataset.page as Page | undefined) ?? pageAt(path);
  preload(page);
  const m = await messages(locale);
  const site = (
    <StrictMode>
      <Site page={page} path={location.pathname} locale={locale} m={m} />
    </StrictMode>
  );
  if (root.firstElementChild) startTransition(() => void hydrateRoot(root, site));
  else createRoot(root).render(site);
  if ('requestIdleCallback' in window) requestIdleCallback(startAnalytics);
  else startAnalytics();
}

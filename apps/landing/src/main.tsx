import '@hearthscale/ui/ui.css';
import './site.css';
import { startMenus } from './menus.ts';
import { reveal } from './reveal.ts';

/** Marks on the root whether the page has scrolled past its top, where the
 *  nav takes its glass. This script runs at once, so the nav follows the
 *  scroll before the page's own script has loaded. */
function markScrolled(): void {
  const scrolled = String(scrollY > 40);
  if (document.documentElement.dataset.scrolled !== scrolled) {
    document.documentElement.dataset.scrolled = scrolled;
  }
}
markScrolled();
addEventListener('scroll', markScrolled, { passive: true });
startMenus();

// A painted word starts once the brush face is in, or has failed to load.
void document.fonts.load("1em 'Hearthscale Rebellion'").finally(() => {
  document.documentElement.dataset.brush = 'ready';
});

/** Resolves once the page has loaded: its pictures and fonts are in. */
function loaded(): Promise<void> {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise((resolve) => addEventListener('load', () => resolve(), { once: true }));
}

/** Resolves at the browser's next largest paint, or after half a second
 *  where none comes. */
function painted(): Promise<void> {
  return new Promise((resolve) => {
    const observer = PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')
      ? new PerformanceObserver(() => done())
      : null;
    const timer = setTimeout(() => done(), 500);
    const done = () => {
      observer?.disconnect();
      clearTimeout(timer);
      resolve();
    };
    observer?.observe({ type: 'largest-contentful-paint' });
  });
}

/** The pages whose built HTML is only a loading state: what they show
 *  depends on the visitor's session, which only their script reads. */
const WAITING = new Set(['account', 'publishing', 'link']);

// A built page arrives with its HTML already in place and reveals it at
// once. The script that hydrates it loads once the page has loaded, that
// reveal has played and the browser has painted it, so neither the
// script's download nor its work competes with what the reader first sees.
// A page that only shows its loading state starts its script at once,
// since the reader waits for it.
const root = document.getElementById('root')!;
const start = () => void import('./mount.tsx').then(({ mount }) => mount(root));
if (root.firstElementChild && !WAITING.has(root.dataset.page ?? '')) {
  void Promise.all([reveal(), loaded()]).then(painted).then(start);
} else start();

import '@hearthscale/ui/ui.css';
import './site.css';
import { reveal } from './reveal.ts';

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

// A built page arrives with its HTML already in place and reveals it at
// once. The script that hydrates it loads once the page has loaded, that
// reveal has played and the browser has painted it, so neither the
// script's download nor its work competes with what the reader first sees.
const root = document.getElementById('root')!;
const start = () => void import('./mount.tsx').then(({ mount }) => mount(root));
if (root.firstElementChild) void Promise.all([reveal(), loaded()]).then(painted).then(start);
else start();

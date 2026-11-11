/**
 * The specimen of Hearthscale Rebellion (`font.html` of the built site),
 * served at a host of its own: the page at `/`, the built assets it loads,
 * the typeface's download, the site's icons and the page's link preview,
 * under a Content Security Policy of the page's own inline scripts. Every
 * other path is missing.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import express, { Router } from 'express';
import { contentSecurityPolicy, inlineScriptsOf } from '../csp.js';

const FILES = ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'font-preview.jpg'];

/** The router over the specimen in one built site, whose folder must hold it. */
export function fontRouter(dist: string): Router {
  const page = join(dist, 'font.html');
  if (!existsSync(page)) throw new Error(`FRONTEND_DIST holds no specimen: ${page} is missing`);
  const policy = contentSecurityPolicy(inlineScriptsOf(readFileSync(page, 'utf8')));
  const router = Router({ strict: true, caseSensitive: true });
  router.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', policy);
    next();
  });
  router.get('/', (_req, res) => res.sendFile(page));
  router.get('/robots.txt', (_req, res) =>
    res.type('text/plain').send('User-agent: *\nAllow: /\n'),
  );
  for (const file of FILES) router.get(`/${file}`, (_req, res) => res.sendFile(join(dist, file)));
  router.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use('/downloads', express.static(join(dist, 'downloads'), { redirect: false }));
  router.use((_req, res) => res.status(404).type('text/plain').send('Not found'));
  return router;
}

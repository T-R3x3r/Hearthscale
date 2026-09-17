/**
 * The site (`apps/landing`, built): its pages, the files that describe them,
 * and the two rules a fetch-only reader depends on. A request that prefers
 * Markdown gets the front page as Markdown. A path that has no file gets the
 * site's own missing-page under a 404 status, never a 200.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { Router } from 'express';

/** Whether the Accept header ranks Markdown ahead of HTML. */
function prefersMarkdown(accept: string | undefined): boolean {
  const types = (accept ?? '').split(',').map((entry) => entry.trim().split(';')[0]);
  const markdown = types.indexOf('text/markdown');
  const html = types.indexOf('text/html');
  return markdown !== -1 && (html === -1 || markdown < html);
}

/** The router over one built site, whose folder must hold the build. */
export function siteRouter(dist: string): Router {
  for (const file of ['index.html', 'index.md', '404.html']) {
    if (!existsSync(join(dist, file))) {
      throw new Error(`FRONTEND_DIST holds no built site: ${join(dist, file)} is missing`);
    }
  }
  const router = Router();

  router.get('/', (req, res) => {
    res.setHeader('Vary', 'Accept');
    res.sendFile(join(dist, prefersMarkdown(req.get('accept')) ? 'index.md' : 'index.html'));
  });
  // One address per page: the file name behind the front page is not one.
  router.get('/index.html', (_req, res) => res.redirect(301, '/'));

  // Built assets carry a content hash in their name, so they never change
  // under one address and may be cached for good.
  router.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(express.static(dist, { index: false, redirect: false }));

  router.use((_req, res) => res.status(404).sendFile(join(dist, '404.html')));
  return router;
}

/**
 * The site (`apps/landing`, built): its pages, the documentation, the files
 * that describe them, and the rules a fetch-only reader depends on. Every
 * page has one address; its file names redirect there. A request that
 * prefers Markdown gets the page as Markdown. A path that has no file gets
 * the site's own missing-page under a 404 status, never a 200.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { Router } from 'express';

/** The pages with an address, and the file each is built to. */
const PAGES = [
  { path: '/', file: 'index' },
  { path: '/pricing', file: 'pricing' },
  { path: '/download', file: 'download' },
  { path: '/account', file: 'account' },
  { path: '/legal/privacy', file: 'legal-privacy' },
  { path: '/legal/terms', file: 'legal-terms' },
  { path: '/enterprise', file: 'enterprise' },
];

/** Whether the Accept header ranks Markdown ahead of HTML. */
function prefersMarkdown(accept: string | undefined): boolean {
  const types = (accept ?? '').split(',').map((entry) => entry.trim().split(';')[0]);
  const markdown = types.indexOf('text/markdown');
  const html = types.indexOf('text/html');
  return markdown !== -1 && (html === -1 || markdown < html);
}

/** The router over one built site, whose folder must hold the build. */
export function siteRouter(dist: string): Router {
  const files = ['404.html', ...PAGES.flatMap(({ file }) => [`${file}.html`, `${file}.md`])];
  for (const file of files) {
    if (!existsSync(join(dist, file))) {
      throw new Error(`FRONTEND_DIST holds no built site: ${join(dist, file)} is missing`);
    }
  }
  // Strict, so that a page's address with a trailing slash reaches the
  // redirect below rather than the page itself.
  const router = Router({ strict: true });

  for (const { path, file } of PAGES) {
    router.get(path, (req, res) => {
      res.setHeader('Vary', 'Accept');
      res.sendFile(join(dist, `${file}.${prefersMarkdown(req.get('accept')) ? 'md' : 'html'}`));
    });
    const aliases = path === '/' ? ['/index.html'] : [`${path}/`, `${path}.html`];
    for (const alias of aliases) router.get(alias, (_req, res) => res.redirect(301, path));
  }

  // The documentation: `/docs` and `/docs/<page>` are files under `docs/`
  // in the build, each with its Markdown beside it; a trailing slash or an
  // `.html` redirects to the page's one address. The pages are public, and
  // the desktop client reads the manifest and the Markdown from its own
  // origin, so every reader may fetch them.
  router.use((req, res, next) => {
    if (req.path === '/docs' || req.path === '/docs.md' || req.path.startsWith('/docs/'))
      res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });
  router.get('/docs.md', (_req, res) => res.sendFile(join(dist, 'docs', 'index.md')));
  router.get(/^\/docs(?:\/(.+?))?(\/|\.html)$/, (req, res) => {
    const slug = req.params[0];
    res.redirect(301, slug ? `/docs/${slug}` : '/docs');
  });
  router.get(/^\/docs(?:\/(.+))?$/, (req, res, next) => {
    const slug = req.params[0] ?? 'index';
    if (slug.endsWith('.md') || slug.endsWith('.json')) return next();
    const file = join(dist, 'docs', `${slug}.html`);
    if (!existsSync(file)) return next();
    res.setHeader('Vary', 'Accept');
    res.sendFile(prefersMarkdown(req.get('accept')) ? file.replace(/\.html$/, '.md') : file);
  });

  // Built assets carry a content hash in their name, so they never change
  // under one address and may be cached for good.
  router.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(express.static(dist, { index: false, redirect: false }));

  router.use((_req, res) => res.status(404).sendFile(join(dist, '404.html')));
  return router;
}

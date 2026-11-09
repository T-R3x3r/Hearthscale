/**
 * The site (`apps/landing`, built): its pages, the documentation, the files
 * that describe them, and the rules a fetch-only reader depends on. Every
 * page has one address, in lowercase; its file names redirect there. A
 * request that prefers Markdown gets the page as Markdown, which is also at
 * the page's address with `.md` appended and names the page as the
 * canonical one. A path that has no file gets the site's own missing-page
 * under a 404 status, never a 200, in the words of the locale whose folder
 * the path is under, and in Markdown a list of the places to start from.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import express, { Router } from 'express';

/** What the site's build lists in `pages.json`: the pages with an address
 *  and the file each is built to, and the locales with a folder of their
 *  own. */
interface Manifest {
  locales: string[];
  pages: { path: string; file: string }[];
}

/** The site's public origin, as its absolute addresses name it. */
export const ORIGIN = 'https://hearthscale.com';

/** The path of a page's Markdown twin. */
const twinOf = (path: string) => `${path === '/' ? '/index' : path}.md`;

/** The `Link` header of a Markdown twin: its page, as the canonical one. */
const canonical = (path: string) => `<${ORIGIN}${path}>; rel="canonical"`;

/** The `Link` header of a page: its Markdown twin, beside the `<link
 *  rel="alternate">` in its head, and the api catalog. */
export function pageLinks(markdownUrl: string): string {
  return `<${markdownUrl}>; rel="alternate"; type="text/markdown", <${ORIGIN}/.well-known/api-catalog>; rel="api-catalog"`;
}

/** Whether the Accept header ranks Markdown ahead of HTML. */
export function prefersMarkdown(accept: string | undefined): boolean {
  const types = (accept ?? '').split(',').map((entry) => entry.trim().split(';')[0]);
  const markdown = types.indexOf('text/markdown');
  const html = types.indexOf('text/html');
  return markdown !== -1 && (html === -1 || markdown < html);
}

/** The router over one built site, whose folder must hold the build. */
export function siteRouter(dist: string): Router {
  const { locales, pages } = JSON.parse(readFileSync(join(dist, 'pages.json'), 'utf8')) as Manifest;
  const files = [
    '404.md',
    'link.html',
    ...['', ...locales].map((folder) => join(folder, '404.html')),
    ...pages.flatMap(({ file }) => [`${file}.html`, `${file}.md`]),
  ];
  for (const file of files) {
    if (!existsSync(join(dist, file))) {
      throw new Error(`FRONTEND_DIST holds no built site: ${join(dist, file)} is missing`);
    }
  }
  // Strict, so that a page's address with a trailing slash reaches the
  // redirect below rather than the page itself.
  const router = Router({ strict: true, caseSensitive: true });

  for (const { path, file } of pages) {
    router.get(path, (req, res) => {
      res.setHeader('Vary', 'Accept');
      const markdown = prefersMarkdown(req.get('accept'));
      if (!markdown) res.setHeader('Link', pageLinks(ORIGIN + twinOf(path)));
      res.sendFile(join(dist, `${file}.${markdown ? 'md' : 'html'}`));
    });
    router.get(twinOf(path), (_req, res) => {
      res.setHeader('Link', canonical(path));
      res.sendFile(join(dist, `${file}.md`));
    });
    const aliases = new Set([
      `/${file}.html`,
      ...(path === '/' ? [] : [`${path}/`, `${path}.html`]),
    ]);
    for (const alias of aliases) router.get(alias, (_req, res) => res.redirect(301, path));
    if (`/${file}.md` !== twinOf(path)) {
      router.get(`/${file}.md`, (_req, res) => res.redirect(301, twinOf(path)));
    }
  }

  // A device link's approval: one page for every link, which reads the
  // link's id from its address.
  router.get(/^\/link\/[A-Za-z0-9_-]{22}$/, (_req, res) => res.sendFile(join(dist, 'link.html')));

  // The documentation: `/docs/<page>` is a file under `docs/` in the
  // build, with its Markdown beside it, and a page's name is lowercase
  // words joined by slashes; `/docs` leads to the first page, and a
  // trailing slash or an `.html` redirects to the page's one address. The
  // pages are public, and the desktop client reads the manifest and the
  // Markdown from its own origin, so every reader may fetch them.
  router.use((req, res, next) => {
    if (req.path.startsWith('/docs/')) res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });
  router.get(['/docs', '/docs/'], (_req, res) => res.redirect(301, '/docs/app'));
  // A post of the blog is served as a page of the documentation is.
  for (const folder of ['docs', 'blog']) {
    router.get(new RegExp(`^/${folder}/(.+?)(/|\\.html)$`), (req, res) =>
      res.redirect(301, `/${folder}/${req.params[0]}`),
    );
    router.get(new RegExp(`^/${folder}/([a-z0-9-]+(?:/[a-z0-9-]+)*)\\.md$`), (req, res, next) => {
      res.setHeader('Link', canonical(`/${folder}/${req.params[0]}`));
      next();
    });
    router.get(new RegExp(`^/${folder}/([a-z0-9-]+(?:/[a-z0-9-]+)*)$`), (req, res, next) => {
      const file = join(dist, folder, `${req.params[0]}.html`);
      if (!existsSync(file)) return next();
      res.setHeader('Vary', 'Accept');
      const markdown = prefersMarkdown(req.get('accept'));
      if (!markdown) res.setHeader('Link', pageLinks(`${ORIGIN}/${folder}/${req.params[0]}.md`));
      res.sendFile(markdown ? file.replace(/\.html$/, '.md') : file);
    });
  }

  // Built assets carry a content hash in their name, so they never change
  // under one address and may be cached for good.
  router.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  // The files agents look for under `/.well-known/`. The static handler
  // below serves no dot folder, so this one is rooted inside it.
  router.use('/.well-known', express.static(join(dist, '.well-known'), { redirect: false }));
  router.use(express.static(dist, { index: false, redirect: false }));

  router.use((req, res) => {
    res.status(404).setHeader('Vary', 'Accept');
    if (!prefersMarkdown(req.get('accept'))) {
      const folder = locales.find((locale) => req.path.startsWith(`/${locale}/`)) ?? '';
      return res.sendFile(join(dist, folder, '404.html'));
    }
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.sendFile(join(dist, '404.md'));
  });
  return router;
}

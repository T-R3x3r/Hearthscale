import { KIND_SEGMENTS, entryAt } from '@hearthscale/ui';
import { en } from './messages/en.ts';
import { COMPARE, type ComparePage } from './compare.ts';
import type { Locale, Messages } from './locales.ts';

/** A page written in every locale: its title and description are words. */
type LocalPage = keyof typeof en.pages;

/** The pages the site has, and the one a missing address gets under a 404
 *  status. */
export type Page =
  | LocalPage
  | ComparePage
  | 'account'
  | 'publishing'
  | 'marketplace'
  | 'marketplace-entry'
  | 'privacy'
  | 'terms'
  | 'docs'
  | 'changelog'
  | 'blog'
  | 'link'
  | 'not-found';

/**
 * The pages with an address, the file each is built to, and, for a page in
 * English alone, its title and description. A page marked `index: false`
 * asks not to be indexed, names no canonical address, and is left out of the
 * sitemap. A page marked `frame: true` gets its content when it is read, so
 * it has no Markdown twin and no date: a device link's approval, one file
 * for every `/link/<id>`, and the two the api fills from the live catalogue.
 */
export const PAGES: {
  page: Page;
  path: string;
  file: string;
  title?: string;
  description?: string;
  index?: false;
  frame?: true;
}[] = [
  { page: 'home', path: '/', file: 'index' },
  { page: 'pricing', path: '/pricing', file: 'pricing' },
  { page: 'download', path: '/download', file: 'download' },
  { page: 'enterprise', path: '/enterprise', file: 'enterprise' },
  { page: 'offline', path: '/offline-ai', file: 'offline-ai' },
  { page: 'private', path: '/private-ai', file: 'private-ai' },
  { page: 'airGapped', path: '/air-gapped-ai', file: 'air-gapped-ai' },
  { page: 'server', path: '/server', file: 'server' },
  { page: 'agent', path: '/local-ai-agent', file: 'local-ai-agent' },
  { page: 'codingTools', path: '/claude-code-local-models', file: 'claude-code-local-models' },
  { page: 'dictation', path: '/dictation', file: 'dictation' },
  { page: 'meetingNotes', path: '/ai-meeting-notes', file: 'ai-meeting-notes' },
  { page: 'imageGenerator', path: '/ai-image-generator', file: 'ai-image-generator' },
  { page: 'imageEditor', path: '/ai-image-editor', file: 'ai-image-editor' },
  { page: 'musicGenerator', path: '/ai-music-generator', file: 'ai-music-generator' },
  { page: 'files', path: '/chat-with-your-files', file: 'chat-with-your-files' },
  { page: 'run', path: '/what-can-i-run', file: 'what-can-i-run' },
  { page: 'about', path: '/about', file: 'about' },
  { page: 'contact', path: '/contact', file: 'contact' },
  {
    page: 'account',
    path: '/account',
    file: 'account',
    title: 'Account - Hearthscale',
    description: 'Log in to Hearthscale, or create an account.',
    index: false,
  },
  {
    page: 'publishing',
    path: '/account/publishing',
    file: 'account-publishing',
    title: 'Publishing - Hearthscale',
    description: 'List an app, a connector or a theme on the Hearthscale Marketplace.',
    index: false,
  },
  {
    page: 'link',
    path: '/link',
    file: 'link',
    title: 'Link this device - Hearthscale',
    description: 'Approve a device for your Hearthscale account.',
    index: false,
    frame: true,
  },
  {
    page: 'marketplace',
    path: '/marketplace',
    file: 'marketplace',
    title: 'Marketplace - Hearthscale',
    description: 'Apps, connectors and themes for Hearthscale.',
    frame: true,
  },
  {
    page: 'marketplace-entry',
    path: '/marketplace',
    file: 'marketplace-entry',
    title: 'Marketplace - Hearthscale',
    description: 'One entry of the Hearthscale Marketplace.',
    frame: true,
  },
  {
    page: 'changelog',
    path: '/changelog',
    file: 'changelog',
    title: 'Changelog - Hearthscale',
    description: 'What changed in each release of Hearthscale.',
  },
  {
    page: 'blog',
    path: '/blog',
    file: 'blog',
    title: 'Local AI guides - Hearthscale Blog',
    description:
      'Guides to running AI on your own Windows or Linux device: local LLMs with or without a GPU, Ollama and LM Studio, offline transcription and more.',
  },
  {
    page: 'privacy',
    path: '/legal/privacy',
    file: 'legal-privacy',
    title: 'Privacy Policy - Hearthscale',
    description:
      'What Hearthscale processes and what it never sees: the usage data the app and the Server send by default, how to turn it off, and the website’s analytics.',
  },
  {
    page: 'terms',
    path: '/legal/terms',
    file: 'legal-terms',
    title: 'Terms of Service - Hearthscale',
    description:
      'The terms for using Hearthscale, Hearthscale Server, the Marketplace and an account: the free licence, acceptable use, third-party models and liability.',
  },
  ...(Object.keys(COMPARE) as ComparePage[]).map((page) => ({
    page,
    path: COMPARE[page].path,
    file: COMPARE[page].path.slice(1).replace('/', '-'),
    title: COMPARE[page].title,
    description: COMPARE[page].description,
  })),
];

const isLocal = (page: Page): page is LocalPage => page in en.pages;

/** Whether a page is one of the landing pages, whose words are under
 *  `landing` in the messages. */
export const isLanding = (page: Page): page is keyof typeof en.landing => page in en.landing;

/** A page's title and description in a locale's words; the missing page
 *  has no description. */
export function headOf(page: Page, m: Messages): { title: string; description?: string } {
  if (isLocal(page)) return m.pages[page];
  if (page === 'not-found') return { title: m.missing.title };
  const { title, description } = PAGES.find((entry) => entry.page === page)!;
  return { title: title!, description };
}

/** The address of a page of the site in a locale: under the locale's folder
 *  when the page is written in it, and the English page's own otherwise. */
export function localPath(locale: Locale, path: string): string {
  const [pathname = '', hash = ''] = path.split(/(?=#)/);
  const entry = PAGES.find((candidate) => candidate.path === pathname);
  if (locale === 'en' || !entry || !isLocal(entry.page)) return path;
  return `/${locale}${pathname === '/' ? '' : pathname}${hash}`;
}

/** Where a page's reader finds another locale: the page in that locale, or,
 *  from a page in English alone, the locale's front page. */
export function pageIn(locale: Locale, page: Page): string {
  return localPath(locale, isLocal(page) ? PAGES.find((entry) => entry.page === page)!.path : '/');
}

/** The page at a path with no locale in front, for the dev server, which
 *  serves every path the same shell. */
export function pageAt(pathname: string): Page {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/docs' || clean.startsWith('/docs/')) return 'docs';
  if (clean === '/blog' || clean.startsWith('/blog/')) return 'blog';
  if (/^\/link\/[A-Za-z0-9_-]{22}$/.test(clean)) return 'link';
  if (clean === '/marketplace') return 'marketplace';
  if (KIND_SEGMENTS.some((k) => clean === `/marketplace/${k}`)) return 'marketplace';
  if (entryAt(clean)) return 'marketplace-entry';
  return PAGES.find((entry) => entry.path === clean)?.page ?? 'home';
}

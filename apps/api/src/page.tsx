import type { CSSProperties, ReactNode } from 'react';
import { ThemeRoot, renderToStaticMarkup } from '@hearthscale/ui/server';
import { contentSecurityPolicy } from './csp.js';

/** Sets the page's scheme from the system's, and follows a change of it;
 *  the one inline script of every page the api draws. */
const SCHEME = `
const root = document.querySelector('.hs-shell');
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const scheme = () => { root.dataset.theme = dark.matches ? 'dark' : 'light'; };
scheme();
dark.addEventListener('change', scheme);
`;

/** The Content Security Policy of every page `htmlPage` draws. */
export const PAGE_POLICY = contentSecurityPolicy([SCHEME]);

/** A page the api draws, as a whole document: the design system's
 *  stylesheet, and `body` inside the theme's root in the system's scheme. */
export function htmlPage(title: string, body: ReactNode, rootStyle: CSSProperties): string {
  return `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{`${title} — Hearthscale`}</title>
        <link rel="stylesheet" href="/ui/ui.css" />
      </head>
      <body style={{ margin: 0 }}>
        <ThemeRoot style={rootStyle}>{body}</ThemeRoot>
        <script dangerouslySetInnerHTML={{ __html: SCHEME }} />
      </body>
    </html>,
  )}`;
}

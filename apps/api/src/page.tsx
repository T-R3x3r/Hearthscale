import type { CSSProperties, ReactNode } from 'react';
import { Card, Mark, PageTitle, ThemeRoot, renderToStaticMarkup } from '@hearthscale/ui/server';

/** Sets the page's scheme from the system's, and follows a change of it;
 *  the one inline script of every page the api draws. */
export const SCHEME = `
const root = document.querySelector('.hs-shell');
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const scheme = () => { root.dataset.theme = dark.matches ? 'dark' : 'light'; };
scheme();
dark.addEventListener('change', scheme);
`;

/** What a page adds to the frame: a class on the theme's root, and the
 *  module scripts it loads after its body. */
export interface PageExtras {
  rootClassName?: string;
  modules?: string[];
}

/** A page the api draws, as a whole document: the design system's
 *  stylesheet, and `body` inside the theme's root in the system's scheme. */
export function htmlPage(
  title: string,
  body: ReactNode,
  rootStyle: CSSProperties,
  extras: PageExtras = {},
): string {
  return `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{`${title} — Hearthscale`}</title>
        <link rel="stylesheet" href="/ui/ui.css" />
      </head>
      <body style={{ margin: 0 }}>
        <ThemeRoot
          style={rootStyle}
          {...(extras.rootClassName ? { className: extras.rootClassName } : {})}
        >
          {body}
        </ThemeRoot>
        <script dangerouslySetInnerHTML={{ __html: SCHEME }} />
        {extras.modules?.map((src) => (
          <script key={src} type="module" src={src} />
        ))}
      </body>
    </html>,
  )}`;
}

/** A short message in a card in the middle of the page, with the mark over
 *  it and an action under it where it has one. */
export function messagePage(
  title: string,
  body: ReactNode,
  action?: ReactNode,
  extras?: PageExtras,
): string {
  return htmlPage(
    title,
    <Card style={{ maxWidth: 420, margin: 16, padding: '32px 28px', textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
        <Mark width={40} height={31} />
      </div>
      <PageTitle hero lead={body}>
        {title}
      </PageTitle>
      {action}
    </Card>,
    { minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' },
    extras,
  );
}

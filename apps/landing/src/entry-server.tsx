import { renderToString } from 'react-dom/server';
import { DOWNLOAD, FAQ, PAGE_TITLE, Site, type Page } from './App.tsx';
import { docsPageAt, docsTitle } from './docs/Docs.tsx';
import { roots } from 'virtual:hearthscale-docs';

/** A page as HTML, for the build to write into its file. */
export function render(page: Page, path: string): string {
  return renderToString(<Site page={page} path={path} />);
}

/** A page's title, the one the tab shows; a docs page's is its own. */
export function title(page: Page, path = '/'): string {
  return page === 'docs' ? docsTitle(path) : PAGE_TITLE[page];
}

/** The documentation, for the build to write page by page. */
export function docs() {
  return roots;
}

/** A page's schema.org structured data, from the same lists the page
 *  renders, so the two cannot disagree. The front page carries its own in
 *  `index.html`; a page without any gets none. */
export function structuredData(page: Page, path = '/'): string | null {
  if (page === 'docs') {
    const doc = docsPageAt(path)!;
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: doc.title,
      description: doc.description,
      url: `https://hearthscale.com${doc.path}`,
      dateModified: doc.lastModified,
      isPartOf: { '@id': 'https://hearthscale.com/#website' },
      publisher: { '@id': 'https://hearthscale.com/#organization' },
    });
  }
  if (page === 'pricing') {
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    });
  }
  if (page === 'download') {
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': 'https://hearthscale.com/#app',
      name: 'Hearthscale',
      url: 'https://hearthscale.com/download',
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: Object.keys(DOWNLOAD).join(', '),
      downloadUrl: Object.values(DOWNLOAD),
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  }
  return null;
}

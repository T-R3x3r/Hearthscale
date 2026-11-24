import { prerender } from 'react-dom/static';
import { DOWNLOAD, Site } from './App.tsx';
import { postAt } from './Blog.tsx';
import { docsPageAt, docsTitle } from './docs/Docs.tsx';
import { FontSite } from './font/FontSite.tsx';
import { CONTACT_URL } from './legal.tsx';
import { LOCALES, messages, type Locale, type Messages } from './locales.ts';
import { headOf, isLanding, localPath, pageAt, PAGES, type Page } from './pages.ts';
import { COMPARE, isCompare } from './compare.ts';
import { PICTURE_WIDTHS } from './pictures.ts';
import { roots } from 'virtual:hearthscale-docs';

const ORIGIN = 'https://hearthscale.com';

/** An FAQ as schema.org reads it. */
function faqPage(questions: readonly { question: string; answer: string }[], lang: string) {
  return {
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: questions.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

/** A page as HTML, for the build to write into its file, once every page
 *  module it loads has arrived. Every part is written in place, however
 *  large: a part React writes apart from the page needs an inline script
 *  to put it in place, which neither the Content Security Policy nor a
 *  reader without JavaScript runs. */
export async function render(page: Page, path: string, locale: Locale): Promise<string> {
  const m = await messages(locale);
  const { prelude } = await prerender(<Site page={page} path={path} locale={locale} m={m} />, {
    progressiveChunkSize: Number.POSITIVE_INFINITY,
  });
  return new Response(prelude).text();
}

/** The specimen of Hearthscale Rebellion as HTML, for the build to write
 *  into `font.html`. */
export async function renderFont(): Promise<string> {
  const { prelude } = await prerender(<FontSite />, {
    progressiveChunkSize: Number.POSITIVE_INFINITY,
  });
  return new Response(prelude).text();
}

/** The title of a docs page or of a post, the one the tab shows. */
export function title(page: 'docs' | 'blog', path: string): string {
  return page === 'docs' ? docsTitle(path) : `${postAt(path)!.title} - Hearthscale`;
}

/** The documentation, for the build to write page by page. */
export function docs() {
  return roots;
}

/** The blog's posts, for the build to write one by one. */
export { posts } from './Blog.tsx';

/** The releases of the changelog, for the build to date the page by. */
export { RELEASES as releases } from './Changelog.tsx';

/** The pages, the locales and their words, the page at an address, and the
 *  smaller widths the pages name for each picture, for the build to write
 *  and check each from. */
export { headOf, localPath, LOCALES, messages, pageAt, PAGES, PICTURE_WIDTHS };

/** A page's schema.org structured data, from the same lists the page
 *  renders, so the two cannot disagree; a page without any gets none. The
 *  English front page names the organisation, the website and the app that
 *  the other pages refer to by their `@id`. */
export function structuredData(
  page: Page,
  path: string,
  locale: Locale,
  m: Messages,
): string | null {
  const { lang } = LOCALES[locale];
  const graph = (...nodes: object[]) =>
    JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes });
  if (page === 'home') {
    const faq = { ...faqPage(m.home.faq, lang), '@id': `${ORIGIN}${path}#faq` };
    if (locale !== 'en') return graph(faq);
    const about = m.pages.home.description;
    return graph(
      {
        '@type': 'Organization',
        '@id': `${ORIGIN}/#organization`,
        name: 'Hearthscale',
        url: `${ORIGIN}/`,
        logo: `${ORIGIN}/apple-touch-icon.png`,
        description: about,
        sameAs: [
          CONTACT_URL,
          'https://github.com/T-R3x3r/hearthscale-releases',
          'https://www.npmjs.com/org/hearthscale',
        ],
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          url: `${ORIGIN}/contact`,
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${ORIGIN}/#website`,
        url: `${ORIGIN}/`,
        name: 'Hearthscale',
        publisher: { '@id': `${ORIGIN}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${ORIGIN}/#app`,
        name: 'Hearthscale',
        url: `${ORIGIN}/`,
        description: about,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: Object.keys(DOWNLOAD).join(', '),
        downloadUrl: Object.values(DOWNLOAD),
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@id': `${ORIGIN}/#organization` },
      },
      faq,
    );
  }
  if (page === 'docs') {
    const doc = docsPageAt(path)!;
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: doc.title,
      description: doc.description,
      url: `${ORIGIN}${doc.path}`,
      dateModified: doc.lastModified,
      isPartOf: { '@id': `${ORIGIN}/#website` },
      publisher: { '@id': `${ORIGIN}/#organization` },
    });
  }
  if (page === 'blog') {
    const post = postAt(path);
    return post
      ? JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.description,
          url: `${ORIGIN}${post.path}`,
          datePublished: post.date,
          dateModified: post.updated ?? post.date,
          author: { '@type': 'Organization', name: 'Hearthscale', url: ORIGIN },
          isPartOf: { '@id': `${ORIGIN}/#website` },
          publisher: { '@id': `${ORIGIN}/#organization` },
        })
      : null;
  }
  if (page === 'pricing') return graph(faqPage(m.pricing.faq, lang));
  if (page === 'enterprise') return graph(faqPage(m.enterprise.faq, lang));
  if (page === 'run') return graph(faqPage(m.run.faq, lang));
  if (isLanding(page)) return graph(faqPage(m.landing[page].faq, lang));
  if (isCompare(page)) return graph(faqPage(COMPARE[page].words.faq, lang));
  return null;
}

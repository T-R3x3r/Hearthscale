import { prerender } from 'react-dom/static';
import {
  DOWNLOAD,
  HOME_FAQ,
  PAGE_TITLE,
  PRICING_FAQ,
  Site,
  type Page,
  type Question,
} from './App.tsx';
import { postAt } from './Blog.tsx';
import { docsPageAt, docsTitle } from './docs/Docs.tsx';
import { CONTACT_URL } from './legal.tsx';
import { PICTURE_WIDTHS } from './pictures.ts';
import { roots } from 'virtual:hearthscale-docs';

const ORIGIN = 'https://hearthscale.com';

/** What Hearthscale is, in the words of the front page's description. */
const ABOUT =
  'The local AI platform, built for everyone, not just developers. Text, voice, image, video and music models. Free, private, no setup needed.';

/** An FAQ as schema.org reads it. */
function faqPage(questions: Question[]) {
  return {
    '@type': 'FAQPage',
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
export async function render(page: Page, path: string): Promise<string> {
  const { prelude } = await prerender(<Site page={page} path={path} />, {
    progressiveChunkSize: Number.POSITIVE_INFINITY,
  });
  return new Response(prelude).text();
}

/** A page's title, the one the tab shows; a docs page's and a post's is its
 *  own. */
export function title(page: Page, path = '/'): string {
  if (page === 'docs') return docsTitle(path);
  const post = page === 'blog' ? postAt(path) : undefined;
  return post ? `${post.title} - Hearthscale` : PAGE_TITLE[page];
}

/** The documentation, for the build to write page by page. */
export function docs() {
  return roots;
}

/** The blog's posts, for the build to write one by one. */
export { posts } from './Blog.tsx';

/** The smaller widths the pages name for each picture, for the build to
 *  write. */
export { PICTURE_WIDTHS };

/** A page's schema.org structured data, from the same lists the page
 *  renders, so the two cannot disagree; a page without any gets none. The
 *  front page names the organisation, the website and the app that the
 *  other pages refer to by their `@id`. */
export function structuredData(page: Page, path = '/'): string | null {
  if (page === 'home') {
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${ORIGIN}/#organization`,
          name: 'Hearthscale',
          url: `${ORIGIN}/`,
          logo: `${ORIGIN}/apple-touch-icon.png`,
          description: ABOUT,
          sameAs: [CONTACT_URL, 'https://www.npmjs.com/org/hearthscale'],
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
          description: ABOUT,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: Object.keys(DOWNLOAD).join(', '),
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          publisher: { '@id': `${ORIGIN}/#organization` },
        },
        { ...faqPage(HOME_FAQ), '@id': `${ORIGIN}/#faq` },
      ],
    });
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
          isPartOf: { '@id': `${ORIGIN}/#website` },
          publisher: { '@id': `${ORIGIN}/#organization` },
        })
      : null;
  }
  if (page === 'pricing') {
    return JSON.stringify({ '@context': 'https://schema.org', ...faqPage(PRICING_FAQ) });
  }
  if (page === 'download') {
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${ORIGIN}/#app`,
      name: 'Hearthscale',
      url: `${ORIGIN}/download`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: Object.keys(DOWNLOAD).join(', '),
      downloadUrl: Object.values(DOWNLOAD),
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  }
  return null;
}

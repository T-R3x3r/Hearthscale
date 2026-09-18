import { renderToString } from 'react-dom/server';
import { FAQ, Site, type Page } from './App.tsx';

/** A page as HTML, for the build to write into its file. */
export function render(page: Page): string {
  return renderToString(<Site page={page} />);
}

/** The pricing page's questions as schema.org structured data, from the
 *  same list the page renders, so the two cannot disagree. */
export function faqStructuredData(): string {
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

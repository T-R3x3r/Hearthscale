/// <reference types="vite/types/importMeta.d.ts" />
import { DocsMarkdown } from '@hearthscale/ui';
import { parseFrontMatter } from '@hearthscale/ui/docs';
import { Day } from './Day.tsx';
import { pictureSources } from './docs/picture-sources.ts';

/** A card's picture, at the width of the column or of half of it. */
function sourcesOf(src: string) {
  return pictureSources(src, '(max-width: 720px) calc(100vw - 80px), 960px');
}

/** One Markdown file under `changelog/` per release, named by its version. */
const FILES = import.meta.glob<string>('../changelog/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** A release with more changes than this shows its first ones, fading out. */
const SHOWN = 6;

/** The cards of a release's big features, each `### Name` and what follows it,
 *  up to the list of its other changes. A card holds no list. */
function highlightsOf(top: string): { name: string; body: string }[] {
  return top
    .split(/^### /m)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n');
      return { name: part.slice(0, end).trim(), body: part.slice(end + 1).trim() };
    });
}

/** The releases, the newest first. */
export const RELEASES = Object.entries(FILES)
  .map(([file, source]) => {
    const { data, body } = parseFrontMatter(source);
    const version = file.slice(file.lastIndexOf('/') + 1, -'.md'.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date ?? '')) {
      throw new Error(`changelog: ${file} needs a date`);
    }
    const start = body.search(/^- /m);
    const list = start === -1 ? '' : body.slice(start);
    const changes = list.split('\n').filter((line) => line.startsWith('- ')).length;
    const highlights = highlightsOf(start === -1 ? body : body.slice(0, start));
    return {
      version,
      date: data.date as string,
      headline: data.headline,
      highlights,
      list,
      long: changes > SHOWN || highlights.length > 0,
    };
  })
  .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));

/** Every release at `/changelog`, each at an anchor of its version. A big one
 *  has a headline, and names its big features at the top of the list until it
 *  opens, when a card for each takes their place. A long entry opens and closes
 *  in `menus.ts`, so it answers before the page's script has loaded. */
export function Changelog() {
  return (
    <div className="site-wrap site-log">
      <h1 className="site-tier-title">Changelog</h1>
      {RELEASES.map(({ version, date, headline, highlights, list, long }) => (
        <section
          key={version}
          id={version}
          className="site-log-entry"
          {...(long && { 'data-long': true })}
        >
          <div className="site-log-head">
            <h2>
              <a href={`#${version}`}>Hearthscale {version}</a>
            </h2>
            <Day date={date} />
          </div>
          {headline && <p className="site-log-headline">{headline}</p>}
          {highlights.length > 0 && (
            <div className="site-log-highlights">
              {highlights.map(({ name, body }) => (
                <article key={name} className="site-log-highlight">
                  <h3>{name}</h3>
                  <DocsMarkdown source={body} sourcesOf={sourcesOf} />
                </article>
              ))}
            </div>
          )}
          <div className="site-log-body">
            {highlights.length > 0 && (
              <div className="site-log-names">
                <DocsMarkdown source={highlights.map(({ name }) => `- **${name}**`).join('\n')} />
              </div>
            )}
            {list && <DocsMarkdown source={list} />}
          </div>
          {long && (
            <button type="button" className="site-log-more" aria-expanded={false}>
              <span className="site-log-more-all">Show all</span>
              <span className="site-log-more-less">Show less</span>
            </button>
          )}
        </section>
      ))}
    </div>
  );
}

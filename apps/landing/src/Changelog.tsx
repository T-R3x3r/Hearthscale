/// <reference types="vite/types/importMeta.d.ts" />
import { DocsMarkdown } from '@hearthscale/ui';
import { parseFrontMatter } from '@hearthscale/ui/docs';
import { Day } from './Day.tsx';

/** One Markdown file under `changelog/` per release, named by its version. */
const FILES = import.meta.glob<string>('../changelog/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** The releases, the newest first. */
const RELEASES = Object.entries(FILES)
  .map(([file, source]) => {
    const { data, body } = parseFrontMatter(source);
    const version = file.slice(file.lastIndexOf('/') + 1, -'.md'.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date ?? '')) {
      throw new Error(`changelog: ${file} needs a date`);
    }
    return { version, date: data.date as string, body };
  })
  .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));

/** Every release at `/changelog`, each at an anchor of its version. */
export function Changelog() {
  return (
    <div className="site-wrap site-log">
      <h1 className="site-tier-title">Changelog</h1>
      {RELEASES.map(({ version, date, body }) => (
        <section key={version} id={version} className="site-log-entry">
          <div className="site-log-head">
            <h2>
              <a href={`#${version}`}>Hearthscale {version}</a>
            </h2>
            <Day date={date} />
          </div>
          <DocsMarkdown source={body} />
        </section>
      ))}
    </div>
  );
}

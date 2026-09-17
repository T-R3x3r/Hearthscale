/**
 * One documentation page: the band, the whole tree of sections and pages
 * with the current one marked, the article with its `Markdown` link, the
 * on-this-page column, previous and next, and the site footer. Every
 * control is a plain link; nothing here needs a script.
 */
// Imported from its source file: the design system's index registers the
// avatar rig on `window`, which the Node prerender does not have.
import { ThemeRoot } from '../../../../packages/ui/src/ThemeRoot.tsx';
import { SiteFooter } from '../components/SiteFooter.tsx';
import { DocsHeader } from './DocsHeader.tsx';
import { SECTIONS, type Heading, type Rendered, type Section } from './markdown.ts';

export interface DocEntry extends Rendered {
  /** The URL path under `/docs/`, empty for the index. */
  path: string;
}

export function docUrl(entry: DocEntry): string {
  return entry.path === '' ? '/docs/' : `/docs/${entry.path}/`;
}

function Tree({ all, current }: { all: DocEntry[]; current: DocEntry }) {
  const bySection = new Map<Section, DocEntry[]>();
  for (const entry of all) {
    const list = bySection.get(entry.section) ?? [];
    list.push(entry);
    bySection.set(entry.section, list);
  }
  const sections = SECTIONS.filter((s) => bySection.has(s)).sort(
    (a, b) => (bySection.get(a)?.[0]?.order ?? 0) - (bySection.get(b)?.[0]?.order ?? 0),
  );
  return (
    <nav className="docs-tree" aria-label="Documentation">
      {sections.map((section) => (
        <div key={section}>
          <div className="docs-tree-head">{section}</div>
          <ul>
            {(bySection.get(section) ?? []).map((entry) => (
              <li key={entry.path}>
                <a href={docUrl(entry)} aria-current={entry === current ? 'page' : undefined}>
                  {entry.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function OnThisPage({ headings }: { headings: Heading[] }) {
  if (headings.length === 0) return null;
  return (
    <nav className="docs-toc" aria-label="On this page">
      <div className="docs-tree-head">On this page</div>
      <ul>
        {headings.map((h) => (
          <li key={h.id} data-depth={h.depth}>
            <a href={`#${h.id}`}>{h.text}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function DocPage({ entry, all }: { entry: DocEntry; all: DocEntry[] }) {
  const index = all.indexOf(entry);
  const prev = index > 0 ? all[index - 1] : undefined;
  const next = all[index + 1];
  return (
    <ThemeRoot theme="dark" className="site">
      <div
        style={{
          background: 'var(--bg)',
          color: 'var(--text)',
          fontFamily: 'var(--font-app)',
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <DocsHeader />
        <div className="docs-body">
          <Tree all={all} current={entry} />
          <main>
            <div className="docs-article-head">
              <h1>{entry.title}</h1>
              <a href="index.md" className="docs-markdown">
                Markdown
              </a>
            </div>
            <article className="hs-doc" dangerouslySetInnerHTML={{ __html: entry.html }} />
            <nav className="docs-pager" aria-label="Previous and next">
              {prev ? (
                <a href={docUrl(prev)} rel="prev">
                  <span>Previous</span>
                  {prev.title}
                </a>
              ) : (
                <span />
              )}
              {next ? (
                <a href={docUrl(next)} rel="next">
                  <span>Next</span>
                  {next.title}
                </a>
              ) : (
                <span />
              )}
            </nav>
          </main>
          <OnThisPage headings={entry.headings} />
        </div>
        <SiteFooter />
      </div>
    </ThemeRoot>
  );
}

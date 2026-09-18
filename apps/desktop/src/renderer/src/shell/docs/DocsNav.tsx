/**
 * The sidebar in documentation mode: a search field, the chapters the
 * site's manifest lays out, and Back at the foot. With a query, the rows
 * are the pages and headings whose words match it. The rail keeps only
 * Back: a chapter has no icon to stand for it. Wide 236px ↔ rail 60px,
 * the same two widths as the session sidebar it stands in for.
 */
import { BackGlyph, DocGlyph, LinkGlyph, NavHeader, NavRow, SettingsSearch } from '@hearthscale/ui';
import type { DocsManifest, DocsNode } from './manifest.ts';

export function DocsNav(props: {
  collapsed: boolean;
  manifest: DocsManifest | null;
  slug: string;
  query: string;
  onQuery: (query: string) => void;
  onPage: (slug: string, hash: string | null) => void;
  onLink: (href: string) => void;
  onBack: () => void;
}) {
  if (props.collapsed) {
    return (
      <div className="hs-nav-rail">
        <div className="hs-scroll hs-nav-rail-scroll" />
        <span
          title="Back"
          className="hs-glassbtn hs-hovink hs-inktext hs-nav-rail-back"
          onClick={props.onBack}
        >
          <BackGlyph size={16} />
        </span>
      </div>
    );
  }

  const query = props.query.trim().toLowerCase();
  const rows = (nodes: DocsNode[], first: boolean): JSX.Element[] =>
    nodes.flatMap((node, i) => {
      switch (node.kind) {
        case 'separator':
          return [
            <NavHeader key={`sep-${node.title}`} first={first && i === 0}>
              {node.title}
            </NavHeader>,
          ];
        case 'folder':
          return [
            <NavHeader key={`folder-${node.slug}`} first={first && i === 0}>
              {node.title}
            </NavHeader>,
            ...rows(node.children, false),
          ];
        case 'link':
          return [
            <NavRow
              key={`link-${node.href}`}
              icon={<LinkGlyph size={14} />}
              name={node.title}
              selected={false}
              onClick={() => props.onLink(node.href)}
            />,
          ];
        case 'page':
          return [
            <NavRow
              key={node.slug}
              icon={<DocGlyph size={14} />}
              name={node.title}
              selected={props.slug === node.slug}
              onClick={() => props.onPage(node.slug, null)}
            />,
          ];
      }
    });

  /** The pages whose title holds the query, and the headings that do. */
  const hits = (props.manifest?.pages ?? []).flatMap((page) => {
    const own = page.title.toLowerCase().includes(query)
      ? [{ key: page.slug, name: page.title, hash: null as string | null, page }]
      : [];
    const headings = page.headings
      .filter((heading) => heading.text.toLowerCase().includes(query))
      .map((heading) => ({
        key: `${page.slug}#${heading.id}`,
        name: `${page.title} › ${heading.text}`,
        hash: heading.id as string | null,
        page,
      }));
    return [...own, ...headings];
  });

  return (
    <div className="hs-nav-column">
      <SettingsSearch
        value={props.query}
        placeholder="Search the docs"
        onChange={props.onQuery}
        style={{ margin: '0 4px 8px 0', flex: 'none' }}
      />
      <div className="hs-scroll hs-nav-scroll">
        {query ? (
          hits.length === 0 ? (
            <NavHeader first>Nothing matches</NavHeader>
          ) : (
            hits.map((hit) => (
              <NavRow
                key={hit.key}
                icon={<DocGlyph size={14} />}
                name={hit.name}
                selected={props.slug === hit.page.slug && hit.hash === null}
                onClick={() => props.onPage(hit.page.slug, hit.hash)}
              />
            ))
          )
        ) : (
          <>
            <NavRow
              icon={<DocGlyph size={14} />}
              name="Documentation"
              selected={props.slug === ''}
              onClick={() => props.onPage('', null)}
            />
            {rows(props.manifest?.tree ?? [], false)}
          </>
        )}
      </div>
      <div className="hs-nav-footer">
        <div className="hs-glassbtn hs-hovink hs-inktext hs-nav-back" onClick={props.onBack}>
          <BackGlyph size={16} />
          Back
        </div>
      </div>
    </div>
  );
}

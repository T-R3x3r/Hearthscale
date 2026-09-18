/**
 * The sidebar in documentation mode: a search field, the picker between
 * the roots the site publishes, the chapters of the root on screen —
 * folders that open and close, their pages on a line beneath them,
 * separators — and Back at the foot. With a query, the rows are the pages
 * and headings of every root whose words match it. The rail keeps only
 * Back: a chapter has no icon to stand for it. Wide 236px ↔ rail 60px,
 * the same two widths as the session sidebar it stands in for.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BackGlyph,
  ChevronDownGlyph,
  DocsIcon,
  MenuSurface,
  MItem,
  NavHeader,
  SettingsSearch,
  anchorFrom,
  type MenuAnchor,
} from '@hearthscale/ui';
import { rootOf, type DocsManifest, type DocsNode, type DocsRoot } from './manifest.ts';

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

  const root = props.manifest ? rootOf(props.manifest, props.slug) : undefined;
  const query = props.query.trim().toLowerCase();

  /** For each root, the pages whose title holds the query and the
   *  headings that do; a root with none is left out. */
  const groups = (props.manifest?.roots ?? [])
    .map((each) => ({
      root: each,
      hits: each.pages.flatMap((page) => {
        const own = page.title.toLowerCase().includes(query)
          ? [{ key: page.slug, name: page.title, hash: null as string | null, page }]
          : [];
        const headings = page.headings
          .filter((heading) => heading.text.toLowerCase().includes(query))
          .map((heading) => ({
            key: `${page.slug}#${heading.id}`,
            name: heading.text,
            hash: heading.id as string | null,
            page,
          }));
        return [...own, ...headings];
      }),
    }))
    .filter((group) => group.hits.length > 0);

  return (
    <div className="hs-nav-column">
      <SettingsSearch
        value={props.query}
        placeholder="Search the docs"
        onChange={props.onQuery}
        style={{ margin: '0 4px 8px 0', flex: 'none' }}
      />
      {props.manifest && root && (
        <RootPicker
          roots={props.manifest.roots}
          current={root}
          slug={props.slug}
          onPage={props.onPage}
        />
      )}
      <div className="hs-scroll hs-nav-scroll hs-docs-nav-scroll">
        {query ? (
          groups.length === 0 ? (
            <NavHeader first>Nothing matches</NavHeader>
          ) : (
            groups.map((group, i) => (
              <div key={group.root.slug}>
                <NavHeader first={i === 0}>
                  <DocsIcon name={group.root.icon} size={14} />
                  {group.root.title}
                </NavHeader>
                {group.hits.map((hit) => (
                  <Row
                    key={hit.key}
                    name={hit.name}
                    selected={props.slug === hit.page.slug && hit.hash === null}
                    onClick={() => props.onPage(hit.page.slug, hit.hash)}
                  />
                ))}
              </div>
            ))
          )
        ) : root ? (
          <>
            <Row
              name={root.pages[0]?.title ?? root.title}
              selected={props.slug === root.slug}
              onClick={() => props.onPage(root.slug, null)}
            />
            <Tree nodes={root.tree} slug={props.slug} onPage={props.onPage} onLink={props.onLink} />
          </>
        ) : null}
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

/** One chapter row: its name on one line, fading out where it runs past
 *  the row and sliding into view while the pointer rests on it, the way
 *  a session's title does; what may stand before it; and what may stand
 *  at its end. */
function Row({
  name,
  selected,
  onClick,
  leading,
  trailing,
}: {
  name: string;
  selected: boolean;
  onClick: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  const text = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  return (
    <div
      className="hs-mitem hs-hovbox-ink hs-inkmut hs-navrow"
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      onMouseEnter={() => {
        const el = text.current;
        if (el) setShift(Math.max(0, el.scrollWidth - el.clientWidth));
      }}
      onMouseLeave={() => setShift(0)}
    >
      {leading && <span className="hs-nav-icon">{leading}</span>}
      <span
        ref={text}
        className={shift > 0 ? undefined : 'hs-stitle'}
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}
      >
        <span
          style={{
            display: 'inline-block',
            transform: `translateX(-${shift}px)`,
            transition: `transform ${Math.max(0.3, shift / 40)}s linear`,
          }}
        >
          {name}
        </span>
      </span>
      {trailing}
    </div>
  );
}

/** The root on screen in the search field's own frame, and a menu of the
 *  rest. Switching lands on the same page in the other root when it has
 *  one, and on its index otherwise. */
function RootPicker({
  roots,
  current,
  slug,
  onPage,
}: {
  roots: DocsRoot[];
  current: DocsRoot;
  slug: string;
  onPage: (slug: string, hash: string | null) => void;
}) {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const relative = slug.slice(current.slug.length);
  return (
    <>
      <div
        className="hs-url"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          height: 30,
          margin: '0 4px 8px 0',
          padding: '0 10px',
          border: 'var(--bw) solid var(--tipline)',
          boxSizing: 'border-box',
          fontSize: 'var(--fs-sm)',
          color: 'var(--text)',
          cursor: 'pointer',
        }}
        onClick={(event) => setMenu(anchorFrom('docs-root', event))}
      >
        <DocsIcon name={current.icon} size={14} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {current.title}
        </span>
        <DocsIcon name="expand-up-down-line" size={13} />
      </div>
      {menu && (
        <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)} minWidth={220}>
          {roots.map((root) => (
            <MItem
              key={root.slug}
              icon={
                <span style={{ display: 'inline-flex', color: 'var(--text)' }}>
                  <DocsIcon name={root.icon} size={14} />
                </span>
              }
              label={root.title}
              onClick={() => {
                setMenu(null);
                const same = root.pages.find((page) => page.slug === root.slug + relative);
                onPage(same ? same.slug : root.slug, null);
              }}
            />
          ))}
        </MenuSurface>
      )}
    </>
  );
}

function Tree({
  nodes,
  slug,
  onPage,
  onLink,
}: {
  nodes: DocsNode[];
  slug: string;
  onPage: (slug: string, hash: string | null) => void;
  onLink: (href: string) => void;
}) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.kind) {
          case 'separator':
            return (
              <NavHeader key={`sep-${i}`} first={i === 0}>
                {node.title}
              </NavHeader>
            );
          case 'link':
            return (
              <Row
                key={`link-${i}`}
                name={node.title}
                selected={false}
                onClick={() => onLink(node.href)}
                trailing={<DocsIcon name="link" size={13} />}
              />
            );
          case 'page':
            return (
              <Row
                key={node.slug}
                name={node.title}
                selected={slug === node.slug}
                onClick={() => onPage(node.slug, null)}
              />
            );
          case 'folder':
            return (
              <Folder key={node.slug} node={node} slug={slug} onPage={onPage} onLink={onLink} />
            );
        }
      })}
    </>
  );
}

/** A folder: its row opens and closes it, and its pages hang on a line
 *  beneath. A folder with a page of its own opens on the chevron and
 *  leads to the page on the name. */
function Folder({
  node,
  slug,
  onPage,
  onLink,
}: {
  node: DocsNode & { kind: 'folder' };
  slug: string;
  onPage: (slug: string, hash: string | null) => void;
  onLink: (href: string) => void;
}) {
  const inside = slug === node.slug || slug.startsWith(`${node.slug}/`);
  const [open, setOpen] = useState(node.defaultOpen || inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  return (
    <div>
      <div
        className="hs-mitem hs-hovbox-ink hs-inkmut hs-navrow"
        data-sel={slug === node.slug ? 'true' : 'false'}
        onClick={(event) => {
          const chevron = (event.target as HTMLElement).closest('[data-chevron]');
          if (chevron || !node.index) {
            setOpen((o) => !o);
            return;
          }
          setOpen(true);
          onPage(node.slug, null);
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>{node.title}</span>
        <span
          data-chevron=""
          style={{
            display: 'inline-flex',
            color: 'var(--dim)',
            transform: open ? undefined : 'rotate(-90deg)',
            transition: 'transform var(--dur-fast) var(--ease)',
          }}
        >
          <ChevronDownGlyph size={14} />
        </span>
      </div>
      {open && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            margin: '2px 0 4px 12px',
            paddingLeft: 8,
            borderLeft: 'var(--bw) solid var(--tipline)',
          }}
        >
          <Tree nodes={node.children} slug={slug} onPage={onPage} onLink={onLink} />
        </div>
      )}
    </div>
  );
}

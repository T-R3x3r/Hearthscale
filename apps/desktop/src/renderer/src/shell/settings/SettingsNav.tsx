/**
 * The sidebar in settings mode: a search field, the fixed pages, the apps
 * and the plugins, and Back at the foot. Wide 236px ↔ rail 60px, the same
 * two widths as the session sidebar it stands in for.
 */
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import {
  BackGlyph,
  Mark,
  NavHeader,
  NavRow,
  PackageGlyph,
  PlugGlyph,
  SearchGlyph,
} from '@hearthscale/ui';
import { CORE_PAGES } from './corePages.tsx';

export function SettingsNav(props: {
  collapsed: boolean;
  apps: AppCatalogEntry[];
  page: string;
  query: string;
  /** With a query, only the pages that hold a hit; null shows every page. */
  visiblePages: Set<string> | null;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
  onBack: () => void;
}) {
  const appIcon = (a: AppCatalogEntry, size: number) =>
    a.manifest.id === 'chat' ? (
      <Mark width={size} height={Math.round(size * 0.78)} />
    ) : isPlugin(a.manifest) ? (
      <PlugGlyph size={size} />
    ) : (
      <PackageGlyph size={size} />
    );
  const show = (page: string) => !props.visiblePages || props.visiblePages.has(page);
  const appRows = props.apps.filter((a) => !isPlugin(a.manifest) && show(`p-${a.manifest.id}`));
  const pluginRows = props.apps.filter((a) => isPlugin(a.manifest) && show(`p-${a.manifest.id}`));
  const coreRows = CORE_PAGES.filter((p) => show(p.id));

  if (props.collapsed) {
    const rail = (key: string, title: string, icon: JSX.Element, selected: boolean) => (
      <span
        key={key}
        title={title}
        onClick={() => props.onPage(key)}
        className={selected ? 'hs-boxact' : 'hs-hovbox'}
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 38,
          height: 34,
          borderRadius: 8,
          color: 'var(--text)',
          cursor: selected ? undefined : 'pointer',
          flex: 'none',
        }}
      >
        {icon}
      </span>
    );
    return (
      <div
        style={{
          width: 60,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '6px 0 12px',
        }}
      >
        <div
          className="hs-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            alignSelf: 'stretch',
            overflow: 'hidden auto',
            scrollbarGutter: 'stable both-edges',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
          }}
        >
          {coreRows.map((p) => rail(p.id, p.name, <>{p.icon}</>, props.page === p.id))}
          {[...appRows, ...pluginRows].map((a) =>
            rail(
              `p-${a.manifest.id}`,
              a.manifest.name,
              appIcon(a, 16),
              props.page === `p-${a.manifest.id}`,
            ),
          )}
        </div>
        <span
          title="Back"
          className="hs-glassbtn hs-hovink"
          onClick={props.onBack}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 44,
            height: 40,
            borderRadius: 8,
            color: 'var(--text)',
            marginTop: 4,
            flex: 'none',
            cursor: 'pointer',
          }}
        >
          <BackGlyph size={16} />
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        width: 236,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        padding: '6px 0 12px 10px',
      }}
    >
      <span
        className="hs-url"
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          height: 30,
          padding: '0 10px',
          margin: '0 4px 8px 0',
          borderRadius: 8,
          border: '1px solid var(--tipline)',
          boxSizing: 'border-box',
          flex: 'none',
        }}
      >
        <SearchGlyph size={12} style={{ color: 'var(--dim)' }} />
        <input
          className="hs-in hs-urlin"
          placeholder="Search settings"
          value={props.query}
          onChange={(e) => props.onQuery(e.target.value)}
        />
        <span className="hs-urlph hs-ph-icon">Search settings</span>
      </span>
      <div
        className="hs-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          paddingRight: 4,
        }}
      >
        {coreRows.length > 0 && <NavHeader>Settings</NavHeader>}
        {coreRows.map((p) => (
          <NavRow
            key={p.id}
            icon={p.icon}
            name={p.name}
            selected={props.page === p.id}
            onClick={() => props.onPage(p.id)}
          />
        ))}
        {appRows.length > 0 && <NavHeader>Apps</NavHeader>}
        {appRows.map((a) => (
          <NavRow
            key={a.manifest.id}
            icon={appIcon(a, 14)}
            name={a.manifest.name}
            selected={props.page === `p-${a.manifest.id}`}
            onClick={() => props.onPage(`p-${a.manifest.id}`)}
          />
        ))}
        {pluginRows.length > 0 && <NavHeader>Plugins</NavHeader>}
        {pluginRows.map((a) => (
          <NavRow
            key={a.manifest.id}
            icon={appIcon(a, 14)}
            name={a.manifest.name}
            selected={props.page === `p-${a.manifest.id}`}
            onClick={() => props.onPage(`p-${a.manifest.id}`)}
          />
        ))}
      </div>
      <div style={{ flex: 'none', paddingRight: 4 }}>
        <div
          className="hs-glassbtn hs-hovink"
          onClick={props.onBack}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            height: 40,
            padding: '0 12px',
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text)',
            cursor: 'pointer',
            userSelect: 'none',
            marginTop: 2,
          }}
        >
          <BackGlyph size={16} />
          Back
        </div>
      </div>
    </div>
  );
}

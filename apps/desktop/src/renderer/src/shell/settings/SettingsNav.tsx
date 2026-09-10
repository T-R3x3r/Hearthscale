/**
 * The sidebar in settings mode: a search field, the fixed pages under the
 * group each one names, then the apps and the plugins, and Back at the
 * foot. Where the expanded column draws a group's header, the rail draws
 * a hairline. Wide 236px ↔ rail 60px, the same two widths as the session
 * sidebar it stands in for.
 */
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import { BackGlyph, NavHeader, NavRow, SettingsSearch, UiIcon } from '@hearthscale/ui';
import type { UiIconName } from '@hearthscale/ui';
import { AppIcon } from '../../appIcons.tsx';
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
  const appIcon = (a: AppCatalogEntry, size: number) => (
    <AppIcon
      manifest={a.manifest}
      size={size}
      mark={<UiIcon name={isPlugin(a.manifest) ? 'plugin' : 'app'} size={size} />}
    />
  );
  const show = (page: string) => !props.visiblePages || props.visiblePages.has(page);
  /** The list page a detail page such as `connectors/<id>` belongs to. */
  const root = props.page.split('/')[0];
  const appRows = props.apps.filter((a) => !isPlugin(a.manifest) && show(`p-${a.manifest.id}`));
  const pluginRows = props.apps.filter((a) => isPlugin(a.manifest) && show(`p-${a.manifest.id}`));
  const coreRows = CORE_PAGES.filter((p) => show(p.id));
  /** True where a core row starts a group: the expanded column draws the
   *  header here, and the rail its hairline. */
  const opensGroup = (i: number) => i === 0 || coreRows[i - 1].group !== coreRows[i].group;

  if (props.collapsed) {
    const rail = (key: string, title: string, icon: JSX.Element, selected: boolean) => (
      <span
        key={key}
        title={title}
        onClick={() => props.onPage(key)}
        className={[selected ? 'hs-boxact' : 'hs-hovbox', 'hs-nav-rail-item']
          .filter(Boolean)
          .join(' ')}
        style={{ cursor: selected ? undefined : 'pointer' }}
      >
        {icon}
      </span>
    );
    /** What a group header says in a column too narrow for its words. */
    const hairline = (key: string) => <span className="hs-nav-divider" key={key} />;
    return (
      <div className="hs-nav-rail">
        <div className="hs-scroll hs-nav-rail-scroll">
          {coreRows.flatMap((p, i) => [
            ...(i > 0 && opensGroup(i) ? [hairline(`rule-${p.group}`)] : []),
            rail(p.id, p.name, <>{p.icon}</>, root === p.id),
          ])}
          {coreRows.length > 0 && appRows.length > 0 && hairline('rule-apps')}
          {appRows.map((a) =>
            rail(
              `p-${a.manifest.id}`,
              a.manifest.name,
              appIcon(a, 16),
              props.page === `p-${a.manifest.id}`,
            ),
          )}
          {coreRows.length + appRows.length > 0 &&
            pluginRows.length > 0 &&
            hairline('rule-plugins')}
          {pluginRows.map((a) =>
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
          className="hs-glassbtn hs-hovink hs-inktext hs-nav-rail-back"
          onClick={props.onBack}
        >
          <BackGlyph size={16} />
        </span>
      </div>
    );
  }

  return (
    <div className="hs-nav-column">
      <SettingsSearch
        value={props.query}
        placeholder="Search settings"
        onChange={props.onQuery}
        style={{ margin: '0 4px 8px 0', flex: 'none' }}
      />
      <div className="hs-scroll hs-nav-scroll">
        {coreRows.flatMap((p, i) => [
          ...(opensGroup(i)
            ? [
                <NavHeader
                  key={`head-${p.group}`}
                  icon={<UiIcon name={p.group.toLowerCase() as UiIconName} />}
                >
                  {p.group}
                </NavHeader>,
              ]
            : []),
          <NavRow
            key={p.id}
            icon={p.icon}
            name={p.name}
            selected={root === p.id}
            onClick={() => props.onPage(p.id)}
          />,
        ])}
        {appRows.length > 0 && <NavHeader icon={<UiIcon name="app" />}>Apps</NavHeader>}
        {appRows.map((a) => (
          <NavRow
            key={a.manifest.id}
            icon={appIcon(a, 14)}
            name={a.manifest.name}
            selected={props.page === `p-${a.manifest.id}`}
            onClick={() => props.onPage(`p-${a.manifest.id}`)}
          />
        ))}
        {pluginRows.length > 0 && <NavHeader icon={<UiIcon name="plugin" />}>Plugins</NavHeader>}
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
      <div className="hs-nav-footer">
        <div className="hs-glassbtn hs-hovink hs-inktext hs-nav-back" onClick={props.onBack}>
          <BackGlyph size={16} />
          Back
        </div>
      </div>
    </div>
  );
}

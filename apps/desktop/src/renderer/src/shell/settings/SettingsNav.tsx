/**
 * The sidebar in settings mode: a search field, the fixed pages under the
 * group each one names, and Back at the foot. Where the expanded column
 * draws a group's header, the rail draws a hairline. Wide 236px ↔ rail
 * 60px, the same two widths as the session sidebar it stands in for.
 */
import { BackGlyph, NavHeader, NavRow, SettingsSearch, UiIcon } from '@hearthscale/ui';
import { CORE_PAGES, appPage, navPage } from './corePages.tsx';

export function SettingsNav(props: {
  collapsed: boolean;
  page: string;
  query: string;
  /** The installed apps, one page each under the Apps group. */
  apps: { id: string; name: string; plugin: boolean }[];
  /** With a query, only the pages that hold a hit; null shows every page. */
  visiblePages: Set<string> | null;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
  onBack: () => void;
}) {
  const show = (page: string) => !props.visiblePages || props.visiblePages.has(page);
  const coreRows = [
    ...CORE_PAGES,
    ...props.apps.map((a) => ({
      id: appPage(a.id),
      name: a.name,
      icon: <UiIcon name={a.plugin ? 'plugin' : 'app'} />,
      group: 'Apps',
    })),
  ].filter((p) => show(p.id));
  /** True where a core row starts a group: the expanded column draws the
   *  header here, and the rail its hairline. */
  const opensGroup = (i: number) => i === 0 || coreRows[i - 1]!.group !== coreRows[i]!.group;

  if (props.collapsed) {
    return (
      <div className="hs-nav-rail">
        <div className="hs-scroll hs-nav-rail-scroll">
          {coreRows.flatMap((p, i) => [
            ...(i > 0 && opensGroup(i)
              ? [<span className="hs-nav-divider" key={`rule-${p.group}`} />]
              : []),
            <span
              key={p.id}
              title={p.name}
              onClick={() => props.onPage(p.id)}
              className={`${navPage(props.page) === p.id ? 'hs-boxact' : 'hs-hovbox'} hs-nav-rail-item`}
              style={{ cursor: navPage(props.page) === p.id ? undefined : 'pointer' }}
            >
              {p.icon}
            </span>,
          ])}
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
                <NavHeader key={`head-${p.group}`} first={i === 0}>
                  {p.group}
                </NavHeader>,
              ]
            : []),
          <NavRow
            key={p.id}
            icon={p.icon}
            name={p.name}
            selected={navPage(props.page) === p.id}
            onClick={() => props.onPage(p.id)}
          />,
        ])}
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

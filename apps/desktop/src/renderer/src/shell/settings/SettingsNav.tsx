/**
 * The sidebar in settings mode: a search field, the fixed pages under the
 * group each one names, then the apps with a window of their own and the
 * plugins, each with its own icon, and Back at the foot. Where the
 * expanded column draws a group's header, the rail draws a hairline. Wide
 * 236px ↔ rail 60px, the same two widths as the session sidebar it stands
 * in for.
 */
import { isPlugin, type AppRecord } from '@hearthscale/contract';
import { BackGlyph, NavHeader, NavRailItem, NavRow, SettingsSearch } from '@hearthscale/ui';
import { AppMark } from '../AppMark.tsx';
import { CORE_PAGES, appPage, navPage } from './corePages.tsx';

export function SettingsNav(props: {
  collapsed: boolean;
  page: string;
  query: string;
  /** The installed apps, one page each under the Apps or Plugins group. */
  apps: AppRecord[];
  /** With a query, only the pages that hold a hit; null shows every page. */
  visiblePages: Set<string> | null;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
  onBack: () => void;
}) {
  const show = (page: string) => !props.visiblePages || props.visiblePages.has(page);
  const size = props.collapsed ? 16 : 14;
  const appRows = (plugins: boolean) =>
    props.apps
      .filter((a) => isPlugin(a.manifest) === plugins)
      .map((a) => ({
        id: appPage(a.id),
        name: a.manifest.name,
        icon: <AppMark app={a} size={size} />,
        group: plugins ? 'Plugins' : 'Apps',
      }));
  const rows = [...CORE_PAGES, ...appRows(false), ...appRows(true)].filter((p) => show(p.id));
  /** True where a row starts a group: the expanded column draws the
   *  header here, and the rail its hairline. */
  const opensGroup = (i: number) => i === 0 || rows[i - 1]!.group !== rows[i]!.group;
  const selected = navPage(props.page);

  if (props.collapsed) {
    return (
      <div className="hs-nav-rail">
        <div className="hs-scroll hs-nav-rail-scroll">
          {rows.flatMap((p, i) => [
            ...(i > 0 && opensGroup(i)
              ? [<span className="hs-nav-divider" key={`rule-${p.group}`} />]
              : []),
            <NavRailItem
              key={p.id}
              icon={p.icon}
              name={p.name}
              selected={selected === p.id}
              onClick={() => props.onPage(p.id)}
            />,
          ])}
        </div>
        <NavRailItem back icon={<BackGlyph size={16} />} name="Back" onClick={props.onBack} />
      </div>
    );
  }

  return (
    <div className="hs-nav-column">
      <SettingsSearch value={props.query} placeholder="Search settings" onChange={props.onQuery} />
      <div className="hs-scroll hs-nav-scroll">
        {rows.flatMap((p, i) => [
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
            selected={selected === p.id}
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

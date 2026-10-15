/**
 * The settings navigation: a search field, the fixed pages under the
 * group each one names, then every installed app under Apps, each with
 * its own icon. Where the expanded column draws a group's header, the
 * rail draws a hairline. Wide 236px ↔ rail 60px.
 */
import type { AppRecord } from '@hearthscale/contract';
import { NavHeader, NavRailItem, NavRow, OverlayScroll, SettingsSearch } from '@hearthscale/ui';
import { AppMark } from '../AppMark.tsx';
import { CORE_PAGES, appPage, navPage } from './corePages.tsx';

export function SettingsNav(props: {
  collapsed: boolean;
  page: string;
  query: string;
  /** The installed apps, one page each under the Apps group. */
  apps: AppRecord[];
  /** With a query, only the pages that hold a hit; null shows every page. */
  visiblePages: Set<string> | null;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
}) {
  const show = (page: string) => !props.visiblePages || props.visiblePages.has(page);
  const size = props.collapsed ? 16 : 14;
  const appRows = props.apps.map((a) => ({
    id: appPage(a.id),
    name: a.manifest.name,
    icon: <AppMark app={a} size={size} />,
    group: 'Apps',
  }));
  const rows = [...CORE_PAGES, ...appRows].filter((p) => show(p.id));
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
      </div>
    );
  }

  return (
    <div className="hs-nav-column">
      <SettingsSearch value={props.query} placeholder="Search settings" onChange={props.onQuery} />
      <OverlayScroll className="hs-scroll hs-nav-scroll">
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
      </OverlayScroll>
    </div>
  );
}

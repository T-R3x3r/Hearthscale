/**
 * The inner window in settings mode: a breadcrumb in the header slot the
 * chat header uses, then one centred column holding the page — or, while
 * the search field has text, the result list. A page id of the form
 * `<page>/<detail>` is one item's own page under a list page, and the
 * breadcrumb walks back to the list. Escape clears the search first and
 * leaves the mode second.
 */
import { useEffect, useRef, useState } from 'react';
import type { AppCatalogEntry, ConnectorInfo, InferenceCatalog } from '@hearthscale/contract';
import { GearGlyph, SideNarrowGlyph, SideWideGlyph, Tip } from '@hearthscale/ui';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { appOfPage, pageName } from './corePages.tsx';
import type { SettingsHit } from './search.ts';
import { AppPage } from './pages/App.tsx';
import { AppearancePage } from './pages/Appearance.tsx';
import { ConnectorsPage } from './pages/Connectors.tsx';
import { GeneralPage } from './pages/General.tsx';
import { KeybindingsPage } from './pages/Keybindings.tsx';
import { MarketplacePage } from './pages/Marketplace.tsx';
import { PermissionsPage } from './pages/Permissions.tsx';
import { ProvidersPage } from './pages/Providers.tsx';
import { SchedulesPage } from './pages/Schedules.tsx';
import { SkillsPage } from './pages/Skills.tsx';

export function SettingsView(props: {
  page: string;
  query: string;
  /** A `data-row` to scroll to and flash once the page is up. */
  reveal: string | null;
  /** The search results while the query has text; null otherwise. */
  hits: SettingsHit[] | null;
  apps: AppCatalogEntry[];
  connectors: ConnectorInfo[];
  catalog: InferenceCatalog | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
  onClose: () => void;
  onAppsChanged: () => void;
  onConnectorsChanged: () => void;
  /** Opens a walkthrough: the client's own first run for null, and an
   *  app's introduction for its id. */
  onWalkthrough: (app: string | null) => void;
}) {
  const keyOverrides = useKeybindingOverrides();
  const sidebarCombo = bindingOf('sidebar.toggle', keyOverrides);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (latest.current.query) latest.current.onQuery('');
      else latest.current.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A hit lands on its row: once the page has rendered it, scroll there
  // and flash it. Rows that arrive with fetched data are waited for.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    let tries = 0;
    let shown: Element | null = null;
    const timer = setInterval(() => {
      shown = document.querySelector(`[data-row="${CSS.escape(flash)}"]`);
      if (shown) {
        clearInterval(timer);
        shown.scrollIntoView({ block: 'center' });
        shown.classList.add('hs-flash');
        setTimeout(() => setFlash(null), 1200);
      } else if (++tries > 30) {
        clearInterval(timer);
        setFlash(null);
      }
    }, 50);
    return () => {
      clearInterval(timer);
      shown?.classList.remove('hs-flash');
    };
  }, [flash]);
  useEffect(() => {
    if (props.reveal) setFlash(props.reveal);
  }, [props.reveal]);

  // Each page starts at its top; the column is one element across pages.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [props.page, props.hits === null]);

  const goto = (hit: SettingsHit) => {
    props.onPage(hit.page);
    props.onQuery('');
    if (hit.id !== 'page') setFlash(hit.id);
  };

  const app = appOfPage(props.page, props.apps);
  const [root = '', detail] = props.page.split('/');
  /** The crumbs after "Settings": each but the last leads to its page. */
  const trail: { name: string; page?: string }[] = props.hits
    ? [{ name: 'Search' }]
    : detail
      ? [{ name: pageName(root, props.apps), page: root }, { name: detail }]
      : [{ name: pageName(props.page, props.apps) }];
  const body = props.hits ? (
    <>
      <span
        style={{
          fontSize: 'var(--fs-title)',
          fontWeight: 'var(--fw-strong)',
          color: 'var(--text)',
        }}
      >
        Search
      </span>
      <span style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)', marginBottom: 14 }}>
        {props.hits.length === 0
          ? `Nothing matches “${props.query.trim()}”.`
          : `${props.hits.length} result${props.hits.length === 1 ? '' : 's'} for “${props.query.trim()}”`}
      </span>
      {props.hits.map((hit) => (
        <div
          key={`${hit.page}|${hit.id}|${hit.title}`}
          className="hs-hovbox-ink"
          onClick={() => goto(hit)}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            padding: '9px 10px',
            margin: '0 -10px',
            borderRadius: 'var(--r-row)',
            cursor: 'pointer',
            userSelect: 'none',
            color: 'var(--mut)',
          }}
        >
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
            <span style={{ color: 'var(--mut)' }}>{pageName(hit.page, props.apps)}</span>
            {hit.id !== 'page' && (
              <>
                <span style={{ color: 'var(--dim)', margin: '0 6px' }}>›</span>
                {hit.title}
              </>
            )}
          </span>
          {hit.sub && <span style={{ fontSize: 'var(--fs-sm)' }}>{hit.sub}</span>}
        </div>
      ))}
    </>
  ) : props.page === 'general' ? (
    <GeneralPage onShowOnboarding={() => props.onWalkthrough(null)} />
  ) : props.page === 'appearance' ? (
    <AppearancePage />
  ) : props.page === 'keys' ? (
    <KeybindingsPage />
  ) : props.page === 'providers' ? (
    <ProvidersPage catalog={props.catalog} />
  ) : root === 'connectors' ? (
    <ConnectorsPage
      apps={props.apps}
      openId={detail ?? null}
      onOpen={(id) => props.onPage(id ? `connectors/${id}` : 'connectors')}
    />
  ) : root === 'skills' ? (
    <SkillsPage
      openName={detail ?? null}
      onOpen={(name) => props.onPage(name ? `skills/${name}` : 'skills')}
    />
  ) : props.page === 'permissions' ? (
    <PermissionsPage reveal={flash} />
  ) : props.page === 'schedules' ? (
    <SchedulesPage />
  ) : root === 'market' ? (
    <MarketplacePage
      apps={props.apps}
      connectors={props.connectors}
      openId={detail ?? null}
      onOpen={(id) => props.onPage(id ? `market/${id}` : 'market')}
    />
  ) : app ? (
    <AppPage
      key={app.manifest.id}
      app={app}
      catalog={props.catalog}
      connectors={props.connectors}
      onAppsChanged={props.onAppsChanged}
      onConnectorsChanged={props.onConnectorsChanged}
      onOpenMarket={(id) => props.onPage(`market/${id}`)}
      onShowIntroduction={() => props.onWalkthrough(app.manifest.id)}
      onRemoved={(id) => {
        // The app's own page cannot outlive the app: what is left of it
        // is a leftover, and the offer to clear that is the row the
        // permissions page already draws.
        props.onPage('permissions');
        setFlash(`leftover-${id}`);
        props.onAppsChanged();
      }}
    />
  ) : null;

  return (
    <>
      <div
        style={{
          position: 'relative',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 46,
          flex: 'none',
          padding: '0 12px 0 8px',
          borderBottom: 'var(--bw) solid var(--line)',
        }}
      >
        <span
          className="hs-tipwrap hs-hovmut"
          onClick={props.onToggleCollapsed}
          style={{
            position: 'relative',
            display: 'grid',
            placeItems: 'center',
            width: 30,
            height: 30,
            borderRadius: 'var(--r-ctl)',
            color: 'var(--dim)',
            cursor: 'pointer',
          }}
        >
          {props.collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
          <Tip
            style={{ top: 34, left: 0 }}
            title="Toggle sidebar"
            chip={sidebarCombo ? displayCombo(sidebarCombo) : undefined}
          />
        </span>
        <span
          className="hs-hovbox"
          onClick={() => props.onPage('general')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 30,
            margin: '0 -6px',
            padding: '0 6px',
            borderRadius: 'var(--r-ctl)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 22,
              height: 22,
              color: 'var(--text)',
            }}
          >
            <GearGlyph size={17} />
          </span>
          <span
            style={{
              fontSize: 'var(--fs-lead)',
              fontWeight: 'var(--fw-strong)',
              color: 'var(--mut)',
              whiteSpace: 'nowrap',
            }}
          >
            Settings
          </span>
        </span>
        {trail.map((crumb, i) => (
          <span key={crumb.name} style={{ display: 'contents' }}>
            <span
              style={{
                fontSize: 'var(--fs-title)',
                fontWeight: 'var(--fw-strong)',
                color: 'var(--dim)',
                transform: 'scaleY(1.12)',
              }}
            >
              /
            </span>
            <span
              className={crumb.page ? 'hs-hovbox' : undefined}
              onClick={crumb.page ? () => props.onPage(crumb.page!) : undefined}
              style={{
                fontSize: 'var(--fs-lead)',
                fontWeight: 'var(--fw-strong)',
                color: i === trail.length - 1 ? 'var(--text)' : 'var(--mut)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
                ...(crumb.page && {
                  height: 30,
                  lineHeight: '30px',
                  margin: '0 -6px',
                  padding: '0 6px',
                  borderRadius: 'var(--r-ctl)',
                  cursor: 'pointer',
                  userSelect: 'none',
                }),
              }}
            >
              {crumb.name}
            </span>
          </span>
        ))}
      </div>
      <div
        ref={scrollRef}
        className="hs-scroll"
        style={{ flex: 1, minHeight: 0, overflow: 'hidden auto', padding: '30px 40px 36px' }}
      >
        <div
          style={{
            maxWidth: 720,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {body}
        </div>
      </div>
    </>
  );
}

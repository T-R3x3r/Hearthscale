/**
 * Settings in a tab: the navigation at the tile's left, a hairline, then
 * one centred column holding the page, or, while the search field has
 * text, the result list. The navigation takes its rail form in a narrow
 * tile and while the person keeps it folded. The tab is named after the
 * page on screen. Escape clears the search while the tab is in front of
 * the focused tile.
 */
import { useEffect, useRef, useState } from 'react';
import type { AppRecord, PlatformEvent } from '@hearthscale/contract';
import { SettingsDocs, SettingsTitle, tokenMs, useEscape, useNarrow } from '@hearthscale/ui';
import { rowDocs, type DocsTarget } from '../docs/targets.ts';
import { useShell } from '../context.ts';
import { NARROW_PAGE } from '../pages.ts';
import { plural } from '../words.ts';
import {
  appOfPage,
  connectorOfPage,
  connectorPage,
  crumbsOf,
  navPage,
  pageName,
  skillOfPage,
  skillPage,
} from './corePages.tsx';
import { searchSettings, useSettingsIndex, type SettingsHit } from './search.ts';
import { SettingsNav } from './SettingsNav.tsx';
import { AppPage } from './pages/App.tsx';
import { AppearancePage } from './pages/Appearance.tsx';
import { ConnectorsPage } from './pages/Connectors.tsx';
import { GeneralPage } from './pages/General.tsx';
import { KeybindingsPage } from './pages/Keybindings.tsx';
import { FileSearchPage } from './pages/FileSearch.tsx';
import { MemoryPage } from './pages/Memory.tsx';
import { ModelApiPage } from './pages/ModelApi.tsx';
import { PermissionsPage } from './pages/Permissions.tsx';
import { PrivacyPage } from './pages/Privacy.tsx';
import { SensorsPage } from './pages/Sensors.tsx';
import { ProvidersPage } from './pages/Providers.tsx';
import { SkillsPage } from './pages/Skills.tsx';

export function SettingsView(props: {
  page: string;
  /** The installed apps, for their pages. */
  apps: AppRecord[];
  onAppsChanged: () => void;
  /** Opens the Marketplace on one entry. */
  onMarket: (id: string) => void;
  /** The platform's events, which the search index reads again on. */
  subscribe: (fn: (event: PlatformEvent) => void) => () => void;
  /** The person keeps the navigation folded to its rail. */
  folded: boolean;
  /** The tab is in front of the focused tile. */
  keyed: boolean;
  onPage: (page: string) => void;
  /** Names the place on screen in the tab. */
  onTitle: (title: string) => void;
  /** Opens the documentation at a row the page documents. */
  onDocs: (target: DocsTarget) => void;
  /** Shows an app's introduction again, or with null the client's own
   *  onboarding. */
  onIntroduction: (app: string | null) => void;
}) {
  const [query, setQuery] = useState('');
  const { panels } = useShell();
  const index = useSettingsIndex(props.page, props.apps, props.subscribe, panels.fileDefaults);
  const hits = query.trim() ? searchSettings(index.hits, query) : null;
  const [box, narrow] = useNarrow(NARROW_PAGE);
  useEscape(() => {
    if (props.keyed && query) setQuery('');
  });
  // Every move to another page ends the search.
  useEffect(() => setQuery(''), [props.page]);

  // A hit lands on its row: once the page has rendered it, scroll there
  // and flash it. Rows that arrive with fetched data are waited for.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    let tries = 0;
    let shown: Element | null = null;
    const timer = setInterval(() => {
      shown = box.current?.querySelector(`[data-row="${CSS.escape(flash)}"]`) ?? null;
      if (shown) {
        clearInterval(timer);
        shown.scrollIntoView({ block: 'center' });
        shown.classList.add('hs-flash');
        setTimeout(() => setFlash(null), tokenMs(shown, '--dur-flash'));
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

  // Each page starts at its top; the column is one element across pages.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [props.page, hits === null]);

  const goto = (hit: SettingsHit) => {
    props.onPage(hit.page);
    setQuery('');
    if (hit.id !== 'page') setFlash(hit.id);
  };

  const names = index.names;
  const crumbs = hits ? [{ name: 'Search', page: props.page }] : crumbsOf(props.page, names);
  const title = crumbs[crumbs.length - 1]?.name || 'Settings';
  useEffect(() => props.onTitle(title), [title]);

  const docsOf = (row: string) => {
    const target = rowDocs(navPage(props.page), row);
    return target ? () => props.onDocs(target) : undefined;
  };
  const pageApp = appOfPage(props.page);
  const appRecord = pageApp ? (props.apps.find((a) => a.id === pageApp) ?? null) : null;
  const body = hits ? (
    <>
      <SettingsTitle title="Search" />
      <span className="hs-search-summary">
        {hits.length === 0
          ? `Nothing matches “${query.trim()}”.`
          : `${plural(hits.length, 'result')} for “${query.trim()}”`}
      </span>
      {hits.map((hit) => (
        <div
          key={`${hit.page}|${hit.id}|${hit.title}`}
          className="hs-hovbox-ink hs-search-result"
          onClick={() => goto(hit)}
        >
          <span className="hs-search-result-title">
            <span className="hs-search-result-category">{pageName(hit.page, names)}</span>
            {hit.id !== 'page' && (
              <>
                <span className="hs-search-result-separator">›</span>
                {hit.title}
              </>
            )}
          </span>
          {hit.sub && <span className="hs-search-result-sub">{hit.sub}</span>}
        </div>
      ))}
    </>
  ) : props.page === 'general' ? (
    <GeneralPage apps={props.apps} onShowOnboarding={() => props.onIntroduction(null)} />
  ) : props.page === 'appearance' ? (
    <AppearancePage />
  ) : props.page === 'keys' ? (
    <KeybindingsPage />
  ) : props.page === 'providers' ? (
    <ProvidersPage />
  ) : props.page === 'model-api' ? (
    <ModelApiPage />
  ) : props.page === 'permissions' ? (
    <PermissionsPage apps={props.apps} reveal={flash} />
  ) : props.page === 'connectors' || connectorOfPage(props.page) !== null ? (
    <ConnectorsPage
      apps={props.apps}
      openId={connectorOfPage(props.page)}
      onOpen={(id) => props.onPage(id ? connectorPage(id) : 'connectors')}
    />
  ) : props.page === 'memory' ? (
    <MemoryPage apps={props.apps} />
  ) : props.page === 'search' ? (
    <FileSearchPage apps={props.apps} />
  ) : props.page === 'skills' || skillOfPage(props.page) !== null ? (
    <SkillsPage
      apps={props.apps}
      open={skillOfPage(props.page)}
      onOpen={(owner, name) => props.onPage(skillPage(owner, name))}
    />
  ) : props.page === 'sensors' ? (
    <SensorsPage apps={props.apps} />
  ) : props.page === 'privacy' ? (
    <PrivacyPage />
  ) : appRecord ? (
    <AppPage
      key={appRecord.id}
      app={appRecord}
      apps={props.apps}
      onChanged={props.onAppsChanged}
      onRemoved={() => {
        props.onPage('permissions');
        setFlash('left-behind');
      }}
      onIntroduction={() => props.onIntroduction(appRecord.id)}
      onMarket={props.onMarket}
    />
  ) : null;

  return (
    <div ref={box} className="hs-page">
      <SettingsNav
        collapsed={props.folded || narrow}
        page={props.page}
        query={query}
        visiblePages={hits ? new Set(hits.map((h) => navPage(h.page))) : null}
        apps={props.apps}
        onPage={props.onPage}
        onQuery={setQuery}
      />
      <div className="hs-page-main">
        <div ref={scrollRef} className="hs-scroll hs-settings-scroll">
          <div className="hs-settings-content">
            <SettingsDocs.Provider value={docsOf}>{body}</SettingsDocs.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}

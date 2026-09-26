/**
 * The inner window in settings mode: a breadcrumb in the header slot the
 * chat header uses, whose parents open their pages, then one centred
 * column holding the page, or, while the search field has text, the
 * result list. Escape clears the search first and leaves the mode second.
 */
import { Fragment, useEffect, useRef, useState } from 'react';
import type { AppRecord } from '@hearthscale/contract';
import { GearGlyph, SettingsDocs, SideNarrowGlyph, SideWideGlyph, Tip } from '@hearthscale/ui';
import { rowDocs, type DocsTarget } from '../docs/targets.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { client } from '../../platform.ts';
import {
  appOfPage,
  connectorOfPage,
  connectorPage,
  crumbsOf,
  navPage,
  pageName,
  skillOfPage,
  skillPage,
  type PageNames,
} from './corePages.tsx';
import type { SettingsHit } from './search.ts';
import { AppPage } from './pages/App.tsx';
import { AppearancePage } from './pages/Appearance.tsx';
import { ConnectorsPage } from './pages/Connectors.tsx';
import { GeneralPage } from './pages/General.tsx';
import { KeybindingsPage } from './pages/Keybindings.tsx';
import { MemoryPage } from './pages/Memory.tsx';
import { PermissionsPage } from './pages/Permissions.tsx';
import { ProvidersPage } from './pages/Providers.tsx';
import { SkillsPage } from './pages/Skills.tsx';

export function SettingsView(props: {
  page: string;
  query: string;
  /** The installed apps, for their pages. */
  apps: AppRecord[];
  onAppsChanged: () => void;
  /** Opens the Marketplace on one entry. */
  onMarket: (id: string) => void;
  /** A `data-row` to scroll to and flash once the page is up. */
  reveal: string | null;
  /** The search results while the query has text; null otherwise. */
  hits: SettingsHit[] | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onPage: (page: string) => void;
  onQuery: (query: string) => void;
  onClose: () => void;
  /** Opens the documentation at a row the page documents. */
  onDocs: (target: DocsTarget) => void;
  /** Shows an app's introduction again, or with null the client's own
   *  onboarding. */
  onIntroduction: (app: string | null) => void;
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

  // The names of connectors and skills, read again on every page change,
  // so a page opened after an install or a rename names it.
  const [known, setKnown] = useState<Omit<PageNames, 'apps'>>({ connectors: [], skills: [] });
  useEffect(() => {
    void client.connectors
      .list()
      .then((list) =>
        setKnown((k) => ({
          ...k,
          connectors: list.map((c) => ({ id: c.config.id, name: c.config.name })),
        })),
      )
      .catch(() => {});
    void client.skills
      .list()
      .then((index) =>
        setKnown((k) => ({
          ...k,
          skills: index.skills.map((s) => ({
            owner: s.app ?? 'user',
            name: s.name,
            title: s.title,
          })),
        })),
      )
      .catch(() => {});
  }, [props.page]);
  const names: PageNames = {
    apps: props.apps.map((a) => ({ id: a.id, name: a.manifest.name })),
    ...known,
  };
  const docsOf = (row: string) => {
    const target = rowDocs(navPage(props.page), row);
    return target ? () => props.onDocs(target) : undefined;
  };
  const crumbs = props.hits ? [{ name: 'Search', page: props.page }] : crumbsOf(props.page, names);
  const pageApp = appOfPage(props.page);
  const appRecord = pageApp ? (props.apps.find((a) => a.id === pageApp) ?? null) : null;
  const body = props.hits ? (
    <>
      <span className="hs-settings-title">Search</span>
      <span className="hs-search-summary">
        {props.hits.length === 0
          ? `Nothing matches “${props.query.trim()}”.`
          : `${props.hits.length} result${props.hits.length === 1 ? '' : 's'} for “${props.query.trim()}”`}
      </span>
      {props.hits.map((hit) => (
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
    <GeneralPage onShowOnboarding={() => props.onIntroduction(null)} />
  ) : props.page === 'appearance' ? (
    <AppearancePage />
  ) : props.page === 'keys' ? (
    <KeybindingsPage />
  ) : props.page === 'providers' ? (
    <ProvidersPage />
  ) : props.page === 'permissions' ? (
    <PermissionsPage reveal={flash} />
  ) : props.page === 'connectors' || connectorOfPage(props.page) !== null ? (
    <ConnectorsPage
      apps={props.apps}
      openId={connectorOfPage(props.page)}
      onOpen={(id) => props.onPage(id ? connectorPage(id) : 'connectors')}
    />
  ) : props.page === 'memory' ? (
    <MemoryPage apps={props.apps} />
  ) : props.page === 'skills' || skillOfPage(props.page) !== null ? (
    <SkillsPage
      apps={props.apps}
      open={skillOfPage(props.page)}
      onOpen={(owner, name) => props.onPage(skillPage(owner, name))}
    />
  ) : appRecord ? (
    <AppPage
      key={appRecord.id}
      app={appRecord}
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
    <>
      <div className="hs-toolbar">
        <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={props.onToggleCollapsed}>
          {props.collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
          <Tip
            style={{ top: 34, left: 0 }}
            title="Toggle sidebar"
            chip={sidebarCombo ? displayCombo(sidebarCombo) : undefined}
          />
        </span>
        <span className="hs-hovbox hs-settings-home" onClick={() => props.onPage('general')}>
          <span className="hs-settings-home-mark">
            <GearGlyph size={17} />
          </span>
          <span className="hs-toolbar-label">Settings</span>
        </span>
        {crumbs.map((crumb, i) => (
          <Fragment key={`${i}|${crumb.page}`}>
            <span className="hs-breadcrumb-separator">/</span>
            {i < crumbs.length - 1 ? (
              <button
                type="button"
                className="hs-settings-crumb-link"
                onClick={() => props.onPage(crumb.page)}
              >
                {crumb.name}
              </button>
            ) : (
              <span className="hs-settings-crumb">{crumb.name}</span>
            )}
          </Fragment>
        ))}
      </div>
      <div ref={scrollRef} className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">
          <SettingsDocs.Provider value={docsOf}>{body}</SettingsDocs.Provider>
        </div>
      </div>
    </>
  );
}

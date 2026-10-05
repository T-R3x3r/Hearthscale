/**
 * What each tab of the workspace draws and says of itself: an app's own
 * surface (the view or web page it places in the rail, or its chat, its
 * page or its enable card beside its conversations), a page of the shell's
 * own (Settings, the documentation, the Marketplace, the account), a panel
 * tab's body (a browser page, files, a diff, a terminal, an app's panel,
 * view or web page), a result's view in a tab of its own, or the launcher;
 * and the mark, the names and the title its lane shows.
 */
import type { ReactNode } from 'react';
import type { AppRecord } from '@hearthscale/contract';
import {
  DocsIcon,
  GearGlyph,
  GlobeGlyph,
  MarketGlyph,
  PanelTabBody,
  PersonGlyph,
  PanelTabMark,
  survives,
  TabPicture,
  UiIcon,
  type PanelHistory,
  type TabDescriptor,
} from '@hearthscale/ui';
import { AccountView } from '../account/AccountView.tsx';
import { AppChat } from '../appChat.tsx';
import { AppMark, PanelMark } from '../AppMark.tsx';
import { Launcher } from '../chrome/Launcher.tsx';
import { SessionBlock } from '../chrome/SessionBlock.tsx';
import { useShell } from '../context.ts';
import { DocsView } from '../docs/DocsView.tsx';
import { EnableCard } from '../EnableCard.tsx';
import { MarketView } from '../market/MarketView.tsx';
import { TabModal } from '../modals.tsx';
import { dropFrom } from '../platform.ts';
import { RealmSlot } from '../RealmSlot.tsx';
import { realmKey } from '../realms.ts';
import { SettingsView } from '../settings/SettingsView.tsx';
import { ViewTab } from '../slots.tsx';
import { KeptTab } from '../transcriptViews.tsx';
import { WebSurface } from '../web.tsx';
import { shownTiles, type AppTab, type PageTab, type ShellPage, type Tab } from './model.ts';

/** What a core panel tab is called in its lane. */
const CORE_NAMES: Record<string, string> = {
  browser: 'Browser',
  files: 'Files',
  diff: 'Diff',
  terminal: 'Terminal',
};

/** The name and the mark of each page of the shell's own. */
const PAGES: Record<ShellPage['kind'], { name: string; mark: (size: number) => ReactNode }> = {
  settings: { name: 'Settings', mark: (size) => <GearGlyph size={size} /> },
  docs: { name: 'Docs', mark: (size) => <DocsIcon name="book-open-line" size={size} /> },
  market: { name: 'Marketplace', mark: (size) => <MarketGlyph size={size} /> },
  account: { name: 'Account', mark: (size) => <PersonGlyph size={size} /> },
};

/** The name an app goes by in the window. */
function appName(app: AppRecord): string {
  return app.manifest.contributes?.main?.title ?? app.manifest.name;
}

/** What a tab shows of itself in its lane and hover card. */
export function useDescriptor(): (tab: Tab) => TabDescriptor {
  const { platform, panels } = useShell();
  const { apps, sessions } = platform;
  return (tab) => {
    if (tab.kind === 'launcher') {
      return {
        app: 'New tab',
        mark: (size) => <GlobeGlyph size={size} />,
        title: 'New tab',
        surface: tab.id,
      };
    }
    if (tab.kind === 'page') {
      const { name, mark } = PAGES[tab.page.kind];
      return { app: name, mark, title: tab.title ?? name, surface: tab.id };
    }
    const record = apps.find((a) => a.id === tab.app);
    if (tab.kind === 'view') {
      const name = record ? appName(record) : tab.app;
      return {
        app: name,
        mark: (size) =>
          record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />,
        title:
          record?.manifest.capabilities?.views?.find((v) => v.id === tab.target.view)?.title ??
          name,
        surface: tab.id,
      };
    }
    if (tab.kind === 'app') {
      const name = record ? appName(record) : tab.app;
      const session = tab.session ? sessions.find((s) => s.id === tab.session) : undefined;
      const chat =
        record?.manifest.contributes?.main?.kind === 'chat' && !surfaceOf(record, 'rail');
      const own = (size: number) =>
        record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />;
      return {
        app: name,
        mark: (size) =>
          tab.icon ? <TabPicture src={tab.icon} size={size} fallback={own(size)} /> : own(size),
        title: tab.title ?? session?.title ?? (chat ? 'New session' : name),
        surface: tab.id,
      };
    }
    const { panel } = tab;
    const owner = panel.kind === 'app' ? panel.app?.app : null;
    const ownerRecord = owner ? apps.find((a) => a.id === owner) : undefined;
    const target = panel.app;
    const own = (size: number) =>
      panel.kind === 'app' && target && ownerRecord ? (
        <PanelMark app={ownerRecord} panel={target.panel} size={size} />
      ) : (
        <PanelTabMark tab={panel} source={panels.sourceFor(tab.app)} size={size} />
      );
    const mark = (size: number) =>
      panel.kind === 'app' && panel.icon ? (
        <TabPicture src={panel.icon} size={size} fallback={own(size)} />
      ) : (
        own(size)
      );
    return {
      app: CORE_NAMES[panel.kind] ?? (ownerRecord ? appName(ownerRecord) : (owner ?? tab.app)),
      mark,
      title: panel.title,
      surface: tab.id,
      ...(panel.driven && { driven: true }),
    };
  };
}

/** The surface of an app, a view or a web page, by its id, where the app
 *  places it. */
function surfaceOf(app: AppRecord | undefined, placement: 'rail' | 'tab', id?: string) {
  return (
    app?.manifest.surfaces?.find(
      (s) => s.placements.includes(placement) && (id === undefined || s.id === id),
    ) ?? null
  );
}

/** Whether a tab's surface loads again with its state: a view of a usable
 *  app, which keeps the state it saved, or its web page, which keeps its
 *  address. */
export function reloadable(tab: Tab, apps: AppRecord[]): boolean {
  const usable = (id: string | undefined) =>
    apps.find((a) => a.id === id && a.state === 'enabled' && a.available);
  if (tab.kind === 'view') return usable(tab.app) !== undefined;
  if (tab.kind === 'app') return surfaceOf(usable(tab.app), 'rail') !== null;
  if (tab.kind !== 'panel' || tab.panel.kind !== 'app' || !tab.panel.app) return false;
  const { app, panel } = tab.panel.app;
  return surfaceOf(usable(app), 'tab', panel) !== null;
}

/** An app's own surface in a tab: the view or web page it places in the
 *  rail, which draws all of the tab; or, beside the app's conversations,
 *  its chat, its page in a realm guest, or its enable card until it is
 *  usable. */
function AppSurface({ tab, front }: { tab: AppTab; front: boolean }) {
  const shell = useShell();
  const { apps, refreshApps } = shell.platform;
  const record = apps.find((a) => a.id === tab.app);
  if (!record) return null;
  const usable = record.state === 'enabled' && record.available;
  const kind = record.manifest.contributes?.main?.kind;
  const rail = surfaceOf(record, 'rail');
  if (usable && rail?.kind === 'view') {
    return <ViewTab tab={tab.id} app={record} surface={rail.id} front={front} path={tab.path} />;
  }
  if (usable && rail?.kind === 'web') {
    return <WebSurface tab={tab.id} app={record.id} entry={rail.entry} panel={false} />;
  }
  return (
    <div className="hs-app-surface">
      <SessionBlock app={tab.app} tab={tab.id} />
      {usable && kind === 'chat' ? (
        <ChatSurface tab={tab} app={record} />
      ) : usable && kind === 'own' ? (
        <PageSurface tab={tab} app={record} front={front} />
      ) : (
        <div className="hs-main-view">
          <EnableCard
            key={record.id}
            app={record}
            apps={apps}
            onEnabled={() => void refreshApps()}
          />
        </div>
      )}
    </div>
  );
}

/** An app's chat on the conversation its tab shows. */
function ChatSurface({ tab, app }: { tab: AppTab; app: AppRecord }) {
  const { sessions, workspace } = useShell();
  return (
    <div className="hs-main-view">
      <AppChat
        tab={tab.id}
        app={app}
        session={tab.session}
        {...(tab.project && { project: tab.project })}
        current={workspace.current?.id === tab.id}
        onSession={(session) => workspace.showSession(tab.id, session)}
        onOpenSession={sessions.openSession}
      />
    </div>
  );
}

/** An own app's page in a realm guest, on the conversation its tab shows
 *  while the tab is in front; only then does a conversation the page
 *  opens move the tab. */
function PageSurface({ tab, app, front }: { tab: AppTab; app: AppRecord; front: boolean }) {
  const { platform, sessions, realms, panels, asks } = useShell();
  const { apps, daemonUrl } = platform;
  const { dockOf, setAnchored } = asks;
  const docked = front ? dockOf(tab.id, tab.session) : null;
  if (!daemonUrl) return null;
  return (
    <div className="hs-main-view">
      <RealmSlot
        key={`${realmKey(daemonUrl, app.id, apps)}:${tab.id}`}
        url={daemonUrl}
        app={app.id}
        slot={{ kind: 'main', ...(front && { session: tab.session }) }}
        shown={front}
        appearance={panels.guestAppearance}
        onSession={(session) => {
          if (front) sessions.realmSession(tab.id, app.id, session);
        }}
        onOpenLink={(url) => panels.chatLive.current.openLink(url)}
        {...realms.realmHost(app.id)}
        extensions={panels.views.extensions}
        dock={docked?.dock ? (movedAt) => dockOf(tab.id, tab.session, [], movedAt).dock : null}
        answerText={docked?.answerText}
        onAnchor={(placed) =>
          setAnchored((held) =>
            placed === held.has(app.id)
              ? held
              : placed
                ? new Set(held).add(app.id)
                : dropFrom(held, app.id),
          )
        }
      />
    </div>
  );
}

/** A page of the shell's own at the place its tab names; it names that
 *  place in its tab. `front` is whether it is in front of its tile. */
function ShellPageSurface({ tab, front }: { tab: PageTab; front: boolean }) {
  const { platform, pages, workspace, walk, frame, commands } = useShell();
  const { apps, refreshApps, subscribeTurn } = platform;
  const { page } = tab;
  const title = (name: string) => workspace.titlePage(tab.id, name);
  const external = (url: string) => void window.hearthscale.openExternal(url);
  switch (page.kind) {
    case 'settings': {
      const focused = shownTiles(workspace.state).find((t) => t.id === workspace.focus);
      return (
        <SettingsView
          page={page.page}
          apps={apps}
          onAppsChanged={() => void refreshApps()}
          onMarket={(id) => pages.openMarket(id)}
          subscribe={subscribeTurn}
          folded={frame.collapsed}
          keyed={focused?.active === tab.id}
          onPage={(at) => workspace.setPage(tab.id, { kind: 'settings', page: at })}
          onTitle={title}
          onDocs={pages.openDocs}
          onIntroduction={(app) => walk.setWalk({ app })}
        />
      );
    }
    case 'docs':
      return (
        <DocsView
          manifest={pages.manifest}
          onRetry={pages.readManifest}
          slug={page.slug}
          hash={page.hash}
          onPage={(slug, hash) => workspace.setPage(tab.id, { kind: 'docs', slug, hash })}
          onTitle={title}
          onExternal={external}
          askIn={pages.askIn}
          onAsk={(app, text) => commands.openPrompt.current(text, app)}
        />
      );
    case 'market':
      return (
        <MarketView
          apps={apps}
          openId={page.id}
          onOpen={(id) => workspace.setPage(tab.id, { kind: 'market', id })}
          onTitle={title}
          onExternal={external}
          onSettings={(at) => pages.openSettings(at)}
        />
      );
    case 'account':
      return <AccountView front={front} />;
  }
}

/** A panel tab's body, read through the grants of the app it belongs to;
 *  what it hands to a composer goes to the conversation on screen. */
function PanelSurface({
  tab,
  front,
  history,
}: {
  tab: Extract<Tab, { kind: 'panel' }>;
  front: boolean;
  history: (h: PanelHistory | null) => void;
}) {
  const { platform, memory, panels, menus, workspace, realms } = useShell();
  const { apps, daemonUrl } = platform;
  const { panel } = tab;
  if (panel.kind === 'app') {
    const target = panel.app;
    const owner = apps.find((a) => a.id === target?.app && a.state === 'enabled' && a.available);
    const surface = target && surfaceOf(owner, 'tab', target.panel);
    if (owner && surface?.kind === 'view') {
      return (
        <ViewTab
          tab={tab.id}
          app={owner}
          surface={surface.id}
          front={front}
          file={target?.file}
          path={target?.path}
        />
      );
    }
    if (owner && surface?.kind === 'web') {
      return <WebSurface tab={tab.id} app={owner.id} entry={surface.entry} panel />;
    }
    const placed = apps
      .find((a) => a.id === target?.app && a.state === 'enabled' && a.available)
      ?.manifest.contributes?.panels?.some((p) => p.id === target?.panel);
    if (!target || !placed || !daemonUrl) {
      return (
        <div className="hs-rview hs-panel-unavailable">This panel is no longer placed here.</div>
      );
    }
    return (
      <div className="hs-rview hs-panel-app">
        <RealmSlot
          key={`${realmKey(daemonUrl, target.app, apps)}:${tab.id}`}
          url={daemonUrl}
          app={target.app}
          slot={{ kind: 'panel', id: target.panel, ...(target.key && { key: target.key }) }}
          shown={front}
          appearance={panels.guestAppearance}
          onOpenLink={(url) => panels.chatLive.current.openLink(url)}
          {...realms.realmHost(target.app)}
          extensions={panels.views.extensions}
        />
      </div>
    );
  }
  return (
    <PanelTabBody
      tab={panel}
      shown={front}
      source={panels.sourceFor(tab.app)}
      onPatch={(patch) => workspace.patchPanel(tab.id, patch)}
      onNewTab={() =>
        workspace.openBy(tab.id, {
          kind: 'panel',
          app: tab.app,
          panel: { kind: 'browser', title: 'New tab' },
        })
      }
      onHistory={history}
      onAttach={memory.attachFromPanel}
      onFileMenu={(path, e) => menus.openMenu('file', path, e)}
      onQuote={(shell, text) =>
        memory.addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
      }
      onComment={(comment) => memory.addToShelf([{ kind: 'comment', comment }])}
      onPatchRead={(diff, patch) =>
        memory.patchShelfOf(memory.memKey, (items) => {
          const kept = items.filter(
            (i) => i.kind !== 'comment' || survives(patch, diff, i.comment),
          );
          return kept.length === items.length ? items : kept;
        })
      }
    />
  );
}

/** What a tab draws, over it the modal it holds, and over both the
 *  requests that float over its tile: `front` is whether it is in front of
 *  its tile. */
export function TabSurface({
  tab,
  front,
  history,
}: {
  tab: Tab;
  front: boolean;
  history: (h: PanelHistory | null) => void;
}) {
  const { asks } = useShell();
  return (
    <>
      {tab.kind === 'launcher' ? (
        <Launcher tab={tab.id} />
      ) : tab.kind === 'view' ? (
        <KeptTab tab={tab} />
      ) : tab.kind === 'app' ? (
        <AppSurface tab={tab} front={front} />
      ) : tab.kind === 'page' ? (
        <ShellPageSurface tab={tab} front={front} />
      ) : (
        <PanelSurface tab={tab} front={front} history={history} />
      )}
      <TabModal tab={tab.id} />
      {front && asks.floatOver(tab.id)}
    </>
  );
}

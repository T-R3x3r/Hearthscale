/**
 * What each tab of the workspace draws and says of itself: an app's own
 * surface (the view or web page it places in the rail, or the chat of a
 * conversation of an app that places none, or its enable card), a page of
 * the shell's own (Settings, the documentation, the Marketplace, the
 * account), a view or web page an app places in a tab, a result's view in
 * a tab of its own, the view of a quick action's result, the person's own
 * shell, or the launcher; and the mark, the names and the title its lane
 * shows.
 */
import { memo, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { AppRecord } from '@hearthscale/contract';
import {
  baseName,
  GearGlyph,
  GlobeGlyph,
  HelpGlyph,
  LiveTerminal,
  MarketGlyph,
  PersonGlyph,
  TabPicture,
  TerminalGlyph,
  UiIcon,
  ViewFrame,
  type TabDescriptor,
} from '@hearthscale/ui';
import { AccountView } from '../account/AccountView.tsx';
import { AppChat } from '../appChat.tsx';
import { AppMark, SurfaceMark } from '../AppMark.tsx';
import { Launcher } from '../chrome/Launcher.tsx';
import { useShell } from '../context.ts';
import { DocsView } from '../docs/DocsView.tsx';
import { EnableCard } from '../EnableCard.tsx';
import { MarketView } from '../market/MarketView.tsx';
import { TabModal } from '../modals.tsx';
import { appTabTitle, appTitle, railSurface } from '../platform.ts';
import { appOfPage } from '../settings/corePages.tsx';
import { SettingsView } from '../settings/SettingsView.tsx';
import { ViewTab } from '../slots.tsx';
import { KeptTab } from '../transcriptViews.tsx';
import { WebSurface } from '../web.tsx';
import { useTabPlaces, type TabHistory } from './history.ts';
import { widgetStateOf } from './widgetState.ts';
import {
  shownTiles,
  type AppTab,
  type PageTab,
  type ResultTab,
  type ShellPage,
  type SurfaceTab,
  type Tab,
  type TerminalTab,
} from './model.ts';

/** The name and the mark of each page of the shell's own. */
const PAGES: Record<ShellPage['kind'], { name: string; mark: (size: number) => ReactNode }> = {
  settings: { name: 'Settings', mark: (size) => <GearGlyph size={size} /> },
  docs: { name: 'Docs', mark: (size) => <HelpGlyph size={size} /> },
  market: { name: 'Marketplace', mark: (size) => <MarketGlyph size={size} /> },
  account: { name: 'Account', mark: (size) => <PersonGlyph size={size} /> },
};

/** A tab's mark: the picture its view named, over the mark of its app's
 *  surface or of its app, or over the plain app mark for an app the
 *  catalogue does not hold. */
function tabMark(icon: string | undefined, record: AppRecord | undefined, surface?: string) {
  return (size: number) => {
    const own = !record ? (
      <UiIcon name="app" size={size} />
    ) : surface === undefined ? (
      <AppMark app={record} size={size} />
    ) : (
      <SurfaceMark app={record} surface={surface} size={size} />
    );
    return icon ? <TabPicture src={icon} size={size} fallback={own} /> : own;
  };
}

/** What a tab shows of itself in its lane and hover card. */
export function useDescriptor(): (tab: Tab) => TabDescriptor {
  const { platform } = useShell();
  const { apps, sessions } = platform;
  return (tab) => {
    if (tab.kind === 'launcher') {
      return {
        app: 'New tab',
        mark: (size) => <GlobeGlyph size={size} />,
        title: 'New tab',
        surface: tab.id,
        blank: true,
      };
    }
    if (tab.kind === 'terminal') {
      return {
        app: 'Terminal',
        mark: (size) => <TerminalGlyph size={size} />,
        title: baseName(tab.cwd),
        surface: tab.id,
      };
    }
    if (tab.kind === 'page') {
      const { name, mark } = PAGES[tab.page.kind];
      const title = tab.title ?? name;
      const label = stripLabel(tab.page, title);
      return { app: name, mark, title, ...(label && { label }), surface: tab.id };
    }
    const record = apps.find((a) => a.id === tab.app);
    if (tab.kind === 'view' || tab.kind === 'result') {
      const name = record ? appTitle(record) : tab.app;
      return {
        app: name,
        mark: tabMark(tab.icon, record),
        title:
          tab.title ??
          record?.manifest.surfaces?.find((s) => s.id === tab.target.view)?.title ??
          name,
        surface: tab.id,
      };
    }
    if (tab.kind === 'app') {
      return {
        app: record ? appTitle(record) : tab.app,
        mark: tabMark(tab.icon, record),
        title: appTabTitle(tab, record, sessions),
        surface: tab.id,
        ...(tab.driven && { driven: true }),
      };
    }
    return {
      app: record ? appTitle(record) : tab.app,
      mark: tabMark(tab.icon, record, tab.surface),
      title: tab.title,
      surface: tab.id,
      ...(tab.driven && { driven: true }),
    };
  };
}

/** A page tab's name in a strip where its place is named after an app:
 *  an app's settings page and a listing name the page with it, so neither
 *  reads as the app's own tab. */
function stripLabel(page: ShellPage, title: string): string | undefined {
  if (page.kind === 'settings' && appOfPage(page.page) !== null) return `${title} settings`;
  if (page.kind === 'market' && page.id !== null) return `${title} in the Marketplace`;
  return undefined;
}

/** The surface of an app, a view or a web page, by its id, where the app
 *  places it in a tab. */
function tabSurface(app: AppRecord | undefined, id: string) {
  return app?.manifest.surfaces?.find((s) => s.placements.includes('tab') && s.id === id) ?? null;
}

/** Whether a tab's surface loads again with its state: a view of a usable
 *  app, which keeps the state it saved, or its web page, which keeps its
 *  address. */
export function reloadable(tab: Tab, apps: AppRecord[]): boolean {
  const usable = (id: string | undefined) =>
    apps.find((a) => a.id === id && a.state === 'enabled' && a.available);
  if (tab.kind === 'view' || tab.kind === 'result') return usable(tab.app) !== undefined;
  if (tab.kind === 'app') {
    const app = usable(tab.app);
    return app !== undefined && railSurface(app) !== null;
  }
  if (tab.kind !== 'surface') return false;
  return tabSurface(usable(tab.app), tab.surface) !== null;
}

/** An app's own surface in a tab: the view or web page it places in the
 *  rail, which draws all of the tab; or, for an app that places none, the
 *  chat of its agent on the conversation a notification, a run or a link
 *  opened; or its enable card until it is usable. */
function AppSurface({
  tab,
  front,
  history,
}: {
  tab: AppTab;
  front: boolean;
  history: (h: TabHistory | null) => void;
}) {
  const shell = useShell();
  const { apps, refreshApps } = shell.platform;
  const record = apps.find((a) => a.id === tab.app);
  if (!record) return null;
  const usable = record.state === 'enabled' && record.available;
  const rail = railSurface(record);
  if (usable && rail?.kind === 'view') {
    return (
      <ViewTab tab={tab.id} app={record} surface={rail.id} history={history} path={tab.path} />
    );
  }
  if (usable && rail?.kind === 'web') {
    return <WebSurface tab={tab.id} app={record.id} entry={rail.entry} />;
  }
  return (
    <div className="hs-app-surface">
      {usable && record.manifest.agent ? (
        <ChatSurface tab={tab} app={record} history={history} />
      ) : (
        <div className="hs-main-view">
          <EnableCard
            key={record.id}
            app={record}
            apps={apps}
            front={front}
            onEnabled={() => void refreshApps()}
          />
        </div>
      )}
    </div>
  );
}

/** An app's chat on the conversation its tab shows. */
function ChatSurface({
  tab,
  app,
  history,
}: {
  tab: AppTab;
  app: AppRecord;
  history: (h: TabHistory | null) => void;
}) {
  const { sessions, workspace } = useShell();
  useTabPlaces(tab.session, (session) => workspace.showSession(tab.id, session, true), history);
  return (
    <div className="hs-main-view">
      <AppChat
        tab={tab.id}
        app={app}
        session={tab.session}
        current={workspace.current?.id === tab.id}
        onSession={async (session) => {
          // The tab shows the new conversation, and the platform hears so,
          // before its first message starts a turn.
          flushSync(() => workspace.showSession(tab.id, session));
          await workspace.reported();
        }}
        onOpenSession={sessions.openSession}
      />
    </div>
  );
}

/** A page of the shell's own at the place its tab names; it names that
 *  place in its tab. `front` is whether it is in front of its tile. */
function ShellPageSurface({
  tab,
  front,
  history,
}: {
  tab: PageTab;
  front: boolean;
  history: (h: TabHistory | null) => void;
}) {
  const { platform, pages, workspace, walk, frame, commands } = useShell();
  const { apps, refreshApps, subscribeTurn } = platform;
  const { page } = tab;
  useTabPlaces(page, (at) => workspace.setPage(tab.id, at), history);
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

/** A view or a web page an app places in a tab, while the app is usable
 *  and still places it there. */
function PlacedSurface({
  tab,
  history,
}: {
  tab: SurfaceTab;
  history: (h: TabHistory | null) => void;
}) {
  const { apps } = useShell().platform;
  const owner = apps.find((a) => a.id === tab.app && a.state === 'enabled' && a.available);
  const surface = tabSurface(owner, tab.surface);
  if (owner && surface?.kind === 'view') {
    return (
      <ViewTab
        tab={tab.id}
        app={owner}
        surface={surface.id}
        history={history}
        file={tab.file}
        path={tab.path}
      />
    );
  }
  if (owner && surface?.kind === 'web') {
    return <WebSurface tab={tab.id} app={owner.id} entry={surface.entry} named />;
  }
  return <div className="hs-rview hs-panel-unavailable">This tab is no longer placed here.</div>;
}

/** The view of a result a quick action answered, in its tab: it fills
 *  the tab, keeps its state, opens its app's modals over the tab, and
 *  names the tab. */
function ResultSurface({ tab }: { tab: ResultTab }) {
  const { panels, modals, workspace } = useShell();
  return (
    <div className="hs-main-view">
      <ViewFrame
        target={tab.target}
        source={panels.views}
        widgetState={widgetStateOf(`tab:${tab.id}`)}
        modal={{ open: (view, input) => modals.openSurface(tab.id, tab.app, view, input) }}
        naming={(change) => workspace.nameView(tab.id, change)}
      />
    </div>
  );
}

/** The person's own shell in its tab: the window opens it in the tab's
 *  folder, or attaches to the one already open under the tab's id. */
function TerminalSurface({ tab }: { tab: TerminalTab }) {
  const { panels, memory } = useShell();
  return (
    <LiveTerminal
      id={tab.id}
      cwd={tab.cwd}
      source={panels.terminalSource()}
      onQuote={(shell, text) =>
        memory.addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
      }
    />
  );
}

/** What a tab draws, over it the modal it holds, and over both the
 *  requests that float over its tile: `front` is whether it is in front of
 *  its tile. */
/** A tab's surface. It draws again only for a change of its own tab, of
 *  its place in front, or of the shell, never for a change of the lanes,
 *  such as a hover card's new picture. */
export const TabSurface = memo(function TabSurface({
  tab,
  front,
  history,
}: {
  tab: Tab;
  front: boolean;
  history: (h: TabHistory | null) => void;
}) {
  const { asks } = useShell();
  return (
    <>
      {tab.kind === 'launcher' ? (
        <Launcher tab={tab.id} />
      ) : tab.kind === 'view' ? (
        <KeptTab tab={tab} />
      ) : tab.kind === 'result' ? (
        <ResultSurface tab={tab} />
      ) : tab.kind === 'app' ? (
        <AppSurface tab={tab} front={front} history={history} />
      ) : tab.kind === 'page' ? (
        <ShellPageSurface tab={tab} front={front} history={history} />
      ) : tab.kind === 'terminal' ? (
        <TerminalSurface tab={tab} />
      ) : (
        <PlacedSurface tab={tab} history={history} />
      )}
      <TabModal tab={tab.id} />
      {front && asks.floatOver(tab.id)}
    </>
  );
});

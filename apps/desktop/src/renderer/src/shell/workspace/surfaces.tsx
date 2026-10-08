/**
 * What each tab of the workspace draws and says of itself: an app's own
 * surface (the view or web page it places in the rail, or the chat of a
 * conversation of an app that places none, or its enable card), a page of
 * the shell's own (Settings, the documentation, the Marketplace, the
 * account), a view or web page an app places in a tab, a result's view in
 * a tab of its own, the view of a quick action's result, or the launcher;
 * and the mark, the names and the title its lane shows.
 */
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { AppRecord } from '@hearthscale/contract';
import {
  DocsIcon,
  GearGlyph,
  GlobeGlyph,
  MarketGlyph,
  PersonGlyph,
  TabPicture,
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
import { appTitle } from '../platform.ts';
import { SettingsView } from '../settings/SettingsView.tsx';
import { ViewTab } from '../slots.tsx';
import { KeptTab } from '../transcriptViews.tsx';
import { WebSurface } from '../web.tsx';
import type { TabHistory } from './history.ts';
import { widgetStateOf } from './widgetState.ts';
import {
  shownTiles,
  type AppTab,
  type PageTab,
  type ResultTab,
  type ShellPage,
  type SurfaceTab,
  type Tab,
} from './model.ts';

/** The name and the mark of each page of the shell's own. */
const PAGES: Record<ShellPage['kind'], { name: string; mark: (size: number) => ReactNode }> = {
  settings: { name: 'Settings', mark: (size) => <GearGlyph size={size} /> },
  docs: { name: 'Docs', mark: (size) => <DocsIcon name="book-open-line" size={size} /> },
  market: { name: 'Marketplace', mark: (size) => <MarketGlyph size={size} /> },
  account: { name: 'Account', mark: (size) => <PersonGlyph size={size} /> },
};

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
      };
    }
    if (tab.kind === 'page') {
      const { name, mark } = PAGES[tab.page.kind];
      return { app: name, mark, title: tab.title ?? name, surface: tab.id };
    }
    const record = apps.find((a) => a.id === tab.app);
    if (tab.kind === 'view' || tab.kind === 'result') {
      const name = record ? appTitle(record) : tab.app;
      const own = (size: number) =>
        record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />;
      return {
        app: name,
        mark: (size) =>
          tab.icon ? <TabPicture src={tab.icon} size={size} fallback={own(size)} /> : own(size),
        title:
          tab.title ??
          record?.manifest.surfaces?.find((s) => s.id === tab.target.view)?.title ??
          name,
        surface: tab.id,
      };
    }
    if (tab.kind === 'app') {
      const name = record ? appTitle(record) : tab.app;
      const session = tab.session ? sessions.find((s) => s.id === tab.session) : undefined;
      const chat = record?.manifest.agent !== undefined && !surfaceOf(record, 'rail');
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
    const own = (size: number) =>
      record ? (
        <SurfaceMark app={record} surface={tab.surface} size={size} />
      ) : (
        <UiIcon name="app" size={size} />
      );
    return {
      app: record ? appTitle(record) : tab.app,
      mark: (size) =>
        tab.icon ? <TabPicture src={tab.icon} size={size} fallback={own(size)} /> : own(size),
      title: tab.title,
      surface: tab.id,
      ...(tab.driven && { driven: true }),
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
  if (tab.kind === 'view' || tab.kind === 'result') return usable(tab.app) !== undefined;
  if (tab.kind === 'app') return surfaceOf(usable(tab.app), 'rail') !== null;
  if (tab.kind !== 'surface') return false;
  return surfaceOf(usable(tab.app), 'tab', tab.surface) !== null;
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
  const rail = surfaceOf(record, 'rail');
  if (usable && rail?.kind === 'view') {
    return (
      <ViewTab
        tab={tab.id}
        app={record}
        surface={rail.id}
        front={front}
        history={history}
        path={tab.path}
      />
    );
  }
  if (usable && rail?.kind === 'web') {
    return <WebSurface tab={tab.id} app={record.id} entry={rail.entry} />;
  }
  return (
    <div className="hs-app-surface">
      {usable && record.manifest.agent ? (
        <ChatSurface tab={tab} app={record} />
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

/** A view or a web page an app places in a tab, while the app is usable
 *  and still places it there. */
function PlacedSurface({
  tab,
  front,
  history,
}: {
  tab: SurfaceTab;
  front: boolean;
  history: (h: TabHistory | null) => void;
}) {
  const { apps } = useShell().platform;
  const owner = apps.find((a) => a.id === tab.app && a.state === 'enabled' && a.available);
  const surface = surfaceOf(owner, 'tab', tab.surface);
  if (owner && surface?.kind === 'view') {
    return (
      <ViewTab
        tab={tab.id}
        app={owner}
        surface={surface.id}
        front={front}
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
        <ShellPageSurface tab={tab} front={front} />
      ) : (
        <PlacedSurface tab={tab} front={front} history={history} />
      )}
      <TabModal tab={tab.id} />
      {front && asks.floatOver(tab.id)}
    </>
  );
}

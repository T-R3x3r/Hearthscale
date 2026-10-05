/**
 * What each tab of the workspace draws and says of itself: an app's own
 * surface (its chat, its page or its enable card) beside its conversations,
 * a panel tab's body (a browser page, files, a diff, a terminal, a view,
 * an app's panel), or the launcher; and the mark, the names and the title
 * its lane shows.
 */
import type { AppRecord } from '@hearthscale/contract';
import {
  Chat,
  GlobeGlyph,
  ModelPicker,
  PanelTabBody,
  PanelTabMark,
  PermissionLevelControl,
  survives,
  UiIcon,
  ViewFrame,
  type PanelHistory,
  type TabDescriptor,
} from '@hearthscale/ui';
import { AppMark, PanelMark } from '../AppMark.tsx';
import { Launcher } from '../chrome/Launcher.tsx';
import { SessionBlock } from '../chrome/SessionBlock.tsx';
import { useShell } from '../context.ts';
import { EnableCard } from '../EnableCard.tsx';
import { keyOf } from '../memory.ts';
import { dropFrom } from '../platform.ts';
import { RealmSlot } from '../RealmSlot.tsx';
import { realmKey } from '../realms.ts';
import { chatRecords } from '../records.ts';
import type { AppTab, Tab } from './model.ts';

/** What a core panel tab is called in its lane. */
const CORE_NAMES: Record<string, string> = {
  browser: 'Browser',
  files: 'Files',
  diff: 'Diff',
  terminal: 'Terminal',
};

/** The name an app goes by in the window. */
export function appName(app: AppRecord): string {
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
    const record = apps.find((a) => a.id === tab.app);
    if (tab.kind === 'app') {
      const name = record ? appName(record) : tab.app;
      const session = tab.session ? sessions.find((s) => s.id === tab.session) : undefined;
      const chat = record?.manifest.contributes?.main?.kind === 'chat';
      return {
        app: name,
        mark: (size) =>
          record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />,
        title: session?.title ?? (chat ? 'New session' : name),
        surface: tab.id,
      };
    }
    const { panel } = tab;
    const owner =
      panel.kind === 'app' ? panel.app?.app : panel.kind === 'view' ? panel.view?.app : null;
    const ownerRecord = owner ? apps.find((a) => a.id === owner) : undefined;
    const target = panel.app;
    const mark = (size: number) =>
      panel.kind === 'app' && target && ownerRecord ? (
        <PanelMark app={ownerRecord} panel={target.panel} size={size} />
      ) : panel.kind === 'view' && ownerRecord ? (
        <AppMark app={ownerRecord} size={size} />
      ) : (
        <PanelTabMark tab={panel} source={panels.sourceFor(tab.app)} size={size} />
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

/** An app's own surface in a tab, beside the app's conversations: its
 *  chat, its page in a realm guest, or its enable card until it is
 *  usable. */
function AppSurface({ tab, front }: { tab: AppTab; front: boolean }) {
  const shell = useShell();
  const { apps, refreshApps } = shell.platform;
  const record = apps.find((a) => a.id === tab.app);
  if (!record) return null;
  const usable = record.state === 'enabled' && record.available;
  const kind = record.manifest.contributes?.main?.kind;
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

/** An app's chat on one of its conversations. The requests, the model's
 *  load, a refused level change and the model picker dock on the chat of
 *  the conversation on screen. */
function ChatSurface({ tab, app }: { tab: AppTab; app: AppRecord }) {
  const { platform, sessions, memory, composer, chat, asks, workspace } = useShell();
  const { levels, daemon, models, serverStarting, sessions: rows } = platform;
  const current = workspace.current?.id === tab.id;
  const key = keyOf(tab);
  const held = memory.memory[key] ?? {};
  const { setAppLevel, shownRefused, waiting, pickerKinds, pickModel } = composer;
  const project = !tab.session && tab.project ? tab.project : null;
  const destination = project ? platform.projects.find((p) => p.id === project)?.name : undefined;
  const forkSource = rows.find((s) => s.id === tab.session)?.forkedFrom;
  const forkedFrom = current
    ? sessions.forkedFrom
    : forkSource
      ? rows.find((s) => s.id === forkSource)?.title
      : undefined;
  return (
    <div className="hs-main-view">
      <Chat
        sessionId={tab.session}
        source={chat.source}
        ensureSession={() => memory.ensureSessionOf(tab)}
        app={tab.app}
        {...(project && { project, ...(destination && { destination }) })}
        draft={held.draft ?? null}
        onDraftChange={(draft) => memory.setDraftOf(key, draft)}
        quiet={!current}
        shelf={held.shelf ?? []}
        onShelfChange={(items) => memory.patchShelfOf(key, () => items)}
        {...(current && { dock: asks.chatDock })}
        answering={current && asks.dockedAsks.length > 0}
        {...(current && asks.chatWords && { answerText: asks.chatWords })}
        greeting={chat.greeting}
        {...(current && waiting && { waiting })}
        stopped={daemon?.kind === 'stopped'}
        {...(forkedFrom && { forkedFrom })}
        onOpenSession={sessions.openSession}
        records={chatRecords}
        {...(current &&
          pickerKinds.length > 0 &&
          models && {
            composerModels: (
              <ModelPicker
                kinds={pickerKinds}
                providers={models.providers}
                {...(serverStarting && { waiting: 'Starting the Server…' })}
                onPick={pickModel}
              />
            ),
          })}
        {...(app.manifest.agent &&
          levels && {
            composerLeading: (
              <PermissionLevelControl
                scope="app"
                plain
                dir="up"
                appName={app.manifest.name}
                level={levels.apps[app.id] ?? null}
                inForce={levels.apps[app.id] ?? levels.global}
                {...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable })}
                onChange={(next) => setAppLevel(app.id, next)}
              />
            ),
            ...(current && shownRefused?.app === app.id && { levelRefused: shownRefused.words }),
          })}
      />
    </div>
  );
}

/** An own app's page in a realm guest, on the conversation its tab shows
 *  while the tab is in front; only then does a conversation the page
 *  opens move the tab. */
function PageSurface({ tab, app, front }: { tab: AppTab; app: AppRecord; front: boolean }) {
  const { platform, sessions, realms, panels, asks, workspace } = useShell();
  const { apps, daemonUrl } = platform;
  const { anchoredAsks, askPanel, wordsFor, setAnchored } = asks;
  const current = workspace.current?.id === tab.id;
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
        onOpenView={panels.openViewStable}
        onOpenLink={(url) => panels.chatLive.current.openLink(url)}
        {...realms.realmHost(app.id)}
        dock={
          current && anchoredAsks.length > 0
            ? (movedAt) => askPanel(anchoredAsks, 'docked', movedAt)
            : null
        }
        answerText={current ? wordsFor(anchoredAsks) : undefined}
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
  if (panel.kind === 'view') {
    return panel.view ? (
      <div className="hs-rview hs-panel-app">
        <ViewFrame target={panel.view} source={panels.views} mode="panel" />
      </div>
    ) : null;
  }
  if (panel.kind === 'app') {
    const target = panel.app;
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
          onOpenView={panels.openViewStable}
          onOpenLink={(url) => panels.chatLive.current.openLink(url)}
          {...realms.realmHost(target.app)}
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

/** What a tab draws: `front` is whether it is in front of its tile. */
export function TabSurface({
  tab,
  front,
  history,
}: {
  tab: Tab;
  front: boolean;
  history: (h: PanelHistory | null) => void;
}) {
  if (tab.kind === 'launcher') return <Launcher tab={tab.id} />;
  if (tab.kind === 'app') return <AppSurface tab={tab} front={front} />;
  return <PanelSurface tab={tab} front={front} history={history} />;
}

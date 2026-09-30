/**
 * The shell: one continuous frosted-glass sheet (grab bar + sidebar) over
 * the colour-blob layer, with the solid inner window floating on it. Owns
 * the app-level state (apps, sessions, selection, menus, the draft per
 * session) and the one event stream every part feeds from.
 *
 * `.hs-shell-frame` has exactly two in-flow children, the title bar and the
 * frame body. Every other layer is absolute or fixed, or lives inside the
 * inner window, so nothing can push the layout down.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  loadingWords,
  perScheme,
  type AppRecord,
  type Ask,
  type AskAnswer,
  type EffectiveModel,
  type LevelState,
  type PermissionLevel,
  type ModelKind,
  type ModelsAnswer,
  type ProjectRecord,
  type PlatformEvent,
  type Session,
  type VcsRepo,
  mediaTypeOf,
  openingExtension,
} from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  anchorFrom,
  ArchiveGlyph,
  AskPanel,
  AttachPlusGlyph,
  askTitle,
  BrowserPages,
  Button,
  Card,
  Chat,
  createPageHost,
  DocGlyph,
  FolderGlyph,
  GearGlyph,
  ForkGlyph,
  instanceTab,
  MDivider,
  MenuSurface,
  MItem,
  ModelPicker,
  newTabId,
  Panel,
  PANEL_DEFAULT,
  parsePatch,
  PanelClosedGlyph,
  PanelOpenGlyph,
  PencilGlyph,
  PermissionLevelControl,
  PinGlyph,
  ProjectGlyph,
  RestartGlyph,
  serviceOf,
  ShellConfirm,
  ShellTextSheet,
  shelfKey,
  SidebarToggle,
  SuggestionDrawer,
  survives,
  textDraft,
  Tip,
  TrashGlyph,
  type AppPanel,
  type ChatDraft,
  type ChatSource,
  type MenuAnchor,
  type ModelPickerKind,
  type PanelSource,
  type PanelChange,
  type PanelState,
  type PanelTab,
  type ShelfItem,
  type ViewMode,
  type ViewSource,
  type ViewTarget,
  UiIcon,
  useScheme,
  ViewFrame,
  ViewSheet,
} from '@hearthscale/ui';
import { useAppearance, useGuestAppearance } from '../appearance.tsx';
import { client } from '../platform.ts';
import { PlatformEvents } from '../events.ts';
import { PREVIEW_PARTITION } from '../../../shared/preview.ts';
import { AppMark, PanelMark } from './AppMark.tsx';
import { browserSignIn } from './sign-in.ts';
import { problemWords } from './words.ts';
import { QuitSheet } from './QuitSheet.tsx';
import { appPicture } from './appPicture.ts';
import { attachHeld, pickFiles, takeFiles, takePaths } from './attach.ts';
import { EnableCard } from './EnableCard.tsx';
import { AppOnboarding, ClientOnboarding } from './onboarding/Onboarding.tsx';
import { RealmSlot } from './RealmSlot.tsx';
import {
  chatRecords,
  dropRecord,
  readShellRecord,
  realmRecords,
  type RealmRecords,
  writeComposer,
  writePanel,
} from './records.ts';
import { useSurfaceExecutor } from './surfaceExecutor.ts';
import { Sidebar, type DropTarget, type ShellApp } from './Sidebar.tsx';
import { TitleBar } from './TitleBar.tsx';
import { DocsNav } from './docs/DocsNav.tsx';
import { DocsView } from './docs/DocsView.tsx';
import { MarketView } from './market/MarketView.tsx';
import { fetchManifest, type DocsManifest } from './docs/manifest.ts';
import { helpTarget, marketHelp, type DocsTarget } from './docs/targets.ts';
import {
  bindingOf,
  comboFromEvent,
  commandFor,
  displayCombo,
  TERMINAL_KEYS,
  useKeybindingOverrides,
} from './keybindings.ts';
import { appPage, navPage } from './settings/corePages.tsx';
import { SettingsNav } from './settings/SettingsNav.tsx';
import { SettingsView } from './settings/SettingsView.tsx';
import { searchSettings, useSettingsIndex } from './settings/search.ts';

/** The empty screen's headline. One is drawn per session, so a new
 *  session rarely repeats the last one's words. */
const GREETINGS = [
  'Ready when you are.',
  "What's on the agenda today?",
  'What should we work on?',
  "What's on your mind?",
];

/** How many files and folders `@` lists. */
const FIND_LIMIT = 50;

function dropFrom(set: Set<string>, id: string): Set<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function sortSessions(list: Session[]): Session[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.rank - a.rank);
}

/** The apps with a window, in the order drags left them; an app the order
 *  has not met follows in the catalogue's order. */
function windowApps(apps: AppRecord[], order: string[]): AppRecord[] {
  const place = (id: string) => {
    const at = order.indexOf(id);
    return at === -1 ? order.length : at;
  };
  return apps.filter((a) => a.manifest.contributes?.main).sort((a, b) => place(a.id) - place(b.id));
}

/** The identity of an app's realm guest: a new daemon or a new version of
 *  the app loads the page afresh. */
function realmKey(daemonUrl: string, app: string, apps: AppRecord[]): string {
  return `${daemonUrl}:${app}@${apps.find((a) => a.id === app)?.manifest.version ?? ''}`;
}

/** A path with forward slashes and in one case, for comparing paths. */
const slashed = (path: string) => path.replace(/\\/g, '/').toLowerCase();

/** The repositories of the folders granted to any app that an app may
 *  read, each at its own top level. */
async function readRepos(app: string): Promise<VcsRepo[]> {
  const subjects = new Set<string>();
  for (const grant of await client.grants.list()) {
    if (grant.right === 'fs.read' || grant.right === 'fs.write') subjects.add(grant.subject);
  }
  const found = new Map<string, VcsRepo>();
  for (const subject of subjects) {
    const head = await client.vcs.repo(subject, app).catch(() => null);
    if (head) found.set(head.root, head);
  }
  return [...found.values()];
}

/** The repositories an app may read that hold some of the files, each
 *  with those files as `git` names them inside it. */
async function reposOf(paths: string[], app: string): Promise<Map<string, string[]>> {
  const heads = new Map<string, VcsRepo | null>();
  const out = new Map<string, string[]>();
  for (const path of paths) {
    const folder = path.replace(/[\\/][^\\/]*$/, '');
    if (!heads.has(folder)) heads.set(folder, await client.vcs.repo(folder, app).catch(() => null));
    const head = heads.get(folder);
    if (!head) continue;
    const inside = path.replace(/\\/g, '/').slice(head.root.replace(/\\/g, '/').length + 1);
    out.set(head.root, [...(out.get(head.root) ?? []), inside]);
  }
  return out;
}

/** A stream that tells its reader to read everything again first. */
async function* afterResync(events: AsyncIterable<PlatformEvent>): AsyncGenerator<PlatformEvent> {
  yield { type: 'resync' };
  yield* events;
}

function dropKey<T>(map: Record<string, T>, key: string): Record<string, T> {
  if (!(key in map)) return map;
  const rest = { ...map };
  delete rest[key];
  return rest;
}

/** How long the composer rests before its record is written. */
const RECORD_DELAY_MS = 400;

/** The press guard's clock: when each request was first drawn, where. */
const shownAt = new Map<string, number>();
const firstShown = (ask: string, placement: string) => {
  const key = `${ask}:${placement}`;
  if (!shownAt.has(key)) shownAt.set(key, Date.now());
  return shownAt.get(key)!;
};

interface SessionMemory {
  /** The composer's draft and shelf, read from the window's record the
   *  first time the conversation shows. */
  draft?: ChatDraft | null;
  shelf?: ShelfItem[];
  /** The card the next message runs on, chosen before the session exists. */
  model?: string;
  /** The right panel's tabs and width. */
  panel?: PanelState;
}

/** A conversation's memory, read from the window's record the first time
 *  the window needs it: to show the conversation, or to change its panel
 *  while it is off screen. */
function recalled(memory: Record<string, SessionMemory>, key: string): SessionMemory {
  const held = memory[key];
  return held?.shelf === undefined ? { ...readShellRecord(key), ...held } : held;
}

export function Shell() {
  const [apps, setApps] = useState<AppRecord[]>([]);
  const appsRef = useRef(apps);
  appsRef.current = apps;
  /** The walkthrough on screen, and nothing else while one is: the
   *  client's own first run until this install has finished it, then an
   *  app's introduction. */
  const [walk, setWalk] = useState<{ app: string | null } | null>(
    window.hearthscale.onboardingSeen().client === true ? null : { app: null },
  );
  /** An app whose introduction was closed before its end: it is offered
   *  again at the next start, not again in this one. */
  const introDismissed = useRef(new Set<string>());
  // An enabled app's introduction, from the catalogue as it stands, and a
  // version the manifest raises shows the new one. The client's own first
  // run comes first, and one walkthrough is on screen at a time.
  useEffect(() => {
    if (walk) return;
    const seen = window.hearthscale.onboardingSeen();
    if (seen.client !== true) return;
    const app = apps.find(
      (a) =>
        a.state === 'enabled' &&
        a.manifest.onboarding !== undefined &&
        !introDismissed.current.has(a.id) &&
        Number(seen[a.id] ?? -1) < a.manifest.onboarding.version,
    );
    if (app) setWalk({ app: app.id });
  }, [apps, walk]);
  const closeWalk = () => {
    if (walk?.app) introDismissed.current.add(walk.app);
    setWalk(null);
  };
  const walkApp = walk?.app ? (apps.find((a) => a.id === walk.app) ?? null) : null;
  const [sessions, setSessions] = useState<Session[]>([]);
  const [models, setModels] = useState<ModelsAnswer | null>(null);
  // The cards the Server reports loading, with the share done where it
  // says; a frame that only moves the share changes nothing else.
  // A model loading, with how much of it is done, or why it waits.
  const [loads, setLoads] = useState<Record<string, { load: number | null; waiting?: string }>>({});
  const loadsRef = useRef(loads);
  loadsRef.current = loads;
  const [levels, setLevels] = useState<LevelState | null>(null);
  /** The words of a level change a composer asked for and the platform
   *  refused, with the app, the conversation it was asked in and the
   *  app's level in force then; they stand until the next pick or until
   *  that level moves. */
  const [levelRefused, setLevelRefused] = useState<{
    app: string;
    session: string | null;
    from: PermissionLevel | null;
    words: string;
  } | null>(null);
  const setAppLevel = (app: string, next: PermissionLevel | null) => {
    setLevelRefused(null);
    const session = selSession;
    const from = levels && (levels.apps[app] ?? levels.global);
    void client.levels
      .set(app, next)
      .catch((e: unknown) => setLevelRefused({ app, session, from, words: problemWords(e) }));
  };
  useEffect(() => {
    if (!levels) return;
    setLevelRefused((r) => (r && (levels.apps[r.app] ?? levels.global) !== r.from ? null : r));
  }, [levels]);
  const [asks, setAsks] = useState<Ask[]>([]);
  /** The app sign-ins whose browser half this window runs. */
  const signingIn = useRef(new Set<string>());
  /** The helpers the selected conversation started, whose requests name
   *  the helper they were raised in. */
  const [children, setChildren] = useState<Session[]>([]);
  /** The own apps whose page placed its composer for requests to dock on. */
  const [anchored, setAnchored] = useState<Set<string>>(() => new Set());
  const [daemon, setDaemon] = useState<DaemonState | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('shell:collapsed') === 'true',
  );
  const [openLists, setOpenLists] = useState<Record<string, boolean>>({});
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [openProjects, setOpenProjects] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:openProjects') ?? '{}') as Record<
        string,
        boolean
      >;
    } catch {
      return {};
    }
  });
  /** The app whose permissions are about to be revoked. */
  const [revoking, setRevoking] = useState<string | null>(null);
  const [renamingProject, setRenamingProject] = useState<string | null>(null);
  /** The app a new project is being named for. */
  const [creatingProject, setCreatingProject] = useState<string | null>(null);
  /** The project a session started from the sidebar is born into. */
  const [pendingProject, setPendingProject] = useState<string | null>(null);
  /** The project whose instructions sheet is open. */
  const [instructionsFor, setInstructionsFor] = useState<string | null>(null);
  const [selAppId, setSelAppId] = useState<string | null>(null);
  const [selSession, setSelSession] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  /** What the open menu acts on, by the menu's key: a session, an app, a
   *  project, a file of the Files tab, the app whose `+` opened the
   *  conversation-or-project choice, or the app whose selection Move to
   *  files. */
  const [menuTarget, setMenuTarget] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [appOrder, setAppOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:appOrder') ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  /** Sessions with a turn running, from hello and the stream. */
  const [running, setRunning] = useState<Set<string>>(() => new Set());
  /** Sessions whose turn finished while another was on screen: this
   *  window's view state, kept across restarts. */
  const [unread, setUnread] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('shell:unread') ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const selSessionRef = useRef<string | null>(null);
  const [memory, setMemory] = useState<Record<string, SessionMemory>>({});
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  /** The window's browser pages, which live in its page layer. */
  const [pageHost] = useState(createPageHost);
  /** Ends the pages of a conversation in the archive; set where the
   *  surface executor mounts. */
  const archivePages = useRef<(key: string) => void>(() => {});
  const [settings, setSettings] = useState<{ page: string; query: string } | null>(null);
  /** The documentation on screen, over whatever was there. */
  const [docs, setDocs] = useState<DocsTarget | null>(null);
  /** The Marketplace mode: the browse screen, or one entry's page. */
  const [market, setMarket] = useState<{ id: string | null } | null>(null);
  /** The catalogue entries agents proposed, by session, until one is
   *  installed or let go; the accepted ones still installing; and why an
   *  accepted proposal's install failed. */
  const [suggestions, setSuggestions] = useState<Record<string, { entry: string; name: string }[]>>(
    {},
  );
  const [installing, setInstalling] = useState<Set<string>>(() => new Set());
  const [suggestionNote, setSuggestionNote] = useState<Record<string, string>>({});
  const [docsQuery, setDocsQuery] = useState('');
  const [manifest, setManifest] = useState<DocsManifest | 'failed' | null>(null);
  const lastSettingsPage = useRef('general');
  const [sdrag, setSdrag] = useState(false);
  /** The panel's edge is being dragged. */
  const [rdrag, setRdrag] = useState(false);
  /** The selected sidebar rows and the row a Shift range starts from. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [deletingProject, setDeletingProject] = useState<string | null>(null);
  const [vswitch, setVswitch] = useState(false);

  const menuTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listeners = useRef(new Set<(event: PlatformEvent) => void>());

  // The open cards, read whole at boot, on every resync and whenever a
  // card outside any session opens or closes; between those, the durable
  // ask entries move the list.
  const refreshAsks = useCallback(async () => {
    setAsks(await client.asks.list());
  }, []);
  const refreshSessions = useCallback(async () => {
    const list = await client.sessions.list();
    setSessions(list);
    return list;
  }, []);
  const refreshApps = useCallback(() => client.apps.list().then(setApps), []);
  // The helpers of the open conversation's family, for the sidebar and
  // for the requests they raise: the open conversation's own, or, when a
  // helper is open, those of the conversation that started it.
  const familyRef = useRef<string | null>(null);
  const refreshChildren = useCallback(async () => {
    const root = familyRef.current;
    if (!root) return;
    const rows = await client.sessions.list({ spawnedBy: root });
    if (familyRef.current === root) setChildren(rows);
  }, []);
  const refreshLevels = useCallback(
    () =>
      client.levels
        .get()
        .then(setLevels)
        .catch(() => {}),
    [],
  );
  const refreshProjects = useCallback(() => client.projects.list().then(setProjects), []);
  useEffect(() => {
    localStorage.setItem('shell:openProjects', JSON.stringify(openProjects));
  }, [openProjects]);
  const refreshModels = useCallback(async () => {
    try {
      setModels(await client.models.list());
    } catch {
      setModels(null);
    }
  }, []);
  const refreshRunning = useCallback(
    () =>
      client
        .hello()
        .then((hello) => setRunning(new Set(hello.running)))
        .catch(() => {}),
    [],
  );

  const subscribeTurn = useCallback((fn: (event: PlatformEvent) => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  // One subscription per daemon instance; the chat listens through the
  // fan-out. Session rows update from the stream's own events; a resync
  // refetches once, then resumes at the last durable seq. A daemon that
  // came back is a new instance whose stream opens at once, with a resync
  // first, because what happened while it was away reached nobody.
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  const heldInstance = useRef<string | null>(null);
  useEffect(() => {
    if (!instance) return;
    const again = heldInstance.current !== null && heldInstance.current !== instance;
    heldInstance.current = instance;
    const controller = new AbortController();
    void (async () => {
      let after = 0;
      try {
        after = (await client.hello()).seq;
      } catch {
        after = 0;
      }
      const events = client.events(after, controller.signal);
      for await (const event of again ? afterResync(events) : events) {
        for (const listener of listeners.current) listener(event);
        switch (event.type) {
          case 'entry': {
            const entry = event.entry;
            if (entry.type === 'ask.opened') {
              setAsks((open) =>
                open.some((a) => a.id === entry.ask.id) ? open : [...open, entry.ask],
              );
            }
            if (entry.type === 'ask.closed')
              setAsks((open) => open.filter((a) => a.id !== entry.ask));
            if (entry.type === 'turn.started') setRunning((s) => new Set(s).add(entry.session));
            if (entry.type === 'turn.finished') {
              setRunning((s) => dropFrom(s, entry.session));
              if (entry.session !== selSessionRef.current)
                setUnread((s) => new Set(s).add(entry.session));
            }
            break;
          }
          case 'session.changed':
            void client.sessions
              .get(event.session)
              .then((summary) => {
                if (summary.archived) archivePages.current(summary.id);
                // A helper moves no row of the list; one of the open
                // family moves its own row under its parent.
                if (summary.spawnedBy) {
                  if (summary.spawnedBy === familyRef.current) {
                    setChildren((rows) => [...rows.filter((r) => r.id !== summary.id), summary]);
                  }
                  return;
                }
                setSessions((rows) => {
                  const rest = rows.filter((r) => r.id !== summary.id);
                  return sortSessions(summary.archived ? rest : [summary, ...rest]);
                });
                if (summary.archived) {
                  setSelSession((cur) => (cur === summary.id ? null : cur));
                  setUnread((s) => dropFrom(s, summary.id));
                }
              })
              .catch(() => {});
            break;
          case 'session.deleted':
            setSessions((rows) => rows.filter((r) => r.id !== event.id));
            setUnread((s) => dropFrom(s, event.id));
            setMemory((m) => dropKey(m, event.id));
            dropRecord(event.id);
            break;
          case 'app.changed':
            // An app's models are part of the models answer.
            void refreshApps().catch(() => {});
            void refreshModels();
            break;
          case 'project.changed':
            void refreshProjects().catch(() => {});
            break;
          case 'notify': {
            // The title names the app it comes from.
            const from =
              appsRef.current.find((a) => a.id === event.app)?.manifest.name ?? event.app;
            window.hearthscale.notify({
              title: `${from}: ${event.title}`,
              body: event.body,
              ...(event.session && { session: event.session }),
            });
            break;
          }
          case 'suggestion':
            setSuggestions((m) => {
              const held = m[event.session] ?? [];
              if (held.some((s) => s.entry === event.entry)) return m;
              return { ...m, [event.session]: [...held, { entry: event.entry, name: event.name }] };
            });
            break;
          case 'market.install':
            if (event.phase === 'installed') dropSuggestion(event.id);
            break;
          case 'ask.changed':
            void refreshAsks().catch(() => {});
            break;
          case 'model.residency': {
            const loading = event.state === 'loading';
            const moved = loading !== event.model in loadsRef.current;
            setLoads((m) =>
              loading
                ? {
                    ...m,
                    [event.model]: {
                      load: event.load ?? m[event.model]?.load ?? null,
                      ...(event.waiting !== undefined && { waiting: event.waiting }),
                    },
                  }
                : dropKey(m, event.model),
            );
            if (moved) {
              void refreshModels();
              void refreshSessions().catch(() => {});
            }
            break;
          }
          case 'provider.changed':
            void refreshModels();
            void refreshSessions().catch(() => {});
            break;
          case 'level.changed':
            void refreshLevels();
            break;
          case 'resync':
            void refreshSessions().catch(() => {});
            void refreshApps().catch(() => {});
            void refreshProjects().catch(() => {});
            void refreshModels();
            void refreshLevels();
            void refreshRunning();
            void refreshAsks().catch(() => {});
            void refreshChildren().catch(() => {});
            break;
        }
      }
    })();
    return () => controller.abort();
  }, [
    instance,
    refreshSessions,
    refreshApps,
    refreshModels,
    refreshLevels,
    refreshRunning,
    refreshAsks,
  ]);

  // The daemon's state, for the notice a crash raises.
  useEffect(() => {
    void window.hearthscale.platform.daemon().then(setDaemon);
    return window.hearthscale.platform.onDaemon(setDaemon);
  }, []);

  // Boot: sessions, projects, the app catalogue and the models, read again
  // a few times while a read fails.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refreshSessions();
          const catalogue = await client.apps.list();
          setApps(catalogue);
          await refreshRunning();
          await refreshAsks();
          await refreshLevels();
          await refreshProjects();
          setUnread((s) => new Set([...s].filter((id) => list.some((row) => row.id === id))));
          // The sidebar's first app opens, on its first session.
          const first = windowApps(catalogue, appOrder)[0]?.id ?? null;
          setSelAppId(first);
          setOpenLists(first ? { [first]: true } : {});
          const own = list.filter((s) => s.app === first);
          if (own.length) setSelSession(own[0]!.id);
          break;
        } catch {
          if (attempt >= 4) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      await refreshModels();
    })();
  }, [refreshSessions, refreshModels, refreshRunning, refreshAsks, refreshLevels, refreshProjects]);

  // A card that opens while no window shows raises an OS notification
  // that names it; a click opens its conversation.
  const seenAsks = useRef(new Set<string>());
  useEffect(() => {
    for (const ask of asks) {
      if (seenAsks.current.has(ask.id)) continue;
      seenAsks.current.add(ask.id);
      const owner = ask.principal.kind === 'app' ? ask.principal.id : 'Hearthscale';
      const name = apps.find((a) => a.id === owner)?.manifest.name ?? owner;
      window.hearthscale.notify({
        title: `${name} is waiting for your answer`,
        body: askTitle(ask, name),
        ...(ask.session && { session: ask.session }),
        whileHidden: true,
      });
    }
  }, [asks, apps]);

  useEffect(() => {
    localStorage.setItem('shell:collapsed', String(collapsed));
  }, [collapsed]);
  useEffect(() => {
    localStorage.setItem('shell:unread', JSON.stringify([...unread]));
  }, [unread]);
  useEffect(() => {
    localStorage.setItem('shell:appOrder', JSON.stringify(appOrder));
  }, [appOrder]);

  // The session switch is a clean cut: suppress the mount animations for
  // one frame around the change.
  useEffect(() => {
    setVswitch(true);
    const t = setTimeout(() => setVswitch(false), 80);
    return () => clearTimeout(t);
  }, [selSession]);

  // The sidebar draws every app with a window, in the order drags left
  // the apps; an app the order has not met follows in the catalogue's
  // order. An app that is not enabled yet still shows: its row opens the
  // enable card.
  const shellApps: ShellApp[] = useMemo(
    () =>
      windowApps(apps, appOrder).map((a) => ({
        id: a.id,
        name: a.manifest.contributes?.main?.title ?? a.manifest.name,
        logo: <AppMark app={a} size={18} />,
        sessions: a.manifest.agent !== undefined,
        projects: a.manifest.agent?.projects === true,
        bypass: levels?.apps[a.id] === 'bypass',
      })),
    [apps, appOrder, levels],
  );

  // The selection follows the catalogue: an app that arrives while none is
  // selected is selected, and one that leaves hands over to the first.
  useEffect(() => {
    if (selAppId && shellApps.some((p) => p.id === selAppId)) return;
    const next = shellApps[0]?.id ?? null;
    setSelAppId(next);
    if (next) setOpenLists((m) => ({ ...m, [next]: true }));
  }, [shellApps, selAppId]);

  const closeMenus = useCallback(() => {
    setMenu((m) => {
      if (!m || m.closing) return m;
      clearTimeout(menuTimer.current);
      menuTimer.current = setTimeout(() => {
        setMenu(null);
        setMenuTarget(null);
      }, 140);
      return { ...m, closing: true };
    });
  }, []);

  /** Opens the menu of one key on one target, or closes it when the same
   *  menu is open. */
  const openMenu = (key: string, target: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    clearTimeout(menuTimer.current);
    setMenuTarget(target);
    if (menu?.key === key && !menu.closing) {
      closeMenus();
      return;
    }
    setMenu(anchorFrom(key, e));
  };

  const closeSettings = () => setSettings(null);
  // The documentation's chapters have no icons for a rail, so the mode
  // opens with the sidebar wide.
  const collapsedBeforeDocs = useRef<boolean | null>(null);
  const openDocs = (target: DocsTarget) => {
    if (!docs) collapsedBeforeDocs.current = collapsed;
    setDocs(target);
    setDocsQuery('');
    setCollapsed(false);
  };
  const closeDocs = () => {
    setDocs(null);
    if (collapsedBeforeDocs.current !== null) setCollapsed(collapsedBeforeDocs.current);
    collapsedBeforeDocs.current = null;
  };
  /** Ends whichever mode is on screen; the documentation gives the rail
   *  back as it found it. */
  const leaveModes = () => {
    closeDocs();
    setSettings(null);
    setMarket(null);
  };
  // Settings is a mode of the window: the sidebar becomes its nav and the
  // body its pages. The gear reopens the page last visited.
  const openSettings = (page?: string) => {
    if (page) lastSettingsPage.current = page;
    leaveModes();
    setSettings({ page: lastSettingsPage.current, query: '' });
  };
  /** The account page when this computer is linked; else the link in
   *  flight, or a link started now. */
  const openAccount = async () => {
    try {
      const state = await client.account.state();
      const url = state.linked
        ? `${state.origin}/account`
        : (state.linking ?? (await client.account.link()).linking);
      await window.hearthscale.openExternal(url);
    } catch (e) {
      window.hearthscale.notify({ title: 'Hearthscale account', body: problemWords(e) });
    }
  };
  // The Marketplace is a mode of the window like the documentation, with
  // the ordinary sidebar standing and nothing in it marked: what was open
  // stays remembered, and picking any app or session there ends the mode.
  const openMarket = (id: string | null = null) => {
    leaveModes();
    setMarket({ id });
  };
  const closeMarket = () => setMarket(null);
  // A theme the Marketplace installed follows the version the catalogue
  // lists, at start and every six hours while one is there: a theme has
  // no facts to consent to, so a differing version is put in place
  // silently. The daemon refreshes the catalogue only for what it
  // installed, so the check reads it afresh.
  useEffect(() => {
    const check = () => {
      const installed = window.hearthscale.marketThemes();
      if (installed.length === 0) return;
      void client.market
        .refresh()
        .then(() => client.market.list())
        .then(async (listing) => {
          for (const held of installed) {
            const entry = listing.entries.find((e) => e.kind === 'theme' && e.id === held.folder);
            if (entry?.kind !== 'theme' || held.version === entry.version) continue;
            await window.hearthscale.installTheme({
              id: entry.id,
              version: entry.version,
              url: entry.url,
              sha256: entry.sha256,
              bytes: entry.bytes,
            });
          }
        })
        .catch(() => {});
    };
    check();
    const timer = setInterval(check, 6 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const readManifest = () => {
    setManifest(null);
    fetchManifest().then(setManifest, () => setManifest('failed'));
  };
  // The manifest is read when the documentation first opens, and again
  // only on demand.
  useEffect(() => {
    if (docs && manifest === null) readManifest();
  }, [docs]);
  const setSettingsPage = (page: string) => {
    lastSettingsPage.current = page;
    setSettings({ page, query: '' });
  };
  const setSettingsQuery = (query: string) => setSettings((s) => (s ? { ...s, query } : s));
  const settingsIndex = useSettingsIndex(settings?.page ?? null, apps, subscribeTurn);
  const settingsHits = settings?.query.trim()
    ? searchSettings(settingsIndex.hits, settings.query)
    : null;
  const settingsPages = settingsHits ? new Set(settingsHits.map((h) => navPage(h.page))) : null;

  const session = sessions.find((s) => s.id === selSession) ?? null;
  const family = session?.spawnedBy ?? selSession;
  familyRef.current = family;
  useEffect(() => {
    setChildren([]);
    void refreshChildren().catch(() => {});
  }, [family, refreshChildren]);
  // The title of the conversation the open one was forked from: the
  // session list's, else read once.
  const forkSource = session?.forkedFrom;
  const listedFork = forkSource ? sessions.find((s) => s.id === forkSource) : undefined;
  const [readFork, setReadFork] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    if (!forkSource || listedFork) return;
    let live = true;
    void client.sessions.get(forkSource).then(
      (summary) => {
        if (live) setReadFork({ id: summary.id, title: summary.title });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [forkSource, listedFork]);
  const forkedFrom =
    listedFork?.title ?? (readFork && readFork.id === forkSource ? readFork.title : undefined);
  const memKey = selSession ?? `new:${selAppId}`;
  if (memory[memKey]?.shelf === undefined) {
    setMemory((m) => ({ ...m, [memKey]: recalled(m, memKey) }));
  }
  // Each conversation's panel is written to the record once it rests,
  // whoever changed it: the person, an app's page or an agent.
  const writtenPanels = useRef(new Map<string, PanelState>());
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const [key, held] of Object.entries(memory)) {
        if (!held.panel || writtenPanels.current.get(key) === held.panel) continue;
        writtenPanels.current.set(key, held.panel);
        writePanel(key, held.panel);
      }
    }, RECORD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [memory]);
  const mem = memory[memKey] ?? {};
  const patchMem = (patch: SessionMemory) =>
    setMemory((m) => ({ ...m, [memKey]: { ...(m[memKey] ?? {}), ...patch } }));
  const composerTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Writes a composer's record once it rests. */
  const keepComposer = (key: string) => {
    clearTimeout(composerTimers.current.get(key));
    composerTimers.current.set(
      key,
      setTimeout(() => {
        composerTimers.current.delete(key);
        const held = memoryRef.current[key];
        if (held) writeComposer(key, { draft: held.draft ?? null, shelf: held.shelf ?? [] });
      }, RECORD_DELAY_MS),
    );
  };
  const setDraft = (draft: ChatDraft) => {
    patchMem({ draft });
    keepComposer(memKey);
  };
  /** Changes the shelf of the conversation on screen. */
  const patchShelf = (change: (items: ShelfItem[]) => ShelfItem[]) => {
    const key = memKey;
    setMemory((m) => {
      const held = m[key]?.shelf ?? [];
      const next = change(held);
      return next === held ? m : { ...m, [key]: { ...(m[key] ?? {}), shelf: next } };
    });
    keepComposer(key);
  };
  const addToShelf = (items: ShelfItem[]) =>
    patchShelf((held) => {
      const known = new Set(held.map(shelfKey));
      const fresh = items.filter((i) => !known.has(shelfKey(i)));
      return fresh.length ? [...held, ...fresh] : held;
    });
  /** Hands a file the panel names to the next message. */
  const attachFromPanel = (path: string) =>
    void takePaths(selSession, [path]).then(({ items }) => addToShelf(items));
  const { prefs } = useAppearance();
  const guestAppearance = useGuestAppearance();
  /** The daemon's address while it runs: realm pages load from it. */
  const daemonUrl = daemon?.kind === 'running' ? daemon.url : null;

  const panelState = mem.panel ?? PANEL_DEFAULT;
  const memKeyRef = useRef(memKey);
  memKeyRef.current = memKey;
  /** Changes the panel of one conversation, reading the panel as it
   *  stands when the change applies, so changes made in one moment all
   *  hold. */
  const patchPanelOf = useCallback((key: string, change: PanelChange) => {
    setMemory((m) => {
      const held = recalled(m, key);
      const panel = held.panel ?? PANEL_DEFAULT;
      const patch = typeof change === 'function' ? change(panel) : change;
      return { ...m, [key]: { ...held, panel: { ...panel, ...patch } } };
    });
  }, []);
  /** Changes the panel of the conversation on screen. */
  const patchPanel = useCallback(
    (change: PanelChange) => patchPanelOf(memKeyRef.current, change),
    [patchPanelOf],
  );
  const draftRef = useRef(setDraft);
  draftRef.current = setDraft;
  /** The view source, for the panel's tabs, once it is built below. */
  const viewsRef = useRef<ViewSource | null>(null);
  /** The view over the inner window, with its title. */
  const [sheetView, setSheetView] = useState<{ target: ViewTarget; title: string } | null>(null);
  /** Opens a copy of a view in the panel, one tab per hosted result, or
   *  over the inner window; it is titled as its manifest declares it. */
  const openView = (target: ViewTarget, mode: ViewMode) => {
    const title = apps
      .find((a) => a.id === target.app)
      ?.manifest.capabilities?.views?.find((v) => v.id === target.view)?.title;
    if (!title) return;
    if (mode === 'fullscreen') {
      setSheetView({ target, title });
      return;
    }
    if (mode !== 'panel') return;
    openTab({ id: `view:${target.call}`, kind: 'view', title, view: target });
  };
  /** Opens a tab in the panel, or brings forward the one with its id. */
  const openTab = (tab: PanelTab) =>
    patchPanel((panel) => ({
      open: true,
      active: tab.id,
      ...(!panel.tabs.some((t) => t.id === tab.id) && { tabs: [...panel.tabs, tab] }),
    }));
  /** A web address a reply or a view links to: a browser tab in the panel
   *  when the app shows the browser panel, else the system's browser. */
  const openLink = (url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    if (selApp?.manifest.contributes?.corePanels?.includes('browser')) {
      openTab({ id: newTabId(), kind: 'browser', title: new URL(url).host, url });
    } else void window.hearthscale.openExternal(url);
  };
  /** What a turn changed, in the panel's Diff of the repository that
   *  holds the files. */
  const showChanges = async (paths: string[]) => {
    const [first] = await reposOf(paths, selAppId ?? '');
    if (!first) return;
    const [root, inside] = first;
    openTab({
      id: newTabId(),
      kind: 'diff',
      title: 'Diff',
      source: { root, scope: 'working', paths: inside },
    });
  };
  const scheme = useScheme();
  const chatState = { app: selAppId, apps, models, scheme, openLink, showChanges, openSettings };
  const chatLive = useRef(chatState);
  chatLive.current = chatState;
  const openViewRef = useRef(openView);
  openViewRef.current = openView;
  const openViewStable = useCallback(
    (target: ViewTarget, mode: ViewMode) => openViewRef.current(target, mode),
    [],
  );
  const closeSheet = useCallback(() => setSheetView(null), []);
  // The panels of this window for the launcher: the app's own, then
  // those of the enabled plugins attached to it.
  const appPanels = useMemo<AppPanel[]>(
    () =>
      apps
        .filter(
          (a) =>
            a.state === 'enabled' &&
            a.available &&
            (a.id === selAppId || (selAppId !== null && a.attachedTo.includes(selAppId))),
        )
        .sort((a, b) => Number(a.id !== selAppId) - Number(b.id !== selAppId))
        .flatMap((a) =>
          (a.manifest.contributes?.panels ?? []).map((p) => ({
            app: a.id,
            id: p.id,
            title: p.title,
            instances: p.instances ?? 'one',
            plugin: a.id !== selAppId,
          })),
        ),
    [apps, selAppId],
  );
  const corePanels = useMemo(
    () => apps.find((a) => a.id === selAppId)?.manifest.contributes?.corePanels ?? [],
    [apps, selAppId],
  );
  const showsDiff = corePanels.includes('diff');
  // Tooltips and menus name the combination as bound, so a rebinding
  // shows at once.
  const keyOverrides = useKeybindingOverrides();
  const keyChip = (command: string) => {
    const combo = bindingOf(command, keyOverrides);
    return combo ? displayCombo(combo) : undefined;
  };
  const sidebarToggle = (
    <SidebarToggle
      collapsed={collapsed}
      onToggle={() => setCollapsed((c) => !c)}
      chip={keyChip('sidebar.toggle')}
    />
  );

  /** A refused level change, shown only in the conversation it was
   *  asked in. */
  const shownRefused = levelRefused?.session === selSession ? levelRefused : null;

  // A realm guest keeps its chat's records in this window and shows its
  // app's level, which only the window's menu changes.
  const realmRecordsOf = useRef(new Map<string, RealmRecords>());
  const realmHost = (app: string) => {
    let records = realmRecordsOf.current.get(app);
    if (!records) {
      records = realmRecords(app);
      realmRecordsOf.current.set(app, records);
    }
    return {
      records,
      level: levels && {
        inForce: levels.apps[app] ?? levels.global,
        ...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable }),
        ...(shownRefused?.app === app && { refused: shownRefused.words }),
      },
      onLevel: (next: Exclude<PermissionLevel, 'bypass'>) => setAppLevel(app, next),
    };
  };

  // The repositories of the granted folders, per app: reading them runs
  // `git` once per folder, so the window keeps each list until a grant
  // changes or the Diff tab's Refresh asks.
  const repoLists = useRef(new Map<string, Promise<VcsRepo[]>>());
  useEffect(() => {
    const off = subscribeTurn((event) => {
      if (event.type === 'grant.changed') repoLists.current.clear();
    });
    return () => {
      off();
    };
  }, [subscribeTurn]);

  // The panel reads files, repositories and terminals through the client,
  // for the app whose window this is.
  const panelSource = useMemo<PanelSource>(
    () => ({
      home: window.hearthscale.home,
      corePanels,
      paint: `${prefs.scheme}/${prefs.light ?? ''}/${prefs.dark ?? ''}`,
      fsList: (path) => client.fs.list(path, selAppId ?? ''),
      fsRead: (path) =>
        client.fs.read(path, selAppId ?? '').catch((e: unknown) => {
          throw e instanceof ClientError ? { code: e.code, message: e.message } : e;
        }),
      repos: (again) => {
        const app = selAppId ?? '';
        const held = repoLists.current.get(app);
        if (held && !again) return held;
        const list = readRepos(app);
        list.catch(() => repoLists.current.delete(app));
        repoLists.current.set(app, list);
        return list;
      },
      refs: (root) => client.vcs.refs(root, selAppId ?? ''),
      diff: (query) => client.vcs.diff(query, selAppId ?? ''),
      diffFile: (query) => client.vcs.file(query, selAppId ?? ''),
      terminalOpen: (body) =>
        client.terminals.open({ ...body, app: selAppId ?? '' }).catch((e: unknown) => {
          throw e instanceof ClientError ? { code: e.code, message: e.message } : e;
        }),
      terminalStream: (id, onFrame, onGone) => {
        const controller = new AbortController();
        void (async () => {
          // A stream the daemon ends, or a terminal it no longer holds, is
          // the shell gone.
          try {
            for await (const frame of client.terminals.stream(id, controller.signal))
              onFrame(frame);
            if (!controller.signal.aborted) onGone();
          } catch (e) {
            if (e instanceof ClientError && e.status === 404) onGone();
          }
        })();
        return () => controller.abort();
      },
      terminalWrite: (id, data) => client.terminals.write(id, data),
      terminalResize: (id, cols, rows) => client.terminals.resize(id, cols, rows),
      terminalClose: (id) => client.terminals.close(id),
      terminalKeys: TERMINAL_KEYS,
      fileIcon: (path, isDir) =>
        isDir ? window.hearthscale.files.folderIcon(path) : window.hearthscale.files.icon(path),
      previewPartition: PREVIEW_PARTITION,
      previewAddress: (path) => window.hearthscale.files.preview(selAppId ?? '', path),
      defaultApp: (path) => window.hearthscale.files.defaultApp(path),
      openPath: (path) => void window.hearthscale.openPath(path),
      openExternal: (url) => void window.hearthscale.openExternal(url),
      pages: pageHost,
      shortcut: keyChip,
      onStep: (listener) => window.hearthscale.onPanelStep(listener),
      events: subscribeTurn,
      appPanels,
      appMark: (app, size) => {
        const record = appsRef.current.find((a) => a.id === app);
        return record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />;
      },
      panelMark: ({ app, id }, size) => {
        const record = appsRef.current.find((a) => a.id === app);
        return record ? (
          <PanelMark app={record} panel={id} size={size} />
        ) : (
          <UiIcon name="app" size={size} />
        );
      },
      renderView: (tab: PanelTab) =>
        tab.view && viewsRef.current ? (
          <ViewFrame target={tab.view} source={viewsRef.current} mode="panel" />
        ) : null,
      renderApp: (target, shown) =>
        daemonUrl ? (
          <RealmSlot
            key={realmKey(daemonUrl, target.app, appsRef.current)}
            url={daemonUrl}
            app={target.app}
            slot={{ kind: 'panel', id: target.panel, ...(target.key && { key: target.key }) }}
            shown={shown}
            appearance={guestAppearance}
            onOpenView={openViewStable}
            onOpenLink={(url) => chatLive.current.openLink(url)}
            {...realmHost(target.app)}
          />
        ) : null,
    }),
    [
      selAppId,
      levels,
      shownRefused,
      prefs.scheme,
      prefs.light,
      prefs.dark,
      subscribeTurn,
      appPanels,
      corePanels,
      keyOverrides,
      daemonUrl,
      guestAppearance,
      openViewStable,
    ],
  );

  // The window executes the daemon's surface commands for any app,
  // against the panel of the session each command names.
  const { hiddenTabs, forget: forgetSurface } = useSurfaceExecutor({
    subscribe: subscribeTurn,
    pages: pageHost,
    getPanel: (id) => recalled(memoryRef.current, id).panel ?? PANEL_DEFAULT,
    patchPanel: patchPanelOf,
  });
  // An archived conversation keeps no page: its record keeps the panel and
  // the composer as they stand, so a restore opens its tabs' addresses
  // again, and the agent's tab that no panel lists goes.
  archivePages.current = (key) => {
    const held = memoryRef.current[key];
    if (held?.panel) writePanel(key, held.panel);
    if (held?.shelf) writeComposer(key, { draft: held.draft ?? null, shelf: held.shelf });
    writtenPanels.current.delete(key);
    setMemory((m) => dropKey(m, key));
    forgetSurface(key);
  };
  /** Every browser tab with a page: those of each conversation the window
   *  holds, and the agent's tabs that no panel lists. */
  const browserPages = useMemo(
    () => [
      ...Object.values(memory).flatMap((held) =>
        (held.panel?.tabs ?? []).flatMap((t) =>
          t.kind === 'browser' && t.url ? [{ tab: t.id, url: t.url }] : [],
        ),
      ),
      ...hiddenTabs.map((tab) => ({ tab, url: 'about:blank' })),
    ],
    [memory, hiddenTabs],
  );
  /** What a page tells of itself, for its tab in whichever conversation's
   *  panel lists it. */
  const patchPage = useCallback(
    (tab: string, patch: Partial<PanelTab>) => {
      const held = memoryRef.current;
      const key = Object.keys(held).find((k) => held[k]?.panel?.tabs.some((t) => t.id === tab));
      if (!key) return;
      patchPanelOf(key, (panel) => ({
        tabs: panel.tabs.map((t) => (t.id === tab ? { ...t, ...patch } : t)),
      }));
    },
    [patchPanelOf],
  );
  // A realm opens and closes tabs of its own panels in this window: a
  // one-instance panel opens once, and a many-instance panel once per key
  // or anew when the opening names no key.
  useEffect(
    () =>
      window.hearthscale.realm.onPanel((request) => {
        // Only a panel this window offers opens in it.
        const declared = appPanels.find((p) => p.app === request.app && p.id === request.id);
        if (request.action !== 'close' && !declared) return;
        patchPanel((state): Partial<PanelState> => {
          if (request.action === 'close') {
            const found = state.tabs.find(
              (t) =>
                t.kind === 'app' &&
                t.app?.app === request.app &&
                t.app.panel === request.id &&
                (t.app.key ?? '') === (request.key ?? ''),
            );
            if (!found) return {};
            const tabs = state.tabs.filter((t) => t.id !== found.id);
            return {
              tabs,
              active: state.active === found.id ? (tabs.at(-1)?.id ?? null) : state.active,
            };
          }
          const found = instanceTab(state.tabs, declared!, request.key);
          if (found) {
            return {
              open: true,
              active: found.id,
              ...(request.title && {
                tabs: state.tabs.map((t) =>
                  t.id === found.id ? { ...t, title: request.title! } : t,
                ),
              }),
            };
          }
          const id = newTabId();
          return {
            open: true,
            active: id,
            tabs: [
              ...state.tabs,
              {
                id,
                kind: 'app',
                title: request.title ?? declared!.title,
                app: {
                  app: request.app,
                  panel: request.id,
                  ...(request.key && { key: request.key }),
                },
              },
            ],
          };
        });
      }),
    [appPanels, patchPanel],
  );

  const commandRef = useRef<(command: string) => boolean>(() => false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      const command = combo ? commandFor(combo) : null;
      if (command && commandRef.current(command)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    const offGuests = window.hearthscale.onCommand((command) => commandRef.current(command));
    return () => {
      window.removeEventListener('keydown', onKey);
      offGuests();
    };
  }, []);

  const [serverStarting, setServerStarting] = useState(false);
  useEffect(() => {
    const seen = (state: ServerAppState) => setServerStarting(state.kind === 'starting');
    const off = window.hearthscale.server.onState(seen);
    void window.hearthscale.server.state().then(seen);
    return off;
  }, []);

  const selApp = apps.find((a) => a.id === selAppId) ?? null;
  useEffect(() => {
    window.hearthscale.realm.catalogue(
      apps.map((a) => ({ id: a.id, name: a.manifest.name, version: a.manifest.version })),
    );
  }, [apps]);
  const openSessionRef = useRef<(id: string) => void>(() => {});
  useEffect(() => window.hearthscale.onOpenSession((id) => openSessionRef.current(id)), []);
  const agentNeed = selApp?.manifest.agent?.model;
  // What the conversation runs on, as the daemon chose it: the session's
  // own answer; for a draft, the card picked for it, else the app's.
  const effective: EffectiveModel | undefined = session
    ? session.effective
    : mem.model
      ? { card: mem.model, source: 'session' }
      : selAppId && agentNeed
        ? models?.appEffective[selAppId]?.[agentNeed.kind]
        : undefined;
  const modelId = effective?.card ?? undefined;
  const modelRow = models?.cards.find((m) => m.id === modelId);
  const load = modelId ? loads[modelId] : undefined;
  const waiting =
    modelRow && load !== undefined
      ? (load.waiting ?? loadingWords(modelRow.label, load.load))
      : undefined;

  const appName = shellApps.find((p) => p.id === selAppId)?.name ?? selAppId;
  const showChat =
    selApp !== null &&
    selApp.state === 'enabled' &&
    selApp.available &&
    selApp.manifest.contributes?.main?.kind === 'chat';
  const showOwn =
    selApp !== null &&
    selApp.state === 'enabled' &&
    selApp.available &&
    selApp.manifest.contributes?.main?.kind === 'own';
  const showEnable = selApp !== null && !showChat && !showOwn;

  // The models the app on screen runs, one entry per kind: its agent's,
  // and each kind its manifest names. The agent's kind reads the session
  // on screen, or the empty chat's own pick; every other kind, and an app
  // with no session on screen, reads the app's own.
  const pickerKinds = useMemo<ModelPickerKind[]>(() => {
    if (!selApp || selApp.state !== 'enabled' || !models) return [];
    const kinds = new Set<ModelKind>(Object.keys(selApp.manifest.models ?? {}) as ModelKind[]);
    const agentKind = selApp.manifest.agent?.model.kind;
    if (agentKind) kinds.add(agentKind);
    const cardOf = (id: string | null | undefined) =>
      id ? (models.cards.find((c) => c.id === id) ?? null) : null;
    return [...kinds].map((kind) => {
      const own = models.appEffective[selApp.id]?.[kind];
      const chosen: EffectiveModel | undefined = kind === agentKind ? effective : own;
      const card = cardOf(chosen?.card);
      return {
        kind,
        current: card
          ? {
              card,
              automatic:
                chosen?.card !== null &&
                (chosen?.source === 'role' || chosen?.source === 'automatic'),
            }
          : {
              card: null,
              reason: chosen && chosen.card === null ? chosen.reason : 'No provider serves one',
            },
        automatic: cardOf(own?.automatic),
        cards: (own?.candidates ?? []).flatMap((id) => cardOf(id) ?? []),
      };
    });
  }, [selApp, models, effective]);
  const pickModel = (kind: ModelKind, card: string | null) => {
    const agentKind = selApp?.manifest.agent?.model.kind;
    if (kind === agentKind && selSession) {
      void client.sessions.patch(selSession, { model: card }).catch(() => {});
    } else if (kind === agentKind && showChat) {
      const key = memKey;
      setMemory((m) => {
        const { model: _drop, ...rest } = m[key] ?? {};
        return { ...m, [key]: card ? { ...rest, model: card } : rest };
      });
    } else if (selAppId) {
      void client.models
        .setAppCard(selAppId, kind, card)
        .then(() => refreshModels())
        .catch(() => {});
    }
  };

  // An app's window has the right panel when the app offers a panel, or
  // while a view of its conversation is open there.
  const hasPanel =
    (showChat || showOwn) &&
    (corePanels.length > 0 || appPanels.length > 0 || panelState.tabs.length > 0);
  const togglePanel = () => patchPanel((panel) => ({ open: !panel.open }));
  const inMode = !docs && !market && !settings;
  /** Runs a bound command; answers whether it applied. A panel's command
   *  applies while no mode covers the window, and a core panel's to an
   *  app that declares that panel. */
  const runCommand = (command: string): boolean => {
    const panelShown = inMode && hasPanel;
    const core = (kind: 'browser' | 'files' | 'terminal', title: string) => {
      if (!panelShown || !corePanels.includes(kind)) return false;
      openTab({ id: newTabId(), kind, title });
      return true;
    };
    switch (command) {
      case 'settings.open':
        openSettings();
        return true;
      case 'sidebar.toggle':
        setCollapsed((c) => !c);
        return true;
      case 'panel.toggle':
        if (!panelShown) return false;
        togglePanel();
        return true;
      case 'tab.new':
        return core('browser', 'New tab');
      case 'files.open':
        return core('files', 'Files');
      case 'terminal.open':
        return core('terminal', 'Terminal');
    }
    return false;
  };
  commandRef.current = runCommand;

  /** The own apps whose page has been on screen: each keeps its guest,
   *  unseen, while another app is selected, until it stops being usable. */
  const [keptRealms, setKeptRealms] = useState<string[]>([]);
  if (showOwn && selAppId && !keptRealms.includes(selAppId)) {
    setKeptRealms([...keptRealms, selAppId]);
  }
  const ownApps = new Set(
    apps
      .filter(
        (a) => a.state === 'enabled' && a.available && a.manifest.contributes?.main?.kind === 'own',
      )
      .map((a) => a.id),
  );
  /** The session an own app's page shows: the shell selects it while the
   *  app is on screen, and refuses a session of another app. */
  const realmSession = (app: string, id: string | null) => {
    if (selAppId !== app) return;
    if (id === null) {
      setSelSession(null);
      return;
    }
    const known = sessions.find((s) => s.id === id);
    if (known) {
      if (known.app === app) setSelSession(id);
      return;
    }
    void client.sessions
      .get(id)
      .then((summary) => {
        if (summary.app !== app || summary.spawnedBy) return;
        setSessions((rows) =>
          rows.some((r) => r.id === id) ? rows : sortSessions([summary, ...rows]),
        );
        setSelSession(id);
      })
      .catch(() => {});
  };

  /** Opens a conversation. One the session list does not hold yet, such
   *  as a helper, a fork or one another app started, is read and added
   *  first; the window switches to its app. */
  const openSession = (id: string) => {
    const known = sessions.find((x) => x.id === id);
    const show = (summary: Session) => {
      leaveModes();
      setSelSession(id);
      setUnread((set) => dropFrom(set, id));
      setSelAppId(summary.app);
    };
    if (known) {
      show(known);
      return;
    }
    void client.sessions
      .get(id)
      .then((summary) => {
        setSessions((rows) => (rows.some((r) => r.id === id) ? rows : [summary, ...rows]));
        show(summary);
      })
      .catch(() => {});
  };
  openSessionRef.current = openSession;

  const selectOnly = (id: string | null) => {
    setSelected(new Set(id ? [id] : []));
    setAnchor(id);
  };

  // A plain click opens one row; Shift spans from the anchor over the
  // app's visible order; Ctrl toggles one. Both modifiers stay inside the
  // anchor's app: a row of another app starts a fresh selection.
  const clickSession = (id: string, mods: { shift: boolean; ctrl: boolean }, order: string[]) => {
    const app = sessions.find((s) => s.id === id)?.app;
    const anchorApp = anchor ? sessions.find((s) => s.id === anchor)?.app : undefined;
    const sameApp = anchorApp !== undefined && anchorApp === app;
    if (mods.shift && anchor && sameApp) {
      const a = order.indexOf(anchor);
      const b = order.indexOf(id);
      if (a >= 0 && b >= 0) {
        setSelected(new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1)));
        return;
      }
    }
    if (mods.ctrl && sameApp) {
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setAnchor(id);
      return;
    }
    selectOnly(id);
    openSession(id);
  };

  // A selection outlives its rows only as long as they exist.
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => sessions.some((s) => s.id === id)));
      return next.size === prev.size ? prev : next;
    });
  }, [sessions]);

  useEffect(() => {
    if (selected.size < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') selectOnly(selSessionRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected.size]);

  const selectedIds = () => sessions.filter((s) => selected.has(s.id)).map((s) => s.id);

  // A drop is one PATCH per row, filing and rank together. On a project
  // or the app row the rows go to the top of that list. Between two rows
  // the rank is spread evenly inside the gap; when the gap cannot hold
  // distinct values the whole list is re-ranked with integer spacing.
  const dropSessions = async (ids: string[], target: DropTarget) => {
    if (target.kind !== 'between') {
      const project = target.kind === 'project' ? target.id : null;
      const top = Date.now();
      for (const [k, id] of ids.entries())
        await client.sessions.patch(id, { project, rank: top - k });
      return;
    }
    const { project } = target;
    const rankOf = (id: string | null) =>
      id ? (sessions.find((s) => s.id === id)?.rank ?? null) : null;
    const above = rankOf(target.above);
    const below = rankOf(target.below);
    const n = ids.length;
    let ranks: number[];
    if (above !== null && below !== null) {
      const step = (above - below) / (n + 1);
      ranks = ids.map((_, k) => above - step * (k + 1));
    } else if (above !== null) ranks = ids.map((_, k) => above - 60_000 * (k + 1));
    else if (below !== null) ranks = ids.map((_, k) => below + 60_000 * (n - k));
    else ranks = ids.map((_, k) => Date.now() - k);
    const distinct = ranks.every(
      (r, k) =>
        (k === 0 || ranks[k - 1]! > r) &&
        (above === null || r < above) &&
        (below === null || r > below),
    );
    if (distinct) {
      for (const [k, id] of ids.entries())
        await client.sessions.patch(id, { project, rank: ranks[k]! });
      return;
    }
    const app = sessions.find((s) => s.id === ids[0])?.app;
    const list = sortSessions(
      sessions.filter(
        (s) => s.app === app && (s.project ?? null) === project && !ids.includes(s.id),
      ),
    ).map((s) => s.id);
    const at = target.below ? list.indexOf(target.below) : list.length;
    const order = [...list.slice(0, at), ...ids, ...list.slice(at)];
    for (const [k, id] of order.entries())
      await client.sessions.patch(id, { project, rank: (order.length - k) * 1000 });
  };

  /** Files the selected rows into a project, or out of every project. */
  const moveSelection = (project: string | null) => {
    const ids = selectedIds();
    closeMenus();
    selectOnly(selSession);
    for (const id of ids) void client.sessions.patch(id, { project });
  };

  /** A project row opens the project and its empty chat, which names it;
   *  pressed again while that chat shows, it closes. */
  const clickProject = (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    const onItsChat = selSession === null && pendingProject === id && selAppId === project.app;
    if ((openProjects[id] ?? false) && onItsChat) {
      setOpenProjects((m) => ({ ...m, [id]: false }));
      return;
    }
    newSession(project.app, id);
  };

  const archiveSelection = () => {
    const ids = selectedIds();
    selectOnly(selSession && !ids.includes(selSession) ? selSession : null);
    for (const id of ids) void client.sessions.patch(id, { archived: true });
  };

  const deleteSelection = async (ids: string[]) => {
    for (const id of ids) await client.sessions.delete(id);
    const list = await refreshSessions();
    if (selSession && ids.includes(selSession)) {
      const remaining = list.filter((s) => s.app === selAppId);
      const next = remaining.length ? remaining[0]!.id : null;
      setSelSession(next);
      selectOnly(next);
    } else selectOnly(selSession);
  };

  const openApp = (appId: string) => {
    closeMenus();
    leaveModes();
    setSelAppId(appId);
    setPendingProject(null);
    setOpenLists((m) => ({ ...m, [appId]: true }));
    const list = sessions.filter((s) => s.app === appId);
    setSelSession(list.length ? list[0]!.id : null);
    selectOnly(list.length ? list[0]!.id : null);
  };

  // Starting a session is an intent, not a record: nothing is written
  // until the first message, so an abandoned one leaves no trace.
  const newSession = (appId: string, project: string | null = null) => {
    leaveModes();
    setSelAppId(appId);
    setSelSession(null);
    setPendingProject(project);
    setOpenLists((m) => ({ ...m, [appId]: true }));
    if (project) setOpenProjects((m) => ({ ...m, [project]: true }));
  };

  /** A copy of the conversation from its current leaf, opened beside it. */
  const forkSession = async (id: string) => {
    const forked = await client.sessions.fork(id).catch(() => null);
    if (!forked) return;
    await refreshSessions();
    leaveModes();
    setSelSession(forked.id);
    selectOnly(forked.id);
  };

  // A prompt handed in from outside the conversation, a
  // `hearthscale://prompt?text=…` link from elsewhere on the machine or
  // the documentation's Ask, starts a session in the named app, else the
  // open one, else the first, with the text as its draft, over any mode
  // that was on screen.
  const openPrompt = useRef<(text: string, app?: string) => void>(() => {});
  openPrompt.current = (text, named) => {
    const app = named ?? selAppId ?? shellApps[0]?.id;
    if (!app) return;
    newSession(app);
    const key = `new:${app}`;
    setMemory((m) => ({
      ...m,
      [key]: { ...readShellRecord(key), ...m[key], draft: textDraft(text) },
    }));
    keepComposer(key);
  };
  /** The installed apps a documentation page can be asked about. */
  const askIn = apps.flatMap((a) =>
    a.state === 'enabled' &&
    a.available &&
    a.manifest.agent &&
    a.manifest.contributes?.main?.kind === 'chat'
      ? [{ id: a.id, name: a.manifest.contributes.main.title ?? a.manifest.name }]
      : [],
  );
  const dropSuggestion = (entry: string) =>
    setSuggestions((m) =>
      Object.fromEntries(
        Object.entries(m).map(([k, v]) => [k, v.filter((s) => s.entry !== entry)]),
      ),
    );
  /** Accepting a proposal installs the entry; an installed app opens on
   *  its enable card, a plugin on its settings page. */
  const acceptSuggestion = async (entry: string) => {
    setInstalling((set) => new Set(set).add(entry));
    setSuggestionNote((m) => dropKey(m, entry));
    try {
      await client.market.install(entry, [], false);
      const list = await client.apps.list();
      setApps(list);
      const installed = list.find((a) => a.id === entry);
      if (installed?.manifest.contributes?.main) openApp(entry);
      else if (installed) openSettings(appPage(entry));
      dropSuggestion(entry);
    } catch (e) {
      setSuggestionNote((m) => ({ ...m, [entry]: problemWords(e) }));
    }
    setInstalling((set) => dropFrom(set, entry));
  };
  useEffect(
    () =>
      window.hearthscale.onOpenUrl((link) => {
        let url: URL;
        try {
          url = new URL(link);
        } catch {
          return;
        }
        const text = url.searchParams.get('text');
        if (url.protocol === 'hearthscale:' && url.host === 'prompt' && text)
          openPrompt.current(text);
        const id = url.searchParams.get('id');
        if (url.protocol === 'hearthscale:' && url.host === 'install' && id) openMarket(id);
      }),
    [],
  );

  const ensureSession = async () => {
    if (selSession) return selSession;
    if (!selAppId) throw new Error('no app to open a session in');
    const s = await client.sessions.create({
      app: selAppId,
      ...(pendingProject && { project: pendingProject }),
    });
    const unsaved = `new:${selAppId}`;
    const chosen = memory[unsaved]?.model;
    if (chosen) await client.sessions.patch(s.id, { model: chosen }).catch(() => {});
    await refreshSessions();
    // The draft and the shelf ride the message that creates the session;
    // the panel moves to the session, and the unsaved screen's record goes.
    const panel = memoryRef.current[unsaved]?.panel;
    dropRecord(unsaved);
    writtenPanels.current.delete(unsaved);
    setMemory((m) => ({
      ...dropKey(m, unsaved),
      [s.id]: { draft: null, shelf: [], ...(panel && { panel }) },
    }));
    setSelSession(s.id);
    return s.id;
  };

  // A result's view is hosted on this window's attachment: the document
  // from the daemon, an instance per hosted result, its app's tools on a
  // click inside, a draft in the composer, and a copy in the panel or
  // over the inner window when it asks for one.
  const views = useMemo<ViewSource>(
    () => ({
      proxyUrl: 'hs-view://host/sandbox.html',
      origin: async () => {
        const state = await window.hearthscale.platform.daemon();
        if (state.kind !== 'running') throw new Error('the daemon is not running');
        return state.url;
      },
      resource: (app, view) => client.views.resource(app, view),
      instance: (target) =>
        client.views.instance({
          app: target.app,
          view: target.view,
          session: target.session,
          call: target.call,
        }),
      call: (instance, name, input, activation) =>
        client.views.call(instance, name, input, activation),
      asset: (instance, id) => client.views.asset(instance, id),
      message: (text) => draftRef.current(textDraft(text)),
      openLink: (url) => chatLive.current.openLink(url),
      open: openViewStable,
      appearance: guestAppearance,
    }),
    [guestAppearance, openViewStable],
  );
  viewsRef.current = views;
  const source = useMemo<ChatSource>(
    () => ({
      children: (session) => client.sessions.list({ spawnedBy: session }),
      openLink: (url) => chatLive.current.openLink(url),
      appName: (app) => chatLive.current.apps.find((a) => a.id === app)?.manifest.name ?? null,
      appIcon: async (app) => {
        const record = chatLive.current.apps.find((a) => a.id === app);
        const icon = record?.manifest.icon;
        if (!record || !icon) return null;
        return appPicture(app, record.manifest.version, perScheme(icon)[chatLive.current.scheme]);
      },
      fileIcon: (path) => window.hearthscale.files.icon(path),
      modelLabel: (card) =>
        chatLive.current.models?.cards.find((c) => c.id === card)?.label ?? null,
      fork: async (session, entry) => (await client.sessions.fork(session, entry)).id,
      saveAsset: (asset, name) => void window.hearthscale.files.save(asset, name),
      openAsset: (asset, name) => void window.hearthscale.files.open(asset, name),
      canOpen: (mediaType) => openingExtension(mediaType) !== null,
      openFile: async (session, handle, path) => {
        const root = (await client.sessions.get(session)).roots.find((r) => r.handle === handle);
        if (!root) return;
        void window.hearthscale.openPath(root.kind === 'file' ? root.path : `${root.path}/${path}`);
      },
      canOpenFile: (path) => openingExtension(mediaTypeOf(path)) !== null,
      ...(showsDiff && {
        showChanges: (paths: string[]) => void chatLive.current.showChanges(paths),
      }),
      changeCounts: async (paths) => {
        const app = chatLive.current.app ?? '';
        const counts: Record<string, { added: number; removed: number }> = {};
        for (const [root, inside] of await reposOf(paths, app)) {
          const parsed = parsePatch(
            (await client.vcs.diff({ root, scope: 'working', paths: inside }, app)).patch,
          );
          if (parsed.kind !== 'files') continue;
          for (const changed of parsed.files) {
            const path = paths.find((p) => slashed(p) === slashed(`${root}/${changed.path}`));
            if (path) counts[path] = { added: changed.additions, removed: changed.deletions };
          }
        }
        return counts;
      },
      views: { kind: 'frame', source: views },
      entries: (id, path) => client.sessions.entries(id, path === 'leaf' ? { path: 'leaf' } : {}),
      events: subscribeTurn,
      post: async (id, event) => {
        try {
          return await client.sessions.post(id, event);
        } catch (e) {
          if (e instanceof ClientError && e.code === 'stale-leaf') {
            throw new Error('the conversation moved in another window; it is reloaded');
          }
          throw e;
        }
      },
      stopCell: (id, cell) => client.sessions.stopCell(id, cell),
      stopProcess: (id, process) => client.sessions.stopProcess(id, process),
      leaf: (id, to, expectedLeaf) => client.sessions.leaf(id, { to, expectedLeaf }),
      assetUrl: (asset) => `hs-asset://${asset}/`,
      assetBlob: async (asset) => {
        const { bytes, mediaType } = await window.hearthscale.files.bytes(asset);
        return new Blob([bytes as BlobPart], { type: mediaType });
      },
      describe: (session, asset) => client.assets.describe(asset, session),
      skills: (target) => client.skills.of(target),
      findFiles: (target, query) => client.fs.find(target, query, FIND_LIMIT),
      warm: (target) => void client.models.warm(target).catch(() => {}),
      harness: (session) => client.sessions.harness(session),
      compact: (session, focus) =>
        client.sessions.compact(session, focus || undefined).then(
          (result) =>
            result.folded
              ? 'Compacted'
              : result.reason === 'nothing-to-fold'
                ? 'Nothing to compact yet'
                : result.reason,
          (e: unknown) =>
            e instanceof ClientError && e.code === 'turn-running'
              ? 'Wait for the reply to finish'
              : e instanceof Error
                ? e.message
                : String(e),
        ),
      roots: async (session) => (await client.sessions.get(session)).roots,
      pickFiles,
      takeFiles,
      attachHeld,
      pickFolder: () => window.hearthscale.pickFolder(),
      attachFolder: async (session, path, mode) => {
        await client.sessions.attachRoot(session, path, mode);
      },
      connectors: async () => {
        const app = chatLive.current.app;
        return (await client.connectors.list()).flatMap((c) => {
          const binding = c.bindings.find((b) => b.app === app);
          return binding ? [{ id: c.config.id, name: c.config.name, on: !binding.disabled }] : [];
        });
      },
      setConnector: (id, on) => client.connectors.setDisabled(id, chatLive.current.app ?? '', !on),
      manageConnectors: () => chatLive.current.openSettings('connectors'),
    }),
    [subscribeTurn, views, showsDiff],
  );
  const greeting = useMemo(
    () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]!,
    [selSession],
  );

  // A request docks on the composer of the conversation on screen that it
  // belongs to, directly or through a helper; on an own app's page, it
  // docks where the page placed its composer; every other one floats over
  // the inner window.
  const shownHere = (ask: Ask) =>
    inMode &&
    selSession !== null &&
    (ask.session === selSession || ask.authoritySession === selSession);
  const dockedAsks = showChat ? asks.filter(shownHere) : [];
  const anchoredAsks = showOwn && selAppId && anchored.has(selAppId) ? asks.filter(shownHere) : [];
  const floatingAsks = asks.filter((a) => !dockedAsks.includes(a) && !anchoredAsks.includes(a));
  const needsYou = useMemo(
    () => new Set(asks.flatMap((a) => [a.session, a.authoritySession].filter(Boolean) as string[])),
    [asks],
  );
  const answerAsk = (ask: Ask, answer: AskAnswer) => {
    setAsks((open) => open.filter((a) => a.id !== ask.id));
    // Sign in on an app's sign-in card is this window's to run: its start
    // answers the card, then the browser opens. A second press on the same
    // card starts nothing.
    const login = ask.kind === 'app.login' && answer.allow ? ask.facts.login : undefined;
    if (login) {
      if (signingIn.current.has(login)) return;
      signingIn.current.add(login);
      void browserSignIn(async (redirectUri) => ({
        address: await client.apps.startLogin(login, redirectUri),
        finish: (callback) => client.apps.finishLogin(login, callback),
      }))
        .catch((e: unknown) => {
          void refreshAsks();
          window.hearthscale.notify({
            title: `Sign in to ${serviceOf(ask.facts.authorizationEndpoint)}`,
            body: problemWords(e),
          });
        })
        .finally(() => signingIn.current.delete(login));
      return;
    }
    // An answer to a request that is closed only drops it; any other
    // refusal leaves it open, and the notice gives the reason.
    void client.asks.answer(ask.id, answer).catch((e: unknown) => {
      void refreshAsks();
      if (e instanceof ClientError && e.code === 'not-found') return;
      window.hearthscale.notify({ title: 'Your answer was not saved', body: problemWords(e) });
    });
  };
  /** The words that answer the first of these requests, when it is the
   *  agent's question. */
  const wordsFor = (list: Ask[]) => {
    const ask = list[0];
    return ask?.kind === 'question'
      ? (text: string) => answerAsk(ask, { allow: true, text })
      : undefined;
  };
  const chatWords = wordsFor(dockedAsks);
  const pickFor = (shape: 'folder' | 'file') =>
    shape === 'folder' ? window.hearthscale.pickFolder() : window.hearthscale.pickFile();
  /** The panel of the first of several requests; a docked one counts
   *  presses from when it appeared or its place last moved. */
  const askPanel = (list: Ask[], placement: 'docked' | 'floating', movedAt = 0) => {
    const ask = list[0];
    if (!ask) return null;
    const owner = ask.principal.kind === 'app' ? ask.principal.id : 'Hearthscale';
    const name = apps.find((a) => a.id === owner)?.manifest.name ?? owner;
    const helper =
      ask.session && ask.session !== ask.authoritySession
        ? children.find((s) => s.id === ask.session)?.title
        : undefined;
    return (
      <AskPanel
        key={ask.id}
        ask={ask}
        appName={name}
        {...(helper && { helper })}
        count={list.length}
        placement={placement}
        since={Math.max(firstShown(ask.id, placement), movedAt)}
        keys={placement === 'floating' || floatingAsks.length === 0}
        onAnswer={(answer) => answerAsk(ask, answer)}
        onPick={pickFor}
      />
    );
  };
  const held = selSession ? (suggestions[selSession] ?? []) : [];
  const chatDock =
    dockedAsks.length > 0 || held.length > 0 ? (
      <>
        {askPanel(dockedAsks, 'docked')}
        {held.map((s) => (
          <SuggestionDrawer
            key={s.entry}
            name={s.name}
            busy={installing.has(s.entry)}
            {...(suggestionNote[s.entry] !== undefined && { note: suggestionNote[s.entry] })}
            onInstall={() => void acceptSuggestion(s.entry)}
            onDismiss={() => dropSuggestion(s.entry)}
          />
        ))}
      </>
    ) : undefined;
  const pendingName = pendingProject
    ? projects.find((p) => p.id === pendingProject)?.name
    : undefined;

  selSessionRef.current = selSession;

  return (
    <PlatformEvents.Provider value={subscribeTurn}>
      <div
        className="hs-shell-frame"
        data-collapsed={collapsed ? 'true' : 'false'}
        data-sdrag={sdrag ? 'true' : 'false'}
        data-rdrag={rdrag ? 'true' : 'false'}
        data-vswitch={vswitch ? 'true' : 'false'}
        onClick={closeMenus}
      >
        <div className="hs-frame-tint" />
        <div className="hs-frame-glass" />
        <div className="hs-frame-gloss" />
        <div className="hs-frame-grain" />

        <TitleBar
          onHelp={() => openDocs(market ? marketHelp() : helpTarget(settings?.page ?? null))}
          onProfile={() => void openAccount()}
          settingsOpen={settings !== null}
          onSettings={() => (settings ? leaveModes() : openSettings())}
        />

        <div className="hs-frame-body">
          <div className="hs-side">
            {docs ? (
              <DocsNav
                collapsed={collapsed}
                manifest={typeof manifest === 'object' ? manifest : null}
                slug={docs.slug}
                query={docsQuery}
                onQuery={setDocsQuery}
                onPage={(slug, hash) => setDocs({ slug, hash })}
                onLink={(href) => void window.hearthscale.openExternal(href)}
                onBack={closeDocs}
              />
            ) : settings ? (
              <SettingsNav
                collapsed={collapsed}
                page={settings.page}
                query={settings.query}
                visiblePages={settingsPages}
                apps={apps}
                onPage={setSettingsPage}
                onQuery={setSettingsQuery}
                onBack={closeSettings}
              />
            ) : (
              <Sidebar
                collapsed={collapsed}
                onMarketplace={() => openMarket()}
                apps={shellApps}
                sessions={sessions}
                helpers={children}
                selectedSession={market ? null : selSession}
                selected={market ? new Set<string>() : selected}
                onSessionClick={clickSession}
                onSelectRow={selectOnly}
                onDragging={setSdrag}
                onDrop={(ids, target) => void dropSessions(ids, target)}
                onReorderApps={setAppOrder}
                onSelectionMove={(id, e) => openMenu('move', id, e)}
                onSelectionArchive={archiveSelection}
                onSelectionDelete={() => setDeleting(selectedIds())}
                running={running}
                unread={unread}
                waiting={needsYou}
                renaming={renaming}
                onRename={(id, title) => {
                  setRenaming(null);
                  void client.sessions.patch(id, { title });
                }}
                onRenameCancel={() => setRenaming(null)}
                onPin={(id, pinned) => void client.sessions.patch(id, { pinned })}
                selectedApp={market ? null : selAppId}
                openLists={openLists}
                menuApp={menu?.key === 'app' ? menuTarget : null}
                menuSession={menu?.key === 'session' ? menuTarget : null}
                onToggleList={(id) => setOpenLists((m) => ({ ...m, [id]: !(m[id] ?? false) }))}
                onOpenApp={openApp}
                onAppMenu={(id, e) => openMenu('app', id, e)}
                onNewSession={newSession}
                onNewChoice={(id, e) => openMenu('new', id, e)}
                onSessionMenu={(id, e) => openMenu('session', id, e)}
                projects={projects}
                openProjects={openProjects}
                onProjectClick={clickProject}
                onOpenProject={(id) => setOpenProjects((m) => ({ ...m, [id]: true }))}
                menuProject={menu?.key === 'project' ? menuTarget : null}
                onProjectMenu={(id, e) => openMenu('project', id, e)}
                renamingProject={renamingProject}
                onRenameProject={(id, name) => {
                  setRenamingProject(null);
                  void client.projects.patch(id, { name }).catch(() => {});
                }}
                onRenameProjectCancel={() => setRenamingProject(null)}
                creatingProject={creatingProject}
                onCreateProject={(app, name) => {
                  setCreatingProject(null);
                  void client.projects
                    .create(app, name)
                    .then((p) => setOpenProjects((m) => ({ ...m, [p.id]: true })))
                    .catch(() => {});
                }}
                onCreateProjectCancel={() => setCreatingProject(null)}
              />
            )}
          </div>

          <div className="hs-window-wrap">
            <div className="hs-window">
              <BrowserPages host={pageHost} pages={browserPages} onPatch={patchPage} />
              {daemon?.kind === 'stopped' && (
                <div className="hs-window-notice" role="alert">
                  <Card variant="gate">
                    <span className="hs-window-notice-text">{daemon.reason}</span>
                    <Button
                      variant="primary"
                      icon={<RestartGlyph size={14} />}
                      disabled={restarting}
                      onClick={() => {
                        setRestarting(true);
                        void window.hearthscale.platform
                          .restartDaemon()
                          .finally(() => setRestarting(false));
                      }}
                    >
                      {restarting ? 'Restarting…' : 'Restart'}
                    </Button>
                  </Card>
                </div>
              )}
              {floatingAsks.length > 0 && (
                <div className="hs-ask-float">{askPanel(floatingAsks, 'floating')}</div>
              )}
              {sheetView && (
                <ViewSheet
                  target={sheetView.target}
                  source={views}
                  title={sheetView.title}
                  onClose={closeSheet}
                />
              )}
              {docs ? (
                <DocsView
                  manifest={manifest}
                  onRetry={readManifest}
                  slug={docs.slug}
                  hash={docs.hash}
                  sidebarToggle={sidebarToggle}
                  onPage={(slug, hash) => setDocs({ slug, hash })}
                  onExternal={(url) => void window.hearthscale.openExternal(url)}
                  askIn={askIn}
                  onAsk={(app, text) => openPrompt.current(text, app)}
                  onClose={closeDocs}
                />
              ) : market ? (
                <MarketView
                  apps={apps}
                  openId={market.id}
                  onOpen={(id) => setMarket({ id })}
                  sidebarToggle={sidebarToggle}
                  onExternal={(url) => void window.hearthscale.openExternal(url)}
                  onSettings={(page) => openSettings(page)}
                  onClose={closeMarket}
                />
              ) : settings ? (
                <SettingsView
                  page={settings.page}
                  query={settings.query}
                  apps={apps}
                  onAppsChanged={() => void refreshApps()}
                  onMarket={(id) => openMarket(id)}
                  hits={settingsHits}
                  names={settingsIndex.names}
                  sidebarToggle={sidebarToggle}
                  onPage={setSettingsPage}
                  onQuery={setSettingsQuery}
                  onClose={closeSettings}
                  onDocs={openDocs}
                  onIntroduction={(app) => {
                    closeSettings();
                    setWalk({ app });
                  }}
                />
              ) : (
                <>
                  <div className="hs-toolbar">
                    {sidebarToggle}

                    {selApp && (
                      <span
                        className={[showChat ? 'hs-tipwrap hs-hovbox' : undefined, 'hs-app-picker']
                          .filter(Boolean)
                          .join(' ')}
                        onClick={showChat ? () => newSession(selApp.id) : undefined}
                        style={{ cursor: showChat ? 'pointer' : undefined }}
                      >
                        <span className="hs-toolbar-mark">
                          <AppMark app={selApp} size={18} />
                        </span>
                        <span className="hs-toolbar-label">{appName}</span>
                        {showChat && <Tip style={{ top: 34, left: 0 }} title="New session" />}
                      </span>
                    )}
                    {selAppId && session && (
                      <>
                        <span className="hs-breadcrumb-separator">/</span>
                        <span className="hs-session-title">{session.title}</span>
                      </>
                    )}

                    <span className="hs-flex-spacer" />
                    {pickerKinds.length > 0 && models && (
                      <ModelPicker
                        kinds={pickerKinds}
                        providers={models.providers}
                        {...(serverStarting && { waiting: 'Starting the Server…' })}
                        onPick={pickModel}
                      />
                    )}
                    {hasPanel && (
                      <span
                        className="hs-tipwrap hs-hovmut hs-toolbar-button"
                        onClick={togglePanel}
                      >
                        {panelState.open ? (
                          <PanelOpenGlyph size={16} />
                        ) : (
                          <PanelClosedGlyph size={16} />
                        )}
                        <Tip
                          style={{ top: 34, right: 0 }}
                          title="Toggle panel"
                          chip={keyChip('panel.toggle')}
                        />
                      </span>
                    )}
                  </div>

                  <div className="hs-crow">
                    <div className="hs-main-view">
                      {showChat ? (
                        <Chat
                          sessionId={selSession}
                          source={source}
                          ensureSession={ensureSession}
                          app={selAppId!}
                          {...(!selSession &&
                            pendingProject && {
                              project: pendingProject,
                              ...(pendingName && { destination: pendingName }),
                            })}
                          draft={mem.draft ?? null}
                          onDraftChange={setDraft}
                          shelf={mem.shelf ?? []}
                          onShelfChange={(items) => patchShelf(() => items)}
                          dock={chatDock}
                          answering={dockedAsks.length > 0}
                          {...(chatWords && { answerText: chatWords })}
                          greeting={greeting}
                          {...(waiting && { waiting })}
                          stopped={daemon?.kind === 'stopped'}
                          {...(forkedFrom && { forkedFrom })}
                          onOpenSession={openSession}
                          records={chatRecords}
                          {...(selApp?.manifest.agent &&
                            levels && {
                              composerLeading: (
                                <PermissionLevelControl
                                  scope="app"
                                  plain
                                  dir="up"
                                  appName={selApp.manifest.name}
                                  level={levels.apps[selApp.id] ?? null}
                                  inForce={levels.apps[selApp.id] ?? levels.global}
                                  {...(levels.autoUnavailable && {
                                    autoUnavailable: levels.autoUnavailable,
                                  })}
                                  onChange={(next) => setAppLevel(selApp.id, next)}
                                />
                              ),
                              ...(shownRefused?.app === selApp.id && {
                                levelRefused: shownRefused.words,
                              }),
                            })}
                        />
                      ) : showEnable && selApp ? (
                        <EnableCard
                          key={selApp.id}
                          app={selApp}
                          apps={apps}
                          onEnabled={() => void refreshApps()}
                        />
                      ) : (
                        !showOwn && (
                          <div className="hs-empty-view">
                            <UiIcon name="app" size={30} />
                            <span className="hs-empty-view-title">No apps yet</span>
                          </div>
                        )
                      )}
                      {daemonUrl &&
                        keptRealms
                          .filter((id) => ownApps.has(id))
                          .map((id) => {
                            const onScreen = showOwn && selAppId === id;
                            return (
                              <RealmSlot
                                key={realmKey(daemonUrl, id, apps)}
                                url={daemonUrl}
                                app={id}
                                slot={{ kind: 'main', ...(onScreen && { session: selSession }) }}
                                shown={onScreen}
                                appearance={guestAppearance}
                                onSession={(session) => realmSession(id, session)}
                                onOpenView={openViewStable}
                                onOpenLink={(url) => chatLive.current.openLink(url)}
                                {...realmHost(id)}
                                dock={
                                  onScreen && anchoredAsks.length > 0
                                    ? (movedAt) => askPanel(anchoredAsks, 'docked', movedAt)
                                    : null
                                }
                                answerText={onScreen ? wordsFor(anchoredAsks) : undefined}
                                onAnchor={(placed) =>
                                  setAnchored((held) =>
                                    placed === held.has(id)
                                      ? held
                                      : placed
                                        ? new Set(held).add(id)
                                        : dropFrom(held, id),
                                  )
                                }
                              />
                            );
                          })}
                    </div>
                    {hasPanel && (
                      <Panel
                        state={panelState}
                        onChange={patchPanel}
                        onResizing={setRdrag}
                        source={panelSource}
                        onAttach={attachFromPanel}
                        onFileMenu={(path, e) => openMenu('file', path, e)}
                        onQuote={(shell, text) =>
                          addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
                        }
                        onComment={(comment) => addToShelf([{ kind: 'comment', comment }])}
                        onPatchRead={(diff, patch) =>
                          patchShelf((items) => {
                            const kept = items.filter(
                              (i) => i.kind !== 'comment' || survives(patch, diff, i.comment),
                            );
                            return kept.length === items.length ? items : kept;
                          })
                        }
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {deleting && (
          <ShellConfirm
            title={
              deleting.length === 1 ? 'Delete this session?' : `Delete ${deleting.length} sessions?`
            }
            body={
              deleting.length === 1
                ? 'It is gone for good, with everything it did.'
                : 'They are gone for good, with everything they did.'
            }
            action={deleting.length === 1 ? 'Delete session' : `Delete ${deleting.length} sessions`}
            onConfirm={() => {
              const ids = deleting;
              setDeleting(null);
              void deleteSelection(ids);
            }}
            onCancel={() => setDeleting(null)}
          />
        )}

        {deletingProject && (
          <ShellConfirm
            title={`Delete ${projects.find((p) => p.id === deletingProject)?.name ?? 'this project'}?`}
            body="Its conversations stay and move to the list without a project. The project's folder stays on this computer."
            action="Delete project"
            onConfirm={() => {
              const id = deletingProject;
              setDeletingProject(null);
              void client.projects.delete(id).catch(() => {});
            }}
            onCancel={() => setDeletingProject(null)}
          />
        )}

        {menu?.key === 'file' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<AttachPlusGlyph size={14} />}
              label="Add to chat"
              onClick={() => {
                const path = menuTarget;
                closeMenus();
                attachFromPanel(path);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'session' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<PencilGlyph size={14} />}
              label="Rename"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setRenaming(id);
              }}
            />
            <MItem
              icon={<ArchiveGlyph size={14} />}
              label="Archive"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                void client.sessions.patch(id, { archived: true });
              }}
            />
            <MItem
              icon={<PinGlyph size={14} />}
              label={sessions.find((s) => s.id === menuTarget)?.pinned ? 'Unpin' : 'Pin'}
              onClick={() => {
                const id = menuTarget;
                const pinned = sessions.find((s) => s.id === id)?.pinned ?? false;
                closeMenus();
                void client.sessions.patch(id, { pinned: !pinned });
              }}
            />
            <MItem
              icon={<ForkGlyph size={14} />}
              label="Fork"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                void forkSession(id);
              }}
            />
            {(() => {
              const s = sessions.find((row) => row.id === menuTarget);
              const choices = s ? projects.filter((p) => p.app === s.app) : [];
              if (!s || (choices.length === 0 && !s.project)) return null;
              return (
                <>
                  <MDivider />
                  {choices
                    .filter((p) => p.id !== s.project)
                    .map((p) => (
                      <MItem
                        key={p.id}
                        icon={<ProjectGlyph open={false} empty={false} size={14} />}
                        label={`Move to ${p.name}`}
                        onClick={() => {
                          closeMenus();
                          void client.sessions.patch(s.id, { project: p.id });
                        }}
                      />
                    ))}
                  {s.project && (
                    <MItem
                      icon={<FolderGlyph size={14} />}
                      label="Remove from project"
                      onClick={() => {
                        closeMenus();
                        void client.sessions.patch(s.id, { project: null });
                      }}
                    />
                  )}
                </>
              );
            })()}
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Delete"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setDeleting([id]);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'app' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            <MItem
              icon={<GearGlyph size={14} />}
              label="App settings"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                openSettings(appPage(id));
              }}
            />
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Revoke permissions"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setRevoking(id);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'move' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            {projects
              .filter((p) => p.app === menuTarget)
              .map((p) => (
                <MItem
                  key={p.id}
                  icon={<ProjectGlyph open={false} empty={false} size={14} />}
                  label={p.name}
                  onClick={() => moveSelection(p.id)}
                />
              ))}
            <MDivider />
            <MItem
              icon={<FolderGlyph size={14} />}
              label="No project"
              onClick={() => moveSelection(null)}
            />
          </MenuSurface>
        )}

        <QuitSheet />

        {revoking && (
          <ShellConfirm
            title={`Revoke ${apps.find((a) => a.id === revoking)?.manifest.name ?? 'this app'}’s permissions?`}
            body="Every folder, file and right you gave it is taken back. It asks again when it needs one."
            action="Revoke permissions"
            onConfirm={() => {
              const id = revoking;
              setRevoking(null);
              void client.apps.revoke(id).catch(() => {});
            }}
            onCancel={() => setRevoking(null)}
          />
        )}

        {menu?.key === 'new' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<PencilGlyph size={14} />}
              label="New conversation"
              onClick={() => {
                const app = menuTarget;
                closeMenus();
                newSession(app, null);
              }}
            />
            <MItem
              icon={<ProjectGlyph open={false} empty size={14} />}
              label="New project"
              onClick={() => {
                const app = menuTarget;
                closeMenus();
                setOpenLists((m) => ({ ...m, [app]: true }));
                setCreatingProject(app);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'project' && menuTarget && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            <MItem
              icon={<PencilGlyph size={14} />}
              label="Rename"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setRenamingProject(id);
              }}
            />
            <MItem
              icon={<DocGlyph size={14} />}
              label="Instructions"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setInstructionsFor(id);
              }}
            />
            <MItem
              icon={<FolderGlyph size={14} />}
              label="Open folder"
              onClick={() => {
                const folder = projects.find((p) => p.id === menuTarget)?.folder;
                closeMenus();
                if (folder) void window.hearthscale.openPath(folder);
              }}
            />
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Delete project"
              onClick={() => {
                const id = menuTarget;
                closeMenus();
                setDeletingProject(id);
              }}
            />
          </MenuSurface>
        )}

        {instructionsFor &&
          (() => {
            const project = projects.find((p) => p.id === instructionsFor);
            return project ? (
              <ShellTextSheet
                title={`Instructions for ${project.name}`}
                hint="Every conversation in this project reads this before it starts."
                placeholder="What the assistant should know or do in this project…"
                initial={project.instructions}
                onSave={(text) => {
                  setInstructionsFor(null);
                  void client.projects.patch(project.id, { instructions: text }).catch(() => {});
                }}
                onCancel={() => setInstructionsFor(null)}
              />
            ) : null;
          })()}

        {walk &&
          (walk.app === null ? (
            <ClientOnboarding onClose={closeWalk} />
          ) : walkApp ? (
            <AppOnboarding app={walkApp} onClose={closeWalk} />
          ) : null)}
      </div>
    </PlatformEvents.Provider>
  );
}

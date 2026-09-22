/**
 * The shell: one continuous frosted-glass sheet (grab bar + sidebar) over
 * the color-blob layer, with the solid inner window floating on it. Owns
 * the app-level state — apps, sessions, selection, menus, per-session
 * memory — and the one session-event subscription every part feeds from.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { meetsModelRequirement } from '@hearthscale/contract';
import type {
  AppCatalogEntry,
  AppManifest,
  Ask,
  AskAnswer,
  ConnectorInfo,
  Grant,
  InferenceCatalog,
  ModelCard,
  PermissionLevel,
  PlatformEvent,
  ProjectRecord,
  SessionHarness,
  SessionSummary,
} from '@hearthscale/contract';
import {
  anchorFrom,
  ArchiveGlyph,
  AttachPlusGlyph,
  BrandMark,
  ModelAvatar,
  brandOfModel,
  ChevronDownGlyph,
  CompactGlyph,
  DocGlyph,
  FolderGlyph,
  CloudGlyph,
  GearGlyph,
  LaptopGlyph,
  MarketGlyph,
  MDivider,
  MenuSurface,
  MItem,
  MSection,
  MSub,
  NetworkGlyph,
  PanelClosedGlyph,
  PanelOpenGlyph,
  PencilGlyph,
  PinGlyph,
  PlugGlyph,
  PlusGlyph,
  ShellConfirm,
  ShellTextSheet,
  SideNarrowGlyph,
  SideWideGlyph,
  TextField,
  Tip,
  Toggle,
  TrashGlyph,
  type ChatIconName,
  type MenuAnchor,
} from '@hearthscale/ui';
import {
  answerAsk,
  attachRoot,
  compactSession,
  createProject,
  createSession,
  deleteProject,
  deleteSession,
  getAccount,
  getHarness,
  getHello,
  getInferenceModels,
  getMarket,
  getSession,
  listApps,
  listConnectors,
  listGrants,
  listProjects,
  listSessions,
  patchProject,
  patchSession,
  refreshMarket,
  revokeApp,
  setConnectorDisabled,
  startAccountLink,
  subscribeEvents,
} from '../api.ts';
import { AppIcon } from '../appIcons.tsx';
import { previewKind } from '../artifacts.ts';
import { baseName } from '../fileIcons.tsx';
import { levelOf, useLevels } from '../levels.ts';
import { AppMainView } from './AppMainView.tsx';
import { useBrowserDriver } from '../browserDriver.tsx';
import { ChatView, type ContextUse, type TerminalQuote } from './ChatView.tsx';
import {
  PANEL_DEFAULT,
  RightPanel,
  newTabId,
  type AppPanel,
  type DiffSource,
  type PanelState,
  type PanelTab,
} from './RightPanel.tsx';
import type { ReviewComment } from '../review.ts';
import { AppOnboarding, ClientOnboarding } from './onboarding/Onboarding.tsx';
import { Sidebar, type DropTarget, type ShellApp } from './Sidebar.tsx';
import { TitleBar } from './TitleBar.tsx';
import { DocsNav } from './docs/DocsNav.tsx';
import { DocsView } from './docs/DocsView.tsx';
import { fetchManifest, type DocsManifest } from './docs/manifest.ts';
import { helpTarget, marketHelp, type DocsTarget } from './docs/targets.ts';
import { MarketView } from './market/MarketView.tsx';
import {
  bindingOf,
  comboFromEvent,
  commandFor,
  displayCombo,
  useKeybindingOverrides,
} from './keybindings.ts';
import { SettingsNav } from './settings/SettingsNav.tsx';
import { SettingsView } from './settings/SettingsView.tsx';
import { searchSettings, useSettingsIndex } from './settings/search.ts';
import { PlatformEvents } from '../events.ts';

/** The picker's fixed order: this computer, then the network, then
 *  everything hosted elsewhere. */
const PLACE_ORDER: Record<ModelCard['location'], number> = { local: 0, lan: 1, cloud: 2 };

const PLACE_TITLE: Record<ModelCard['location'], string> = {
  local: 'Runs on this computer',
  lan: 'Runs on your network',
  cloud: 'Runs in the cloud',
};

/** Where a card runs, as its mark. A card the platform could not resolve
 *  has no place, and the chip draws the local mark it sits beside. */
function PlaceGlyph({ place, size = 16 }: { place?: ModelCard['location']; size?: number }) {
  const style = { color: 'var(--mut)' };
  if (place === 'lan') return <NetworkGlyph size={size} style={style} />;
  if (place === 'cloud') return <CloudGlyph size={size} style={style} />;
  return <LaptopGlyph size={size} style={style} />;
}

/** The execution location and the catalogue's publisher identity. */
function ModelMarks({ card, size = 16 }: { card?: ModelCard; size?: number }) {
  const brand = card ? brandOfModel(card.name) : null;
  return (
    <>
      <PlaceGlyph place={card?.location} size={size} />
      {card?.identity ? (
        <ModelAvatar identity={card.identity} size={size} />
      ) : (
        brand && <BrandMark brand={brand} size={size} />
      )}
    </>
  );
}

function dropFrom(set: Set<string>, id: string): Set<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

/** The sidebar's order: pinned rows first, then the manual rank, highest first. */
/** A parameter count as a person reads it: 100,000,000,000 is 100B. */
function formatParams(params: number): string {
  if (params >= 1e12) return `${Math.round(params / 1e11) / 10}T`;
  if (params >= 1e9) return `${Math.round(params / 1e8) / 10}B`;
  return `${Math.round(params / 1e5) / 10}M`;
}

function sortSessions(list: SessionSummary[]): SessionSummary[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.rank - a.rank);
}

function dropKey<T>(map: Record<string, T>, key: string): Record<string, T> {
  if (!(key in map)) return map;
  const rest = { ...map };
  delete rest[key];
  return rest;
}

/** Where one session's panel record lives, by the key its memory is under. */
const PANEL_KEY = 'shell:panel:';

/** The panel a relaunch brings back: the strip's shape, and the fields that
 *  name each tab. A page's favicon, the agent-driven mark and everything a
 *  live pty knows — its shell, its status, its scrollback — are read again
 *  on attach, so none of them is written. */
function panelRecord(panel: PanelState): string {
  return JSON.stringify({
    open: panel.open,
    w: panel.w,
    full: panel.full,
    active: panel.active,
    tabs: panel.tabs.map((tab) => ({
      id: tab.id,
      kind: tab.kind,
      title: tab.title,
      path: tab.path,
      url: tab.url,
      source: tab.source,
      term: tab.term,
      key: tab.key,
    })),
  });
}

function storedPanel(key: string): PanelState | null {
  const raw = localStorage.getItem(PANEL_KEY + key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PanelState;
  } catch {
    return null;
  }
}

interface SessionMemory {
  draft?: string;
  /** Files handed to the next message as context, by absolute path. */
  attached?: string[];
  /** Terminal selections riding with the next message as quoted text. */
  quotes?: TerminalQuote[];
  /** Diff lines the user commented on, riding with the next message as
   *  review blocks. */
  comments?: ReviewComment[];
  model?: string;
  panel?: PanelState;
}

export function Shell() {
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [placements, setPlacements] = useState<Grant[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [catalog, setCatalog] = useState<InferenceCatalog | null>(null);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('shell:collapsed') === 'true',
  );
  const [openLists, setOpenLists] = useState<Record<string, boolean>>({});
  const [selAppId, setSelAppId] = useState<string | null>(null);
  const [selSession, setSelSession] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [modelQuery, setModelQuery] = useState('');
  const [menuSession, setMenuSession] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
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
  const [menuProject, setMenuProject] = useState<string | null>(null);
  const [renamingProject, setRenamingProject] = useState<string | null>(null);
  const [appOrder, setAppOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:appOrder') ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const [creatingProject, setCreatingProject] = useState<string | null>(null);
  const [instructionsFor, setInstructionsFor] = useState<string | null>(null);
  /** The project a session started from the sidebar is born into. */
  const [pendingProject, setPendingProject] = useState<string | null>(null);
  /** Sessions with a turn running, from hello and the stream. */
  const [running, setRunning] = useState<Set<string>>(() => new Set());
  /** Sessions whose turn finished while another was on screen — this
   *  window's view state, kept across restarts. */
  const [unread, setUnread] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('shell:unread') ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const selSessionRef = useRef<string | null>(null);
  const [menuApp, setMenuApp] = useState<string | null>(null);
  const [menuFile, setMenuFile] = useState<string | null>(null);
  const [memory, setMemory] = useState<Record<string, SessionMemory>>({});
  const [globalAsk, setGlobalAsk] = useState<Ask | null>(null);
  const [ctx, setCtx] = useState<ContextUse>({ pct: 0, used: 0, window: 0, processed: 0 });
  const [compacting, setCompacting] = useState(false);
  const [compactNote, setCompactNote] = useState<string | null>(null);
  const [settings, setSettings] = useState<{
    page: string;
    query: string;
    reveal: string | null;
  } | null>(null);
  /** The documentation on screen, over whatever was there. */
  const [docs, setDocs] = useState<DocsTarget | null>(null);
  const [docsQuery, setDocsQuery] = useState('');
  /** The Marketplace mode: the browse screen, or one entry's page. */
  const [market, setMarket] = useState<{ id: string | null } | null>(null);
  const [manifest, setManifest] = useState<DocsManifest | 'failed' | null>(null);
  /** The walkthrough on screen, and nothing else while one is: the
   *  client's own first run until this install has finished it, an app's
   *  introduction, and either one again on demand from settings. */
  const [walk, setWalk] = useState<{ app: string | null } | null>(
    window.hearthscale.onboardingSeen().client === true ? null : { app: null },
  );
  /** An app whose introduction was closed before its end: it is offered
   *  again at the next start, not again in this one. */
  const introDismissed = useRef(new Set<string>());
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [harness, setHarness] = useState<SessionHarness | null>(null);
  const lastSettingsPage = useRef('general');
  const [rdrag, setRdrag] = useState(false);
  const [sdrag, setSdrag] = useState(false);
  /** The selected sidebar rows and the row a Shift range starts from. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [menuMoveApp, setMenuMoveApp] = useState<string | null>(null);
  const [vswitch, setVswitch] = useState(false);

  const menuTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listeners = useRef(new Set<(event: PlatformEvent) => void>());

  const refreshSessions = useCallback(async () => {
    const list = await listSessions();
    setSessions(list);
    return list;
  }, []);

  // Which app draws a panel inside which window: one `panel.place` grant
  // per placement, whose subject is `<host app>/<panel>`.
  const refreshPlacements = useCallback(() => {
    void listGrants()
      .then((rows) => setPlacements(rows.filter((g) => g.capability === 'panel.place')))
      .catch(() => {});
  }, []);

  // The merged catalogue is the platform's to serve: every provider and
  // every card it holds, whatever state each provider is in.
  const refreshModels = useCallback(async () => {
    try {
      setCatalog(await getInferenceModels());
    } catch {
      setCatalog(null);
    }
  }, []);

  // One subscription for the window's lifetime; the chat view listens
  // through the fan-out. Session rows update from the stream's own
  // events; a reconnect refetches once, then resumes at the last durable
  // seq. Asks with no session — the files panel confirming a protected
  // read — float over the shell instead of a transcript.
  useEffect(() => {
    return subscribeEvents({
      onEvent: (event) => {
        for (const listener of listeners.current) listener(event);
        if (event.type === 'turn/started') {
          setRunning((s) => new Set(s).add(event.sessionId));
        }
        if (event.type === 'turn/finished') {
          setRunning((s) => {
            const next = new Set(s);
            next.delete(event.sessionId);
            return next;
          });
          if (event.sessionId !== selSessionRef.current) {
            setUnread((s) => new Set(s).add(event.sessionId));
          }
        }
        if (event.type === 'session/created' || event.type === 'session/updated') {
          void getSession(event.sessionId)
            .then((summary) => {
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
        }
        if (event.type === 'session/deleted') {
          setSessions((rows) => rows.filter((r) => r.id !== event.sessionId));
          setUnread((s) => dropFrom(s, event.sessionId));
          setMemory((m) => dropKey(m, event.sessionId));
          localStorage.removeItem(PANEL_KEY + event.sessionId);
        }
        if (event.type === 'app/disabled') {
          setMemory((m) => dropKey(m, `new:${event.app}`));
          localStorage.removeItem(`${PANEL_KEY}new:${event.app}`);
        }
        if (event.type === 'project/changed') {
          void listProjects()
            .then(setProjects)
            .catch(() => {});
        }
        if (event.type === 'connector/status') refreshConnectors();
        if (event.type === 'grant/changed') refreshPlacements();
        if (event.type === 'model/residency' || event.type === 'provider/changed') {
          void refreshModels();
        }
        if (
          event.type === 'app/enabled' ||
          event.type === 'app/disabled' ||
          event.type === 'app/changed'
        ) {
          void listApps()
            .then(setApps)
            .catch(() => {});
          // The catalogue names what each installed app resolves to.
          void refreshModels();
        }
        if (event.type === 'ask/opened' && !event.ask.sessionId) setGlobalAsk(event.ask);
        if (event.type === 'ask/closed') {
          setGlobalAsk((current) => (current && current.id === event.askId ? null : current));
        }
        // A scheduled or heartbeat turn landed while nobody watched: the OS
        // notification carries the click that opens its session.
        if (event.type === 'notify') {
          const os = new Notification(event.title, { body: event.body });
          const sessionId = event.sessionId;
          if (sessionId) {
            os.onclick = () => {
              window.focus();
              void getSession(sessionId)
                .then((summary) => {
                  setSessions((rows) =>
                    rows.some((r) => r.id === summary.id) ? rows : sortSessions([summary, ...rows]),
                  );
                  setSelAppId(summary.app);
                  setSelSession(sessionId);
                })
                .catch(() => {});
            };
          }
        }
      },
      onReconnect: () => {
        void refreshSessions();
        void refreshModels();
        refreshPlacements();
        void getHello()
          .then((hello) => setRunning(new Set(hello.running ?? [])))
          .catch(() => {});
        for (const listener of listeners.current) listener({ type: 'resync' });
      },
    });
  }, [refreshSessions, refreshModels, refreshPlacements]);

  const subscribeTurn = useCallback((fn: (event: PlatformEvent) => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  const { levels, set: setAppLevel } = useLevels(subscribeTurn);

  // The agent-driven browser: commands from the browser app run
  // against the selected session's visible tab, or an offscreen one on
  // the same profile when headless or off screen.
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  selSessionRef.current = selSession;
  const drivenPool = useBrowserDriver({
    subscribe: subscribeTurn,
    selectedSession: () => selSessionRef.current,
    getPanel: (sessionId) => memoryRef.current[sessionId]?.panel ?? PANEL_DEFAULT,
    patchPanel: (sessionId, patch) =>
      setMemory((m) => {
        const cur = m[sessionId] ?? {};
        return {
          ...m,
          [sessionId]: { ...cur, panel: { ...(cur.panel ?? PANEL_DEFAULT), ...patch } },
        };
      }),
  });

  // Boot: sessions, the app catalog, and the model catalogue. Brief
  // retries cover the harness server still binding.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refreshSessions();
          const catalog = await listApps();
          setApps(catalog);
          refreshConnectors();
          refreshPlacements();
          setProjects(await listProjects());
          setRunning(new Set((await getHello()).running ?? []));
          setUnread((s) => new Set([...s].filter((id) => list.some((row) => row.id === id))));
          // The first enabled app with a main view opens, on its first session.
          const first =
            catalog.find((a) => a.state === 'enabled' && a.manifest.contributes?.main)?.manifest
              .id ?? null;
          setSelAppId(first);
          setOpenLists(first ? { [first]: true } : {});
          const own = list.filter((s) => s.app === first);
          if (own.length) setSelSession(own[0].id);
          break;
        } catch {
          if (attempt >= 4) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      await refreshModels();
    })();
  }, [refreshSessions, refreshModels, refreshPlacements]);

  useEffect(() => {
    localStorage.setItem('shell:collapsed', String(collapsed));
  }, [collapsed]);
  useEffect(() => {
    localStorage.setItem('shell:unread', JSON.stringify([...unread]));
  }, [unread]);
  useEffect(() => {
    localStorage.setItem('shell:openProjects', JSON.stringify(openProjects));
  }, [openProjects]);
  useEffect(() => {
    localStorage.setItem('shell:appOrder', JSON.stringify(appOrder));
  }, [appOrder]);

  // The session list carries no spawned session, so the open session's
  // children are asked for by parent; the sidebar draws them under it.
  useEffect(() => {
    if (!selSession) return;
    void listSessions({ spawnedBy: selSession })
      .then((rows) =>
        setSessions((cur) =>
          sortSessions([...cur, ...rows.filter((row) => !cur.some((s) => s.id === row.id))]),
        ),
      )
      .catch(() => {});
  }, [selSession]);

  // The session switch is a clean cut for the panel too: suppress its
  // width and mount animations for one frame around the change.
  useEffect(() => {
    setVswitch(true);
    const t = setTimeout(() => setVswitch(false), 80);
    return () => clearTimeout(t);
  }, [selSession]);

  // The sidebar draws from the app catalog alone, before the model catalogue
  // arrives, in the order drags left the apps; an app the order has not met
  // follows in the catalog's order.
  const shellApps: ShellApp[] = useMemo(() => {
    const place = (id: string) => {
      const at = appOrder.indexOf(id);
      return at === -1 ? appOrder.length : at;
    };
    return apps
      .filter((a) => a.state === 'enabled' && a.manifest.contributes?.main)
      .sort((a, b) => place(a.manifest.id) - place(b.manifest.id))
      .map((a) => ({
        id: a.manifest.id,
        name: a.manifest.contributes?.main?.title ?? a.manifest.name,
        logo: <AppIcon manifest={a.manifest} size={18} mark={<PlugGlyph size={18} />} />,
        sessions: a.manifest.sessions ?? null,
        projects: a.manifest.projects === true,
      }));
  }, [apps, appOrder]);

  // The selection follows the catalogue: an app that arrives while none is
  // selected is selected, and one that leaves hands over to the first.
  useEffect(() => {
    if (selAppId && shellApps.some((p) => p.id === selAppId)) return;
    const next = shellApps[0]?.id ?? null;
    setSelAppId(next);
    if (next) setOpenLists((m) => ({ ...m, [next]: true }));
  }, [shellApps, selAppId]);

  /** An app's name for its id; the id itself for an app the catalog lost. */
  const appNameOf = useCallback(
    (id: string) => apps.find((a) => a.manifest.id === id)?.manifest.name ?? id,
    [apps],
  );

  const closeMenus = useCallback(() => {
    setMenu((m) => {
      if (!m || m.closing) return m;
      clearTimeout(menuTimer.current);
      menuTimer.current = setTimeout(() => {
        setMenu(null);
        setMenuSession(null);
        setMenuApp(null);
        setMenuFile(null);
        setMenuProject(null);
        setMenuMoveApp(null);
      }, 140);
      return { ...m, closing: true };
    });
  }, []);

  /** The profile mark opens the account's web page in the browser and draws
   *  no surface of its own: the approval page while no account is linked,
   *  and the account service's site once one is. Nothing opens where the
   *  platform names no account service. */
  const openAccount = async () => {
    const state = await getAccount();
    let url = state.linked && state.origin ? new URL('/account', state.origin).href : state.linking;
    if (!state.linked && !url) {
      const started = await startAccountLink();
      url = 'linking' in started ? started.linking : null;
    }
    if (url) void window.hearthscale.openExternal(url);
  };

  /** Folds the open session's history on demand. A turn holds the session
   *  while it runs, so the button waits for it; the fold's own entry
   *  arrives on the event stream. */
  const compactBusy = compacting || (selSession !== null && running.has(selSession));
  const compactNow = async () => {
    if (!selSession) return;
    setCompacting(true);
    setCompactNote(null);
    const answer = await compactSession(selSession);
    setCompacting(false);
    if ('error' in answer) {
      setCompactNote(
        answer.error === 'turn-running' ? 'Wait for the turn to finish.' : answer.error,
      );
    } else if (!answer.compacted) {
      setCompactNote('Nothing to fold yet.');
    } else {
      closeMenus();
    }
  };

  const openMenu = (key: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    clearTimeout(menuTimer.current);
    if (menu?.key === key && !menu.closing) {
      closeMenus();
      return;
    }
    setMenu(anchorFrom(key, e));
  };

  // Settings is a mode of the window: the sidebar becomes its nav and the
  // body its pages. The gear reopens the page last visited.
  const openSettings = (page?: string, reveal: string | null = null) => {
    if (page) lastSettingsPage.current = page;
    setMarket(null);
    setSettings({ page: lastSettingsPage.current, query: '', reveal });
  };
  const closeSettings = () => setSettings(null);
  // The documentation's chapters have no icons for a rail, so the mode
  // opens with the sidebar wide.
  const openDocs = (target: DocsTarget) => {
    setDocs(target);
    setDocsQuery('');
    setCollapsed(false);
  };
  const closeDocs = () => setDocs(null);
  // The Marketplace is a mode of the window like the documentation, with
  // the ordinary sidebar standing and nothing in it marked: what was open
  // stays remembered, and picking any app or session there ends the mode.
  // The foot button opens the browse screen, from anywhere in the mode too.
  const openMarket = (id: string | null = null) => {
    setDocs(null);
    setSettings(null);
    setMarket({ id });
  };
  const closeMarket = () => setMarket(null);
  // A theme installed from the catalogue follows the version the catalogue
  // lists, at start and every six hours: a theme has no facts to consent
  // to, so a differing version is put in place silently. The daemon
  // refreshes the catalogue only for what it installed, so the check reads
  // it afresh.
  useEffect(() => {
    const check = () =>
      void refreshMarket()
        .then(() => getMarket())
        .then(async (listing) => {
          const mine = window.hearthscale.userThemes();
          for (const entry of listing.entries) {
            if (entry.kind !== 'theme' || !mine.includes(entry.id)) continue;
            const held = window.hearthscale.readTheme(entry.id);
            if (!held || held.manifest.version === entry.version) continue;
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
    setSettings({ page, query: '', reveal: null });
  };
  const setSettingsQuery = (query: string) => setSettings((s) => (s ? { ...s, query } : s));
  const settingsIndex = useSettingsIndex(apps, settings !== null);
  const settingsHits = settings?.query.trim()
    ? searchSettings(settingsIndex, settings.query)
    : null;
  const settingsPages = settingsHits ? new Set(settingsHits.map((h) => h.page)) : null;

  const session = sessions.find((s) => s.id === selSession) ?? null;
  // The children of the open session, and the marks its app declared for
  // its own tools: both are the session's app talking about itself.
  const subagents = useMemo(
    () =>
      sessions
        .filter((s) => s.spawnedBy === selSession)
        .map((s) => ({ id: s.id, title: s.title, app: s.app, running: running.has(s.id) })),
    [sessions, selSession, running],
  );
  const toolIcons = useMemo(() => {
    const marks: Record<string, ChatIconName> = {};
    for (const tool of apps.find((a) => a.manifest.id === selAppId)?.manifest.tools ?? []) {
      if (tool.icon) marks[tool.name] = tool.icon;
    }
    return marks;
  }, [apps, selAppId]);
  const memKey = selSession ?? `new:${selAppId}`;
  const mem = memory[memKey] ?? {};
  const patchMem = (patch: SessionMemory) =>
    setMemory((m) => ({ ...m, [memKey]: { ...(m[memKey] ?? {}), ...patch } }));

  const attachFile = (path: string) =>
    setMemory((m) => {
      const cur = m[memKey] ?? {};
      const attached = cur.attached ?? [];
      if (attached.includes(path)) return m;
      return { ...m, [memKey]: { ...cur, attached: [...attached, path] } };
    });

  /** A selection the terminal panel handed over: it waits in the composer
   *  as a chip and rides the next prompt as quoted text. */
  const quoteSelection = (shell: string, text: string) =>
    setMemory((m) => {
      const cur = m[memKey] ?? {};
      const quote = { id: crypto.randomUUID().slice(0, 8), shell, text };
      return { ...m, [memKey]: { ...cur, quotes: [...(cur.quotes ?? []), quote] } };
    });

  const pickFiles = async () => {
    for (const path of await window.hearthscale.pick('files')) attachFile(path);
  };
  // A folder is a larger authority than one file: the platform raises the
  // app's root card, and the answer records the grant.
  const pickFolder = async () => {
    const [path] = await window.hearthscale.pick('folder');
    if (path && selAppId) await attachRoot(selAppId, path);
  };

  const refreshConnectors = () =>
    void listConnectors()
      .then(setConnectors)
      .catch(() => {});
  /** The platform's own measurement of the next turn's tool block. The
   *  renderer never receives a tool definition, so it costs nothing
   *  itself: the menus that show the numbers read them here. */
  const refreshHarness = (id: string | null) => {
    setHarness(null);
    if (!id) return;
    void getHarness(id)
      .then(setHarness)
      .catch(() => {});
  };
  /** The connectors attached to the open app, each with its switch. */
  const attachedConnectors = connectors.filter((c) => c.bindings.some((b) => b.app === selAppId));

  const panel = mem.panel ?? PANEL_DEFAULT;
  const patchPanel = (patch: Partial<PanelState>) =>
    setMemory((m) => {
      const cur = m[memKey] ?? {};
      return { ...m, [memKey]: { ...cur, panel: { ...(cur.panel ?? PANEL_DEFAULT), ...patch } } };
    });

  // The tabs a session was left with: read once, when it is first on
  // screen after a launch, because every later read would answer the
  // writer below rather than the record the last run wrote.
  const panelsRead = useRef(new Set<string>());
  useEffect(() => {
    if (panelsRead.current.has(memKey)) return;
    panelsRead.current.add(memKey);
    const stored = storedPanel(memKey);
    if (stored) {
      setMemory((m) => ({ ...m, [memKey]: { ...(m[memKey] ?? {}), panel: stored } }));
    }
  }, [memKey]);

  // The panel is one window's view state, which is what localStorage
  // holds. Debounced, because dragging the edge moves the width on every
  // frame and a driven tab navigates on the agent's own pace.
  useEffect(() => {
    const t = setTimeout(() => {
      for (const [key, held] of Object.entries(memory)) {
        if (held.panel) localStorage.setItem(PANEL_KEY + key, panelRecord(held.panel));
      }
    }, 400);
    return () => clearTimeout(t);
  }, [memory]);
  /** A tab of an app's panel. A one-instance panel and a keyed instance
   *  each open once and are focused thereafter; a fresh instance of a
   *  many-instance panel opens every time. */
  const openAppPanel = (target: AppPanel, request: { key?: string; title?: string }) => {
    const kind = `app:${target.app}/${target.id}`;
    const key = target.instances === 'many' ? request.key : undefined;
    const existing =
      target.instances === 'many'
        ? key === undefined
          ? undefined
          : panel.tabs.find((t) => t.kind === kind && t.key === key)
        : panel.tabs.find((t) => t.kind === kind);
    // An open instance is focused, and takes the title the request carries.
    if (existing) {
      const title = request.title ?? existing.title;
      const tabs =
        title === existing.title
          ? panel.tabs
          : panel.tabs.map((t) => (t.id === existing.id ? { ...t, title } : t));
      patchPanel({ open: true, active: existing.id, tabs });
      return;
    }
    const tab: PanelTab = {
      id: newTabId(),
      kind,
      title: request.title ?? target.title,
      ...(key !== undefined && { key }),
    };
    patchPanel({ open: true, tabs: [...panel.tabs, tab], active: tab.id });
  };
  /** Closes the instance opened with `key`; no key names the fresh one. */
  const closeAppPanel = (target: AppPanel, key: string | undefined) => {
    const kind = `app:${target.app}/${target.id}`;
    const tabs = panel.tabs.filter((t) => !(t.kind === kind && t.key === key));
    if (tabs.length === panel.tabs.length) return;
    patchPanel({
      tabs,
      active: tabs.some((t) => t.id === panel.active)
        ? panel.active
        : tabs.length
          ? tabs[tabs.length - 1].id
          : null,
    });
  };

  // Opening the panel lands on a tab that is already open; the chooser
  // shows only when there is a choice, so an app whose one panel is all it
  // offers opens that panel, as a fresh instance.
  const togglePanel = () => {
    if (
      !panel.open &&
      panel.active === null &&
      panel.tabs.length === 0 &&
      corePanels.length === 0 &&
      appPanels.length === 1
    ) {
      openAppPanel(appPanels[0], {});
      return;
    }
    patchPanel({
      open: !panel.open,
      ...(!panel.open && panel.active === null && panel.tabs.length
        ? { active: panel.tabs[panel.tabs.length - 1].id }
        : {}),
    });
  };

  // A file the agent wrote opens in the panel: `preview` draws what the
  // files panel cannot, and everything else goes to the files panel's own
  // viewer, so one extension has one renderer.
  const openArtifact = (path: string) => {
    const id = newTabId();
    patchPanel({
      open: true,
      tabs: [
        ...panel.tabs,
        { id, kind: previewKind(path) ? 'preview' : 'files', title: baseName(path), path },
      ],
      active: id,
    });
  };

  // The turn summary's own click: one diff tab over the repository the
  // turn changed files in, narrowed to those files.
  const openDiff = (source: DiffSource) => {
    const id = newTabId();
    patchPanel({
      open: true,
      tabs: [...panel.tabs, { id, kind: 'diff', title: 'Diff', source }],
      active: id,
    });
  };

  // A link anywhere in the shell — a chat message, a card — opens in the
  // panel browser, never by navigating the app away. The ref keeps the
  // one document listener pointed at the current session's panel.
  const openUrlInPanel = useRef<(url: string) => void>(() => {});
  openUrlInPanel.current = (url: string) => {
    const id = newTabId();
    patchPanel({
      open: true,
      tabs: [...panel.tabs, { id, kind: 'browser', title: 'New tab', url }],
      active: id,
    });
  };
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement | null)?.closest?.('a');
      const href = anchor?.getAttribute('href');
      if (href && /^https?:\/\//i.test(href)) {
        e.preventDefault();
        openUrlInPanel.current(href);
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      const command = combo ? commandFor(combo) : null;
      if (!command) return;
      e.preventDefault();
      // A core panel opens by keystroke exactly where it opens from the
      // launcher: only for an app whose manifest declares the kind.
      const declared =
        apps.find((a) => a.manifest.id === selAppId)?.manifest.contributes?.corePanels ?? [];
      if (command === 'settings.open') openSettings();
      else if (command === 'sidebar.toggle') setCollapsed((c) => !c);
      else if (command === 'panel.toggle') togglePanel();
      else if (command === 'tab.new') {
        if (!declared.includes('browser')) return;
        const id = newTabId();
        patchPanel({
          open: true,
          tabs: [...panel.tabs, { id, kind: 'browser', title: 'New tab' }],
          active: id,
        });
      } else if (command === 'files.open') {
        if (!declared.includes('files')) return;
        const id = newTabId();
        patchPanel({
          open: true,
          tabs: [...panel.tabs, { id, kind: 'files', title: 'Files' }],
          active: id,
        });
      } else if (command === 'terminal.open') {
        if (!declared.includes('terminal')) return;
        // A shell is a running process, not a view: the keystroke returns
        // to the one this session already has rather than starting another.
        const open = panel.tabs.find((t) => t.kind === 'terminal');
        if (open) {
          patchPanel({ open: true, active: open.id });
          return;
        }
        const id = newTabId();
        patchPanel({
          open: true,
          tabs: [...panel.tabs, { id, kind: 'terminal', title: 'Terminal' }],
          active: id,
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, memKey, apps, selAppId]);

  // Tooltips name the combination as bound, so a rebinding shows at once.
  const keyOverrides = useKeybindingOverrides();
  const keyChip = (command: string) => {
    const combo = bindingOf(command, keyOverrides);
    return combo ? displayCombo(combo) : undefined;
  };

  // The picker offers the cards the owning app's agent can run on,
  // grouped by their provider and ordered by where each one runs: this
  // computer first, then the machines on the network, then everything
  // hosted elsewhere.
  const sections = useMemo(() => {
    const block = apps.find((a) => a.manifest.id === selAppId)?.manifest.agent?.model;
    const rows = block
      ? (catalog?.models ?? []).filter((m) => meetsModelRequirement(m, block))
      : [];
    return (catalog?.providers ?? [])
      .map((provider) => ({
        provider,
        models: rows.filter((m) => m.provider === provider.id),
      }))
      .filter((section) => section.models.length > 0)
      .sort((a, b) => PLACE_ORDER[a.provider.location] - PLACE_ORDER[b.provider.location]);
  }, [catalog, apps, selAppId]);
  // A long list gets a search field over the model name and the provider
  // label; a short one is faster to read than to type into.
  const offeredCount = sections.reduce((count, section) => count + section.models.length, 0);
  const searched = useMemo(() => {
    const query = modelQuery.trim().toLowerCase();
    if (!query) return sections;
    return sections
      .map((section) => ({
        ...section,
        models: section.models.filter(
          (m) =>
            m.name.toLowerCase().includes(query) ||
            section.provider.label.toLowerCase().includes(query),
        ),
      }))
      .filter((section) => section.models.length > 0);
  }, [sections, modelQuery]);
  // What this session runs on: the model it was set to, else the one the
  // platform resolves for its app right now.
  const appChoice = selAppId ? catalog?.apps[selAppId] : undefined;
  const modelId = mem.model ?? session?.model ?? appChoice?.model ?? undefined;
  const modelRow = (catalog?.models ?? []).find((m) => m.id === modelId);
  const modelProvider = catalog?.providers.find((p) => p.id === modelRow?.provider);
  const contextTokens = modelRow?.contextTokens ?? null;

  const selApp = apps.find((a) => a.manifest.id === selAppId) ?? null;
  // The composer's picker sets the level of the app that owns the session,
  // so it draws nothing until both the app and the level are known.
  const composerLevel =
    levels && selApp
      ? {
          ...levelOf(levels, selApp.manifest.id),
          onChange: (level: PermissionLevel | null) => setAppLevel(selApp.manifest.id, level),
        }
      : null;
  const mainKind = selApp?.manifest.contributes?.main?.kind ?? 'core-session';
  const showChat = selApp !== null && mainKind === 'core-session';
  const shellApp = shellApps.find((p) => p.id === selAppId);
  const appName = shellApp?.name ?? selAppId;
  const appLogo = shellApp?.logo;
  const appHasSessions = shellApp?.sessions === 'many';

  // The panels this window offers: the app's own, then every panel a
  // `panel.place` grant put inside it, which the app that holds the grant
  // draws in its own realm.
  const appPanels: AppPanel[] = useMemo(() => {
    if (!selApp) return [];
    // A panel is marked by the app it belongs to: its own drawing where
    // the manifest names one, the app's otherwise.
    const row = (
      manifest: AppManifest,
      panel: { id: string; title: string; icon?: string; instances?: 'one' | 'many' },
    ): AppPanel => {
      const icon = panel.icon ?? manifest.icon;
      return {
        app: manifest.id,
        id: panel.id,
        title: panel.title,
        instances: panel.instances ?? 'one',
        ...(icon && { icon }),
      };
    };
    const own = (selApp.manifest.contributes?.panels ?? []).map((p) => row(selApp.manifest, p));
    const placed = placements.flatMap((grant) => {
      const principal = grant.principal;
      if (principal.kind !== 'app') return [];
      const cut = grant.subject.indexOf('/');
      if (grant.subject.slice(0, cut) !== selApp.manifest.id) return [];
      const provider = apps.find((a) => a.manifest.id === principal.id && a.state === 'enabled');
      const panel = provider?.manifest.contributes?.panels?.find(
        (p) => p.id === grant.subject.slice(cut + 1),
      );
      return provider && panel ? [row(provider.manifest, panel)] : [];
    });
    return [...own, ...placed];
  }, [selApp, apps, placements]);
  const corePanels = selApp?.manifest.contributes?.corePanels ?? [];
  // The panel exists for any app that has something to put in it: a core
  // kind, its own panel, or one placed into its window.
  const showPanel = selApp !== null && (corePanels.length > 0 || appPanels.length > 0);

  /** One app's own mark, wherever a row names an app the rail does not. */
  const markOf = useCallback(
    (appId: string) => {
      const entry = apps.find((a) => a.manifest.id === appId);
      return entry ? (
        <AppIcon manifest={entry.manifest} size={14} mark={<PlugGlyph size={14} />} />
      ) : (
        <PlugGlyph size={14} />
      );
    },
    [apps],
  );

  const openSession = (id: string) => {
    const s = sessions.find((x) => x.id === id);
    setMarket(null);
    setSelSession(id);
    setUnread((set) => dropFrom(set, id));
    if (s) setSelAppId(s.app);
  };

  const selectOnly = (id: string | null) => {
    setSelected(new Set(id ? [id] : []));
    setAnchor(id);
  };

  // A plain click opens one row; Shift spans from the anchor over the
  // app's visible order; Ctrl toggles one. Both modifiers stay inside the
  // anchor's app — a row of another app starts a fresh selection.
  const clickSession = (id: string, mods: { shift: boolean; ctrl: boolean }, order: string[]) => {
    setMarket(null);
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

  // A drop is one PATCH per row. Between two rows the rank is spread
  // evenly inside the gap; when the gap cannot hold distinct values the
  // whole list is re-ranked with integer spacing.
  const dropSessions = async (ids: string[], target: DropTarget) => {
    if (target.kind === 'project') {
      for (const id of ids) await patchSession(id, { project: target.id });
      return;
    }
    if (target.kind === 'app') {
      for (const id of ids) await patchSession(id, { project: null });
      return;
    }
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
        (k === 0 || ranks[k - 1] > r) &&
        (above === null || r < above) &&
        (below === null || r > below),
    );
    if (distinct) {
      for (const [k, id] of ids.entries()) {
        await patchSession(id, { project: target.project, rank: ranks[k] });
      }
      return;
    }
    const app = sessions.find((s) => s.id === ids[0])?.app;
    const list = sortSessions(
      sessions.filter(
        (s) => s.app === app && (s.project ?? null) === target.project && !ids.includes(s.id),
      ),
    ).map((s) => s.id);
    const at = target.below ? list.indexOf(target.below) : list.length;
    const order = [...list.slice(0, at), ...ids, ...list.slice(at)];
    for (const [k, id] of order.entries()) {
      await patchSession(id, { project: target.project, rank: (order.length - k) * 1000 });
    }
  };

  const archiveSelection = () => {
    const ids = selectedIds();
    selectOnly(selSession && !ids.includes(selSession) ? selSession : null);
    for (const id of ids) void patchSession(id, { archived: true });
  };

  const deleteSelection = async (ids: string[]) => {
    for (const id of ids) await deleteSession(id);
    const list = await refreshSessions();
    if (selSession && ids.includes(selSession)) {
      const remaining = list.filter((s) => s.app === selAppId);
      const next = remaining.length ? remaining[0].id : null;
      setSelSession(next);
      selectOnly(next);
    } else selectOnly(selSession);
  };

  // A session made a moment ago — a fork — may not have reached the list
  // through the stream yet; fetch it so the switch never lands on nothing.
  const openCreated = async (id: string) => {
    const summary = await getSession(id);
    setSessions((rows) => (rows.some((r) => r.id === id) ? rows : [summary, ...rows]));
    setSelAppId(summary.app);
    setSelSession(id);
  };

  // A page opens and closes tabs of its own panels, and opens sessions,
  // only in the window the app is drawn in: its own, or one it holds a
  // placement in. The handlers read the latest render, not the one the
  // listener was attached in.
  const pageAsks = useRef({ appPanels, openAppPanel, closeAppPanel, openCreated });
  pageAsks.current = { appPanels, openAppPanel, closeAppPanel, openCreated };
  useEffect(() => {
    const offPanel = window.hearthscale.onRealmPanel((request) => {
      const { appPanels: offered, openAppPanel: open, closeAppPanel: close } = pageAsks.current;
      const target = offered.find((p) => p.app === request.app && p.id === request.id);
      if (!target) return;
      if (request.action === 'open') open(target, request);
      else close(target, request.key);
    });
    const offSession = window.hearthscale.onRealmOpenSession(
      (id) => void pageAsks.current.openCreated(id),
    );
    return () => {
      offPanel();
      offSession();
    };
  }, []);

  const forkedFrom = session?.forkedFrom
    ? {
        id: session.forkedFrom,
        title: sessions.find((s) => s.id === session.forkedFrom)?.title ?? 'a deleted session',
      }
    : null;

  const openApp = (appId: string) => {
    setMarket(null);
    setSelAppId(appId);
    const list = sessions.filter((s) => s.app === appId);
    setSelSession(list.length ? list[0].id : null);
    selectOnly(list.length ? list[0].id : null);
  };

  // Starting a session is an intent, not a record: nothing is written
  // until the first message, so an abandoned one leaves no trace.
  const newSession = (appId: string, project: string | null = null) => {
    setMarket(null);
    setSelAppId(appId);
    setSelSession(null);
    setPendingProject(project);
    setOpenLists((m) => ({ ...m, [appId]: true }));
    if (project) setOpenProjects((m) => ({ ...m, [project]: true }));
  };

  // A prompt handed in from outside the conversation — a
  // `hearthscale://prompt?text=…` link from elsewhere on the machine, or
  // the documentation's Ask — starts a session in the open app, else the
  // first one, with the text as its draft, over any mode that was on
  // screen.
  const openPrompt = useRef<(text: string) => void>(() => {});
  openPrompt.current = (text) => {
    const app = selAppId ?? shellApps[0]?.id;
    if (!app) return;
    setDocs(null);
    setSettings(null);
    setMarket(null);
    newSession(app);
    setMemory((m) => ({ ...m, [`new:${app}`]: { ...(m[`new:${app}`] ?? {}), draft: text } }));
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
    const s = await createSession(selAppId, pendingProject);
    setPendingProject(null);
    await refreshSessions();
    // What the unsaved screen carried — model, panel — is the new
    // session's, so the send that creates it changes nothing. The draft,
    // the attachments, the quotes and the review comments ride that message
    // and are consumed by it, so none of them is carried into the session
    // it opens.
    setMemory((m) => ({
      ...m,
      [s.id]: {
        ...(m[`new:${selAppId}`] ?? {}),
        draft: '',
        attached: [],
        quotes: [],
        comments: [],
      },
    }));
    setSelSession(s.id);
    return s.id;
  };

  // An enabled app's introduction, from the catalogue as it stands: the
  // first press after its enable card shows it, and a version the manifest
  // raises shows the new one. The client's own first run comes first, and
  // one walkthrough is on screen at a time.
  useEffect(() => {
    if (walk) return;
    const seen = window.hearthscale.onboardingSeen();
    if (seen.client !== true) return;
    const app = apps.find(
      (a) =>
        a.state === 'enabled' &&
        a.manifest.onboarding !== undefined &&
        !introDismissed.current.has(a.manifest.id) &&
        Number(seen[a.manifest.id] ?? -1) < a.manifest.onboarding.version,
    );
    if (app) setWalk({ app: app.manifest.id });
  }, [apps, walk]);

  const closeWalk = () => {
    if (walk?.app) introDismissed.current.add(walk.app);
    setWalk(null);
  };
  const walkApp = walk?.app ? (apps.find((a) => a.manifest.id === walk.app) ?? null) : null;

  return (
    <>
      <div
        className="hs-shell-frame"
        data-collapsed={collapsed ? 'true' : 'false'}
        data-rdrag={rdrag ? 'true' : 'false'}
        data-sdrag={sdrag ? 'true' : 'false'}
        data-vswitch={vswitch ? 'true' : 'false'}
        onClick={closeMenus}
      >
        <div className="hs-frame-tint" />
        <div className="hs-frame-glass" />
        <div className="hs-frame-gloss" />
        <div className="hs-frame-grain" />

        <TitleBar
          onAccount={() => void openAccount()}
          onHelp={() => openDocs(market ? marketHelp() : helpTarget(settings?.page ?? null, apps))}
          settingsOpen={settings !== null}
          onSettings={() => {
            setDocs(null);
            if (settings) closeSettings();
            else openSettings();
          }}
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
                apps={apps}
                page={settings.page}
                query={settings.query}
                visiblePages={settingsPages}
                onPage={setSettingsPage}
                onQuery={setSettingsQuery}
                onBack={closeSettings}
              />
            ) : (
              <Sidebar
                collapsed={collapsed}
                apps={shellApps}
                sessions={sessions}
                markOf={markOf}
                selectedSession={market ? null : selSession}
                selected={market ? new Set<string>() : selected}
                onSessionClick={clickSession}
                onSelectRow={selectOnly}
                onDragging={setSdrag}
                onDrop={(ids, target) => void dropSessions(ids, target)}
                onReorderApps={setAppOrder}
                onSelectionMove={(appId, e) => {
                  setMenuMoveApp(appId);
                  openMenu('move', e);
                }}
                onSelectionArchive={archiveSelection}
                onSelectionDelete={() => setDeleting(selectedIds())}
                running={running}
                unread={unread}
                renaming={renaming}
                onRename={(id, title) => {
                  setRenaming(null);
                  if (title.trim()) void patchSession(id, { title: title.trim() });
                }}
                onRenameCancel={() => setRenaming(null)}
                onPin={(id, pinned) => void patchSession(id, { pinned })}
                selectedApp={market ? null : selAppId}
                openLists={openLists}
                projects={projects}
                openProjects={openProjects}
                menuProject={menuProject}
                onToggleProject={(id) =>
                  setOpenProjects((m) => ({ ...m, [id]: !(m[id] ?? false) }))
                }
                onAppPlus={(id, e) => {
                  setMenuApp(id);
                  openMenu('app-plus', e);
                }}
                onProjectMenu={(id, e) => {
                  setMenuProject(id);
                  openMenu('project', e);
                }}
                renamingProject={renamingProject}
                onRenameProject={(id, name) => {
                  setRenamingProject(null);
                  void patchProject(id, { name });
                }}
                onRenameProjectCancel={() => setRenamingProject(null)}
                creatingProject={creatingProject}
                onCreateProject={(app, name) => {
                  setCreatingProject(null);
                  void createProject(app, name).then((p) =>
                    setOpenProjects((m) => ({ ...m, [p.id]: true })),
                  );
                }}
                onCreateProjectCancel={() => setCreatingProject(null)}
                onMarketplace={() => openMarket()}
                menuApp={menuApp}
                menuSession={menuSession}
                onToggleList={(id) => setOpenLists((m) => ({ ...m, [id]: !(m[id] ?? false) }))}
                onOpenApp={openApp}
                onNewSession={newSession}
                onAppMenu={(id, e) => {
                  setMenuApp(id);
                  openMenu('app-row', e);
                }}
                onSessionMenu={(id, e) => {
                  setMenuSession(id);
                  openMenu('session', e);
                }}
              />
            )}
          </div>

          <div className="hs-window-wrap">
            <div className="hs-window">
              {docs ? (
                <DocsView
                  manifest={manifest}
                  onRetry={readManifest}
                  slug={docs.slug}
                  hash={docs.hash}
                  collapsed={collapsed}
                  onToggleCollapsed={() => setCollapsed((c) => !c)}
                  onPage={(slug, hash) => setDocs({ slug, hash })}
                  onExternal={(url) => void window.hearthscale.openExternal(url)}
                  onAsk={(text) => openPrompt.current(text)}
                  onClose={closeDocs}
                />
              ) : market ? (
                <PlatformEvents.Provider value={subscribeTurn}>
                  <MarketView
                    apps={apps}
                    connectors={connectors}
                    openId={market.id}
                    onOpen={(id) => setMarket({ id })}
                    collapsed={collapsed}
                    onToggleCollapsed={() => setCollapsed((c) => !c)}
                    onExternal={(url) => void window.hearthscale.openExternal(url)}
                    onSettings={(page) => openSettings(page)}
                    onClose={closeMarket}
                  />
                </PlatformEvents.Provider>
              ) : settings ? (
                <PlatformEvents.Provider value={subscribeTurn}>
                  <SettingsView
                    page={settings.page}
                    query={settings.query}
                    reveal={settings.reveal}
                    hits={settingsHits}
                    apps={apps}
                    connectors={connectors}
                    catalog={catalog}
                    collapsed={collapsed}
                    onToggleCollapsed={() => setCollapsed((c) => !c)}
                    onPage={setSettingsPage}
                    onQuery={setSettingsQuery}
                    onClose={closeSettings}
                    onMarket={(id) => openMarket(id)}
                    onAppsChanged={() => void listApps().then(setApps)}
                    onConnectorsChanged={refreshConnectors}
                    onWalkthrough={(app) => setWalk({ app })}
                    onDocs={openDocs}
                  />
                </PlatformEvents.Provider>
              ) : (
                <>
                  <div className="hs-toolbar">
                    <span
                      className="hs-tipwrap hs-hovmut hs-toolbar-button"
                      onClick={() => setCollapsed((c) => !c)}
                    >
                      {collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
                      <Tip
                        style={{ top: 34, left: 0 }}
                        title="Toggle sidebar"
                        chip={keyChip('sidebar.toggle')}
                      />
                    </span>

                    <span
                      className={[
                        appHasSessions ? 'hs-tipwrap hs-hovbox' : undefined,
                        'hs-app-picker',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={selAppId && appHasSessions ? () => newSession(selAppId) : undefined}
                      style={{ cursor: appHasSessions ? 'pointer' : undefined }}
                    >
                      <span className="hs-toolbar-mark">{appLogo}</span>
                      <span className="hs-toolbar-label">{appName}</span>
                      {appHasSessions && <Tip style={{ top: 34, left: 0 }} title="New session" />}
                    </span>
                    {selAppId && session && (
                      <>
                        <span className="hs-breadcrumb-separator">/</span>
                        <span className="hs-session-title">{session.title}</span>
                      </>
                    )}

                    <span style={{ flex: 1 }} />
                    {showChat && (
                      <span
                        className={`hs-tipwrap hs-hovbox hs-model-picker${menu?.key === 'model' ? ' hs-boxsel' : ''}`}
                        onClick={
                          modelRow
                            ? (e) => {
                                setModelQuery('');
                                refreshHarness(selSession);
                                openMenu('model', e);
                              }
                            : undefined
                        }
                        style={{ cursor: modelRow ? 'pointer' : 'default' }}
                      >
                        <ModelMarks {...(modelRow && { card: modelRow })} />
                        <span className="hs-model-label">{modelRow?.name ?? 'No model'}</span>
                        {modelRow && <ChevronDownGlyph size={11} style={{ color: 'var(--dim)' }} />}
                        {menu?.key !== 'model' && (
                          <Tip
                            style={{ top: 32, right: 0 }}
                            title={modelRow ? PLACE_TITLE[modelRow.location] : 'No model'}
                            sub={modelProvider?.label ?? 'no provider on this computer serves one'}
                          />
                        )}
                      </span>
                    )}
                    {showPanel && (
                      <span
                        className="hs-tipwrap hs-hovmut hs-toolbar-button"
                        onClick={togglePanel}
                      >
                        {panel.open ? <PanelOpenGlyph size={16} /> : <PanelClosedGlyph size={16} />}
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
                        // The transcript reads the stream for the state
                        // another surface can change: a folder attached
                        // outside this view is a repository its turn
                        // summaries can open.
                        <PlatformEvents.Provider value={subscribeTurn}>
                          <ChatView
                            sessionId={selSession}
                            appNameOf={appNameOf}
                            draft={mem.draft ?? ''}
                            onDraftChange={(text) => patchMem({ draft: text })}
                            attached={mem.attached ?? []}
                            onAttachedChange={(paths) => patchMem({ attached: paths })}
                            quotes={mem.quotes ?? []}
                            onQuotesChange={(quotes) => patchMem({ quotes })}
                            comments={mem.comments ?? []}
                            onCommentsChange={(comments) => patchMem({ comments })}
                            onOpenDiff={openDiff}
                            ensureSession={ensureSession}
                            subscribeTurn={subscribeTurn}
                            model={mem.model ?? session?.model}
                            contextTokens={contextTokens}
                            onCtxClick={(e) => {
                              setCompactNote(null);
                              openMenu('ctx', e);
                            }}
                            onPlusClick={(e) => {
                              refreshConnectors();
                              refreshHarness(selSession);
                              openMenu('plus', e);
                            }}
                            onOpenSession={(id) => void openCreated(id)}
                            onOpenArtifact={openArtifact}
                            forkedFrom={forkedFrom}
                            subagents={subagents}
                            toolIcons={toolIcons}
                            onContext={setCtx}
                            level={composerLevel}
                            compacting={compacting}
                            serverAsk={
                              globalAsk ? (
                                <GlobalAskBody
                                  ask={globalAsk}
                                  appNameOf={appNameOf}
                                  onAnswer={(answer) => void answerAsk(globalAsk.id, answer)}
                                />
                              ) : null
                            }
                          />
                        </PlatformEvents.Provider>
                      ) : selAppId ? (
                        <AppMainView
                          app={selAppId}
                          kind={mainKind}
                          beside={showPanel && panel.open}
                        />
                      ) : (
                        <div className="hs-empty-view">
                          <MarketGlyph size={30} />
                          <span className="hs-empty-view-title">No apps yet</span>
                          <span>Install your first app from the Marketplace.</span>
                        </div>
                      )}
                    </div>
                    {showPanel && (
                      // The panel reads the stream for the state another
                      // surface can change: a terminal's grant is minted on
                      // a card that is answered outside this panel.
                      <PlatformEvents.Provider value={subscribeTurn}>
                        <RightPanel
                          state={panel}
                          appId={selApp!.manifest.id}
                          corePanels={corePanels}
                          appPanels={appPanels}
                          onChange={patchPanel}
                          onResizing={setRdrag}
                          onAttach={attachFile}
                          onQuote={quoteSelection}
                          comments={mem.comments ?? []}
                          onComments={(comments) => patchMem({ comments })}
                          onFileMenu={(path, e) => {
                            setMenuFile(path);
                            openMenu('file', e);
                          }}
                        />
                      </PlatformEvents.Provider>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {walk && (
          <PlatformEvents.Provider value={subscribeTurn}>
            {walk.app === null ? (
              <ClientOnboarding onClose={closeWalk} />
            ) : walkApp ? (
              <AppOnboarding app={walkApp} onClose={closeWalk} />
            ) : null}
          </PlatformEvents.Provider>
        )}

        {menu?.key === 'app-row' && menuApp && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            <MItem
              icon={<GearGlyph size={14} />}
              label="App settings"
              onClick={() => {
                openSettings(`p-${menuApp}`);
                closeMenus();
              }}
            />
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Revoke permissions"
              onClick={() => {
                const id = menuApp;
                closeMenus();
                void revokeApp(id);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'app-plus' && menuApp && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<PlusGlyph size={14} />}
              label="New session"
              onClick={() => {
                const id = menuApp;
                closeMenus();
                newSession(id);
              }}
            />
            <MItem
              icon={<FolderGlyph size={14} />}
              label="New project"
              onClick={() => {
                const id = menuApp;
                closeMenus();
                setOpenLists((m) => ({ ...m, [id]: true }));
                setCreatingProject(id);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'project' && menuProject && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            <MItem
              icon={<PencilGlyph size={14} />}
              label="Rename"
              onClick={() => {
                const id = menuProject;
                closeMenus();
                setRenamingProject(id);
              }}
            />
            <MItem
              icon={<DocGlyph size={14} />}
              label="Instructions"
              onClick={() => {
                const id = menuProject;
                closeMenus();
                setInstructionsFor(id);
              }}
            />
            <MItem
              icon={<FolderGlyph size={14} />}
              label="Open folder"
              onClick={() => {
                const folder = projects.find((p) => p.id === menuProject)?.folder;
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
                const id = menuProject;
                closeMenus();
                void deleteProject(id);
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
                  void patchProject(project.id, { instructions: text });
                }}
                onCancel={() => setInstructionsFor(null)}
              />
            ) : null;
          })()}

        {menu?.key === 'move' && menuMoveApp && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
            {projects
              .filter((p) => p.app === menuMoveApp)
              .map((p) => (
                <MItem
                  key={p.id}
                  icon={<FolderGlyph size={14} />}
                  label={p.name}
                  onClick={() => {
                    const ids = selectedIds();
                    closeMenus();
                    selectOnly(selSession);
                    for (const id of ids) void patchSession(id, { project: p.id });
                  }}
                />
              ))}
            <MDivider />
            <MItem
              label="No project"
              onClick={() => {
                const ids = selectedIds();
                closeMenus();
                selectOnly(selSession);
                for (const id of ids) void patchSession(id, { project: null });
              }}
            />
          </MenuSurface>
        )}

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

        {menu?.key === 'file' && menuFile && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<AttachPlusGlyph size={14} />}
              label="Add to chat"
              onClick={() => {
                attachFile(menuFile);
                closeMenus();
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'session' && menuSession && (
          <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
            <MItem
              icon={<PencilGlyph size={14} />}
              label="Rename"
              onClick={() => {
                const id = menuSession;
                closeMenus();
                setRenaming(id);
              }}
            />
            <MItem
              icon={<ArchiveGlyph size={14} />}
              label="Archive"
              onClick={() => {
                const id = menuSession;
                closeMenus();
                void patchSession(id, { archived: true });
              }}
            />
            <MItem
              icon={<PinGlyph size={14} />}
              label={sessions.find((s) => s.id === menuSession)?.pinned ? 'Unpin' : 'Pin'}
              onClick={() => {
                const id = menuSession;
                const pinned = sessions.find((s) => s.id === id)?.pinned ?? false;
                closeMenus();
                void patchSession(id, { pinned: !pinned });
              }}
            />
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Delete"
              onClick={() => {
                const id = menuSession;
                closeMenus();
                setDeleting([id]);
              }}
            />
          </MenuSurface>
        )}

        {menu?.key === 'model' && (
          <MenuSurface anchor={menu} align="right" onDismiss={closeMenus} minWidth={238}>
            {offeredCount > 12 && (
              <div style={{ padding: '4px 6px 8px' }}>
                <TextField
                  label="Search"
                  autoFocus
                  value={modelQuery}
                  onChange={(e) => setModelQuery(e.target.value)}
                />
              </div>
            )}
            {harness && (
              <>
                <MItem
                  disabled
                  label={`${harness.budgetTokens.toLocaleString()} tokens for tools`}
                  sub={
                    harness.connectors.length > 0
                      ? `${harness.connectors.filter((c) => c.admitted).length} of ${harness.connectors.length} connectors fit`
                      : `${harness.mandatoryTokens.toLocaleString()} taken by the core and app tools`
                  }
                />
                {harness.withheld.map((tool) => (
                  <MItem
                    key={tool.name}
                    disabled
                    label={`${tool.name} is not offered here`}
                    sub={`it asks for a model of ${formatParams(tool.minParams)} parameters`}
                  />
                ))}
                <MDivider />
              </>
            )}
            {searched.map(({ provider, models }) => (
              <Fragment key={provider.id}>
                <MSection {...(provider.message && { note: provider.message })}>
                  {provider.label.toUpperCase()}
                </MSection>
                {models.map((m) => (
                  <MItem
                    key={m.id}
                    icon={<ModelMarks card={m} size={14} />}
                    label={m.name}
                    disabled={provider.status !== 'ready'}
                    selected={m.id === modelId}
                    checked={m.id === modelId}
                    onClick={() => {
                      patchMem({ model: m.id });
                      closeMenus();
                    }}
                  />
                ))}
              </Fragment>
            ))}
          </MenuSurface>
        )}

        {menu?.key === 'plus' && (
          <MenuSurface anchor={menu} dir="up" onDismiss={closeMenus} minWidth={210}>
            <MItem
              icon={<DocGlyph size={14} />}
              label="Attach files"
              onClick={() => {
                closeMenus();
                void pickFiles();
              }}
            />
            <MItem
              icon={<FolderGlyph size={14} />}
              label="Attach external folder"
              onClick={() => {
                closeMenus();
                void pickFolder();
              }}
            />
            <MDivider />
            <MSub icon={<PlugGlyph size={14} />} label="Connectors">
              {attachedConnectors.map((c) => {
                const off = c.bindings.find((b) => b.app === selAppId)?.disabled === true;
                const pinned = c.tools.filter((t) => t.pinned).length;
                const measured = harness?.connectors.find((m) => m.id === c.config.id);
                const dropped = measured && !measured.admitted;
                return (
                  <MItem
                    key={c.config.id}
                    label={c.config.id}
                    sub={
                      dropped
                        ? `${pinned} tool${pinned === 1 ? '' : 's'}, ~${measured.tokens.toLocaleString()} tokens — no room on this model`
                        : `${pinned} tool${pinned === 1 ? '' : 's'}`
                    }
                    onClick={() => {
                      if (selAppId) {
                        void setConnectorDisabled(selAppId, c.config.id, !off).then(
                          refreshConnectors,
                        );
                      }
                    }}
                    trailing={<Toggle checked={!off} aria-label={`Use ${c.config.id}`} disabled />}
                  />
                );
              })}
              {attachedConnectors.length === 0 && (
                <MItem label="Nothing attached" sub="Attach one in settings" />
              )}
              <MDivider />
              <MItem
                label="Manage connectors"
                onClick={() => {
                  const app = selAppId;
                  const first = attachedConnectors[0]?.config.id;
                  closeMenus();
                  openSettings(`p-${app}`, first ? `connector-${first}` : null);
                }}
              />
            </MSub>
          </MenuSurface>
        )}

        {menu?.key === 'ctx' && (
          <MenuSurface
            anchor={menu}
            align="right"
            dir="up"
            onDismiss={closeMenus}
            minWidth={224}
            maxWidth={240}
          >
            <div
              style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '6px 8px 8px' }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                }}
              >
                <span
                  style={{
                    fontSize: 'var(--fs-cap)',
                    fontWeight: 'var(--fw-semi)',
                    color: 'var(--mut)',
                  }}
                >
                  Context Window
                </span>
                <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--mut)' }}>
                  {ctx.pct}% · {tokenCount(ctx.used)}/{tokenCount(ctx.window)}
                </span>
              </div>
              <div
                style={{
                  height: 4,
                  borderRadius: 2,
                  background: 'var(--hov)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${ctx.pct}%`,
                    height: '100%',
                    borderRadius: 2,
                    background: 'var(--mut)',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                }}
              >
                <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--mut)' }}>
                  Total processed
                </span>
                <span
                  style={{
                    fontSize: 'var(--fs-cap)',
                    fontWeight: 'var(--fw-semi)',
                    color: 'var(--text)',
                  }}
                >
                  {tokenCount(ctx.processed)}
                </span>
              </div>
              <span
                className="hs-glassbtn"
                onClick={compactBusy ? undefined : () => void compactNow()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  height: 24,
                  fontSize: 'var(--fs-cap)',
                  fontWeight: 'var(--fw-semi)',
                  color: compactBusy ? 'var(--dim)' : 'var(--text)',
                  cursor: compactBusy ? 'default' : 'pointer',
                  userSelect: 'none',
                }}
              >
                <CompactGlyph size={12} />
                {compacting ? 'Compacting…' : 'Compact context'}
              </span>
              {compactNote && (
                <span style={{ fontSize: 'var(--fs-pip)', color: 'var(--dim)' }}>
                  {compactNote}
                </span>
              )}
            </div>
          </MenuSurface>
        )}

        {drivenPool}
      </div>
    </>
  );
}

/** A token count as the context popup prints it: 549k, 1m, 1.1m. */
function tokenCount(n: number): string {
  if (n >= 1e6) {
    const m = n / 1e6;
    return `${m >= 10 ? Math.round(m) : Math.round(m * 10) / 10}m`;
  }
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(Math.round(n));
}

/** A small button in the global ask card's action row. */
function AskButton({
  label,
  strong,
  onClick,
}: {
  label: string;
  strong?: boolean;
  onClick: () => void;
}) {
  return (
    <span
      className={`hs-glassbtn hs-sheet-button${strong ? ' hs-hovink' : ''}`}
      onClick={onClick}
      data-strong={strong ? 'true' : 'false'}
    >
      {label}
    </span>
  );
}

/** The server-scope cards: a protected read, a connector tool set with its
 *  choices and token costs, tools awaiting acceptance, a login naming its
 *  issuer and port, an app asking to schedule itself, a terminal about to
 *  start in a folder, and an app asking for a root the user picks.
 *  Core-drawn, outside every app realm. */
function GlobalAskBody({
  ask,
  appNameOf,
  onAnswer,
}: {
  ask: Ask;
  appNameOf: (id: string) => string;
  onAnswer: (answer: AskAnswer) => void;
}) {
  const mono: CSSProperties = {
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--fs-cap)',
    padding: '1px 6px',
    borderRadius: 'var(--r-ctl)',
    background: 'var(--hov)',
    wordBreak: 'break-all',
  };
  const row: CSSProperties = { display: 'flex', justifyContent: 'flex-end', gap: 8 };
  const text: CSSProperties = { fontSize: 'var(--fs-row)', color: 'var(--text)', lineHeight: 1.6 };

  if (ask.kind === 'connector.tools') {
    return (
      <>
        <span style={text}>
          <b>{ask.facts.connector}</b> offers tools you have not seen:
        </span>
        <div
          className="hs-scroll"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 180,
            overflow: 'hidden auto',
          }}
        >
          {(ask.facts.tools ?? []).map((tool) => (
            <span key={tool.name} style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.5 }}>
              <span style={mono}>{tool.name}</span>{' '}
              <span style={{ color: 'var(--mut)' }}>{tool.description}</span>
            </span>
          ))}
        </div>
        <div style={row}>
          <AskButton label="Not now" onClick={() => onAnswer({ allow: false })} />
          <AskButton strong label="Accept all" onClick={() => onAnswer({ allow: true })} />
        </div>
      </>
    );
  }

  if (ask.kind === 'connector.login') {
    return (
      <>
        <span style={text}>
          Sign <b>{ask.facts.connector}</b> in at <span style={mono}>{ask.facts.issuer}</span>? The
          browser returns to this machine on port {ask.facts.port}.
        </span>
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton strong label="Sign in" onClick={() => onAnswer({ allow: true })} />
        </div>
      </>
    );
  }

  if (ask.kind === 'app.dev') {
    return (
      <>
        <span style={text}>
          Link the app folder <span style={mono}>{ask.facts.path}</span> into this daemon? Its code
          runs on the next turn.
        </span>
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton strong label="Link it" onClick={() => onAnswer({ allow: true })} />
        </div>
      </>
    );
  }

  // The terminal card. Its yes is the user's own click and no level
  // answers it, so it says plainly what a shell here is: their own, with
  // their own permissions, starting in this folder and free to leave it.
  if (ask.kind === 'terminal' && ask.facts.path) {
    const path = ask.facts.path;
    return (
      <>
        <span style={text}>
          Open a terminal in <span style={mono}>{path}</span>? A terminal here runs your own shell
          with your full permissions, outside any sandbox. It starts in this folder and can move
          anywhere on this computer.
        </span>
        {ask.facts.shell && (
          <span style={{ ...text, color: 'var(--mut)' }}>
            It starts <span style={mono}>{ask.facts.shell}</span>.
          </span>
        )}
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton
            strong
            label="Open a terminal here"
            onClick={() => onAnswer({ allow: true, grant: { path, capability: 'terminal' } })}
          />
        </div>
      </>
    );
  }

  if (ask.kind === 'schedule') {
    const app = ask.principal.kind === 'app' ? appNameOf(ask.principal.id) : 'The app';
    return (
      <>
        <span style={text}>
          <b>{app}</b> asks to schedule its own turns:{' '}
          <span style={mono}>{ask.facts.argumentsText}</span>. A scheduled turn runs at a time the
          app picks, whether or not you are watching.
        </span>
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton strong label="Allow" onClick={() => onAnswer({ allow: true })} />
        </div>
      </>
    );
  }

  // An app asking for a root names no path: the user picks the one it gets,
  // and the grant the answer carries is what the request resolves to.
  const want = ask.facts.want;
  if (ask.kind === 'root' && !ask.facts.path && ask.facts.shape && want) {
    const file = ask.facts.shape === 'file';
    const app = ask.principal.kind === 'app' ? appNameOf(ask.principal.id) : 'The app';
    const choose = async () => {
      const [path] = await window.hearthscale.pick(file ? 'files' : 'folder');
      if (path) onAnswer({ allow: true, grant: { path, capability: want } });
    };
    return (
      <>
        <span style={text}>
          <b>{app}</b> asks for {file ? 'a file to work on' : 'a folder to work in'}, to{' '}
          {want === 'fs.write' ? 'read and change' : 'read'}. You choose which one it gets.
        </span>
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton
            strong
            label={file ? 'Choose a file…' : 'Choose a folder…'}
            onClick={() => void choose()}
          />
        </div>
      </>
    );
  }

  if (ask.kind === 'root' && ask.facts.shape === 'folder' && ask.facts.path) {
    const path = ask.facts.path;
    const app = ask.principal.kind === 'app' ? appNameOf(ask.principal.id) : 'The app';
    return (
      <>
        <span style={text}>
          <b>{app}</b> would work in <span style={mono}>{path}</span>. Read lets it look at
          everything inside; read and write lets it change files there.
        </span>
        <div style={row}>
          <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
          <AskButton
            label="Read"
            onClick={() => onAnswer({ allow: true, grant: { path, capability: 'fs.read' } })}
          />
          <AskButton
            strong
            label="Read and write"
            onClick={() => onAnswer({ allow: true, grant: { path, capability: 'fs.write' } })}
          />
        </div>
      </>
    );
  }

  // A deny-read secret is only ever opened once and never granted; any
  // other path may be granted at its folder, which reads silently after.
  const folder = ask.facts.path ? ask.facts.path.replace(/[\\/][^\\/]+$/, '') : '';
  return (
    <>
      <span style={text}>
        Open <span style={mono}>{ask.facts.path}</span>?{' '}
        {ask.facts.denyRead
          ? "This path holds credentials or another program's secrets."
          : 'It is outside every folder you have granted.'}
      </span>
      <div style={row}>
        <AskButton label="Deny" onClick={() => onAnswer({ allow: false })} />
        {!ask.facts.denyRead && folder && (
          <AskButton
            label="Always allow this folder"
            onClick={() =>
              onAnswer({ allow: true, grant: { path: folder, capability: 'fs.read' } })
            }
          />
        )}
        <AskButton strong label="Open once" onClick={() => onAnswer({ allow: true })} />
      </div>
    </>
  );
}

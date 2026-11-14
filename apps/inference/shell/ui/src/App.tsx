/**
 * The dashboard: the client's frame — glass, title bar, a nav column and
 * one inner window — around the eight pages this host is administered
 * from, in two groups: the models, and the server itself. Every page
 * reads the same document set, refetched whenever the daemon says
 * something changed. Explore fills the window with its own two columns;
 * every other page is one centred column.
 */
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BrainGlyph,
  SettingsButton,
  Modal,
  NavHeader,
  NavRow,
  PackageGlyph,
  PersonGlyph,
  PlugGlyph,
  PowerGlyph,
  RestartGlyph,
  SearchGlyph,
  ServerGlyph,
  ShieldGlyph,
  SettingsBreadcrumbs,
  SidebarAction,
  usePlaceHistory,
} from '@hearthscale/ui';
import type {
  CatalogModel,
  HubTask,
  InstallPlan,
  ModelCatalog,
  ModelRecommendations,
  ModelsFolder,
} from '@hearthscale/contract';
import { ContractMismatch, get, post, reconnect, subscribe } from './daemon.ts';
import { host as windowHost, type RecommendedModel, type ServerState } from './host.ts';
import { TitleBar } from './TitleBar.tsx';
import { UpdateRow } from './UpdateRow.tsx';
import { RequestCards } from './Requests.tsx';
import { ModelSettingsPage } from './ModelSettingsPage.tsx';
import type {
  Account,
  DaemonSettings,
  EngineSet,
  Host,
  Knock,
  LibraryFiles,
  RenderRow,
  ServerUpdate,
  SurfaceRow,
} from './types.ts';
import { AccountPage } from './pages/Account.tsx';
import { ExplorePage } from './pages/Explore.tsx';
import { LoadedPage } from './pages/Loaded.tsx';
import { LocalApiPage } from './pages/LocalApi.tsx';
import { ModelsPage } from './pages/Models.tsx';
import { PrivacyPage } from './pages/Privacy.tsx';
import { RuntimePage } from './pages/Runtime.tsx';

const RESTART_PATIENCE_MS = 60_000;

const GROUPS: { name: string; pages: { id: string; name: string; icon: ReactNode }[] }[] = [
  {
    name: 'Models',
    pages: [
      { id: 'explore', name: 'Explore', icon: <SearchGlyph size={14} /> },
      { id: 'models', name: 'My models', icon: <PackageGlyph size={14} /> },
      { id: 'loaded', name: 'Loaded', icon: <BrainGlyph size={14} /> },
    ],
  },
  {
    name: 'Server',
    pages: [
      { id: 'runtime', name: 'Runtime', icon: <ServerGlyph size={14} /> },
      { id: 'api', name: 'API & access', icon: <PlugGlyph size={14} /> },
      { id: 'account', name: 'Account', icon: <PersonGlyph size={14} /> },
      { id: 'privacy', name: 'Privacy', icon: <ShieldGlyph size={14} /> },
    ],
  },
];

const PAGES = GROUPS.flatMap((g) => g.pages);

export function App() {
  const [host, setHost] = useState<Host | null>(null);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [recommendations, setRecommendations] = useState<ModelRecommendations>();
  const [installedIds, setInstalledIds] = useState<string[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [importIds, setImportIds] = useState<string[]>([]);
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [visionModel, setVisionModel] = useState<string | null>(null);
  const [surfaces, setSurfaces] = useState<SurfaceRow[]>([]);
  const [account, setAccount] = useState<Account>({ linked: false, linking: null });
  const [knocks, setKnocks] = useState<Knock[]>([]);
  /** Times the window was sent to the request cards since they last closed. */
  const [asking, setAsking] = useState(0);
  const [engines, setEngines] = useState<EngineSet>({
    engines: [],
    selected: {},
    upstream: {},
    forks: {},
    updates: {},
    switches: {},
    upgradable: false,
  });
  const [plans, setPlans] = useState<InstallPlan[]>([]);
  const [renders, setRenders] = useState<RenderRow[]>([]);
  const [settings, setSettings] = useState<DaemonSettings | null>(null);
  const [folder, setFolder] = useState<ModelsFolder | null>(null);
  const [serverUpdate, setServerUpdate] = useState<ServerUpdate | null>(null);
  const [page, setPage] = useState<string>('models');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  /** The task, the languages and what an app recommends for them, or the Hugging Face
   *  repository and file, where the Explore page opens at them, and how many times a
   *  launch opened it at one, which starts the page again. */
  const [explore, setExplore] = useState<{
    task: HubTask;
    languages: string[];
    recommended: RecommendedModel[];
    repository: { repo: string; file: string | null } | null;
    shown: number;
  }>({
    task: 'all',
    languages: [],
    recommended: [],
    repository: null,
    shown: 0,
  });
  const selectedModel = models.find((model) => model.id === selectedModelId);
  const places = usePlaceHistory({ page, model: selectedModelId }, (place) => {
    setPage(place.page);
    setSelectedModelId(place.model);
  });
  useEffect(() => {
    const onPress = (e: MouseEvent) => {
      if (e.button === 3) places.back();
      else if (e.button === 4) places.forward();
    };
    window.addEventListener('mousedown', onPress);
    return () => window.removeEventListener('mousedown', onPress);
  }, [places]);
  const navigate = (next: string) => {
    setSelectedModelId(null);
    setPage(next);
    setExplore((held) => ({
      ...held,
      task: 'all',
      languages: [],
      recommended: [],
      repository: null,
    }));
  };
  const openModelSettings = (id: string) => {
    setPage('models');
    setSelectedModelId(id);
  };
  const openExplore = (at: {
    task: HubTask;
    languages: string[];
    recommended: RecommendedModel[];
    repository: { repo: string; file: string | null } | null;
  }) => {
    setSelectedModelId(null);
    setPage('explore');
    setExplore((held) => ({ ...at, shown: held.shown + 1 }));
  };
  // A launch or the tray that names a target opens the window there: the
  // launch that started this window, and every later one while it runs.
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const take = () =>
      void windowHost()
        .takeShown()
        .then((shown) => {
          if (!active || !shown) return;
          if (shown === 'runtime') navigate('runtime');
          else if (shown === 'requests') setAsking((times) => times + 1);
          else if ('model' in shown) openModelSettings(shown.model);
          else if ('repository' in shown) {
            openExplore({ task: 'all', languages: [], recommended: [], ...shown });
          } else openExplore({ ...shown.explore, repository: null });
        });
    take();
    void windowHost()
      .onShow(take)
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  const [server, setServer] = useState<ServerState>({
    phase: 'starting',
    error: null,
    automatic: false,
  });
  const [controlError, setControlError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const stopped = server.phase !== 'running';
  const canStart = server.phase === 'stopped' || server.phase === 'failed';
  const asked = asking > 0 && !stopped && knocks.some((knock) => knock.approved === undefined);
  const cardsShown = useRef(false);
  // The reset makes a later request show cards only when the shell raises the window again.
  useEffect(() => {
    void windowHost().keepOnTop(asked);
    if (asked) cardsShown.current = true;
    else if (cardsShown.current) {
      cardsShown.current = false;
      setAsking(0);
    }
  }, [asked, asking]);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const update = (state: ServerState) => {
      if (active) setServer(state);
    };
    void (async () => {
      const unlisten = await windowHost().onServerState(update);
      if (!active) {
        unlisten();
        return;
      }
      stop = unlisten;
      update(await windowHost().serverStatus());
    })().catch((error: unknown) => {
      if (active) setControlError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  const changeServer = async () => {
    if (changing) return;
    setChanging(true);
    setControlError(null);
    try {
      await windowHost().setServerRunning(canStart);
      setServer(await windowHost().serverStatus());
    } catch (error) {
      setControlError(error instanceof Error ? error.message : String(error));
    } finally {
      setChanging(false);
    }
  };
  const [downloadFailure, setDownloadFailure] = useState<string | null>(null);
  const [connectionFailure, setConnectionFailure] = useState<{
    message: string;
    mismatch: boolean;
  } | null>(null);
  const [restarting, setRestarting] = useState<number | null>(null);
  const restartServer = async () => {
    if (!host) return;
    const run = host.startedAt;
    setControlError(null);
    try {
      await post('/local/restart');
      setRestarting(run);
    } catch (error) {
      setControlError(error instanceof Error ? error.message : String(error));
    }
  };
  useEffect(() => {
    if (restarting !== null && host && host.startedAt !== restarting) setRestarting(null);
  }, [restarting, host]);
  useEffect(() => {
    if (restarting === null) return;
    const patience = setTimeout(() => setRestarting(null), RESTART_PATIENCE_MS);
    return () => clearTimeout(patience);
  }, [restarting]);

  const refresh = useCallback(async () => {
    try {
      const [h, m, s, a, k, e, r, c, i, p, f, u] = await Promise.all([
        get<Host>('/local/host'),
        get<ModelCatalog>('/control/models'),
        get<SurfaceRow[]>('/local/surfaces'),
        get<Account>('/local/account'),
        get<Knock[]>('/local/knocks'),
        get<EngineSet>('/local/engines'),
        get<RenderRow[]>('/local/renders'),
        get<DaemonSettings>('/local/settings'),
        get<LibraryFiles>('/local/models/installed'),
        get<{ plans: InstallPlan[] }>('/local/plans'),
        get<ModelsFolder>('/local/models/folder'),
        get<ServerUpdate>('/local/server-update'),
      ]);
      setPlans(p.plans);
      setHost(h);
      setModels(m.models);
      setRecommendations(m.recommendations);
      setInstalledIds(i.ids);
      setPendingIds(i.pendingIds);
      setImportIds(i.importIds);
      setLinkedIds(i.linkedIds);
      setVisionModel(m.visionModel);
      setSurfaces(s);
      setAccount(a);
      setKnocks(k);
      setEngines(e);
      setRenders(r);
      setSettings(c);
      setFolder(f);
      setServerUpdate(u);
      setConnectionFailure(null);
    } catch (error) {
      setHost(null);
      setConnectionFailure({
        message: error instanceof Error ? error.message : String(error),
        mismatch: error instanceof ContractMismatch,
      });
    }
  }, []);

  // The daemon pushes every change; the page refetches on each frame and
  // whenever a stream opens, which is also how a dashboard that painted
  // before the daemon's listener finds it. It reads again on a tick as
  // well, because the numbers that move on their own — the engine's tokens
  // per second, how long a model has been idle — raise no frame. A window
  // nobody is looking at reads nothing, and reads at once when it shows.
  useEffect(() => {
    if (stopped) {
      setHost(null);
      return;
    }
    reconnect();
    const seen = () => {
      if (!document.hidden) void refresh();
    };
    seen();
    const stop = subscribe(seen);
    const timer = setInterval(seen, 3000);
    document.addEventListener('visibilitychange', seen);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [refresh, stopped]);

  const body = (): ReactNode => {
    if (stopped) {
      return (
        <>
          <Waiting
            text={
              server.phase === 'starting'
                ? 'Starting Server…'
                : server.phase === 'stopping'
                  ? 'Shutting down Server…'
                  : server.phase === 'failed'
                    ? 'Server needs attention.'
                    : 'Server is shut down. Choose Start Server to run your local models again.'
            }
          />
          {server.error && (
            <p className="hs-settings-note hs-model-error" role="alert">
              {server.error}
            </p>
          )}
        </>
      );
    }
    if (!host || !settings || !folder)
      return (
        <>
          <Waiting
            text={
              restarting !== null
                ? `Restarting ${windowHost().remote ?? 'the Server'}…`
                : connectionFailure?.mismatch
                  ? 'The dashboard and server are incompatible.'
                  : `Waiting for ${windowHost().remote ?? 'the local daemon'}…`
            }
          />
          {connectionFailure && restarting === null && (
            <p className="hs-settings-note hs-model-error" role="alert">
              {connectionFailure.message}
            </p>
          )}
          {restarting === null && (
            <SettingsButton
              onClick={() => {
                reconnect();
                void refresh();
              }}
            >
              Retry connection
            </SettingsButton>
          )}
        </>
      );
    switch (page) {
      case 'models':
        return (
          <ModelsPage
            models={models}
            recommendations={recommendations}
            plans={plans}
            updates={engines.updates}
            installedIds={installedIds}
            pendingIds={pendingIds}
            importIds={importIds}
            linkedIds={linkedIds}
            visionModel={visionModel}
            folder={folder}
            onModelSettings={openModelSettings}
            onRuntime={() => navigate('runtime')}
            onChanged={() => void refresh()}
          />
        );
      case 'loaded':
        return (
          <LoadedPage
            models={models}
            renders={renders}
            settings={settings}
            onModelSettings={openModelSettings}
            onChanged={() => void refresh()}
          />
        );
      case 'runtime':
        return (
          <RuntimePage
            host={host}
            settings={settings}
            engines={engines}
            onChanged={() => void refresh()}
          />
        );
      case 'api':
        return (
          <LocalApiPage
            host={host}
            surfaces={surfaces}
            knocks={knocks}
            linked={account.linked}
            settings={settings}
            onChanged={() => void refresh()}
          />
        );
      case 'privacy':
        return <PrivacyPage />;
      default:
        return <AccountPage account={account} onChanged={() => void refresh()} />;
    }
  };

  return (
    <div className="hs-shell-frame">
      <div className="hs-frame-tint" />
      <div className="hs-frame-glass" />
      <div className="hs-frame-gloss" />
      <div className="hs-frame-grain" />

      <TitleBar />

      <div className="hs-frame-body">
        <div className="hs-side hs-server-nav" style={{ width: 200 }}>
          <div className="hs-server-nav-pages">
            {GROUPS.map((g, i) => (
              <Fragment key={g.name}>
                <NavHeader first={i === 0}>{g.name}</NavHeader>
                {g.pages.map((p) => (
                  <NavRow
                    key={p.id}
                    icon={p.icon}
                    name={p.name}
                    selected={page === p.id}
                    onClick={() => navigate(p.id)}
                  />
                ))}
              </Fragment>
            ))}
          </div>
          <div className="hs-server-nav-footer">
            {serverUpdate && (!stopped || serverUpdate.package === 'window') && (
              <UpdateRow update={serverUpdate} onChanged={() => void refresh()} />
            )}
            {windowHost().remote ? (
              <SidebarAction
                icon={<RestartGlyph size={18} />}
                disabled={restarting !== null || !host}
                onClick={() => void restartServer()}
              >
                {restarting !== null ? 'Restarting…' : 'Restart server'}
              </SidebarAction>
            ) : (
              <SidebarAction
                icon={<PowerGlyph size={18} />}
                disabled={changing || (stopped && !canStart)}
                onClick={() => void changeServer()}
                {...(server.automatic &&
                  !canStart && {
                    title:
                      'The Server starts again at once while Start Server automatically is on in Hearthscale Settings, under General.',
                  })}
              >
                {canStart
                  ? 'Start Server'
                  : server.phase === 'starting'
                    ? 'Starting…'
                    : server.phase === 'stopping'
                      ? 'Shutting down…'
                      : server.automatic
                        ? 'Restart server'
                        : 'Shutdown server'}
              </SidebarAction>
            )}
            {controlError && (
              <p className="hs-settings-note hs-model-error" role="alert">
                {controlError}
              </p>
            )}
          </div>
        </div>

        <div className="hs-server-window">
          <div className="hs-window">
            {!(page === 'explore' && host && settings && !stopped) && (
              <SettingsBreadcrumbs
                icon={<ServerGlyph size={17} />}
                items={[
                  { label: windowHost().remote ?? 'Server' },
                  {
                    label: PAGES.find((entry) => entry.id === page)?.name ?? '',
                    ...(selectedModel ? { onPick: () => navigate('models') } : {}),
                  },
                  ...(selectedModel ? [{ label: selectedModel.label }] : []),
                ]}
              />
            )}
            {selectedModel && host && settings && !stopped ? (
              <ModelSettingsPage
                key={selectedModel.id}
                model={selectedModel}
                models={models}
                installedIds={installedIds}
                engines={engines}
                onChanged={() => void refresh()}
                onClose={() => navigate('models')}
              />
            ) : page === 'explore' && host && settings && !stopped ? (
              <ExplorePage
                key={explore.shown}
                task={explore.task}
                languages={explore.languages}
                recommended={explore.recommended}
                repository={explore.repository}
                recommendations={recommendations}
                host={host}
                models={models}
                plans={plans}
                kindsOff={engines.kindsOff ?? []}
                installedIds={installedIds}
                pendingIds={pendingIds}
                onChanged={() => void refresh()}
                onDownloadFailure={setDownloadFailure}
              />
            ) : (
              <div className="hs-scroll hs-settings-scroll">
                <div className="hs-settings-content">{body()}</div>
              </div>
            )}
          </div>
        </div>
      </div>
      {asked && (
        <RequestCards
          knocks={knocks}
          linked={account.linked}
          onClose={() => setAsking(0)}
          onChanged={() => void refresh()}
        />
      )}
      {downloadFailure && (
        <Modal title="Download could not start" onClose={() => setDownloadFailure(null)}>
          <p className="hs-settings-note hs-model-error" role="alert">
            {downloadFailure}
          </p>
          <div className="hs-model-settings-footer" data-single>
            <SettingsButton onClick={() => setDownloadFailure(null)}>Close</SettingsButton>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return <span className="hs-server-waiting">{text}</span>;
}

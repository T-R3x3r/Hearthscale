/**
 * The dashboard: the client's frame — glass, title bar, a nav column and
 * one inner window — around the seven pages this host is administered
 * from, in two groups: the models, and the server itself. Every page
 * reads the same document set, refetched whenever the daemon says
 * something changed. Explore fills the window with its own two columns;
 * every other page is one centred column.
 */
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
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
  SearchGlyph,
  ServerGlyph,
  SettingsBreadcrumbs,
  SidebarAction,
} from '@hearthscale/ui';
import type { CatalogModel, InstallPlan, ModelCatalog } from '@hearthscale/contract';
import {
  ContractMismatch,
  get,
  reconnect,
  subscribe,
  onServerState,
  onShowModel,
  serverStatus,
  setServerRunning,
  takeShownModel,
  type ServerState,
} from './daemon.ts';
import { TitleBar } from './TitleBar.tsx';
import { ModelSettingsPage } from './ModelSettingsPage.tsx';
import type {
  Account,
  DaemonSettings,
  EngineSet,
  Host,
  LibraryFiles,
  RenderRow,
  SurfaceRow,
} from './types.ts';
import { AccountPage } from './pages/Account.tsx';
import { ExplorePage } from './pages/Explore.tsx';
import { LoadedPage } from './pages/Loaded.tsx';
import { LocalApiPage } from './pages/LocalApi.tsx';
import { ModelsPage } from './pages/Models.tsx';
import { RuntimePage } from './pages/Runtime.tsx';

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
    ],
  },
];

const PAGES = GROUPS.flatMap((g) => g.pages);

export function App() {
  const [host, setHost] = useState<Host | null>(null);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [installedIds, setInstalledIds] = useState<string[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [importIds, setImportIds] = useState<string[]>([]);
  const [visionModel, setVisionModel] = useState<string | null>(null);
  const [surfaces, setSurfaces] = useState<SurfaceRow[]>([]);
  const [account, setAccount] = useState<Account>({ linked: false, linking: null });
  const [engines, setEngines] = useState<EngineSet>({
    engines: [],
    selected: {},
    upstream: {},
    forks: {},
  });
  const [plans, setPlans] = useState<InstallPlan[]>([]);
  const [renders, setRenders] = useState<RenderRow[]>([]);
  const [settings, setSettings] = useState<DaemonSettings | null>(null);
  const [page, setPage] = useState<string>('models');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const selectedModel = models.find((model) => model.id === selectedModelId);
  const navigate = (next: string) => {
    setSelectedModelId(null);
    setPage(next);
  };
  const openModelSettings = (id: string) => {
    setPage('models');
    setSelectedModelId(id);
  };
  // A launch that names a model opens the window at its settings: the
  // launch that started this window, and every later one while it runs.
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const take = () =>
      void takeShownModel().then((id) => {
        if (active && id) openModelSettings(id);
      });
    take();
    void onShowModel(take).then((unlisten) => {
      if (active) stop = unlisten;
      else unlisten();
    });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  const [server, setServer] = useState<ServerState>({ phase: 'starting', error: null });
  const [controlError, setControlError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const stopped = server.phase !== 'running';
  const canStart = server.phase === 'stopped' || server.phase === 'failed';
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const update = (state: ServerState) => {
      if (active) setServer(state);
    };
    void (async () => {
      const unlisten = await onServerState(update);
      if (!active) {
        unlisten();
        return;
      }
      stop = unlisten;
      update(await serverStatus());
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
      await setServerRunning(canStart);
      setServer(await serverStatus());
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

  const refresh = useCallback(async () => {
    try {
      const [h, m, s, a, e, r, c, i, p] = await Promise.all([
        get<Host>('/local/host'),
        get<ModelCatalog>('/control/models'),
        get<SurfaceRow[]>('/local/surfaces'),
        get<Account>('/local/account'),
        get<EngineSet>('/local/engines'),
        get<RenderRow[]>('/control/renders'),
        get<DaemonSettings>('/local/settings'),
        get<LibraryFiles>('/local/models/installed'),
        get<{ plans: InstallPlan[] }>('/local/plans'),
      ]);
      setPlans(p.plans);
      setHost(h);
      setModels(m.models);
      setInstalledIds(i.ids);
      setPendingIds(i.pendingIds);
      setImportIds(i.importIds);
      setVisionModel(m.visionModel);
      setSurfaces(s);
      setAccount(a);
      setEngines(e);
      setRenders(r);
      setSettings(c);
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
  // per second, how long a model has been idle — raise no frame, and a
  // window nobody is looking at reads nothing.
  useEffect(() => {
    if (stopped) {
      setHost(null);
      return;
    }
    reconnect();
    void refresh();
    const stop = subscribe(() => void refresh());
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 3000);
    return () => {
      stop();
      clearInterval(timer);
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
    if (!host || !settings)
      return (
        <>
          <Waiting
            text={
              connectionFailure?.mismatch
                ? 'The dashboard and server are incompatible.'
                : 'Waiting for the local daemon…'
            }
          />
          {connectionFailure && (
            <p className="hs-settings-note hs-model-error" role="alert">
              {connectionFailure.message}
            </p>
          )}
          <SettingsButton
            onClick={() => {
              reconnect();
              void refresh();
            }}
          >
            Retry connection
          </SettingsButton>
        </>
      );
    switch (page) {
      case 'models':
        return (
          <ModelsPage
            models={models}
            plans={plans}
            installedIds={installedIds}
            pendingIds={pendingIds}
            importIds={importIds}
            visionModel={visionModel}
            onModelSettings={openModelSettings}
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
            settings={settings}
            onChanged={() => void refresh()}
          />
        );
      default:
        return <AccountPage account={account} onChanged={() => void refresh()} />;
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--fadeL)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--glass)',
          backdropFilter: 'var(--blur-sheet)',
          WebkitBackdropFilter: 'var(--blur-sheet)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--gloss)',
          boxShadow: 'inset 0 1px 0 var(--glossline)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 90,
          opacity: 'var(--grain)' as unknown as number,
          backgroundImage: 'var(--grain-image)',
          backgroundSize: '140px 140px',
        }}
      />

      <TitleBar />

      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
        <div
          className="hs-side"
          style={{
            width: 200,
            flex: 'none',
            display: 'flex',
            flexDirection: 'column',
            padding: '6px 0 12px 10px',
          }}
        >
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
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
          <div style={{ flex: 'none', paddingRight: 10 }}>
            <SidebarAction
              icon={<PowerGlyph size={18} />}
              disabled={changing || (stopped && !canStart)}
              onClick={() => void changeServer()}
            >
              {canStart
                ? 'Start Server'
                : server.phase === 'starting'
                  ? 'Starting…'
                  : server.phase === 'stopping'
                    ? 'Shutting down…'
                    : 'Shutdown server'}
            </SidebarAction>
            {controlError && (
              <p className="hs-settings-note hs-model-error" role="alert">
                {controlError}
              </p>
            )}
          </div>
        </div>

        <div style={{ position: 'relative', flex: 1, minWidth: 0, padding: '0 6px 6px 4px' }}>
          <div
            style={{
              position: 'relative',
              height: '100%',
              borderRadius: 'var(--r-card)',
              background: 'color-mix(in srgb, var(--win) calc(var(--wino) * 100%), transparent)',
              border: 'var(--bw) solid var(--winb)',
              boxShadow: 'var(--wshadow)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {!(page === 'explore' && host && settings && !stopped) && (
              <SettingsBreadcrumbs
                icon={<ServerGlyph size={17} />}
                items={[
                  { label: 'Server' },
                  {
                    label: PAGES.find((entry) => entry.id === page)?.name ?? '',
                    ...(selectedModel ? { onPick: () => navigate('models') } : {}),
                  },
                  ...(selectedModel ? [{ label: selectedModel.name }] : []),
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
                host={host}
                models={models}
                plans={plans}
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
  return <span style={{ fontSize: 'var(--fs-md)', color: 'var(--mut)' }}>{text}</span>;
}

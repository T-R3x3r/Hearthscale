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
  NavHeader,
  NavRow,
  NetworkGlyph,
  PackageGlyph,
  PersonGlyph,
  PlugGlyph,
  SearchGlyph,
  ServerGlyph,
} from '@hearthscale/ui';
import type { CatalogModel, ModelCatalog } from '@hearthscale/contract';
import { get, post, subscribe } from './daemon.ts';
import { TitleBar } from './TitleBar.tsx';
import type { Account, DaemonSettings, EngineSet, Host, RenderRow, SurfaceRow } from './types.ts';
import { AccountPage } from './pages/Account.tsx';
import { ExplorePage } from './pages/Explore.tsx';
import { LoadedPage } from './pages/Loaded.tsx';
import { LocalApiPage } from './pages/LocalApi.tsx';
import { ModelsPage } from './pages/Models.tsx';
import { RuntimePage } from './pages/Runtime.tsx';
import { SurfacesPage } from './pages/Surfaces.tsx';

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
      { id: 'api', name: 'Local API', icon: <PlugGlyph size={14} /> },
      { id: 'surfaces', name: 'Surfaces', icon: <NetworkGlyph size={14} /> },
      { id: 'account', name: 'Account', icon: <PersonGlyph size={14} /> },
    ],
  },
];

const PAGES = GROUPS.flatMap((g) => g.pages);

export function App() {
  const [host, setHost] = useState<Host | null>(null);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [visionModel, setVisionModel] = useState<string | null>(null);
  const [surfaces, setSurfaces] = useState<SurfaceRow[]>([]);
  const [account, setAccount] = useState<Account>({ linked: false, linking: null });
  const [engines, setEngines] = useState<EngineSet>({ engines: [], selected: {} });
  const [renders, setRenders] = useState<RenderRow[]>([]);
  const [settings, setSettings] = useState<DaemonSettings | null>(null);
  const [page, setPage] = useState<string>('models');
  const [stopped, setStopped] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [h, m, s, a, e, r, c] = await Promise.all([
        get<Host>('/local/host'),
        get<ModelCatalog>('/control/models'),
        get<SurfaceRow[]>('/local/surfaces'),
        get<Account>('/local/account'),
        get<EngineSet>('/local/engines'),
        get<RenderRow[]>('/control/renders'),
        get<DaemonSettings>('/local/settings'),
      ]);
      setHost(h);
      setModels(m.models);
      setVisionModel(m.visionModel);
      setSurfaces(s);
      setAccount(a);
      setEngines(e);
      setRenders(r);
      setSettings(c);
    } catch {
      setHost(null);
    }
  }, []);

  // The daemon pushes every change; the page refetches on each frame and
  // whenever a stream opens, which is also how a dashboard that painted
  // before the daemon's listener finds it. It reads again on a tick as
  // well, because the numbers that move on their own — the engine's tokens
  // per second, how long a model has been idle — raise no frame, and a
  // window nobody is looking at reads nothing.
  useEffect(() => {
    void refresh();
    const stop = subscribe(() => void refresh());
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 3000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [refresh]);

  const body = (): ReactNode => {
    if (stopped) {
      return <Waiting text="The inference server was stopped. You can close this window." />;
    }
    if (!host || !settings) return <Waiting text="Waiting for the local daemon…" />;
    switch (page) {
      case 'models':
        return (
          <ModelsPage
            models={models}
            visionModel={visionModel}
            modelsDir={host.modelsDir}
            onChanged={() => void refresh()}
          />
        );
      case 'loaded':
        return <LoadedPage models={models} renders={renders} settings={settings} />;
      case 'runtime':
        return <RuntimePage host={host} engines={engines} />;
      case 'api':
        return <LocalApiPage host={host} settings={settings} onChanged={() => void refresh()} />;
      case 'surfaces':
        return <SurfacesPage host={host} surfaces={surfaces} onChanged={() => void refresh()} />;
      default:
        return <AccountPage account={account} onChanged={() => void refresh()} />;
    }
  };

  return (
    <div
      className="hs-shell"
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
                    onClick={() => setPage(p.id)}
                  />
                ))}
              </Fragment>
            ))}
          </div>
          <div style={{ flex: 'none', paddingRight: 10 }}>
            <div
              className="hs-glassbtn hs-hovink hs-inktext"
              onClick={() => {
                void post('/local/quit');
                setStopped(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: 34,
                fontSize: 'var(--fs-body)',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              Quit the server
            </div>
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
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                height: 46,
                flex: 'none',
                padding: '0 16px',
              }}
            >
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 22,
                  height: 22,
                  color: 'var(--text)',
                }}
              >
                <ServerGlyph size={17} />
              </span>
              <span
                style={{
                  fontSize: 'var(--fs-lead)',
                  fontWeight: 'var(--fw-strong)',
                  color: 'var(--mut)',
                }}
              >
                Server
              </span>
              <span
                style={{
                  fontSize: 'var(--fs-title)',
                  fontWeight: 'var(--fw-strong)',
                  color: 'var(--dim)',
                  transform: 'scaleY(1.12)',
                }}
              >
                /
              </span>
              <span
                style={{
                  fontSize: 'var(--fs-lead)',
                  fontWeight: 'var(--fw-strong)',
                  color: 'var(--text)',
                }}
              >
                {PAGES.find((p) => p.id === page)?.name}
              </span>
              <span style={{ flex: 1 }} />
              {host && (
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'var(--fs-mono-xs)',
                    color: 'var(--dim)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {host.tier} · catalogue {host.catalogVersion} · hearthd {host.version}
                </span>
              )}
            </div>
            {page === 'explore' && host && settings && !stopped ? (
              <ExplorePage models={models} onChanged={() => void refresh()} />
            ) : (
              <div
                className="hs-scroll"
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflow: 'hidden auto',
                  padding: '18px 40px 36px',
                }}
              >
                <div
                  style={{
                    maxWidth: 720,
                    margin: '0 auto',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {body()}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return <span style={{ fontSize: 'var(--fs-md)', color: 'var(--mut)' }}>{text}</span>;
}

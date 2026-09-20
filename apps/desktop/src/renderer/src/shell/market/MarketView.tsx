/**
 * The inner window in Marketplace mode. Opening it asks the daemon for a
 * fresh catalogue once, and a machine with no network browses the copy it
 * has. An install runs through the daemon, and its phases reach the page
 * through the event stream. Escape leaves the mode.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AppCatalogEntry,
  ConnectorInfo,
  MarketEntry,
  PlatformEvent,
} from '@hearthscale/contract';
import {
  Button,
  CheckGlyph,
  DownloadGlyph,
  GearGlyph,
  MarketBrowse,
  MarketControls,
  MarketDetail,
  MarketGlyph,
  MarketMark,
  SettingsButton,
  ShellConfirm,
  Toggle,
  SideNarrowGlyph,
  SideWideGlyph,
  Tip,
  recommendsOf,
  type MarketFilters,
} from '@hearthscale/ui';
import { getHello, getMarket, installMarketEntry, refreshMarket } from '../../api.ts';
import { applyAppearance, themePick, useAppearance } from '../../appearance.tsx';
import { PlatformEvents } from '../../events.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { OFFLINE_LINE, unreachable } from './offline.ts';

type InstallPhase = Extract<PlatformEvent, { type: 'market/install' }>['phase'];

/** The four phases of `market/install`, in the words the page shows. */
const PHASE_WORDS: Record<Exclude<InstallPhase, 'failed'>, string> = {
  downloading: 'Downloading…',
  verifying: 'Checking…',
  unpacking: 'Unpacking…',
  installed: 'Installed',
};

/** READMEs read this run, by address. */
const readmes = new Map<string, Promise<string>>();
const readReadme = (url: string) => {
  let held = readmes.get(url);
  if (!held) {
    held = fetch(url).then(
      (r) => (r.ok ? r.text() : ''),
      () => '',
    );
    readmes.set(url, held);
  }
  return held;
};

export function MarketView(props: {
  apps: AppCatalogEntry[];
  connectors: ConnectorInfo[];
  /** The entry whose page shows; null for the browse screen. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onExternal: (url: string) => void;
  /** Opens a settings page: an installed entry's own. */
  onSettings: (page: string) => void;
  onClose: () => void;
}) {
  const keyOverrides = useKeybindingOverrides();
  const sidebarCombo = bindingOf('sidebar.toggle', keyOverrides);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latest.current.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [entries, setEntries] = useState<MarketEntry[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [hostApi, setHostApi] = useState<number | null>(null);
  const [filters, setFilters] = useState<MarketFilters>({
    kind: 'all',
    category: null,
    sort: 'name',
  });
  const load = () =>
    void getMarket()
      .then((listing) => {
        setEntries(listing.entries);
        setFetchedAt(listing.fetchedAt);
      })
      .catch(() => {});
  useEffect(() => {
    void getHello().then((hello) => setHostApi(hello.api));
    load();
    void refreshMarket()
      .then(load)
      .catch(() => {});
  }, []);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [props.openId]);
  // A new kind or category has a banner of its own, read from the top.
  const changeFilters = (next: MarketFilters) => {
    if (props.openId) props.onOpen(null);
    else if (next.kind !== filters.kind || next.category !== filters.category) {
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setFilters(next);
  };

  // Reading the live appearance re-renders this screen when a theme folder
  // arrives or goes, so a theme's "Installed" follows the folder.
  useAppearance();
  const installedApp = (id: string) => props.apps.some((a) => a.manifest.id === id);
  const installed = (entry: MarketEntry) =>
    entry.kind === 'connector'
      ? props.connectors.some((c) => c.config.id === entry.id)
      : entry.kind === 'theme'
        ? window.hearthscale.userThemes().includes(entry.id)
        : installedApp(entry.id);

  const open = entries.find((e) => e.id === props.openId) ?? null;
  const trail = open ? [open.name] : [];

  return (
    <>
      <div className="hs-toolbar hs-market-toolbar">
        <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={props.onToggleCollapsed}>
          {props.collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
          <Tip
            style={{ top: 34, left: 0 }}
            title="Toggle sidebar"
            chip={sidebarCombo ? displayCombo(sidebarCombo) : undefined}
          />
        </span>
        <span className="hs-hovbox hs-settings-home" onClick={() => props.onOpen(null)}>
          <span className="hs-settings-home-mark">
            <MarketGlyph size={17} />
          </span>
          <span className="hs-toolbar-label">Marketplace</span>
        </span>
        {trail.map((crumb) => (
          <span key={crumb} style={{ display: 'contents' }}>
            <span className="hs-breadcrumb-separator">/</span>
            <span className="hs-settings-crumb" style={{ color: 'var(--text)' }}>
              {crumb}
            </span>
          </span>
        ))}
        <MarketControls
          entries={entries}
          filters={filters}
          onFilters={changeFilters}
          page={props.openId ? 'entry' : 'browse'}
          onOpen={props.onOpen}
        />
      </div>
      <div ref={scrollRef} className="hs-scroll hs-market-scroll">
        <div className="hs-market-content">
          {props.openId && !open ? (
            entries.length > 0 && (
              <span className="hs-search-summary">The catalogue lists no {props.openId}.</span>
            )
          ) : open ? (
            <Entry
              entry={open}
              entries={entries}
              apps={props.apps}
              hostApi={hostApi}
              fetchedAt={fetchedAt}
              installed={installed}
              onOpen={props.onOpen}
              onSettings={props.onSettings}
              onExternal={props.onExternal}
            />
          ) : (
            <MarketBrowse
              entries={entries}
              filters={filters}
              onFilters={changeFilters}
              onOpen={props.onOpen}
              status={(e) => (installed(e) ? 'Installed' : null)}
              bar="host"
            />
          )}
        </div>
      </div>
    </>
  );
}

/** One entry's page with the daemon's install control in its header. */
function Entry({
  entry,
  entries,
  apps,
  hostApi,
  fetchedAt,
  installed,
  onOpen,
  onSettings,
  onExternal,
}: {
  entry: MarketEntry;
  entries: MarketEntry[];
  apps: AppCatalogEntry[];
  hostApi: number | null;
  fetchedAt: string | null;
  installed: (entry: MarketEntry) => boolean;
  onOpen: (id: string | null) => void;
  onSettings: (page: string) => void;
  onExternal: (url: string) => void;
}) {
  const [readme, setReadme] = useState<string | null>(null);
  useEffect(() => {
    setReadme(null);
    if (!('readme' in entry)) return;
    let live = true;
    readReadme(entry.readme).then((text) => live && setReadme(text));
    return () => {
      live = false;
    };
  }, [entry]);
  return (
    <MarketDetail
      entry={entry}
      entries={entries}
      install={
        <Install
          entry={entry}
          entries={entries}
          apps={apps}
          hostApi={hostApi}
          fetchedAt={fetchedAt}
          installed={installed}
          onSettings={() => onSettings(settingsPageOf(entry))}
        />
      }
      readme={readme}
      status={(e) => (installed(e) ? 'Installed' : null)}
      onOpen={onOpen}
      onExternal={onExternal}
    />
  );
}

/** The settings page an installed entry is administered on. */
function settingsPageOf(entry: MarketEntry): string {
  return entry.kind === 'connector'
    ? `connectors/${entry.id}`
    : entry.kind === 'theme'
      ? 'appearance'
      : `p-${entry.id}`;
}

/** An installed entry, as a glass press that opens its settings page. */
function Installed({ onSettings }: { onSettings: () => void }) {
  return (
    <button type="button" className="hs-glassbtn hs-market-installed" onClick={onSettings}>
      <CheckGlyph size={12} />
      Installed
      <GearGlyph size={13} />
    </button>
  );
}

/** The daemon's install control. What comes with a package installs
 *  first, once the dialog has confirmed it. */
function Install({
  entry,
  entries,
  apps,
  hostApi,
  fetchedAt,
  installed,
  onSettings,
}: {
  entry: MarketEntry;
  entries: MarketEntry[];
  apps: AppCatalogEntry[];
  hostApi: number | null;
  fetchedAt: string | null;
  installed: (entry: MarketEntry) => boolean;
  onSettings: () => void;
}) {
  const subscribe = useContext(PlatformEvents);
  const [phases, setPhases] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cleared, setCleared] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    return subscribe((event) => {
      if (event.type !== 'market/install') return;
      setPhases((current) => ({
        ...current,
        [event.id]: event.phase === 'failed' ? '' : PHASE_WORDS[event.phase],
      }));
    });
  }, [subscribe]);

  if (entry.kind === 'theme') return <ThemeInstall entry={entry} onSettings={onSettings} />;

  const apiLine =
    'api' in entry && hostApi !== null && entry.api !== hostApi
      ? entry.api > hostApi
        ? 'Needs a newer Hearthscale'
        : 'Built for an older Hearthscale'
      : null;
  const version =
    'api' in entry
      ? (apps.find((a) => a.manifest.id === entry.id)?.manifest.version ?? null)
      : null;
  const update = 'api' in entry && version !== null && version !== entry.version;
  const recommended = recommendsOf(entry)
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is MarketEntry => e !== undefined && !installed(e));
  const kept = recommended.filter((e) => !cleared.includes(e.id));

  const install = async () => {
    setFailure(null);
    setPhases({});
    setBusy(true);
    for (const target of [...kept, entry]) {
      try {
        await installMarketEntry(target.id);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setFailure(fetchedAt === null && unreachable(message) ? OFFLINE_LINE : message);
        break;
      }
    }
    setBusy(false);
  };

  const done = installed(entry) && !update;
  return (
    <div className="hs-market-install">
      {apiLine ? (
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--warn)' }}>{apiLine}</span>
      ) : done ? (
        <Installed onSettings={onSettings} />
      ) : (
        <Button
          variant="gold"
          size="sm"
          icon={<DownloadGlyph size={13} />}
          onClick={() => {
            if (busy) return;
            if (recommended.length > 0) setAsking(true);
            else void install();
          }}
        >
          {busy
            ? (phases[entry.id] ?? 'Installing…')
            : update && 'version' in entry
              ? `Update to ${entry.version}`
              : 'Install'}
        </Button>
      )}
      {failure && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--bad)' }}>{failure}</span>}
      {busy &&
        kept.map(
          (rec) =>
            phases[rec.id] && (
              <span key={rec.id} className="hs-market-recommend">
                <MarketMark entry={rec} size={22} />
                <span>
                  {rec.name}: {phases[rec.id]}
                </span>
              </span>
            ),
        )}
      {asking &&
        createPortal(
          <ShellConfirm
            title={`Install ${entry.name}`}
            body={
              <span className="hs-market-recommends">
                <span>
                  {entry.name} installs these{' '}
                  {recommended.every((r) => r.kind === 'plugin') ? 'plugins' : 'extensions'} too.
                  Switch one off if you do not want it. {entry.name} may not work as well without
                  it.
                </span>
                {recommended.map((rec) => {
                  const off = cleared.includes(rec.id);
                  return (
                    <span key={rec.id} className="hs-market-recommend" data-off={off || undefined}>
                      <MarketMark entry={rec} size={22} />
                      <span>{rec.name}</span>
                      <Toggle
                        checked={!off}
                        onChange={(on) =>
                          setCleared((ids) =>
                            on ? ids.filter((i) => i !== rec.id) : [...ids, rec.id],
                          )
                        }
                      />
                    </span>
                  );
                })}
              </span>
            }
            action={kept.length > 0 ? `Install ${kept.length + 1}` : 'Install'}
            tone="gold"
            onConfirm={() => {
              setAsking(false);
              void install();
            }}
            onCancel={() => setAsking(false)}
          />,
          document.querySelector('.hs-shell')!,
        )}
    </div>
  );
}

/** The client's own install control for a theme. */
function ThemeInstall({
  entry,
  onSettings,
}: {
  entry: Extract<MarketEntry, { kind: 'theme' }>;
  onSettings: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useAppearance();
  const held = window.hearthscale.readTheme(entry.id);
  const mine = held !== null && window.hearthscale.userThemes().includes(entry.id);
  const update = mine && held.manifest.version !== entry.version;
  const install = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await window.hearthscale.installTheme({
        id: entry.id,
        version: entry.version,
        url: entry.url,
        sha256: entry.sha256,
        bytes: entry.bytes,
      });
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <div className="hs-market-install">
      {mine && !update ? (
        <Installed onSettings={onSettings} />
      ) : (
        <SettingsButton
          strong
          icon={<DownloadGlyph size={13} />}
          label={busy ? 'Installing…' : update ? `Update to ${entry.version}` : 'Install'}
          onClick={() => {
            if (!busy) void install();
          }}
        />
      )}
      {mine && held.problems.length === 0 && (
        <SettingsButton label="Apply" onClick={() => applyAppearance(themePick(held))} />
      )}
      {failure && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--bad)' }}>{failure}</span>}
    </div>
  );
}

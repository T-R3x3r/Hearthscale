/**
 * The inner window in Marketplace mode. Opening it asks the daemon for a
 * fresh catalogue once; a machine with no network browses the copy it
 * holds, and one that holds none is told to connect. An install runs
 * through the daemon, and its phases reach the page through the event
 * stream; a theme installs through the client. Escape leaves the mode.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MANIFEST_API,
  recommendsOf,
  type AppRecord,
  type ConnectorInfo,
  type MarketEntry,
  type MarketPackageEntry,
  type MarketThemeEntry,
  type PlatformEvent,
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
  factLines,
  type MarketFilters,
} from '@hearthscale/ui';
import { problemWords } from '../words.ts';
import { applyAppearance, themePick, useAppearance } from '../../appearance.tsx';
import { PlatformEvents, usePlatformEvent } from '../../events.ts';
import { client } from '../../platform.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { appPage } from '../settings/corePages.tsx';

type InstallPhase = Extract<PlatformEvent, { type: 'market.install' }>['phase'];

/** The four phases of `market.install`, in the words the page shows. */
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
  apps: AppRecord[];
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
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [filters, setFilters] = useState<MarketFilters>({
    kind: 'all',
    category: null,
    sort: 'name',
  });
  const load = () =>
    void client.market
      .list()
      .then((listing) => setEntries(listing.entries))
      .catch(() => {});
  const loadConnectors = () =>
    void client.connectors
      .list()
      .then(setConnectors)
      .catch(() => {});
  useEffect(() => {
    load();
    loadConnectors();
    void client.market.refresh().then(load, () => setRefreshFailed(true));
  }, []);
  usePlatformEvent('connector.changed', loadConnectors);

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
  const installed = (entry: MarketEntry) =>
    entry.kind === 'connector'
      ? connectors.some((c) => c.config.id === entry.id)
      : entry.kind === 'theme'
        ? window.hearthscale.userThemes().includes(entry.id)
        : props.apps.some((a) => a.id === entry.id);

  const open = entries.find((e) => e.id === props.openId) ?? null;
  const trail = open ? [open.name] : [];
  const offline = refreshFailed && entries.length === 0;

  return (
    <>
      <div className="hs-toolbar hs-market-toolbar">
        <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={props.onToggleCollapsed}>
          {props.collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
          <Tip
            style={{ top: 34, left: 0 }}
            title="Toggle sidebar"
            {...(sidebarCombo && { chip: displayCombo(sidebarCombo) })}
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
            <span className="hs-settings-crumb">{crumb}</span>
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
          {props.openId && !open && !offline ? (
            entries.length > 0 && (
              <span className="hs-search-summary">The catalogue lists no {props.openId}.</span>
            )
          ) : open ? (
            <Entry
              entry={open}
              entries={entries}
              apps={props.apps}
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
              offline={offline}
            />
          )}
        </div>
      </div>
    </>
  );
}

/** One entry's page with the install control in its header. */
function Entry({
  entry,
  entries,
  apps,
  installed,
  onOpen,
  onSettings,
  onExternal,
}: {
  entry: MarketEntry;
  entries: MarketEntry[];
  apps: AppRecord[];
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
    void readReadme(entry.readme).then((text) => live && setReadme(text));
    return () => {
      live = false;
    };
  }, [entry]);
  const openSettings = () => onSettings(settingsPageOf(entry));
  return (
    <MarketDetail
      entry={entry}
      entries={entries}
      install={
        entry.kind === 'theme' ? (
          <ThemeInstall entry={entry} onSettings={openSettings} />
        ) : (
          <Install
            entry={entry}
            entries={entries}
            apps={apps}
            installed={installed}
            onSettings={openSettings}
          />
        )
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
    ? `connector:${entry.id}`
    : entry.kind === 'theme'
      ? 'appearance'
      : appPage(entry.id);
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

/** The daemon's install control. A package asks first: the confirm says
 *  what the package and each entry it recommends may do, in the lines its
 *  settings page says, with a switch per recommended entry, and the ones
 *  left on install in the same call. A connector installs on the press. */
function Install({
  entry,
  entries,
  apps,
  installed,
  onSettings,
}: {
  entry: MarketEntry;
  entries: MarketEntry[];
  apps: AppRecord[];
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
      if (event.type !== 'market.install') return;
      setPhases((current) => ({
        ...current,
        [event.id]: event.phase === 'failed' ? (event.error ?? 'Failed') : PHASE_WORDS[event.phase],
      }));
    });
  }, [subscribe]);

  const packaged = 'facts' in entry ? entry : null;
  const apiLine =
    packaged && packaged.api !== MANIFEST_API
      ? packaged.api > MANIFEST_API
        ? 'Needs a newer Hearthscale'
        : 'Built for an older Hearthscale'
      : null;
  const version = packaged
    ? (apps.find((a) => a.id === packaged.id)?.manifest.version ?? null)
    : null;
  const updateTo =
    packaged && version !== null && version !== packaged.version ? packaged.version : null;
  const recommended = recommendsOf(entry)
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is MarketEntry => e !== undefined && !installed(e));
  const kept = recommended.filter((e) => !cleared.includes(e.id));

  const install = async () => {
    setFailure(null);
    setPhases({});
    setBusy(true);
    try {
      await client.market.install(
        entry.id,
        kept.map((k) => k.id),
      );
    } catch (e) {
      setFailure(problemWords(e));
    }
    setBusy(false);
  };

  const done = installed(entry) && updateTo === null;
  return (
    <div className="hs-market-install">
      {apiLine ? (
        <span className="hs-market-install-note" data-tone="warn">
          {apiLine}
        </span>
      ) : done ? (
        <Installed onSettings={onSettings} />
      ) : (
        <Button
          variant="primary"
          size="sm"
          icon={<DownloadGlyph size={13} />}
          onClick={() => {
            if (busy) return;
            if (packaged) setAsking(true);
            else void install();
          }}
        >
          {busy
            ? (phases[entry.id] ?? 'Installing…')
            : updateTo !== null
              ? `Update to ${updateTo}`
              : 'Install'}
        </Button>
      )}
      {failure && (
        <span className="hs-market-install-note" data-tone="bad">
          {failure}
        </span>
      )}
      {kept.map(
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
        packaged &&
        createPortal(
          <ShellConfirm
            title={
              updateTo !== null ? `Update ${entry.name} to ${updateTo}` : `Install ${entry.name}`
            }
            body={
              <span className="hs-market-recommends">
                <Access entry={packaged} entries={entries} />
                {recommended.length > 0 && (
                  <span>
                    {entry.name} installs these{' '}
                    {recommended.every((r) => r.kind === 'plugin') ? 'plugins' : 'extensions'}.
                    Disable any you do not want to install. This may limit what {entry.name} can do.
                  </span>
                )}
                {recommended.map((rec) => {
                  const off = cleared.includes(rec.id);
                  return (
                    <span key={rec.id} className="hs-market-consent">
                      <span className="hs-market-recommend" data-off={off || undefined}>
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
                      {!off && 'facts' in rec && <Access entry={rec} entries={entries} />}
                    </span>
                  );
                })}
              </span>
            }
            action={
              updateTo !== null
                ? 'Update'
                : kept.length > 0
                  ? `Install ${kept.length + 1}`
                  : 'Install'
            }
            tone="primary"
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

/** What a package may do once it is installed and enabled, in the lines
 *  its settings page says. */
function Access({ entry, entries }: { entry: MarketPackageEntry; entries: MarketEntry[] }) {
  const lines = factLines(entry, (id) => entries.find((e) => e.id === id)?.name ?? id);
  return lines.length === 0 ? (
    <span>Once installed, {entry.name} is enabled. It uses only its own folder.</span>
  ) : (
    <>
      <span>Once installed, {entry.name} is enabled and may do this:</span>
      <span className="hs-market-asks">
        {lines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </>
  );
}

/** The client's own install control for a theme. */
function ThemeInstall({ entry, onSettings }: { entry: MarketThemeEntry; onSettings: () => void }) {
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
      setFailure(problemWords(e));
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
      {failure && (
        <span className="hs-market-install-note" data-tone="bad">
          {failure}
        </span>
      )}
    </div>
  );
}

/**
 * The Marketplace in a tab: its controls in a row at the top, then the
 * browse screen or one entry's page. Opening it asks the daemon for a
 * fresh catalogue once; a machine with no network browses the copy it
 * holds, and one that holds none is told to connect. An install runs
 * through the daemon, and its phases reach the page through the event
 * stream; a theme installs through the client. The tab is named after the
 * entry on screen.
 */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MANIFEST_API,
  recommendsOf,
  type AppRecord,
  type ConnectorInfo,
  type MarketEntry,
  type MarketPackageEntry,
  type MarketThemeEntry,
  type InstallPhase,
} from '@hearthscale/contract';
import {
  Button,
  CheckGlyph,
  DownloadGlyph,
  GearGlyph,
  MarketBrowse,
  MarketControls,
  MarketDetail,
  MarketMark,
  SettingsButton,
  companionsWord,
  ShellConfirm,
  Toggle,
  factLines,
  type MarketFilters,
} from '@hearthscale/ui';
import { problemWords } from '../words.ts';
import { applyAppearance, themePick, useAppearance, wearing } from '../../appearance.tsx';
import { PlatformEvents, usePlatformEvent } from '../../events.ts';
import { client } from '../../platform.ts';
import { appPage } from '../settings/corePages.tsx';
import { keysShown } from '../triggers.ts';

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
  /** Names the entry on screen in the tab. */
  onTitle: (title: string) => void;
  onExternal: (url: string) => void;
  /** Opens a settings page: an installed entry's own. */
  onSettings: (page: string) => void;
}) {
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
  usePlatformEvent(['connector.changed'], loadConnectors);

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

  // The live appearance changes when a theme folder arrives or goes, so a
  // theme's "Installed" follows the folder; the folders are read then, not
  // at each draw.
  const appearance = useAppearance();
  const themes = useMemo(
    () =>
      new Set(
        entries.flatMap((e) =>
          e.kind === 'theme' && window.hearthscale.marketTheme(e.id) ? [e.id] : [],
        ),
      ),
    [entries, appearance],
  );
  /** The version this machine holds of an app or a connector; null for
   *  one it does not hold. */
  const versionOf = (id: string) =>
    props.apps.find((a) => a.id === id)?.manifest.version ??
    connectors.find((c) => c.config.id === id)?.version ??
    null;
  const installed = (entry: MarketEntry) =>
    entry.kind === 'connector'
      ? connectors.some((c) => c.config.id === entry.id)
      : entry.kind === 'theme'
        ? themes.has(entry.id)
        : props.apps.some((a) => a.id === entry.id);

  const open = entries.find((e) => e.id === props.openId) ?? null;
  const offline = refreshFailed && entries.length === 0;
  const title = open?.name ?? 'Marketplace';
  useEffect(() => props.onTitle(title), [title]);

  return (
    <div className="hs-page-main">
      <div className="hs-toolbar hs-market-toolbar">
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
              versionOf={versionOf}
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
    </div>
  );
}

/** One entry's page with the install control in its header. */
function Entry({
  entry,
  entries,
  versionOf,
  installed,
  onOpen,
  onSettings,
  onExternal,
}: {
  entry: MarketEntry;
  entries: MarketEntry[];
  versionOf: (id: string) => string | null;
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
      keysOf={keysShown}
      install={
        entry.kind === 'theme' ? (
          <ThemeInstall entry={entry} onSettings={openSettings} />
        ) : (
          <Install
            entry={entry}
            entries={entries}
            versionOf={versionOf}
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

/** The daemon's install control. The confirm comes first, and the
 *  entries it recommends that are left on install in the same call. */
function Install({
  entry,
  entries,
  versionOf,
  installed,
  onSettings,
}: {
  entry: MarketPackageEntry;
  entries: MarketEntry[];
  versionOf: (id: string) => string | null;
  installed: (entry: MarketEntry) => boolean;
  onSettings: () => void;
}) {
  const subscribe = useContext(PlatformEvents);
  const [phases, setPhases] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The recommended entries the last install took along. */
  const [kept, setKept] = useState<string[]>([]);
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

  const apiLine =
    entry.api !== MANIFEST_API
      ? entry.api > MANIFEST_API
        ? 'Needs a newer Hearthscale'
        : 'Built for an older Hearthscale'
      : null;
  const version = versionOf(entry.id);
  const updateTo = version !== null && version !== entry.version ? entry.version : null;

  const install = async (recommends: string[]) => {
    setKept(recommends);
    setFailure(null);
    setPhases({});
    setBusy(true);
    try {
      await client.market.install(entry.id, recommends);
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
            if (!busy) setAsking(true);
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
      {kept.map((id) => {
        const rec = entries.find((e) => e.id === id);
        return (
          rec &&
          !installed(rec) &&
          phases[id] && (
            <span key={id} className="hs-market-recommend">
              <MarketMark entry={rec} size={22} />
              <span>
                {rec.name}: {phases[id]}
              </span>
            </span>
          )
        );
      })}
      {asking && (
        <InstallConfirm
          entry={entry}
          entries={entries}
          installed={installed}
          updateTo={updateTo}
          onConfirm={(recommends) => {
            setAsking(false);
            void install(recommends);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** The confirm of a package's install or update: a switch per entry it
 *  recommends that this machine does not hold, at its top, then what the
 *  package and each entry left on may do, in the lines its settings page
 *  says. `onConfirm` gets the entries left on. */
export function InstallConfirm({
  entry,
  entries,
  installed,
  updateTo,
  onConfirm,
  onCancel,
}: {
  entry: MarketPackageEntry;
  entries: MarketEntry[];
  installed: (entry: MarketEntry) => boolean;
  /** The version an update installs; null for an install. */
  updateTo: string | null;
  onConfirm: (recommends: string[]) => void;
  onCancel: () => void;
}) {
  const [cleared, setCleared] = useState<string[]>([]);
  const recommended = recommendsOf(entry)
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is MarketEntry => e !== undefined && !installed(e));
  const kept = recommended.filter((e) => !cleared.includes(e.id));
  return createPortal(
    <ShellConfirm
      title={updateTo !== null ? `Update ${entry.name} to ${updateTo}` : `Install ${entry.name}`}
      body={
        <span className="hs-market-recommends">
          {recommended.length > 0 && (
            <span>
              {entry.name} installs these {companionsWord(recommended)}. Disable any you do not want
              to install. This may limit what {entry.name} can do.
            </span>
          )}
          {recommended.map((rec) => {
            const off = cleared.includes(rec.id);
            return (
              <span key={rec.id} className="hs-market-recommend" data-off={off || undefined}>
                <MarketMark entry={rec} size={22} />
                <span>{rec.name}</span>
                <Toggle
                  checked={!off}
                  aria-label={`Install ${rec.name}`}
                  onChange={(on) =>
                    setCleared((ids) => (on ? ids.filter((i) => i !== rec.id) : [...ids, rec.id]))
                  }
                />
              </span>
            );
          })}
          <Access entry={entry} entries={entries} />
          {kept.map(
            (rec) => 'facts' in rec && <Access key={rec.id} entry={rec} entries={entries} />,
          )}
        </span>
      }
      action={
        updateTo !== null ? 'Update' : kept.length > 0 ? `Install ${kept.length + 1}` : 'Install'
      }
      tone="primary"
      onConfirm={() => onConfirm(kept.map((k) => k.id))}
      onCancel={onCancel}
    />,
    document.querySelector('.hs-shell')!,
  );
}

/** What a package may do once it is installed and enabled, in the lines
 *  its settings page says. */
function Access({ entry, entries }: { entry: MarketPackageEntry; entries: MarketEntry[] }) {
  const lines = factLines(entry, (id) => entries.find((e) => e.id === id)?.name ?? id, keysShown);
  return lines.length === 0 ? (
    <span>
      Once installed, {entry.name} is enabled. It needs no access outside the package folder.
    </span>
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

/** The client's own install control for a theme, and its Apply, which
 *  says Applied while the window wears what the theme sets. */
function ThemeInstall({ entry, onSettings }: { entry: MarketThemeEntry; onSettings: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { prefs } = useAppearance();
  const held = window.hearthscale.readTheme(entry.id);
  const mine = held?.market === true;
  const update = mine && held.manifest.version !== entry.version;
  // A folder of the person's own that has this name is never replaced.
  const taken = window.hearthscale.themeFolderTaken(entry.id);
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
      ) : taken ? (
        <span className="hs-market-install-note" data-tone="warn">
          A theme of your own uses this name. Rename its folder to install this one.
        </span>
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
      {mine &&
        held.problems.length === 0 &&
        (wearing(prefs, themePick(held)) ? (
          <SettingsButton icon={<CheckGlyph size={12} />} label="Applied" disabled />
        ) : (
          <SettingsButton label="Apply" onClick={() => applyAppearance(themePick(held))} />
        ))}
      {failure && (
        <span className="hs-market-install-note" data-tone="bad">
          {failure}
        </span>
      )}
    </div>
  );
}

/**
 * The catalogue: what is on offer, never what is configured. The list
 * searches the entries in hand and the page opens the Marketplace with one
 * conditional GET, so a machine with no network browses the copy it has.
 * An entry's page draws every consent fact and the provenance line before
 * a byte is downloaded, and Install carries the rows the entry recommends
 * unless the user clears them.
 */
import { useContext, useEffect, useState } from 'react';
import type { AppCatalogEntry, ConnectorInfo, MarketEntry } from '@hearthscale/contract';
import {
  CheckGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  DownloadGlyph,
  SettingsButton,
  SettingsSearch,
  SettingsSection,
  SettingsTitle,
  BrandMark,
  brandOfService,
  UiIcon,
  type UiIconName,
} from '@hearthscale/ui';
import { getHello, getMarket, installMarketEntry, refreshMarket } from '../../../api.ts';
import { PlatformEvents } from '../../../events.ts';
import { FactRow } from '../Facts.tsx';

/** The four phases of `market/install`, in the words the row shows. */
const PHASE_WORDS: Record<string, string> = {
  downloading: 'Downloading…',
  verifying: 'Checking…',
  unpacking: 'Unpacking…',
  installed: 'Installed',
};

/** The line an install with no connection shows, in place of the reason the
 *  daemon gives for a host it could not reach. */
export const OFFLINE_LINE = 'Hearthscale needs a connection to install this';

export function MarketplacePage({
  apps,
  connectors,
  openId,
  onOpen,
}: {
  apps: AppCatalogEntry[];
  connectors: ConnectorInfo[];
  /** The entry whose own page shows; null for the list. */
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const [entries, setEntries] = useState<MarketEntry[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [hostApi, setHostApi] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [cleared, setCleared] = useState<string[]>([]);
  const [phases, setPhases] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const subscribe = useContext(PlatformEvents);

  const load = () =>
    void getMarket()
      .then((listing) => {
        setEntries(listing.entries);
        setFetchedAt(listing.fetchedAt);
      })
      .catch(() => {});
  // Opening the page is what asks the registry, and an unreachable host
  // leaves the copy in hand standing.
  useEffect(() => {
    void getHello().then((hello) => setHostApi(hello.api));
    load();
    void refreshMarket()
      .then(load)
      .catch(() => {});
  }, []);

  // The install runs inside one request, so the phases reach every surface
  // through the event stream rather than the answer.
  useEffect(() => {
    return subscribe((event) => {
      if (event.type !== 'market/install') return;
      setPhases((current) => ({
        ...current,
        [event.id]: event.phase === 'failed' ? '' : (PHASE_WORDS[event.phase] ?? event.phase),
      }));
    });
  }, [subscribe]);

  const installedApp = (id: string) => apps.some((a) => a.manifest.id === id);
  const installed = (entry: MarketEntry) =>
    entry.kind === 'connector'
      ? connectors.some((c) => c.config.id === entry.id)
      : installedApp(entry.id);
  /** The version on disk, for an artifact entry this machine already took. */
  const installedVersion = (entry: MarketEntry) =>
    entry.kind === 'connector'
      ? null
      : (apps.find((a) => a.manifest.id === entry.id)?.manifest.version ?? null);

  /** Whether the host runs the major an artifact entry was built for; a
   *  connector carries no artifact and no `api`. */
  const runnable = (entry: MarketEntry) =>
    entry.kind === 'connector' || hostApi === null || entry.api === hostApi;
  const apiLine = (entry: MarketEntry) =>
    entry.kind === 'connector' || hostApi === null || entry.api === hostApi
      ? null
      : entry.api > hostApi
        ? 'Needs a newer Hearthscale'
        : 'Built for an older Hearthscale';

  const open = entries.find((e) => e.id === openId) ?? null;
  if (openId && !open) return null;

  if (open) {
    const artifact = open.kind === 'connector' ? null : open;
    const version = installedVersion(open);
    const update = artifact !== null && version !== null && version !== artifact.version;
    const recommended = recommendsOf(open)
      .map((id) => entries.find((e) => e.id === id))
      .filter((e): e is MarketEntry => e !== undefined && !installed(e));
    const kept = recommended.filter((e) => !cleared.includes(e.id));
    const install = async () => {
      setFailure(null);
      setPhases({});
      setBusy(true);
      // The kept rows go first, so their enable cards are answered before
      // the app's and the attachment happens at the app's own enable.
      for (const entry of [...kept, open]) {
        try {
          await installMarketEntry(entry.id);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          setFailure(fetchedAt === null && unreachable(message) ? OFFLINE_LINE : message);
          break;
        }
      }
      setBusy(false);
    };
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
          <EntryMark entry={open} size={52} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <span
              style={{
                fontSize: 'var(--fs-title)',
                fontWeight: 'var(--fw-strong)',
                color: 'var(--text)',
              }}
            >
              {open.name}
            </span>
            <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)' }}>
              {open.description}
            </span>
          </span>
        </div>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)', padding: '4px 0 2px' }}>
          {provenance(open)}
        </span>
        {artifact && apiLine(open) && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--warn)', padding: '6px 0' }}>
            {apiLine(open)} — {artifact.name} is built for api {artifact.api}, and this machine runs
            api {hostApi}.
          </span>
        )}
        {failure && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', padding: '6px 0' }}>
            {failure}
          </span>
        )}

        <SettingsSection>{artifact ? 'What it asks for' : 'The server'}</SettingsSection>
        {open.kind === 'connector' ? (
          <ConnectorFacts entry={open} />
        ) : (
          open.facts.map((fact) => (
            <FactRow key={fact} label={factLabel(fact)} value={factValue(fact)} />
          ))
        )}

        <SettingsSection>Install</SettingsSection>
        {recommended.length > 0 && (
          <>
            <span
              style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)', padding: '2px 2px 6px' }}
            >
              {open.name} recommends these. They install first; clear any you do not want.
            </span>
            {recommended.map((entry) => {
              const off = cleared.includes(entry.id);
              return (
                <div
                  key={entry.id}
                  className="hs-setrow"
                  style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 18px' }}
                >
                  <EntryMark entry={entry} size={32} />
                  <span
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                      opacity: off ? 0.5 : 1,
                    }}
                  >
                    <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                      {entry.name}
                    </span>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                      {phases[entry.id] ?? entry.description}
                    </span>
                  </span>
                  <SettingsButton
                    icon={off ? <CheckGlyph size={11} /> : <CloseGlyph size={11} />}
                    label={off ? 'Keep' : 'Clear'}
                    onClick={() =>
                      setCleared((ids) =>
                        off ? ids.filter((i) => i !== entry.id) : [...ids, entry.id],
                      )
                    }
                  />
                </div>
              );
            })}
          </>
        )}
        {phases[open.id] && <FactRow label={open.name} value={phases[open.id]} />}
        <div style={{ display: 'flex', gap: 8, padding: '12px 2px 0' }}>
          {installed(open) && !update ? (
            <span style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)' }}>
              Installed{version === null ? '' : ` — version ${version}`}
            </span>
          ) : (
            runnable(open) && (
              <SettingsButton
                strong
                icon={<DownloadGlyph size={13} />}
                label={
                  busy
                    ? 'Installing…'
                    : update && artifact
                      ? `Update to ${artifact.version}`
                      : `Install ${open.name}`
                }
                onClick={() => {
                  if (!busy) void install();
                }}
              />
            )
          )}
        </div>
      </>
    );
  }

  const q = query.trim().toLowerCase();
  const matches = entries.filter((e) =>
    `${e.name} ${e.id} ${e.description}`.toLowerCase().includes(q),
  );
  const GROUPS: [string, MarketEntry['kind']][] = [
    ['Apps', 'app'],
    ['Plugins', 'plugin'],
    ['Connectors', 'connector'],
  ];
  return (
    <>
      <SettingsTitle title="Marketplace" />
      <SettingsSearch
        value={query}
        placeholder="Search the catalogue"
        onChange={setQuery}
        style={{ marginBottom: 6 }}
      />
      {matches.length === 0 && (
        <p style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)' }}>
          {entries.length === 0 ? 'The catalogue is empty.' : `Nothing matches “${query.trim()}”.`}
        </p>
      )}
      {GROUPS.map(([title, kind]) => [title, matches.filter((e) => e.kind === kind)] as const)
        .filter(([, rows]) => rows.length > 0)
        .map(([title, rows], group) => (
          <div key={title} style={{ display: 'contents' }}>
            <SettingsSection first={group === 0}>{title}</SettingsSection>
            {rows.map((entry) => (
              <div
                key={entry.id}
                className="hs-hovbox hs-setrow"
                data-row={`m-${entry.id}`}
                onClick={() => onOpen(entry.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '11px 18px',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                <EntryMark entry={entry} size={40} />
                <span
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
                >
                  <span
                    style={{
                      fontSize: 'var(--fs-md)',
                      fontWeight: 'var(--fw-strong)',
                      color: 'var(--text)',
                    }}
                  >
                    {entry.name}
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--fs-sm)',
                      color: 'var(--mut)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {entry.description}
                  </span>
                </span>
                <span
                  style={{
                    fontSize: 'var(--fs-sm)',
                    color: apiLine(entry) ? 'var(--warn)' : 'var(--mut)',
                    flex: 'none',
                  }}
                >
                  {apiLine(entry) ??
                    (installed(entry)
                      ? 'Installed'
                      : entry.kind === 'connector'
                        ? ''
                        : entry.version)}
                </span>
                <ChevronRightGlyph size={12} style={{ color: 'var(--dim)' }} />
              </div>
            ))}
          </div>
        ))}
    </>
  );
}

/** A connector entry carries a configuration template rather than an
 *  artifact, so what a person reads before installing it is the server it
 *  will talk to and the one scope it will ever ask for. */
function ConnectorFacts({ entry }: { entry: Extract<MarketEntry, { kind: 'connector' }> }) {
  const transport = entry.config.transport;
  return (
    <>
      <FactRow label="Transport" value={transport.kind} />
      <FactRow
        label={transport.kind === 'http' ? 'URL' : 'Runs'}
        value={
          transport.kind === 'http'
            ? transport.url
            : transport.kind === 'stdio'
              ? `${transport.command} ${(transport.args ?? []).join(' ')}`.trim()
              : transport.app
        }
      />
      {entry.config.scope && <FactRow label="Asks for" value={entry.config.scope} />}
    </>
  );
}

/** An entry's own picture, or the mark of its kind. The picture is drawn in
 *  an `<img>` and only from the three sources D1 admits, so a stranger's
 *  SVG is a picture and never a script. */
function EntryMark({ entry, size }: { entry: MarketEntry; size: number }) {
  const src = drawableIcon(entry);
  const role: UiIconName =
    entry.kind === 'connector' ? 'connectors' : entry.kind === 'plugin' ? 'plugin' : 'app';
  // A connector's mark is the logo of the service it reaches, since the
  // catalogue carries no picture for one.
  const brand =
    entry.kind === 'connector'
      ? brandOfService(
          entry.id,
          entry.config.transport.kind === 'http' ? entry.config.transport.url : undefined,
        )
      : null;
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: 'var(--r-row)',
        background: 'var(--hov)',
        boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
        color: 'var(--mut)',
        flex: 'none',
      }}
    >
      {brand ? (
        <BrandMark brand={brand} size={Math.round(size * 0.55)} />
      ) : src ? (
        <img
          src={src}
          alt=""
          width={Math.round(size * 0.62)}
          height={Math.round(size * 0.62)}
          style={{ borderRadius: 'var(--r-xs)', filter: 'drop-shadow(0 0 1px var(--glimmer))' }}
        />
      ) : (
        <UiIcon name={role} size={Math.round(size * 0.55)} />
      )}
    </span>
  );
}

/** The entry's icon where it is one of the three sources a card draws, and
 *  null for every other scheme and for an entry that names none. */
function drawableIcon(entry: MarketEntry): string | null {
  const icon = entry.kind === 'connector' ? undefined : entry.icon;
  if (!icon) return null;
  return icon.startsWith('https:') ||
    icon.startsWith('data:image/svg+xml') ||
    icon.startsWith('data:image/png')
    ? icon
    : null;
}

/** The provenance line of D4, derived entirely from the entry: a connector
 *  is an editorial row with no repository, no licence and no release. */
function provenance(entry: MarketEntry): string {
  const publisher = `Published by ${entry.source.publisher}`;
  if (entry.kind === 'connector') return publisher;
  return [
    publisher,
    entry.source.repo ? `github.com/${entry.source.repo}` : 'source not public',
    entry.license,
    entry.version,
    `since ${entry.source.firstPublished.slice(0, 10)}`,
  ].join(' · ');
}

/** The ids an entry recommends, read out of the facts the listing carries. */
function recommendsOf(entry: MarketEntry): string[] {
  if (entry.kind === 'connector') return [];
  return entry.facts
    .filter((fact) => fact.startsWith('recommends:'))
    .map((fact) => fact.slice('recommends:'.length));
}

function factLabel(fact: string): string {
  const kind = fact.slice(0, fact.indexOf(':'));
  return kind.slice(0, 1).toUpperCase() + kind.slice(1);
}

/** The rest of the fact verbatim. A tool fact pads its flags with empty
 *  fields, and only those trailing separators are dropped. */
function factValue(fact: string): string {
  return fact.slice(fact.indexOf(':') + 1).replace(/:+$/, '');
}

/** Whether a refusal says the artifact's host could not be reached: a name
 *  that does not resolve, or a connection that never opened. */
function unreachable(message: string): boolean {
  return message.includes('did not resolve') || message.includes('fetch failed');
}

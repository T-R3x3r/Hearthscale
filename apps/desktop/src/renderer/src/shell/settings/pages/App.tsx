/**
 * One installed app's page: what it is and what it was granted, the
 * connectors it consumes or publishes, the panels other apps show inside
 * it, its schedules and its sessions.
 * The About list is the enable card: the exact facts the user consents to.
 */
import { useContext, useEffect, useState } from 'react';
import { isPlugin, meetsModelRequirement, modelRequirementWords } from '@hearthscale/contract';
import type {
  AppAgent,
  AppCatalogEntry,
  ConnectorInfo,
  Grant,
  InferenceCatalog,
  MarketEntry,
  SessionSummary,
} from '@hearthscale/contract';
import {
  CloseGlyph,
  DownloadGlyph,
  InfoRow,
  LockClosedGlyph,
  SettingsButton,
  SettingsHeader,
  SettingsSection,
  SettingsSelect,
  ShellConfirm,
  Toggle,
  TrashGlyph,
  UiIcon,
} from '@hearthscale/ui';
import { formatBytes } from '../format.ts';
import { ConnectorMark } from '../ConnectorMark.tsx';
import { FactRow, ToolRow } from '../Facts.tsx';
import {
  createGrant,
  deleteSessionsOfApp,
  disableApp,
  enableApp,
  getMarket,
  installMarketEntry,
  listApps,
  listGrants,
  listSchedules,
  listSessions,
  pullModel,
  removeApp,
  revokeApp,
  revokeGrant,
  setAppModel,
  setConnectorDisabled,
  attachConnector,
  detachConnector,
  type ScheduleRow,
} from '../../../api.ts';
import { useLevels } from '../../../levels.ts';
import { PlatformEvents } from '../../../events.ts';
import { AppIcon } from '../../../appIcons.tsx';
import { ArchiveSection } from '../ArchiveSection.tsx';
import { GrantGroups } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';
import { ScheduleRowView } from './Schedules.tsx';

const STATE: Record<AppCatalogEntry['state'], [string, string]> = {
  enabled: ['Enabled', 'var(--ok)'],
  found: ['Not enabled', 'var(--mut)'],
  'needs-review': ['Needs review', 'var(--warn)'],
  quarantined: ['Quarantined', 'var(--bad)'],
};

export function AppPage({
  app,
  catalog,
  connectors,
  onAppsChanged,
  onConnectorsChanged,
  onOpenMarket,
  onRemoved,
}: {
  app: AppCatalogEntry;
  /** The merged catalogue, which names what this app's next turn runs on. */
  catalog: InferenceCatalog | null;
  connectors: ConnectorInfo[];
  onAppsChanged: () => void;
  onConnectorsChanged: () => void;
  /** Opens one catalogue entry's page in the Marketplace. */
  onOpenMarket: (id: string) => void;
  /** The folder is gone; what the app left behind is a leftover, and
   *  clearing that is the second step of the removal. */
  onRemoved: (id: string) => void;
}) {
  const id = app.manifest.id;
  const plugin = isPlugin(app.manifest);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [entries, setEntries] = useState<MarketEntry[]>([]);
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [placements, setPlacements] = useState<Grant[]>([]);
  const [doomed, setDoomed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { levels, enforced, set } = useLevels(useContext(PlatformEvents));
  const [grantsKey, setGrantsKey] = useState(0);

  const refresh = () => {
    void listSchedules().then((rows) => setSchedules(rows.filter((r) => r.app === id)));
    void listSessions().then((rows) => setSessions(rows.filter((s) => s.app === id)));
    void listApps().then(setApps);
    void listGrants().then((rows) =>
      setPlacements(rows.filter((g) => g.capability === 'panel.place')),
    );
  };
  useEffect(refresh, [id]);
  useEffect(() => {
    void getMarket()
      .then((listing) => setEntries(listing.entries))
      .catch(() => {});
  }, []);

  /** The version the catalogue offers, while it is not the one installed.
   *  Two versions are compared for equality and never ordered. */
  const offered = entries.find((e) => e.id === id);
  const update =
    offered && offered.kind !== 'connector' && offered.version !== app.manifest.version
      ? offered.version
      : null;

  /** The connectors attached to this app, and the ones that could be. */
  const attached = connectors.filter((c) => c.bindings.some((b) => b.app === id));
  const available = connectors.filter((c) => !c.bindings.some((b) => b.app === id));
  const bindingOf = (connector: string) =>
    connectors.find((c) => c.config.id === connector)?.bindings.find((b) => b.app === id) ?? null;
  const tokensOf = (c: ConnectorInfo) => c.tools.filter((t) => t.pinned).length;
  const isInstalled = (connector: string) => connectors.some((c) => c.config.id === connector);
  /** A recommendation enabling did not attach: the connector is not
   *  installed, or the user detached it after the enable that did. */
  const unattachedRecommends = (app.manifest.recommends ?? []).filter(
    (c) => !attached.some((a) => a.config.id === c),
  );
  /** A recommendation the catalogue holds and this machine has not taken:
   *  the Marketplace row is what installs it. */
  const offeredRecommends = unattachedRecommends.filter(
    (c) => !isInstalled(c) && entries.some((e) => e.id === c),
  );
  /** Every panel another enabled app offers this one: `offersTo` is `*`
   *  or a list that names this app. */
  const offers = apps
    .filter((a) => a.state === 'enabled' && a.manifest.id !== id)
    .flatMap((a) =>
      (a.manifest.contributes?.panels ?? [])
        .filter((p) => p.offersTo === '*' || (p.offersTo ?? []).includes(id))
        .map((p) => ({ provider: a.manifest, panel: p })),
    );
  /** The grant a placement is, found by the app that draws the panel and
   *  the `<host app>/<panel>` it draws into. */
  const placementOf = (provider: string, panel: string) =>
    placements.find(
      (g) =>
        g.principal.kind === 'app' && g.principal.id === provider && g.subject === `${id}/${panel}`,
    ) ?? null;
  const published = app.manifest.publishes
    ? (connectors.find((c) => c.config.transport.kind === 'app' && c.config.transport.app === id) ??
      null)
    : null;
  const [stateLabel, stateColor] = STATE[app.state];
  const bytes = sessions.reduce((n, s) => n + s.bytes, 0);
  /** Beside Disable where there is one, and on its own where the app was
   *  never enabled. A bundled or dev-linked folder offers none. */
  const removeButton = app.removable ? (
    <SettingsButton
      danger
      icon={<TrashGlyph size={13} />}
      label={`Remove ${app.manifest.name}`}
      onClick={() => setDoomed(true)}
    />
  ) : null;

  return (
    <>
      <SettingsHeader
        plate={
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 52,
              height: 52,
              borderRadius: 'var(--r-card)',
              background: 'var(--hov)',
              boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
              color: 'var(--text)',
            }}
          >
            <AppIcon
              manifest={app.manifest}
              size={34}
              mark={<UiIcon name={plugin ? 'plugin' : 'app'} size={34} />}
            />
          </span>
        }
        name={app.manifest.name}
      />
      {app.state === 'needs-review' && (
        <div
          style={{
            margin: '10px 0 4px',
            padding: '12px 14px',
            borderRadius: 'var(--r-mark)',
            border: 'var(--bw) dashed var(--cardb)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 'var(--fs-row)', color: 'var(--text)' }}>
            This app asks for more than you approved:
          </span>
          <ul
            style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--fs-body)', color: 'var(--text)' }}
          >
            {(app.review ?? []).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <SettingsButton
            strong
            label="Accept and enable"
            onClick={() => void enableApp(id).then(onAppsChanged)}
          />
        </div>
      )}
      {app.error && (
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', margin: '6px 0 0' }}>
          {app.error}
        </span>
      )}

      {notice && (
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', margin: '6px 0 0' }}>
          {notice}
        </span>
      )}

      {app.manifest.agent && (
        <ModelSection appId={id} agent={app.manifest.agent} catalog={catalog} />
      )}

      <SettingsSection>Information</SettingsSection>
      {app.manifest.description && <FactRow label="Description" value={app.manifest.description} />}
      <FactRow label="Kind" value={plugin ? 'Plugin' : 'App'} />
      <FactRow label="Version" value={app.manifest.version} />
      {update && (
        <FactRow
          label="Update"
          value={
            <span style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>
                The Marketplace offers {update}; this machine runs {app.manifest.version}.
              </span>
              <SettingsButton
                strong
                icon={<DownloadGlyph size={13} />}
                label={`Update to ${update}`}
                onClick={() => {
                  setNotice(null);
                  void installMarketEntry(id)
                    .then(onAppsChanged)
                    .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
                }}
              />
            </span>
          }
        />
      )}
      <FactRow label="State" value={<span style={{ color: stateColor }}>{stateLabel}</span>} />
      <FactRow
        label="Sandbox"
        value={app.manifest.sandbox === 'own' ? 'Its own' : 'The core sandbox'}
      />
      <FactRow
        label={app.state === 'enabled' ? 'Agreed to' : 'Would allow'}
        value={
          <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {disclosureLines(app).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </span>
        }
      />
      {app.state === 'found' && (
        <div style={{ padding: '12px 2px 0' }}>
          <SettingsButton
            strong
            label={`Enable ${app.manifest.name}`}
            onClick={() => void enableApp(id).then(onAppsChanged)}
          />
        </div>
      )}

      {app.state === 'enabled' && levels && (
        <>
          <SettingsSection>Permissions</SettingsSection>
          <LevelRow
            app={id}
            levels={levels}
            enforced={enforced}
            onChange={(level) => set(id, level)}
          />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <GrantGroups key={grantsKey} appId={id} />
            <div style={{ padding: '12px 2px 0' }}>
              <SettingsButton
                danger
                icon={<LockClosedGlyph size={13} />}
                label="Revoke every permission of this app"
                onClick={() =>
                  void revokeApp(id).then(() => {
                    setGrantsKey((n) => n + 1);
                    refresh();
                  })
                }
              />
            </div>
          </div>
        </>
      )}

      {!plugin && (
        <>
          <SettingsSection
            action={
              available.length > 0 ? (
                <SettingsSelect
                  value=""
                  options={[
                    { value: '', label: 'Attach a connector' },
                    ...available.map((c) => ({
                      value: c.config.id,
                      label: c.config.id,
                      sub: `${tokensOf(c)} tool${tokensOf(c) === 1 ? '' : 's'}`,
                    })),
                  ]}
                  onPick={(connector) => {
                    if (connector) void attachConnector(id, connector).then(onConnectorsChanged);
                  }}
                  minWidth={200}
                />
              ) : undefined
            }
          >
            Connectors
          </SettingsSection>
          {(attached.length === 0 || unattachedRecommends.length > 0) && (
            <span style={{ fontSize: 'var(--fs-row)', color: 'var(--dim)', padding: '10px 2px' }}>
              {attached.length === 0 && 'Nothing attached. '}
              {unattachedRecommends.map((c) => (
                <span key={c}>
                  {isInstalled(c)
                    ? `${c} is worth attaching. `
                    : `${c} is worth attaching; the Marketplace installs it. `}
                </span>
              ))}
            </span>
          )}
          {attached.map((c) => {
            const binding = bindingOf(c.config.id);
            const off = binding?.disabled === true;
            const pinned = tokensOf(c);
            return (
              <div
                key={c.config.id}
                className="hs-setrow"
                data-row={`connector-${c.config.id}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '12px 2px',
                }}
              >
                <ConnectorMark connector={c} />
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
                    {c.config.id}
                  </span>
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                    {pinned} tool{pinned === 1 ? '' : 's'}
                    {off ? ', switched off' : ''}
                  </span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 'none' }}>
                  <SettingsButton
                    icon={<CloseGlyph size={11} />}
                    label="Detach"
                    onClick={() => void detachConnector(id, c.config.id).then(onConnectorsChanged)}
                  />
                  <span
                    className="hs-tog"
                    data-on={off ? 'false' : 'true'}
                    onClick={() =>
                      void setConnectorDisabled(id, c.config.id, !off).then(onConnectorsChanged)
                    }
                  >
                    <i />
                  </span>
                </span>
              </div>
            );
          })}
          {offeredRecommends.map((c) => (
            <div
              key={c}
              className="hs-setrow"
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 2px' }}
            >
              <span
                style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)', minWidth: 0 }}
              >
                {entries.find((e) => e.id === c)?.name ?? c}
              </span>
              <SettingsButton
                icon={<UiIcon name="marketplace" size={13} />}
                label="Open in the Marketplace"
                onClick={() => onOpenMarket(c)}
              />
            </div>
          ))}

          <SettingsSection>Panels</SettingsSection>
          {offers.length === 0 && (
            <span style={{ fontSize: 'var(--fs-row)', color: 'var(--dim)', padding: '10px 2px' }}>
              No other app offers a panel to this one.
            </span>
          )}
          {offers.map(({ provider, panel }) => {
            const placed = placementOf(provider.id, panel.id);
            const label = `${provider.name} shows inside ${app.manifest.name}`;
            const icon = panel.icon ?? provider.icon;
            return (
              <div
                key={`${provider.id}/${panel.id}`}
                className="hs-setrow"
                data-row={`panel-${provider.id}/${panel.id}`}
                style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 2px' }}
              >
                <span
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 20,
                    height: 20,
                    color: 'var(--text)',
                    flex: 'none',
                  }}
                >
                  <AppIcon
                    manifest={{ id: provider.id, ...(icon && { icon }) }}
                    size={18}
                    mark={<UiIcon name="app" size={18} />}
                  />
                </span>
                <span
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      fontSize: 'var(--fs-md)',
                      fontWeight: 'var(--fw-strong)',
                      color: 'var(--text)',
                    }}
                  >
                    {panel.title}
                  </span>
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>{label}</span>
                </span>
                <Toggle
                  checked={placed !== null}
                  aria-label={label}
                  onChange={() =>
                    void (
                      placed
                        ? revokeGrant(placed)
                        : createGrant({
                            principal: { kind: 'app', id: provider.id },
                            capability: 'panel.place',
                            subject: `${id}/${panel.id}`,
                            label,
                          })
                    ).then(refresh)
                  }
                />
              </div>
            );
          })}
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)', padding: '10px 2px' }}>
            {'Revoking this app’s permissions also removes the panels it shows inside other apps.'}
          </span>
        </>
      )}

      {plugin && app.manifest.publishes && (
        <>
          <SettingsSection>Publishes</SettingsSection>
          <FactRow label="Connector" value={app.manifest.publishes.connector} />
          <FactRow
            label="State"
            value={
              published ? (
                <span
                  style={{ color: published.state === 'connected' ? 'var(--ok)' : 'var(--mut)' }}
                >
                  {published.state.replace(/_/g, ' ')}
                </span>
              ) : (
                'Not registered — enable the plugin'
              )
            }
          />
          <FactRow
            label="Attached to"
            value={
              published?.bindings.length
                ? [...new Set(published.bindings.map((b) => b.app))].join(', ')
                : 'No app yet'
            }
          />
          {published && (
            <>
              <SettingsSection>Tools</SettingsSection>
              {published.tools
                .filter((t) => t.pinned)
                .map((t) => (
                  <ToolRow key={t.name} name={t.name} description={t.description} />
                ))}
            </>
          )}
        </>
      )}

      {schedules.length > 0 && (
        <>
          <SettingsSection>Schedules</SettingsSection>
          {schedules.map((row) => (
            <ScheduleRowView key={row.id} row={row} onChanged={refresh} />
          ))}
        </>
      )}

      {!plugin && app.state === 'enabled' && (
        <>
          <ArchiveSection app={id} />
          <SettingsSection>Sessions</SettingsSection>
          <InfoRow
            title="Conversations"
            help="Stored on this machine, in the platform's session log."
            value={`${sessions.length} session${sessions.length === 1 ? '' : 's'} (${formatBytes(bytes)})`}
          />
          <div style={{ display: 'flex', gap: 8, padding: '12px 2px 0' }}>
            <SettingsButton
              danger
              icon={<TrashGlyph size={13} />}
              label="Delete every session of this app"
              onClick={() => void deleteSessionsOfApp(id).then(refresh)}
            />
            <SettingsButton
              icon={<LockClosedGlyph size={13} />}
              label={`Disable ${app.manifest.name}`}
              onClick={() => void disableApp(id).then(onAppsChanged)}
            />
            {removeButton}
          </div>
        </>
      )}
      {plugin && app.state === 'enabled' && (
        <div style={{ display: 'flex', gap: 8, padding: '18px 2px 0' }}>
          <SettingsButton
            icon={<LockClosedGlyph size={13} />}
            label={`Disable ${app.manifest.name}`}
            onClick={() => void disableApp(id).then(onAppsChanged)}
          />
          {removeButton}
        </div>
      )}
      {app.state !== 'enabled' && removeButton && (
        <div style={{ padding: '18px 2px 0' }}>{removeButton}</div>
      )}
      {doomed && (
        <ShellConfirm
          title={`Remove ${app.manifest.name}?`}
          body="Its folder goes. Your conversations with it, what you allowed it and its own data stay, and the next step offers to clear them."
          action={`Remove ${app.manifest.name}`}
          onConfirm={() => {
            setDoomed(false);
            void removeApp(id)
              .then(() => onRemoved(id))
              .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
          }}
          onCancel={() => setDoomed(false)}
        />
      )}
    </>
  );
}

/** The engine's own id for a card: the frames a download reports on and
 *  the row the engine's dashboard names both leave the provider out. */
function engineRow(cardId: string): string {
  return cardId.slice(cardId.indexOf('/') + 1);
}

/** What this app's next turn runs on, and what the user may take instead:
 *  every card on this machine its agent can use, the automatic pick under
 *  the first option, and — where the platform resolves to none — its
 *  answer in words with the rows this device's engine could pull. */
function ModelSection({
  appId,
  agent,
  catalog,
}: {
  appId: string;
  agent: AppAgent;
  catalog: InferenceCatalog | null;
}) {
  const subscribe = useContext(PlatformEvents);
  const [pulling, setPulling] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== 'model/residency') return;
        setPulling((held) => {
          const next = { ...held };
          if (event.state === 'downloading' && event.progress?.totalBytes) {
            next[event.modelId] = event.progress.receivedBytes / event.progress.totalBytes;
          } else delete next[event.modelId];
          return next;
        });
      }),
    [subscribe],
  );

  const choice = catalog?.apps[appId];
  if (!catalog || !choice) return null;
  const nameOf = (cardId: string) => catalog.models.find((m) => m.id === cardId)?.name ?? cardId;
  const providerOf = (cardId: string) => {
    const card = catalog.models.find((m) => m.id === cardId);
    return catalog.providers.find((p) => p.id === card?.provider)?.label ?? card?.provider ?? '';
  };
  // The author's own list is a preference in the pick, so a card it names
  // says so where the pick is made.
  const named = new Set(agent.model.models ?? []);
  const meeting = catalog.models.filter((m) => meetsModelRequirement(m, agent.model));
  const download = (cardId: string) => {
    setNotice(null);
    void pullModel(cardId).catch((e: unknown) =>
      setNotice(e instanceof Error ? e.message : String(e)),
    );
  };

  return (
    <>
      <SettingsSection>Model</SettingsSection>
      <InfoRow
        id="model"
        title="Model"
        sub={`Needs ${modelRequirementWords(agent.model)}`}
        value={
          <span
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 8,
              maxWidth: 320,
              textAlign: 'right',
            }}
          >
            {choice.model === null && <span>{choice.reason}</span>}
            {meeting.length > 0 && (
              <SettingsSelect
                value={choice.model !== null && choice.chosen ? choice.model : ''}
                options={[
                  {
                    value: '',
                    label: 'Automatic',
                    ...(choice.model !== null && !choice.chosen && { sub: nameOf(choice.model) }),
                  },
                  ...meeting.map((m) => ({
                    value: m.id,
                    label: m.name,
                    sub: named.has(engineRow(m.id))
                      ? `${providerOf(m.id)} · the author runs this app on it`
                      : providerOf(m.id),
                  })),
                ]}
                onPick={(model) => {
                  setNotice(null);
                  void setAppModel(appId, model || null).catch((e: unknown) =>
                    setNotice(e instanceof Error ? e.message : String(e)),
                  );
                }}
                minWidth={240}
              />
            )}
            {choice.model !== null && !choice.chosen && <span>{nameOf(choice.model)}</span>}
          </span>
        }
      />
      {choice.model === null &&
        choice.candidates.map((cardId) => (
          <InfoRow
            key={cardId}
            title={nameOf(cardId)}
            sub={engineRow(cardId)}
            value={
              pulling[engineRow(cardId)] === undefined ? (
                <SettingsButton
                  icon={<DownloadGlyph size={13} />}
                  label="Download"
                  onClick={() => download(cardId)}
                />
              ) : (
                `Downloading · ${Math.round((pulling[engineRow(cardId)] ?? 0) * 100)}%`
              )
            }
          />
        ))}
      {notice && <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{notice}</span>}
    </>
  );
}

/** The consented facts in words: every disclosure, capability, mutating or
 *  outbound tool and schedule the manifest declares, and what the agent
 *  asks of a model. */
function disclosureLines(entry: AppCatalogEntry): string[] {
  const m = entry.manifest;
  const capability: Record<string, string> = {
    exec: 'Runs programs on this computer',
    addons: 'Loads native code',
    worker: 'Runs worker threads',
    secrets: 'Keeps its own secrets in the system keychain',
    sessions: 'Reads and continues its own sessions',
    'sessions.spawn': 'Starts sessions in another app',
    scheduler: 'Runs on a schedule',
    heartbeat: 'Checks in on idle sessions',
    notifications: 'Sends notifications',
    readers: 'Reads file formats for other apps',
  };
  return [
    ...(m.disclosures.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures.pathsOutsideDataRoot ?? []).map((f) => `Reads files under: ${f}`),
    ...(m.uses ?? []).flatMap((u) => (capability[u] ? [capability[u]] : [])),
    ...(m.recommends ?? []).map((c) => `Attaches the ${c} connector when it is installed`),
    ...(m.agent
      ? [
          `Runs on ${modelRequirementWords(m.agent.model)}${
            m.agent.model.vision ? ', and sends it the images you attach' : ''
          }`,
        ]
      : []),
    ...(m.tools ?? [])
      .filter((t) => t.mutating || t.outbound)
      .map(
        (t) =>
          `Tool "${t.name}" ${[t.mutating && 'changes things', t.outbound && 'sends data out']
            .filter(Boolean)
            .join(' and ')}`,
      ),
    ...(m.contributes?.schedules ?? []).map((s) => `Runs on a schedule: ${s.spec}`),
    ...(entry.ui
      ? ['Runs code in the app window', "Can draw windows that look like Hearthscale's"]
      : []),
  ];
}

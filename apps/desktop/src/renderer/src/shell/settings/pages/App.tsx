/**
 * One installed app's page: what it is and what it was granted, the
 * connectors it consumes or publishes, the panels other apps show inside
 * it, and its sessions.
 * The About list is the enable card: the exact facts the user consents to.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { isPlugin, meetsModelRequirement, modelRequirementWords } from '@hearthscale/contract';
import type {
  AppAgent,
  AppCatalogEntry,
  AppInference,
  AppInferenceState,
  ConnectorInfo,
  Grant,
  InferenceCatalog,
  ProviderStatus,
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
  SettingsCard,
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
  getAppInference,
  getMarket,
  listProviders,
  listApps,
  type MarketListing,
  listGrants,
  listSessions,
  prepareAppInference,
  pullModel,
  removeApp,
  repairAppInference,
  setAppInferenceTarget,
  revokeApp,
  revokeGrant,
  setAppModel,
  setConnectorDisabled,
  attachConnector,
  detachConnector,
} from '../../../api.ts';
import { useLevels } from '../../../levels.ts';
import { PlatformEvents } from '../../../events.ts';
import { AppIcon } from '../../../appIcons.tsx';
import { ArchiveSection } from '../ArchiveSection.tsx';
import { EnableCard } from '../EnableCard.tsx';
import { GrantGroups } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';

export function AppPage({
  app,
  catalog,
  connectors,
  onAppsChanged,
  onConnectorsChanged,
  onOpenMarket,
  onShowIntroduction,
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
  /** Draws the app's own introduction again. */
  onShowIntroduction: () => void;
  /** The folder is gone; what the app left behind is a leftover, and
   *  clearing that is the second step of the removal. */
  onRemoved: (id: string) => void;
}) {
  const id = app.manifest.id;
  const plugin = isPlugin(app.manifest);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [market, setMarket] = useState<MarketListing | null>(null);
  const entries = market?.entries ?? [];
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [placements, setPlacements] = useState<Grant[]>([]);
  const [doomed, setDoomed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { levels, set } = useLevels(useContext(PlatformEvents));
  const [grantsKey, setGrantsKey] = useState(0);

  const refresh = () => {
    void listSessions().then((rows) => setSessions(rows.filter((s) => s.app === id)));
    void listApps().then(setApps);
    void listGrants().then((rows) =>
      setPlacements(rows.filter((g) => g.capability === 'panel.place')),
    );
  };
  useEffect(refresh, [id]);
  useEffect(() => {
    void getMarket()
      .then(setMarket)
      .catch(() => {});
  }, []);

  /** Whether this app came from the catalogue and the catalogue no longer
   *  lists it: the copy keeps working, and the page says so. */
  const delisted =
    market !== null && market.installed.includes(id) && !entries.some((e) => e.id === id);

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
  const bytes = sessions.reduce((n, s) => n + s.bytes, 0);
  /** The block that carries the consent an app still owes: the review
   *  box, or the enable card. The header's switch leads there when it is
   *  turned on for an app that is not yet enabled. */
  const consent = useRef<HTMLDivElement>(null);
  const flip = (on: boolean) => {
    if (!on) void disableApp(id).then(onAppsChanged);
    else consent.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  /** A bundled or dev-linked folder offers none. */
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
        action={
          <Toggle
            aria-label={`${app.manifest.name} on`}
            checked={app.state === 'enabled'}
            disabled={app.state === 'quarantined'}
            onChange={flip}
          />
        }
      />
      {app.state === 'needs-review' && (
        <div
          ref={consent}
          style={{
            margin: '10px 0 4px',
            padding: '12px 18px',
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

      {app.manifest.inference && <InferenceSection appId={id} state={app.state} />}

      <EnableCard
        app={app}
        {...(app.state === 'found' && { anchor: consent })}
        onEnabled={onAppsChanged}
        listing={
          delisted && (
            <FactRow
              label="Marketplace"
              value={
                <span style={{ color: 'var(--warn)' }}>No longer listed in the Marketplace.</span>
              }
            />
          )
        }
      />

      {app.manifest.onboarding && (
        <InfoRow
          id="introduction"
          title="Show introduction"
          sub="The cards this app draws when it is first enabled."
          value={<SettingsButton label="Show" onClick={onShowIntroduction} />}
        />
      )}

      {app.state === 'enabled' && levels && (
        <>
          <SettingsSection>Permissions</SettingsSection>
          <SettingsCard>
            <LevelRow app={id} levels={levels} onChange={(level) => set(id, level)} />
            <GrantGroups key={grantsKey} appId={id} />
            <div className="hs-settings-actions">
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
          </SettingsCard>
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
            <span className="hs-setrow hs-settings-note">
              {attached.length === 0 && 'Nothing attached. '}
              {unattachedRecommends.map((c) => {
                const publisher = apps.find((a) => a.manifest.publishes?.connector === c);
                return (
                  <span key={c}>
                    {isInstalled(c)
                      ? `${c} is worth attaching. `
                      : offeredRecommends.includes(c)
                        ? `${c} is worth attaching; the Marketplace installs it. `
                        : publisher && publisher.state !== 'enabled'
                          ? `${c} is worth attaching; enable ${publisher.manifest.name} first. `
                          : `${c} is worth attaching; no app here or in the Marketplace provides it. `}
                  </span>
                );
              })}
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
                  padding: '12px 18px',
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
                  <Toggle
                    checked={!off}
                    aria-label={`Use ${c.config.id}`}
                    onChange={() =>
                      void setConnectorDisabled(id, c.config.id, !off).then(onConnectorsChanged)
                    }
                  />
                </span>
              </div>
            );
          })}
          {offeredRecommends.map((c) => (
            <div
              key={c}
              className="hs-setrow"
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px' }}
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
            <span className="hs-setrow hs-settings-note">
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
                style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px' }}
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
          <span className="hs-setrow hs-settings-note">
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

      {!plugin && app.state === 'enabled' && (
        <>
          <ArchiveSection app={id} />
          <SettingsSection>Sessions</SettingsSection>
          <InfoRow
            title="Conversations"
            help="Stored on this machine, in the platform's session log."
            value={`${sessions.length} session${sessions.length === 1 ? '' : 's'} (${formatBytes(bytes)})`}
          />
          <div className="hs-setrow hs-settings-actions">
            <SettingsButton
              danger
              icon={<TrashGlyph size={13} />}
              label="Delete every session of this app"
              onClick={() => void deleteSessionsOfApp(id).then(refresh)}
            />
          </div>
        </>
      )}
      {removeButton && <div className="hs-settings-management">{removeButton}</div>}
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

const SLOT_STATE: Record<AppInferenceState['state'], string> = {
  unplanned: 'Not planned',
  prepared: 'Prepared',
  awaiting_approval: 'Waiting for approval',
  installing: 'Installing',
  ready: 'Ready',
  failed: 'Failed',
  cancelled: 'Cancelled',
  denied: 'Denied',
  expired: 'Expired',
};

const TASK_WORDS: Record<AppInferenceState['task'], string> = {
  chat: 'Chat',
  image: 'Image generation',
  music: 'Music generation',
  speech: 'Speech synthesis',
  transcription: 'Transcription',
  embedding: 'Embeddings',
  rerank: 'Reranking',
};

/** The models the app's own operations need, one row per slot: the
 *  Server they are installed on, what it installs for each and where that
 *  stands. An app not yet enabled has its plans prepared here, so the
 *  card above says what enabling installs; an enabled app's rows follow
 *  the Server's records. */
function InferenceSection({ appId, state }: { appId: string; state: AppCatalogEntry['state'] }) {
  const subscribe = useContext(PlatformEvents);
  const [inference, setInference] = useState<AppInference | null>(null);
  const [servers, setServers] = useState<ProviderStatus[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const read = (prepare: boolean) =>
    (prepare ? prepareAppInference(appId) : getAppInference(appId))
      .then((rows) => {
        setInference(rows);
        setFailure(null);
      })
      .catch((e: Error) => setFailure(e.message));
  useEffect(() => {
    void read(state === 'found');
  }, [appId, state]);
  useEffect(() => {
    void listProviders().then((rows) => setServers(rows.filter((p) => p.kind === 'hearthd')));
  }, [appId]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'model/residency' || event.type === 'app/changed') void read(false);
        if (event.type === 'provider/changed') {
          void listProviders().then((rows) => setServers(rows.filter((p) => p.kind === 'hearthd')));
        }
      }),
    [subscribe, appId],
  );
  const slots = inference?.slots ?? null;
  useEffect(() => {
    if (
      !slots ||
      !Object.values(slots).some(
        (s) =>
          s.state === 'installing' ||
          s.state === 'awaiting_approval' ||
          s.next?.state === 'installing' ||
          s.next?.state === 'awaiting_approval',
      )
    ) {
      return;
    }
    const timer = setInterval(() => void read(false), 3000);
    return () => clearInterval(timer);
  }, [slots, appId]);
  const rows = Object.entries(slots ?? {});
  const target = servers.find((p) => p.id === inference?.target);
  const remote = inference !== null && !inference.local;
  return (
    <>
      <SettingsSection>Models this app installs</SettingsSection>
      <SettingsCard>
        <InfoRow
          title="Installed on"
          sub={
            remote
              ? `A paired machine installs them and approves each install in its own Server window.`
              : 'This computer\u2019s Server installs them.'
          }
          value={
            <SettingsSelect
              label="Server"
              value={inference?.target ?? ''}
              disabled={inference === null}
              options={servers.map((p) => ({ value: p.id, label: p.label }))}
              onPick={(provider) =>
                void setAppInferenceTarget(appId, provider)
                  .then((rows) => {
                    setInference(rows);
                    setFailure(null);
                  })
                  .catch((e: Error) => setFailure(e.message))
              }
            />
          }
        />
        {rows.map(([slot, row]) => (
          <InfoRow
            key={slot}
            title={`${TASK_WORDS[row.task]}${row.required ? '' : ' (optional)'}`}
            sub={[
              row.model ? `${row.model.name} ${row.model.quantization}`.trim() : `slot "${slot}"`,
              row.runtime
                ? `${row.runtime.engine} ${row.runtime.build} from ${row.runtime.repo}${row.runtime.install ? ', installed with it' : ''}${row.runtime.select ? ', becomes the active build' : ''}`
                : null,
              row.cost && row.state !== 'ready'
                ? row.cost.fetchBytes === 0
                  ? `already on this computer, ${formatBytes(row.cost.storeBytes)} on disk`
                  : `${formatBytes(row.cost.fetchBytes)} to download, ${formatBytes(row.cost.storeBytes)} on disk`
                : null,
              row.state === 'awaiting_approval' && target
                ? `Approve it in the Server window on ${target.label}.`
                : null,
              row.reason ?? null,
              row.next
                ? `Update: ${row.next.model ? `${row.next.model.name} ${row.next.model.quantization}`.trim() : 'a new model'} is ${SLOT_STATE[row.next.state].toLowerCase()}${row.next.reason ? `: ${row.next.reason}` : ''}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            value={
              <span
                style={{
                  color:
                    row.state === 'ready'
                      ? 'var(--ok)'
                      : row.state === 'failed'
                        ? 'var(--bad)'
                        : 'var(--mut)',
                }}
              >
                {SLOT_STATE[row.state]}
              </span>
            }
          />
        ))}
        {state === 'enabled' &&
          rows.some(([, row]) =>
            ['failed', 'unplanned', 'denied', 'expired'].includes(row.next?.state ?? row.state),
          ) && (
            <div className="hs-settings-actions">
              <SettingsButton
                label={
                  rows.some(([, row]) => (row.next?.state ?? row.state) === 'failed')
                    ? 'Retry installation'
                    : rows.some(([, row]) =>
                          ['denied', 'expired'].includes(row.next?.state ?? row.state),
                        )
                      ? 'Ask again'
                      : 'Install the models'
                }
                onClick={() =>
                  void repairAppInference(appId)
                    .then(setInference)
                    .catch((e: Error) => setFailure(e.message))
                }
              />
            </div>
          )}
        {failure && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', padding: '6px 18px' }}>
            {failure}
          </span>
        )}
      </SettingsCard>
    </>
  );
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

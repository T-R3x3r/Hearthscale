/**
 * One installed app's page: what it is and what it was granted, the
 * connectors it consumes or publishes, its schedules and its sessions.
 * The About list is the enable card: the exact facts the user consents to.
 */
import { useEffect, useState } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type {
  AppCatalogEntry,
  ConnectorInfo,
  SessionSummary,
  TrustState,
} from '@hearthscale/contract';
import {
  CloseGlyph,
  InfoRow,
  LockClosedGlyph,
  Mark,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  TrashGlyph,
  UiIcon,
} from '@hearthscale/ui';
import { formatBytes } from '../format.ts';
import { ConnectorMark } from '../ConnectorMark.tsx';
import { FactRow, ToolRow } from '../Facts.tsx';
import {
  deleteSessionsOfApp,
  disableApp,
  enableApp,
  getTrust,
  listConnectors,
  listSchedules,
  listSessions,
  revokeApp,
  setConnectorDisabled,
  attachConnector,
  detachConnector,
  setTrust,
  type ScheduleRow,
} from '../../../api.ts';
import { ArchiveSection } from '../ArchiveSection.tsx';
import { GrantGroups } from '../GrantGroups.tsx';
import { describeSpec } from './Schedules.tsx';

const STATE: Record<AppCatalogEntry['state'], [string, string]> = {
  enabled: ['Enabled', 'var(--ok)'],
  found: ['Not enabled', 'var(--mut)'],
  'needs-review': ['Needs review', 'var(--warn)'],
  quarantined: ['Quarantined', 'var(--bad)'],
};

export function AppPage({
  app,
  onAppsChanged,
}: {
  app: AppCatalogEntry;
  onAppsChanged: () => void;
}) {
  const id = app.manifest.id;
  const plugin = isPlugin(app.manifest);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [trust, setTrustState] = useState<TrustState | null>(null);
  const [grantsKey, setGrantsKey] = useState(0);

  const refreshConnectors = () =>
    void listConnectors()
      .then(setConnectors)
      .catch(() => {});
  const refresh = () => {
    refreshConnectors();
    void listSchedules().then((rows) => setSchedules(rows.filter((r) => r.app === id)));
    void listSessions().then((rows) => setSessions(rows.filter((s) => s.app === id)));
    void getTrust().then(setTrustState);
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(refreshConnectors, 2000);
    return () => clearInterval(timer);
  }, [id]);

  const flipSkip = async () => {
    if (!trust) return;
    const apps = trust.apps.includes(id) ? trust.apps.filter((a) => a !== id) : [...trust.apps, id];
    setTrustState(await setTrust({ ...trust, apps }));
  };

  /** The connectors attached to this app, and the ones that could be. */
  const attached = connectors.filter((c) => c.bindings.some((b) => b.app === id));
  const available = connectors.filter((c) => !c.bindings.some((b) => b.app === id));
  const bindingOf = (connector: string) =>
    connectors.find((c) => c.config.id === connector)?.bindings.find((b) => b.app === id) ?? null;
  const tokensOf = (c: ConnectorInfo) => c.tools.filter((t) => t.pinned).length;
  const published = app.manifest.publishes
    ? (connectors.find((c) => c.config.transport.kind === 'app' && c.config.transport.app === id) ??
      null)
    : null;
  const [stateLabel, stateColor] = STATE[app.state];
  const bytes = sessions.reduce((n, s) => n + s.bytes, 0);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 52,
            height: 52,
            borderRadius: 14,
            background: 'var(--hov)',
            boxShadow: 'inset 0 1px 0 var(--glossline), inset 0 0 0 1px var(--cardb)',
            color: 'var(--text)',
            flex: 'none',
          }}
        >
          {id === 'chat' ? (
            <Mark width={30} height={23} />
          ) : (
            <UiIcon name={plugin ? 'plugin' : 'app'} size={24} />
          )}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ fontSize: 18, fontWeight: 620, color: 'var(--text)' }}>
            {app.manifest.name}
          </span>
          <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
            {plugin ? 'Plugin' : 'App'} · version {app.manifest.version} ·{' '}
            <span style={{ color: stateColor }}>{stateLabel}</span>
          </span>
        </span>
      </div>
      {app.manifest.description && (
        <span style={{ fontSize: 13, color: 'var(--mut)', marginBottom: 4 }}>
          {app.manifest.description}
        </span>
      )}
      {plugin && app.manifest.publishes && (
        <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
          A plugin has no window of its own. It publishes the{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{app.manifest.publishes.connector}</span>{' '}
          connector that your apps bind to.
        </span>
      )}
      {app.state === 'needs-review' && (
        <div
          style={{
            margin: '10px 0 4px',
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px dashed var(--cardb)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text)' }}>
            This app asks for more than you approved:
          </span>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)' }}>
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
        <span style={{ fontSize: 12.5, color: 'var(--bad)', margin: '6px 0 0' }}>{app.error}</span>
      )}

      <SettingsSection icon={<UiIcon name="about" />}>Information</SettingsSection>
      <FactRow label="Kind" value={plugin ? 'Plugin' : 'App'} />
      <FactRow label="Version" value={app.manifest.version} />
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

      {app.state === 'enabled' && (
        <>
          <SettingsSection icon={<UiIcon name="permissions" />}>Permissions</SettingsSection>
          <ToggleRow
            title="Skip approvals"
            sub={`Every action of ${app.manifest.name} runs without asking`}
            on={trust?.global || (trust?.apps.includes(id) ?? false)}
            onFlip={() => void flipSkip()}
          />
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
                    if (connector) void attachConnector(id, connector).then(refreshConnectors);
                  }}
                  minWidth={200}
                />
              ) : undefined
            }
            icon={<UiIcon name="connectors" />}
          >
            Connectors
          </SettingsSection>
          <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 2 }}>
            What this app may reach beyond your own machine. A connector switched off contributes no
            tools; detaching it removes them for good.
          </span>
          {attached.length === 0 && (
            <span style={{ fontSize: 13, color: 'var(--dim)', padding: '10px 2px' }}>
              {(app.manifest.recommends ?? []).length > 0
                ? `Nothing attached. ${(app.manifest.recommends ?? []).join(', ')} is worth attaching.`
                : 'Nothing attached.'}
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
                  <span style={{ fontSize: 13.5, fontWeight: 620, color: 'var(--text)' }}>
                    {c.config.id}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--mut)' }}>
                    {pinned} tool{pinned === 1 ? '' : 's'}
                    {off ? ' · off' : ''}
                  </span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 'none' }}>
                  <SettingsButton
                    icon={<CloseGlyph size={11} />}
                    label="Detach"
                    onClick={() => void detachConnector(id, c.config.id).then(refreshConnectors)}
                  />
                  <span
                    className="hs-tog"
                    data-on={off ? 'false' : 'true'}
                    onClick={() =>
                      void setConnectorDisabled(id, c.config.id, !off).then(refreshConnectors)
                    }
                  >
                    <i />
                  </span>
                </span>
              </div>
            );
          })}
        </>
      )}

      {plugin && app.manifest.publishes && (
        <>
          <SettingsSection icon={<UiIcon name="publishes" />}>Publishes</SettingsSection>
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
              <SettingsSection icon={<UiIcon name="connectors" />}>Tools</SettingsSection>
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
          <SettingsSection icon={<UiIcon name="schedules" />}>Schedules</SettingsSection>
          {schedules.map((row) => (
            <InfoRow
              key={row.id}
              title={row.heartbeat ? 'Heartbeat' : row.prompt}
              sub={
                row.lastFiredAt
                  ? `last ran ${new Date(row.lastFiredAt).toLocaleString()}`
                  : 'has not run yet'
              }
              value={<span style={{ fontFamily: 'var(--font-mono)' }}>{describeSpec(row)}</span>}
            />
          ))}
        </>
      )}

      {!plugin && app.state === 'enabled' && (
        <>
          <ArchiveSection app={id} />
          <SettingsSection icon={<UiIcon name="sessions" />}>Sessions</SettingsSection>
          <InfoRow
            title="Conversations"
            help="Stored on this machine, in the platform's session log."
            value={`${sessions.length} session${sessions.length === 1 ? '' : 's'} · ${formatBytes(bytes)}`}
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
          </div>
        </>
      )}
      {plugin && app.state === 'enabled' && (
        <div style={{ padding: '18px 2px 0' }}>
          <SettingsButton
            icon={<LockClosedGlyph size={13} />}
            label={`Disable ${app.manifest.name}`}
            onClick={() => void disableApp(id).then(onAppsChanged)}
          />
        </div>
      )}
    </>
  );
}

/** The consented facts in words: every disclosure, capability, mutating or
 *  outbound tool, schedule, model and provider the manifest declares. */
function disclosureLines(entry: AppCatalogEntry): string[] {
  const m = entry.manifest;
  const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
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
    ...(m.tools ?? [])
      .filter((t) => t.mutating || t.outbound)
      .map(
        (t) =>
          `Tool "${t.name}" ${[t.mutating && 'changes things', t.outbound && 'sends data out']
            .filter(Boolean)
            .join(' and ')}`,
      ),
    ...(m.contributes?.schedules ?? []).map((s) => `Runs on a schedule: ${s.spec}`),
    ...(m.models ?? []).map((model) => `Downloads a model: ${model.id} (${gb(model.bytes)})`),
    ...(m.providers ?? []).map((p) => `Offers a cloud model provider: ${p.baseUrl}`),
    ...(entry.ui
      ? ['Runs code in the app window', "Can draw windows that look like Hearthscale's"]
      : []),
  ];
}

/**
 * One installed app's page: its state and the switch, the review of facts
 * an update added, the quarantine and its Enable control, the environment
 * kind with what this machine enforces, the mounts and the hosts the
 * relay may reach, what the app offers to other apps, the facts the
 * person agreed to, its permission level and grants, its sessions, and
 * the removal.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppEnvironment,
  AppRecord,
  Grant,
  LevelState,
  ReaderClaim,
  Session,
} from '@hearthscale/contract';
import { isPlugin } from '@hearthscale/contract';
import {
  FactRow,
  InfoRow,
  LockClosedGlyph,
  PermissionLevelControl,
  SettingsButton,
  SettingsCard,
  SettingsHeader,
  SettingsSection,
  ShellConfirm,
  Toggle,
  UiIcon,
  factLines,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';
import { ToolRow } from '../Facts.tsx';

const STATE: Record<AppRecord['state'], [string, string]> = {
  enabled: ['Enabled', 'var(--ok)'],
  found: ['Not enabled', 'var(--mut)'],
  'needs-review': ['Needs review', 'var(--warn)'],
  disabled: ['Switched off', 'var(--mut)'],
  quarantined: ['Quarantined', 'var(--bad)'],
  error: ['Not usable', 'var(--bad)'],
};

function yesNo(value: boolean): string {
  return value ? 'enforced' : 'not enforced';
}

/** The size of a set of sessions, in words. */
function bytesWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AppPage({
  app,
  onChanged,
  onRemoved,
  onIntroduction,
}: {
  app: AppRecord;
  /** The catalogue changed: the page's record is read again by its owner. */
  onChanged: () => void;
  /** The app is gone; the page has nothing left to show. */
  onRemoved: () => void;
  /** Shows the app's introduction again. */
  onIntroduction: () => void;
}) {
  const subscribe = useContext(PlatformEvents);
  const id = app.id;
  const [environment, setEnvironment] = useState<AppEnvironment | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readers, setReaders] = useState<ReaderClaim[]>([]);
  /** Every enabled app with an agent, for the conversations this one may start. */
  const [agentApps, setAgentApps] = useState<AppRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [doomed, setDoomed] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    void client.apps
      .environment(id)
      .then(setEnvironment)
      .catch(() => setEnvironment(null));
    void client.grants
      .list()
      .then((all) =>
        setGrants(all.filter((g) => g.principal.kind === 'app' && g.principal.id === id)),
      )
      .catch(() => {});
    void client.levels
      .get()
      .then(setLevels)
      .catch(() => {});
    void client.sessions
      .list({ app: id })
      .then(setSessions)
      .catch(() => {});
    void client.readers
      .list()
      .then((all) => setReaders(all.filter((r) => r.app === id)))
      .catch(() => {});
    void client.apps
      .list()
      .then((all) => setAgentApps(all.filter((a) => a.state === 'enabled' && !!a.manifest.agent)))
      .catch(() => {});
  }, [id]);
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (
          event.type === 'grant.changed' ||
          event.type === 'level.changed' ||
          event.type === 'session.changed' ||
          event.type === 'session.deleted' ||
          event.type === 'reader.changed' ||
          event.type === 'app.changed'
        ) {
          refresh();
        }
      }),
    [subscribe, refresh, id],
  );

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      onChanged();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const [stateLabel, stateColor] = STATE[app.state];
  const plugin = isPlugin(app.manifest);
  const manifest = app.manifest;
  const lines = factLines(manifest);
  const level = levels ? (levels.apps[id] ?? null) : null;
  const bytes = sessions.reduce((n, s) => n + s.bytes, 0);
  const canSwitch = app.state === 'enabled' || app.state === 'disabled';

  return (
    <>
      <SettingsHeader
        plate={
          <span className="hs-settings-plate">
            <UiIcon name={plugin ? 'plugin' : 'app'} size={34} />
          </span>
        }
        name={manifest.name}
        sub={`Version ${manifest.version}${app.dev ? ', a development link' : ''}. ${manifest.description}`}
        action={
          canSwitch ? (
            <Toggle
              aria-label={`${manifest.name} on`}
              checked={app.state === 'enabled'}
              disabled={busy}
              onChange={(on) =>
                void act(() => (on ? client.apps.enable(id) : client.apps.disable(id)))
              }
            />
          ) : undefined
        }
      />

      {app.state === 'needs-review' && app.review && (
        <SettingsCard>
          <div className="hs-setrow hs-settings-note">
            This app asks for more than you approved:
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {app.review.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className="hs-setrow hs-settings-actions">
            <SettingsButton
              strong
              label="Accept and enable"
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(id))}
            />
          </div>
        </SettingsCard>
      )}
      {app.state === 'quarantined' && (
        <SettingsCard>
          <div className="hs-setrow hs-settings-note">
            {app.reason}. Enabling it again clears the quarantine.
          </div>
          <div className="hs-setrow hs-settings-actions">
            <SettingsButton
              strong
              label="Enable"
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(id))}
            />
          </div>
        </SettingsCard>
      )}
      {app.state === 'found' && (
        <SettingsCard>
          <div className="hs-setrow hs-settings-actions">
            <SettingsButton
              strong
              label={`Enable ${manifest.name}`}
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(id))}
            />
          </div>
        </SettingsCard>
      )}
      {notice && <span className="hs-setrow hs-settings-note hs-inkbad">{notice}</span>}

      <SettingsSection first>Information</SettingsSection>
      <SettingsCard>
        <FactRow label="State" value={<span style={{ color: stateColor }}>{stateLabel}</span>} />
        {app.reason && app.state !== 'quarantined' && <FactRow label="Reason" value={app.reason} />}
        <FactRow label="Kind" value={plugin ? 'Plugin' : 'App'} />
        <FactRow label="Revision" value={app.revision} />
        {app.devPath && <FactRow label="Linked from" value={app.devPath} />}
        <FactRow
          label={app.state === 'enabled' ? 'Agreed to' : 'Would allow'}
          value={
            <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {lines.length === 0 && <span>Nothing beyond talking with you.</span>}
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          }
        />
        {manifest.onboarding && app.state === 'enabled' && (
          <InfoRow
            id="introduction"
            title="Introduction"
            value={<SettingsButton label="Show introduction" onClick={onIntroduction} />}
          />
        )}
      </SettingsCard>

      {manifest.environment && (
        <>
          <SettingsSection>Environment</SettingsSection>
          <SettingsCard>
            <FactRow label="Kind" value={manifest.environment.kind} />
            <FactRow
              label="Lifetime"
              value={
                manifest.environment.lifetime === 'service'
                  ? 'Service: runs from boot with no window and no call'
                  : 'Runs while a window or a call needs it'
              }
            />
            {environment && (
              <>
                <FactRow
                  label="Enforces"
                  value={`Files ${yesNo(environment.enforces.files)}, network ${yesNo(environment.enforces.network)}, child processes ${yesNo(environment.enforces.children)}${environment.enforces.reason ? `. ${environment.enforces.reason}` : ''}`}
                />
                <FactRow
                  label="Available"
                  value={
                    app.available ? 'Yes' : `No: ${app.reason ?? 'the environment is not enforced'}`
                  }
                />
                <FactRow
                  label="Folders"
                  value={
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {environment.mounts.map((m) => (
                        <span key={m.handle}>
                          {m.path} ({m.mode === 'read-write' ? 'read and write' : 'read only'})
                        </span>
                      ))}
                    </span>
                  }
                />
                <FactRow
                  label="Hosts"
                  value={environment.network.length ? environment.network.join(', ') : 'None'}
                />
                <FactRow
                  label="Backend"
                  value={
                    environment.host
                      ? `Running (pid ${environment.host.pid}) since ${new Date(environment.host.since).toLocaleTimeString()}`
                      : 'Not running'
                  }
                />
              </>
            )}
          </SettingsCard>
        </>
      )}

      {(manifest.capabilities?.tools?.length ||
        manifest.capabilities?.views?.length ||
        manifest.capabilities?.skills?.length) && (
        <>
          <SettingsSection>Offered to other apps</SettingsSection>
          <SettingsCard>
            {(manifest.capabilities?.tools ?? []).map((name) => {
              const tool = manifest.tools?.find((t) => t.name === name);
              return <ToolRow key={name} name={name} description={tool?.description ?? ''} />;
            })}
            {(manifest.capabilities?.views ?? []).map((view) => (
              <ToolRow key={view.id} name={view.id} description={`View: ${view.title}`} />
            ))}
            {(manifest.capabilities?.skills ?? []).map((folder) => (
              <ToolRow key={folder} name={folder} description="Skills folder" />
            ))}
          </SettingsCard>
        </>
      )}

      {app.state === 'enabled' && levels && (
        <>
          <SettingsSection>Permissions</SettingsSection>
          <SettingsCard>
            {app.manifest.agent && (
              <InfoRow
                title="Permission level"
                sub={level === null ? 'Follows the global level' : 'Set for this app'}
                value={
                  <PermissionLevelControl
                    scope="app"
                    appName={app.manifest.name}
                    level={level}
                    inForce={level ?? levels.global}
                    {...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable })}
                    onChange={(next) => void client.levels.set(id, next).catch(() => {})}
                  />
                }
              />
            )}
            {grants.length === 0 && (
              <span className="hs-setrow hs-settings-note">
                Nothing granted beyond the facts above.
              </span>
            )}
            {grants.map((grant) => (
              <FactRow
                key={`${grant.right}|${grant.subject}|${grant.session ?? ''}`}
                label={grant.right}
                value={`${grant.subject}${grant.session ? ' (this session only)' : ''}`}
              />
            ))}
            <div className="hs-setrow hs-settings-actions">
              <SettingsButton
                danger
                icon={<LockClosedGlyph size={13} />}
                label="Revoke every permission of this app"
                disabled={busy || grants.length === 0}
                onClick={() => void act(() => client.apps.revoke(id))}
              />
            </div>
          </SettingsCard>
        </>
      )}

      {app.state === 'enabled' && readers.length > 0 && (
        <>
          <SettingsSection>Readers</SettingsSection>
          <SettingsCard>
            {readers.map((r) => (
              <div
                key={r.extension}
                className="hs-setrow"
                style={{ display: 'flex', alignItems: 'center', gap: 14 }}
              >
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                    {r.extension} files
                  </span>
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                    {r.promoted ? 'Read for every app' : 'Read for this app only'}
                    {r.live ? '' : ', not running'}
                  </span>
                </span>
                <Toggle
                  checked={r.promoted}
                  disabled={busy}
                  onChange={(on) =>
                    void act(() =>
                      on
                        ? client.readers.promote(id, r.extension)
                        : client.readers.demote(id, r.extension),
                    )
                  }
                />
              </div>
            ))}
          </SettingsCard>
        </>
      )}

      {app.state === 'enabled' && manifest.uses?.includes('sessions.create') && (
        <>
          <SettingsSection>Conversations in other apps</SettingsSection>
          <SettingsCard>
            {(() => {
              const rights = grants.filter((g) => g.right === 'sessions.create');
              const every = rights.some((g) => g.subject === '*');
              const named = rights.map((g) => g.subject.replace(/^app:/, ''));
              const allows = (target: string) => every || named.includes(target);
              const setEvery = (on: boolean) =>
                act(async () => {
                  for (const g of rights) await client.grants.revoke(g);
                  if (on) {
                    await client.grants.add({
                      principal: { kind: 'app', id },
                      right: 'sessions.create',
                      subject: '*',
                      label: `${manifest.name} may start conversations in your other apps`,
                    });
                  }
                });
              const setOne = (target: string, on: boolean) =>
                act(async () => {
                  if (every) {
                    for (const g of rights) await client.grants.revoke(g);
                    for (const a of agentApps) {
                      if (a.id === id || (a.id === target && !on)) continue;
                      await client.grants.add({
                        principal: { kind: 'app', id },
                        right: 'sessions.create',
                        subject: `app:${a.id}`,
                        label: `${manifest.name} may start conversations in ${a.manifest.name}`,
                      });
                    }
                    return;
                  }
                  const held = rights.find((g) => g.subject === `app:${target}`);
                  if (held && !on) await client.grants.revoke(held);
                  if (!held && on) {
                    await client.grants.add({
                      principal: { kind: 'app', id },
                      right: 'sessions.create',
                      subject: `app:${target}`,
                      label: `${manifest.name} may start conversations in ${agentApps.find((a) => a.id === target)?.manifest.name ?? target}`,
                    });
                  }
                });
              return (
                <>
                  <div
                    className="hs-setrow"
                    style={{ display: 'flex', alignItems: 'center', gap: 14 }}
                  >
                    <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                        Every app with an agent, now or later
                      </span>
                      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                        Off, only the apps ticked below.
                      </span>
                    </span>
                    <Toggle checked={every} disabled={busy} onChange={(on) => void setEvery(on)} />
                  </div>
                  {agentApps
                    .filter((a) => a.id !== id)
                    .map((a) => (
                      <div
                        key={a.id}
                        className="hs-setrow"
                        style={{ display: 'flex', alignItems: 'center', gap: 14 }}
                      >
                        <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                          {a.manifest.name}
                        </span>
                        <Toggle
                          checked={allows(a.id)}
                          disabled={busy}
                          onChange={(on) => void setOne(a.id, on)}
                        />
                      </div>
                    ))}
                </>
              );
            })()}
          </SettingsCard>
        </>
      )}

      {manifest.agent && (
        <>
          <SettingsSection>Sessions</SettingsSection>
          <SettingsCard>
            <InfoRow
              title="Conversations"
              sub="Stored on this machine, in the platform's session log."
              value={`${sessions.length} session${sessions.length === 1 ? '' : 's'} (${bytesWords(bytes)})`}
            />
            <InfoRow
              title="Memory"
              sub={
                manifest.agent.roots?.includes('memory')
                  ? 'Notes per project, and your user-wide notes when you give them on the Memory page.'
                  : 'This agent keeps no notes between conversations.'
              }
              value={manifest.agent.roots?.includes('memory') ? 'On the Memory page' : 'None'}
            />
            <div className="hs-setrow hs-settings-actions">
              <SettingsButton
                danger
                label="Delete every session of this app"
                disabled={busy || sessions.length === 0}
                onClick={() => void act(() => client.sessions.deleteAll(id))}
              />
            </div>
          </SettingsCard>
        </>
      )}

      <div className="hs-settings-management">
        <SettingsButton
          danger
          label={app.dev ? `Unlink ${manifest.name}` : `Remove ${manifest.name}`}
          disabled={busy}
          onClick={() => setDoomed(true)}
        />
      </div>
      {doomed && (
        <ShellConfirm
          title={app.dev ? `Unlink ${manifest.name}?` : `Remove ${manifest.name}?`}
          body={
            app.dev
              ? 'The link goes; the folder stays where it is.'
              : 'Its folder goes. Your conversations with it, what you allowed it and its own data stay as leftovers you can clear from the apps list.'
          }
          action={app.dev ? 'Unlink' : `Remove ${manifest.name}`}
          onConfirm={() => {
            setDoomed(false);
            void act(async () => {
              await client.apps.remove(id);
              onRemoved();
            });
          }}
          onCancel={() => setDoomed(false)}
        />
      )}
    </>
  );
}

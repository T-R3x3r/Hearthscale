/**
 * The connectors: one row per server with its state, its accepted tools
 * and the apps it is attached to; one connector's own page with its
 * facts, its tool switches, its attachments and its actions; and the
 * install of a server by address or from a folder. Which page shows is
 * the caller's, so the breadcrumb can name it.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type { AppRecord, ConnectorInfo, ConnectorState } from '@hearthscale/contract';
import {
  ChevronRightGlyph,
  FactRow,
  SettingsButton,
  SettingsCard,
  SettingsHeader,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  TrashGlyph,
  UiIcon,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';

const STATE_INK: Record<ConnectorState, string> = {
  connected: 'var(--ok)',
  connecting: 'var(--mut)',
  disabled: 'var(--mut)',
  needs_auth: 'var(--warn)',
  needs_client_registration: 'var(--warn)',
  failed: 'var(--bad)',
  unavailable: 'var(--bad)',
};

function StateWord({ state }: { state: ConnectorState }) {
  return <span style={{ color: STATE_INK[state] }}>{state.replace(/_/g, ' ')}</span>;
}

/** The names of the apps a connector is attached to. */
function usedBy(c: ConnectorInfo, apps: AppRecord[]): string[] {
  return c.bindings.map((b) => apps.find((a) => a.id === b.app)?.manifest.name ?? b.app);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const EMPTY = {
  kind: 'http' as 'http' | 'folder',
  id: '',
  name: '',
  url: '',
  folder: null as string | null,
  secretName: '',
  secretValue: '',
};

export function ConnectorsPage({
  apps,
  openId,
  onOpen,
  onMarket,
}: {
  apps: AppRecord[];
  /** The connector whose own page shows; null for the list. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** Opens the Marketplace on the entry a connector was installed from. */
  onMarket: (id: string) => void;
}) {
  const subscribe = useContext(PlatformEvents);
  const [connectors, setConnectors] = useState<ConnectorInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [device, setDevice] = useState<{ userCode: string; verificationUri: string } | null>(null);
  const [draft, setDraft] = useState(EMPTY);

  const load = useCallback(() => {
    void client.connectors
      .list()
      .then(setConnectors)
      .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'connector.changed') load();
      }),
    [subscribe, load],
  );
  useEffect(() => setDevice(null), [openId]);

  const act = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      load();
    }
  };
  const label = (key: string, words: string) => (busy === key ? `${words}…` : words);

  const signIn = (id: string) =>
    act('login', async () => {
      const redirectUri = await window.hearthscale.oauthLoopback();
      const started = await client.connectors.login(id, redirectUri);
      if (started.kind === 'device') {
        setDevice({ userCode: started.userCode, verificationUri: started.verificationUri });
        return;
      }
      await window.hearthscale.openExternal(started.authorizationUrl);
      const callback = await window.hearthscale.oauthCallback();
      if (!callback) throw new Error('the browser never came back');
      await client.connectors.finishLogin(started.loginId, callback);
    });

  const install = () =>
    act('install', async () => {
      if (draft.kind === 'http') {
        await client.connectors.add({
          id: draft.id.trim(),
          name: draft.name.trim(),
          transport: { kind: 'http', url: draft.url.trim() },
          enabled: true,
        });
        setDraft(EMPTY);
        return;
      }
      if (!draft.folder) throw new Error('choose the folder that holds connector.json');
      const name = draft.secretName.trim();
      if (name && !draft.id.trim())
        throw new Error('a secret needs the id the folder’s connector.json declares');
      const info = await client.connectors.addFolder(
        draft.folder,
        name ? { [`connector:${draft.id.trim()}/${name}`]: draft.secretValue } : undefined,
      );
      setDraft(EMPTY);
      onOpen(info.config.id);
    });

  const noticeLine = notice && (
    <span className="hs-setrow hs-settings-note hs-inkbad">{notice}</span>
  );
  if (!connectors) return noticeLine || null;

  const c = connectors.find((x) => x.config.id === openId);
  if (c) {
    const id = c.config.id;
    const transport = c.config.transport;
    const accepted = c.tools.filter((t) => t.pinned);
    const pending = c.tools.filter((t) => !t.pinned && !t.off);
    const used = usedBy(c, apps);
    return (
      <>
        <SettingsHeader
          plate={
            <span className="hs-settings-plate">
              <UiIcon name="connectors" size={34} />
            </span>
          }
          name={id}
          sub={<StateWord state={c.state} />}
        />
        {noticeLine}
        {c.error && <span className="hs-setrow hs-settings-note hs-inkbad">{c.error}</span>}
        {c.registryChanged && (
          <SettingsCard>
            <div className="hs-setrow hs-settings-note" style={{ color: 'var(--warn)' }}>
              The catalogue’s entry for this connector changed; re-install to take it.
            </div>
            <div className="hs-setrow hs-settings-actions">
              <SettingsButton strong label="Re-install" onClick={() => onMarket(id)} />
            </div>
          </SettingsCard>
        )}
        {device && (
          <SettingsCard>
            <div className="hs-setrow hs-settings-note">
              Open {device.verificationUri} and enter the code <strong>{device.userCode}</strong>.
            </div>
            <div className="hs-setrow hs-settings-actions">
              <SettingsButton
                strong
                label="Open the page"
                onClick={() => void window.hearthscale.openExternal(device.verificationUri)}
              />
            </div>
          </SettingsCard>
        )}

        <SettingsSection first>Information</SettingsSection>
        <SettingsCard>
          <FactRow
            label="Transport"
            value={
              transport.kind === 'stdio'
                ? `Runs ${transport.entry} in its own environment`
                : transport.url
            }
          />
          {transport.kind === 'stdio' && (
            <FactRow label="Endpoints" value={c.config.endpoints?.join(', ') || 'none'} />
          )}
          <FactRow label="Tools" value={`${accepted.length} accepted`} />
          <FactRow
            label="Used by"
            value={used.length ? used.join(', ') : 'Not attached to any app'}
          />
          {pending.length > 0 && (
            <FactRow
              label="Waiting on you"
              value={`${plural(pending.length, 'new tool')}: ${pending.map((t) => t.name).join(', ')}`}
            />
          )}
        </SettingsCard>

        <SettingsSection>Tools</SettingsSection>
        <SettingsCard>
          {c.tools.length === 0 && (
            <span className="hs-setrow hs-settings-note">This connector serves no tools.</span>
          )}
          {c.tools.map((t) => (
            <ToggleRow
              key={t.name}
              id={`tool-${t.name}`}
              title={t.name}
              sub={[t.description, !t.mutating && 'Read only.'].filter(Boolean).join(' ')}
              on={t.pinned}
              onFlip={() =>
                void act('tool', () => client.connectors.setToolOn(id, t.name, !t.pinned))
              }
            />
          ))}
        </SettingsCard>

        <SettingsSection>Apps</SettingsSection>
        <SettingsCard>
          {apps.length === 0 && (
            <span className="hs-setrow hs-settings-note">No app is installed.</span>
          )}
          {apps.map((a) => {
            const attached = c.bindings.some((b) => b.app === a.id);
            return (
              <ToggleRow
                key={a.id}
                id={`app-${a.id}`}
                title={a.manifest.name}
                on={attached}
                onFlip={() =>
                  void act('attach', () =>
                    attached
                      ? client.connectors.detach(id, a.id)
                      : client.connectors.attach(id, a.id),
                  )
                }
              />
            );
          })}
        </SettingsCard>

        <div className="hs-settings-management">
          {(c.state === 'disabled' || c.state === 'failed' || c.state === 'unavailable') && (
            <SettingsButton
              strong
              label={label('reconnect', c.state === 'disabled' ? 'Connect' : 'Reconnect')}
              disabled={busy !== null}
              onClick={() => void act('reconnect', () => client.connectors.reconnect(id))}
            />
          )}
          {pending.length > 0 && (
            <SettingsButton
              label={label('review', 'Review new tools')}
              disabled={busy !== null}
              onClick={() => void act('review', () => client.connectors.review(id))}
            />
          )}
          {transport.kind === 'http' &&
            (c.state === 'needs_auth' || c.state === 'needs_client_registration') && (
              <SettingsButton
                strong
                label={label('login', 'Sign in')}
                disabled={busy !== null}
                onClick={() => void signIn(id)}
              />
            )}
          {transport.kind === 'http' && c.state === 'connected' && (
            <SettingsButton
              label={label('logout', 'Log out')}
              disabled={busy !== null}
              onClick={() => void act('logout', () => client.connectors.logout(id))}
            />
          )}
          {c.state !== 'disabled' && (
            <SettingsButton
              label={label('disconnect', 'Disconnect')}
              disabled={busy !== null}
              onClick={() => void act('disconnect', () => client.connectors.disconnect(id))}
            />
          )}
          <SettingsButton
            danger
            icon={<TrashGlyph size={13} />}
            label={label('remove', 'Remove')}
            disabled={busy !== null}
            onClick={() =>
              void act('remove', async () => {
                await client.connectors.remove(id);
                onOpen(null);
              })
            }
          />
        </div>
      </>
    );
  }

  return (
    <>
      <SettingsSection first>Connectors</SettingsSection>
      {noticeLine}
      <SettingsCard>
        {connectors.length === 0 && (
          <span className="hs-setrow hs-settings-note">Nothing installed yet.</span>
        )}
        {connectors.map((c) => {
          const used = usedBy(c, apps);
          const accepted = c.tools.filter((t) => t.pinned).length;
          return (
            <div
              key={c.config.id}
              className="hs-hovbox hs-setrow"
              data-row={`c-${c.config.id}`}
              onClick={() => onOpen(c.config.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
            >
              <UiIcon name="connectors" size={18} />
              <span
                style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
              >
                <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                  {c.config.id}
                </span>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                  {plural(accepted, 'tool')} ·{' '}
                  {used.length ? (
                    `used by ${used.join(', ')}`
                  ) : (
                    <span style={{ color: 'var(--warn)' }}>Not attached to any app</span>
                  )}
                </span>
              </span>
              <span style={{ fontSize: 'var(--fs-sm)' }}>
                <StateWord state={c.state} />
              </span>
              <ChevronRightGlyph size={12} style={{ color: 'var(--dim)' }} />
            </div>
          );
        })}
      </SettingsCard>

      <SettingsSection>Install a connector</SettingsSection>
      <div
        data-row="install"
        style={{
          padding: '12px 18px',
          borderRadius: 'var(--r-mark)',
          border: 'var(--bw) dashed var(--cardb)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SettingsSelect
            label="Kind of connector"
            value={draft.kind}
            options={[
              { value: 'http', label: 'Server address (http)' },
              { value: 'folder', label: 'Folder on this computer (stdio)' },
            ]}
            onPick={(kind) => setDraft({ ...EMPTY, kind })}
            minWidth={220}
          />
          {draft.kind === 'folder' && (
            <>
              <SettingsButton
                label="Choose folder"
                onClick={() =>
                  void window.hearthscale
                    .pickFolder()
                    .then((folder) => folder && setDraft((d) => ({ ...d, folder })))
                }
              />
              <span
                style={{
                  flex: 1,
                  fontSize: 'var(--fs-sm)',
                  color: 'var(--mut)',
                  overflowWrap: 'anywhere',
                }}
              >
                {draft.folder ?? 'A folder that holds connector.json'}
              </span>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SettingsInput
            style={{ width: 160 }}
            placeholder={draft.kind === 'http' ? 'id (e.g. gmail)' : 'id, with a secret'}
            value={draft.id}
            onChange={(e) => setDraft({ ...draft, id: e.target.value })}
          />
          {draft.kind === 'http' ? (
            <>
              <SettingsInput
                style={{ width: 160 }}
                placeholder="name (e.g. Gmail)"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <SettingsInput
                style={{ flex: 1 }}
                placeholder="https://mcp.example.com/mcp"
                value={draft.url}
                onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              />
            </>
          ) : (
            <>
              <SettingsInput
                style={{ width: 160 }}
                placeholder="secret name (optional)"
                value={draft.secretName}
                onChange={(e) => setDraft({ ...draft, secretName: e.target.value })}
              />
              <SettingsInput
                type="password"
                style={{ flex: 1 }}
                placeholder="secret value — goes to the OS keychain, never a file"
                value={draft.secretValue}
                onChange={(e) => setDraft({ ...draft, secretValue: e.target.value })}
              />
            </>
          )}
          <SettingsButton
            strong
            label={label('install', 'Install')}
            disabled={busy !== null}
            onClick={() => void install()}
          />
        </div>
      </div>
    </>
  );
}

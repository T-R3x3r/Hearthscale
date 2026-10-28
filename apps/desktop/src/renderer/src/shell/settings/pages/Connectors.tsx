/**
 * The connectors: one row per server with its mark, its name, its tools
 * and the apps it is attached to; one connector's own page with its
 * facts, the secrets its server names, its tool switches, its attachments
 * and its actions; and the install of a server by address or from a
 * folder. Which page shows is the caller's, so the breadcrumb can name it.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppRecord,
  Ask,
  ConnectorInfo,
  MarketEntry,
  MarketPackageEntry,
} from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  Button,
  FactRow,
  InfoRow,
  LinkRow,
  Mono,
  SettingsActions,
  SettingsCard,
  SettingsHeader,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  ShellConfirm,
  TextInput,
  ToggleRow,
  TrashGlyph,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents, usePlatformEvent } from '../../../events.ts';
import { InstallConfirm } from '../../market/MarketView.tsx';
import { plural, problemWords } from '../../words.ts';
import { browserSignIn } from '../../sign-in.ts';
import { settingChanged } from '../../telemetry.ts';
import { AccountsSection } from '../AccountsSection.tsx';
import { ConnectorMark } from '../ConnectorMark.tsx';
import { SecretsSection } from '../SecretsSection.tsx';
import { ServerStateWord } from '../ServerState.tsx';

/** The names of the apps a connector is attached to. */
function usedBy(c: ConnectorInfo, apps: AppRecord[]): string[] {
  return c.bindings.map((b) => apps.find((a) => a.id === b.app)?.manifest.name ?? b.app);
}

/** The id a connector installed by address is kept under: its name in
 *  lower-case letters, digits and dashes. */
const idOf = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const EMPTY = {
  kind: 'http' as 'http' | 'folder',
  name: '',
  url: '',
  folder: null as string | null,
};

export function ConnectorsPage({
  apps,
  openId,
  onOpen,
}: {
  apps: AppRecord[];
  /** The connector whose own page shows; null for the list. */
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const [connectors, setConnectors] = useState<ConnectorInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The open cards: a connector's page repeats the code its sign-in
   *  card shows, with a button that opens the address, while that card
   *  is open. */
  const [asks, setAsks] = useState<Ask[]>([]);
  const [draft, setDraft] = useState(EMPTY);
  const [removing, setRemoving] = useState(false);
  /** Ends the sign-in that waits for the browser. */
  const [signing, setSigning] = useState<AbortController | null>(null);
  /** The listing an update installs, while its confirm is open. */
  const [update, setUpdate] = useState<{
    entry: MarketPackageEntry;
    entries: MarketEntry[];
  } | null>(null);
  const subscribe = useContext(PlatformEvents);

  const load = useCallback(() => {
    void client.connectors
      .list()
      .then(setConnectors)
      .catch((e: unknown) => setNotice(problemWords(e)));
  }, []);
  useEffect(load, [load]);
  usePlatformEvent(['connector.changed'], load);
  const loadAsks = useCallback(() => {
    void client.asks
      .list()
      .then(setAsks)
      .catch(() => {});
  }, []);
  useEffect(loadAsks, [loadAsks]);
  usePlatformEvent(['ask.changed'], loadAsks);

  const act = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setNotice(problemWords(e));
    } finally {
      setBusy(null);
      load();
    }
  };
  const label = (key: string, words: string) => (busy === key ? `${words}…` : words);

  // Not now on the sign-in card and Cancel are the person's own answers,
  // which need no notice; a sign-in the daemon ended while the browser was
  // out says so.
  const signIn = (id: string) =>
    act('login', async () => {
      const stop = new AbortController();
      let login: string | null = null;
      let ended = false;
      const unsubscribe = subscribe((event) => {
        if (event.type === 'login.ended' && event.login === login) {
          ended = true;
          stop.abort();
        }
      });
      setSigning(stop);
      try {
        await browserSignIn(async (redirectUri) => {
          const started = await client.connectors.login(id, redirectUri).catch((e: unknown) => {
            if (e instanceof ClientError && e.message === 'the sign-in card was declined or closed')
              return null;
            throw e;
          });
          if (!started || started.kind === 'device') return null;
          login = started.loginId;
          return {
            address: started.authorizationUrl,
            finish: (callback) => client.connectors.finishLogin(started.loginId, callback),
          };
        }, stop.signal);
        if (ended)
          throw new Error('The sign-in ended before the browser came back. Sign in again.');
      } finally {
        unsubscribe();
        setSigning(null);
      }
    });

  const install = () =>
    act('install', async () => {
      if (draft.kind === 'http') {
        const name = draft.name.trim();
        const id = idOf(name);
        if (!id) throw new Error('Give the connector a name with a letter or a digit in it.');
        if (connectors?.some((x) => x.config.id === id))
          throw new Error(`A connector named ${name} is installed already.`);
        const info = await client.connectors.add({
          id,
          name,
          transport: { kind: 'http', url: draft.url.trim() },
          enabled: true,
        });
        setDraft(EMPTY);
        onOpen(info.config.id);
        return;
      }
      if (!draft.folder) throw new Error('Choose the folder that holds the connector’s app.json.');
      const info = await client.connectors.addFolder(draft.folder);
      setDraft(EMPTY);
      onOpen(info.config.id);
    });

  const noticeLine = notice && <SettingsNote tone="bad">{notice}</SettingsNote>;
  if (!connectors) return noticeLine || null;

  const c = connectors.find((x) => x.config.id === openId);
  if (c) {
    const id = c.config.id;
    const transport = c.config.transport;
    const accepted = c.tools.filter((t) => t.pinned);
    const pending = c.tools.filter((t) => !t.pinned && !t.off);
    const used = usedBy(c, apps);
    const card = asks.find((a) => a.kind === 'connector.login' && a.facts.connector === id)?.facts;
    const device =
      card?.userCode && card.verificationUri
        ? { userCode: card.userCode, verificationUri: card.verificationUri }
        : null;
    return (
      <>
        <SettingsHeader
          plate={
            <span className="hs-settings-plate">
              <ConnectorMark connector={c} size={34} />
            </span>
          }
          name={c.config.name}
          sub={<ServerStateWord state={c.state} />}
        />
        {noticeLine}
        {c.error && <SettingsNote tone="bad">{c.error}</SettingsNote>}
        {c.registryChanged && (
          <SettingsCard>
            <InfoRow
              id="reinstall"
              title="The Marketplace lists a new version"
              value={
                <Button
                  variant="primary"
                  disabled={busy !== null}
                  onClick={() =>
                    void act('reinstall', async () => {
                      const { entries } = await client.market.list();
                      const entry = entries.find((e) => e.id === id);
                      if (!entry || entry.kind === 'theme') {
                        throw new Error('The Marketplace no longer lists this connector.');
                      }
                      setUpdate({ entry, entries });
                    })
                  }
                >
                  {label('reinstall', 'Update')}
                </Button>
              }
            />
            {update && (
              <InstallConfirm
                entry={update.entry}
                entries={update.entries}
                installed={(e) =>
                  apps.some((a) => a.id === e.id) || connectors.some((x) => x.config.id === e.id)
                }
                updateTo={update.entry.version}
                onConfirm={(recommends) => {
                  setUpdate(null);
                  void act('reinstall', () => client.market.install(id, recommends));
                }}
                onCancel={() => setUpdate(null)}
              />
            )}
          </SettingsCard>
        )}
        {device && (
          <SettingsCard>
            <InfoRow
              title={
                <>
                  Enter the code <Mono>{device.userCode}</Mono> on the sign-in page
                </>
              }
              sub={device.verificationUri}
              value={
                <Button
                  variant="primary"
                  onClick={() => void window.hearthscale.openExternal(device.verificationUri)}
                >
                  Open the page
                </Button>
              }
            />
          </SettingsCard>
        )}

        <SettingsSection>Information</SettingsSection>
        <SettingsCard>
          {transport.kind === 'stdio' ? (
            <>
              <FactRow label="Runs" value="On this computer, in an environment of its own" />
              <FactRow
                label="Can reach"
                value={c.config.endpoints?.join(', ') || 'Nothing outside this computer'}
              />
            </>
          ) : (
            <FactRow label="Address" value={<Mono>{transport.url}</Mono>} />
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

        {transport.kind === 'stdio' && (
          <SecretsSection
            of="connectors"
            id={id}
            busy={busy !== null}
            act={(work) => act('secrets', work)}
          />
        )}

        <SettingsSection>Tools</SettingsSection>
        <SettingsCard>
          {c.tools.length === 0 && <SettingsNote>This connector serves no tools.</SettingsNote>}
          {c.tools.map((t) => (
            <ToggleRow
              key={t.name}
              id={`tool-${t.name}`}
              title={t.name}
              sub={[t.description, !t.mutating && 'Read only.'].filter(Boolean).join(' ')}
              on={t.pinned}
              onFlip={() =>
                void act('tool', async () => {
                  await client.connectors.setToolOn(id, t.name, !t.pinned);
                  settingChanged({ setting: 'connector_tool', value: !t.pinned });
                })
              }
            />
          ))}
        </SettingsCard>

        <SettingsSection>Apps</SettingsSection>
        <SettingsCard>
          {apps.length === 0 && <SettingsNote>No app is installed.</SettingsNote>}
          {apps.map((a) => {
            const attached = c.bindings.some((b) => b.app === a.id);
            return (
              <ToggleRow
                key={a.id}
                id={`app-${a.id}`}
                title={a.manifest.name}
                on={attached}
                onFlip={() =>
                  void act('attach', async () => {
                    await (attached
                      ? client.connectors.detach(id, a.id)
                      : client.connectors.attach(id, a.id));
                    settingChanged({ setting: 'connector_attached', value: !attached });
                  })
                }
              />
            );
          })}
        </SettingsCard>

        <div className="hs-settings-management">
          {(c.state === 'disabled' || c.state === 'failed' || c.state === 'unavailable') && (
            <Button
              variant="primary"
              disabled={busy !== null}
              onClick={() => void act('reconnect', () => client.connectors.reconnect(id))}
            >
              {label('reconnect', c.state === 'disabled' ? 'Connect' : 'Reconnect')}
            </Button>
          )}
          {pending.length > 0 && (
            <Button
              disabled={busy !== null}
              onClick={() => void act('review', () => client.connectors.review(id))}
            >
              {label('review', 'Review new tools')}
            </Button>
          )}
          {transport.kind === 'http' &&
            (c.state === 'needs_auth' || c.state === 'needs_client_registration') && (
              <Button variant="primary" disabled={busy !== null} onClick={() => void signIn(id)}>
                {label('login', 'Sign in')}
              </Button>
            )}
          {signing && <Button onClick={() => signing.abort()}>Cancel sign-in</Button>}
          {transport.kind === 'http' && c.state === 'connected' && (
            <Button
              disabled={busy !== null}
              onClick={() =>
                void act('logout', async () => setNotice(await client.connectors.logout(id)))
              }
            >
              {label('logout', 'Sign out')}
            </Button>
          )}
          {c.state !== 'disabled' && (
            <Button
              disabled={busy !== null}
              onClick={() => void act('disconnect', () => client.connectors.disconnect(id))}
            >
              {label('disconnect', 'Disconnect')}
            </Button>
          )}
          <Button
            variant="danger"
            icon={<TrashGlyph size={13} />}
            disabled={busy !== null}
            onClick={() => setRemoving(true)}
          >
            {label('remove', 'Remove')}
          </Button>
        </div>
        {removing && (
          <ShellConfirm
            title={`Remove ${c.config.name}?`}
            body="Its tools leave every app it is attached to, it is signed out, and the secrets it keeps in this computer's keychain are deleted."
            action="Remove"
            onConfirm={() => {
              setRemoving(false);
              void act('remove', async () => {
                const unrevoked = await client.connectors.remove(id);
                onOpen(null);
                setNotice(unrevoked);
              });
            }}
            onCancel={() => setRemoving(false)}
          />
        )}
      </>
    );
  }

  const ready = draft.kind === 'http' ? draft.name.trim() && draft.url.trim() : draft.folder;
  return (
    <>
      <SettingsSection first>Connectors</SettingsSection>
      {noticeLine}
      <SettingsCard>
        {connectors.length === 0 && <SettingsNote>Nothing installed yet.</SettingsNote>}
        {connectors.map((c) => {
          const used = usedBy(c, apps);
          const accepted = c.tools.filter((t) => t.pinned).length;
          return (
            <LinkRow
              key={c.config.id}
              id={`c-${c.config.id}`}
              mark={<ConnectorMark connector={c} size={28} />}
              title={c.config.name}
              sub={
                <>
                  {plural(accepted, 'tool')},{' '}
                  {used.length ? (
                    `used by ${used.join(', ')}`
                  ) : (
                    <span className="hs-connector-unattached">not attached to any app</span>
                  )}
                </>
              }
              value={<ServerStateWord state={c.state} />}
              onOpen={() => onOpen(c.config.id)}
            />
          );
        })}
      </SettingsCard>

      <AccountsSection apps={apps} />

      <SettingsSection>Install a connector</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="install"
          title="Connect to"
          help="A server address for a connector that runs online, or a folder on this computer that holds a connector’s app.json."
          value={
            <SettingsSelect
              label="Connect to"
              value={draft.kind}
              options={[
                { value: 'http', label: 'A server address' },
                { value: 'folder', label: 'A folder on this computer' },
              ]}
              onPick={(kind) => setDraft({ ...EMPTY, kind })}
              minWidth={220}
            />
          }
        />
        {draft.kind === 'http' ? (
          <>
            <InfoRow
              title="Name"
              sub="What Hearthscale calls the connector."
              value={
                <TextInput
                  aria-label="Name"
                  placeholder="Gmail"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              }
            />
            <InfoRow
              title="Address"
              sub="The server's address, as its publisher gives it."
              value={
                <TextInput
                  aria-label="Address"
                  placeholder="https://mcp.example.com/mcp"
                  value={draft.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                />
              }
            />
          </>
        ) : (
          <>
            <InfoRow
              title="Folder"
              sub={draft.folder ?? 'The folder that holds the connector’s app.json.'}
              value={
                <Button
                  onClick={() =>
                    void window.hearthscale
                      .pickFolder()
                      .then((folder) => folder && setDraft((d) => ({ ...d, folder })))
                  }
                >
                  Choose folder
                </Button>
              }
            />
          </>
        )}
        <SettingsActions>
          <Button
            variant="primary"
            disabled={busy !== null || !ready}
            onClick={() => void install()}
          >
            {label('install', 'Install')}
          </Button>
        </SettingsActions>
      </SettingsCard>
    </>
  );
}

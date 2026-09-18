/**
 * Providers: every place tokens can come from, the keys that reach them,
 * and the two role defaults. Read-write for what the user brought — a
 * cloud endpoint, a runtime they installed, a subscription they signed
 * into — and read-only about this machine's engine, whose models, loads
 * and quantisations belong to the engine's own dashboard.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type {
  AccountDirectory,
  InferenceCatalog,
  ModelCard,
  ProviderStatus,
} from '@hearthscale/contract';
import {
  BrandMark,
  brandOfHost,
  CloudGlyph,
  HelpTip,
  InfoRow,
  NetworkGlyph,
  ServerGlyph,
  SettingsButton,
  SettingsSection,
  SettingsCard,
  SettingsSelect,
  ToggleRow,
  TrashGlyph,
} from '@hearthscale/ui';
import {
  addComputer,
  checkProvider,
  createProvider,
  deleteProvider,
  getAccountDirectory,
  listProviders,
  patchProvider,
  setInferenceRole,
  type ProviderDraft,
} from '../../../api.ts';
import { usePlatformEvent } from '../../../events.ts';
import { docsTarget, type DocsTarget } from '../../docs/targets.ts';

const STATUS_WORDS: Record<ProviderStatus['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  'not-installed': 'Not installed',
  error: 'Not usable',
};

const note: CSSProperties = { fontSize: 'var(--fs-sm)', color: 'var(--mut)' };

const KEY_HELP =
  'The key goes to this computer’s keychain, never to a file, and is never read back out.';

type ServerStatus = Awaited<ReturnType<typeof window.hearthscale.serverStatus>>;

/** A provider's own words, marked as text someone else wrote. */
function quoted(message: string): string {
  return `“${message}”`;
}

/** A provider's name behind its mark: this computer's engine and a paired
 *  one wear the place they run at, a runtime or a subscription its own
 *  logo, and a cloud endpoint the vendor its host names or else a cloud. */
function marked(p: ProviderStatus, label: string = p.label): ReactNode {
  const mark =
    p.kind === 'hearthd' ? (
      p.removable ? (
        <NetworkGlyph size={16} style={{ color: 'var(--mut)' }} />
      ) : (
        <ServerGlyph size={16} style={{ color: 'var(--mut)' }} />
      )
    ) : p.kind === 'openai-compatible' ? (
      (() => {
        const brand = p.baseUrl ? brandOfHost(p.baseUrl) : null;
        return brand ? (
          <BrandMark brand={brand} size={16} />
        ) : (
          <CloudGlyph size={16} style={{ color: 'var(--mut)' }} />
        );
      })()
    ) : (
      <BrandMark brand={p.kind} size={16} />
    );
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      {mark}
      {label}
    </span>
  );
}

/** What one row states: its status, and how many models it serves. */
function value(provider: ProviderStatus): string {
  const models = `${provider.modelCount} model${provider.modelCount === 1 ? '' : 's'}`;
  return `${STATUS_WORDS[provider.status]} · ${models}`;
}

/** A row whose value is an editable field. The draft commits on Enter and
 *  on leaving the field, so a half-typed URL never reaches the daemon. */
function FieldRow({
  id,
  title,
  help,
  text,
  placeholder,
  password,
  onCommit,
}: {
  id: string;
  title: string;
  help?: string;
  text: string;
  placeholder: string;
  password?: boolean;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const commit = () => {
    if (draft !== text) onCommit(draft);
  };
  return (
    <div
      className="hs-setrow"
      data-row={id}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '9px 18px' }}
    >
      <span style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{title}</span>
        {help && <HelpTip text={help} />}
      </span>
      <input
        className="hs-in hs-provider-field"
        style={{ width: 280 }}
        {...(password && { type: 'password' })}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </div>
  );
}

/** The buttons under one record's fields: the foot of the record's card. */
function RowActions({ children }: { children: ReactNode }) {
  return (
    <div className="hs-setrow" style={{ display: 'flex', gap: 8, padding: '10px 18px' }}>
      {children}
    </div>
  );
}

export function ProvidersPage({
  catalog,
  onDocs,
}: {
  catalog: InferenceCatalog | null;
  onDocs: (target: DocsTarget) => void;
}) {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ProviderDraft>({
    kind: 'openai-compatible',
    label: '',
    baseUrl: '',
    key: '',
    tools: true,
    vision: false,
  });

  const load = () =>
    void listProviders()
      .then(setProviders)
      .catch(() => {});
  useEffect(load, []);
  usePlatformEvent('provider/changed', load);

  /** One write, whose refusal is the daemon's own sentence. */
  const act = (run: () => Promise<unknown>) => {
    setFailure(null);
    void run()
      .then(load)
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)));
  };
  const patch = (id: string, body: Parameters<typeof patchProvider>[1]) =>
    act(() => patchProvider(id, body));

  // This machine's own engine: the one `hearthd` record whose models run
  // here. Every other row is a provider reached across a boundary.
  const device = providers.find((p) => p.kind === 'hearthd' && !p.removable);
  const computers = providers.filter((p) => p.kind === 'hearthd' && p.removable);
  const runtimes = providers.filter((p) => p.kind === 'ollama' || p.kind === 'lmstudio');
  const subscriptions = providers.filter((p) => p.kind === 'codex');
  const cloud = providers.filter((p) => p.kind === 'openai-compatible');

  // Why the client is not supervising an engine, which the engine's own
  // record cannot say: the port is held by another program, or the restart
  // cap stopped it.
  const [server, setServer] = useState<ServerStatus | null>(null);
  const readServer = () =>
    void window.hearthscale
      .serverStatus()
      .then(setServer)
      .catch(() => {});
  useEffect(() => {
    readServer();
    const timer = setInterval(readServer, 2000);
    return () => clearInterval(timer);
  }, []);

  // The account's computers, read while the control is open and never
  // cached. The list leaves out every computer an existing record already
  // names — this computer's own engine included, because the derived
  // `hearthd` record names it.
  const [offering, setOffering] = useState(false);
  const [listing, setListing] = useState<AccountDirectory | 'unlinked' | 'unavailable' | null>(
    null,
  );
  useEffect(() => {
    if (!offering) return;
    setListing(null);
    void getAccountDirectory().then(setListing);
  }, [offering]);
  const served = new Set(providers.map((p) => p.endpointId).filter(Boolean));
  const offered =
    typeof listing === 'object' && listing
      ? listing.devices.filter((d) => d.kind === 'inference' && !served.has(d.endpointId))
      : [];

  const stopped = server?.stopped;
  const supervision = server?.conflict
    ? server.conflict
    : stopped
      ? `Stopped after five restarts · exit code ${stopped.exitCode ?? 'none'} · ${stopped.lastLine}`
      : null;
  const sub = supervision ?? (device?.message ? quoted(device.message) : null);

  const providerLabel = (id: string) => providers.find((p) => p.id === id)?.label ?? id;
  const chatCards = (catalog?.models ?? []).filter((m) => m.kind === 'chat');
  const cardOption = (card: ModelCard) => ({
    value: card.id,
    label: card.name,
    sub: card.contextTokens
      ? providerLabel(card.provider)
      : `${providerLabel(card.provider)} · no context window`,
    ...(card.contextTokens === undefined && { disabled: true }),
  });

  const checkButton = (p: ProviderStatus) => (
    <SettingsButton label="Check again" onClick={() => act(() => checkProvider(p.id))} />
  );

  const keyRow = (p: ProviderStatus) => (
    <FieldRow
      id={`${p.id}-key`}
      title="Key"
      help={KEY_HELP}
      text=""
      password
      placeholder={p.hasKey ? 'Stored — type to replace, Enter to save' : 'Not set'}
      onCommit={(text) => patch(p.id, { key: text })}
    />
  );

  const windowRow = (p: ProviderStatus) => (
    <FieldRow
      id={`${p.id}-window`}
      title="Context window"
      help="Used only for models this provider does not report a window for."
      text={p.contextTokens ? String(p.contextTokens) : ''}
      placeholder="Not set"
      onCommit={(text) => patch(p.id, { contextTokens: Number(text) })}
    />
  );

  const addProvider = (
    <>
      <InfoRow
        title="Add provider"
        value={
          <SettingsButton
            label={adding ? 'Cancel' : 'Add provider'}
            onClick={() => setAdding(!adding)}
          />
        }
      />
      {adding && (
        <div className="hs-provider-box" data-row="add">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="hs-in hs-provider-field"
              style={{ width: 160 }}
              placeholder="label (e.g. OpenRouter)"
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            />
            <input
              className="hs-in hs-provider-field"
              style={{ flex: 1 }}
              placeholder="https://openrouter.ai/api/v1"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="hs-in hs-provider-field"
              type="password"
              style={{ flex: 1 }}
              placeholder="key — goes to the OS keychain, never a file"
              value={draft.key ?? ''}
              onChange={(e) => setDraft({ ...draft, key: e.target.value })}
            />
            <input
              className="hs-in hs-provider-field"
              style={{ width: 160 }}
              placeholder="context window"
              value={draft.contextTokens ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  ...(e.target.value
                    ? { contextTokens: Number(e.target.value) }
                    : { contextTokens: undefined }),
                })
              }
            />
          </div>
          <ToggleRow
            id="add-tools"
            title="Takes tool definitions"
            on={draft.tools ?? false}
            onFlip={() => setDraft({ ...draft, tools: !draft.tools })}
          />
          <ToggleRow
            id="add-vision"
            title="Takes images"
            on={draft.vision ?? false}
            onFlip={() => setDraft({ ...draft, vision: !draft.vision })}
          />
          <SettingsButton
            strong
            label="Add"
            onClick={() => {
              if (!draft.label.trim() || !draft.baseUrl.trim()) return;
              act(() =>
                createProvider(draft).then(() => {
                  setAdding(false);
                  setDraft({
                    kind: 'openai-compatible',
                    label: '',
                    baseUrl: '',
                    key: '',
                    tools: true,
                    vision: false,
                  });
                }),
              );
            }}
          />
        </div>
      )}
    </>
  );

  return (
    <>
      {failure && (
        <div style={{ padding: '0 18px 10px', fontSize: 'var(--fs-sm)', color: 'var(--bad)' }}>
          {failure}
        </div>
      )}

      <SettingsSection first>This device</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="device"
          title={device ? marked(device, 'This device') : 'This device'}
          help="The models this computer runs itself, and what a turn uses when an app asks for a kind of model instead of naming one."
          helpOpen={() => onDocs(docsTarget('providers', 'device'))}
          value={device ? value(device) : 'Not reachable'}
          {...(sub && { sub })}
        />
        {stopped && (
          <RowActions>
            <SettingsButton
              label="Retry"
              onClick={() => void window.hearthscale.serverRetry().then(readServer)}
            />
          </RowActions>
        )}

        <InfoRow
          title="Add a computer"
          sub="Adding a computer publishes this computer’s address to iroh’s directory, so the two can find each other."
          value={
            <SettingsButton
              label={offering ? 'Cancel' : 'Add a computer'}
              onClick={() => setOffering(!offering)}
            />
          }
        />
        {offering && (
          <div className="hs-provider-box" data-row="add-computer">
            {listing === null && <span style={note}>Reading your computers…</span>}
            {listing === 'unlinked' && (
              <span style={note}>
                Sign in from the profile mark to list the computers on your account.
              </span>
            )}
            {listing === 'unavailable' && (
              <span style={note}>Your computers are not available right now.</span>
            )}
            {typeof listing === 'object' && listing !== null && offered.length === 0 && (
              <span style={note}>
                Every computer on this account already serves models on this one.
              </span>
            )}
            {offered.map((d) => (
              <div
                key={d.endpointId}
                data-row={`computer-${d.endpointId.slice(0, 8)}`}
                style={{ display: 'flex', alignItems: 'center', gap: 14 }}
              >
                <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                  {d.name}
                </span>
                <SettingsButton
                  strong
                  label="Add"
                  onClick={() =>
                    act(() => addComputer(d.endpointId, d.name).then(() => setOffering(false)))
                  }
                />
              </div>
            ))}
          </div>
        )}
      </SettingsCard>
      {computers.length > 0 && (
        <>
          <SettingsSection>Other computers</SettingsSection>
          <SettingsCard>
            {computers.map((p) => (
              <div key={p.id}>
                <InfoRow
                  id={p.id}
                  title={marked(p)}
                  // A machine approves this computer where an endpoint signs
                  // one in, and the sentence under the row is this client's
                  // own about that machine rather than the machine's words.
                  value={p.status === 'unauthenticated' ? 'Not approved' : value(p)}
                  {...(p.message && { sub: p.message })}
                />
                <RowActions>
                  {checkButton(p)}
                  <SettingsButton
                    danger
                    icon={<TrashGlyph size={13} />}
                    label="Detach"
                    onClick={() => act(() => deleteProvider(p.id))}
                  />
                </RowActions>
              </div>
            ))}
          </SettingsCard>
        </>
      )}

      {runtimes.length > 0 && (
        <>
          <SettingsSection>Runtimes on this device or network</SettingsSection>
          <SettingsCard>
            <div className="hs-settings-note">
              Hearthscale lists and uses another runtime’s models. It never installs, starts, stops
              or loads anything inside it.
            </div>
            {runtimes.map((p) => (
              <div key={p.id}>
                <InfoRow
                  id={p.id}
                  title={marked(p)}
                  value={value(p)}
                  {...(p.message && { sub: quoted(p.message) })}
                />
                <FieldRow
                  id={`${p.id}-url`}
                  title="Base URL"
                  text={p.baseUrl ?? ''}
                  placeholder="http://127.0.0.1:11434"
                  onCommit={(text) => patch(p.id, { baseUrl: text })}
                />
                {keyRow(p)}
                {windowRow(p)}
                <RowActions>{checkButton(p)}</RowActions>
              </div>
            ))}
            {subscriptions.length === 0 && cloud.length === 0 && addProvider}
          </SettingsCard>
        </>
      )}

      {subscriptions.length > 0 && (
        <>
          <SettingsSection>Subscriptions</SettingsSection>
          <SettingsCard>
            {subscriptions.map((p) => (
              <div key={p.id}>
                <InfoRow
                  id={p.id}
                  title={marked(p)}
                  value={
                    p.account ? `${p.account.email} · ${p.account.plan}` : STATUS_WORDS[p.status]
                  }
                  {...(p.message && { sub: quoted(p.message) })}
                />
                {(p.status === 'not-installed' || p.binPath) && (
                  <FieldRow
                    id={`${p.id}-bin`}
                    title="Choose binary"
                    help="An absolute path, for a daemon that did not inherit the login shell’s PATH."
                    text={p.binPath ?? ''}
                    placeholder="/opt/homebrew/bin/codex"
                    onCommit={(text) => patch(p.id, { binPath: text })}
                  />
                )}
                {windowRow(p)}
                <RowActions>{checkButton(p)}</RowActions>
              </div>
            ))}
            {cloud.length === 0 && addProvider}
          </SettingsCard>
        </>
      )}

      {cloud.length > 0 && (
        <>
          <SettingsSection>Cloud</SettingsSection>
          <SettingsCard>
            {cloud.map((p) => (
              <div key={p.id}>
                <InfoRow
                  id={p.id}
                  title={marked(p)}
                  value={value(p)}
                  {...(p.message && { sub: quoted(p.message) })}
                />
                <FieldRow
                  id={`${p.id}-url`}
                  title="Base URL"
                  text={p.baseUrl ?? ''}
                  placeholder="https://api.example.com/v1"
                  onCommit={(text) => patch(p.id, { baseUrl: text })}
                />
                {keyRow(p)}
                {windowRow(p)}
                <ToggleRow
                  id={`${p.id}-tools`}
                  title="Takes tool definitions"
                  on={p.tools ?? false}
                  onFlip={() => patch(p.id, { tools: !p.tools })}
                />
                <ToggleRow
                  id={`${p.id}-vision`}
                  title="Takes images"
                  on={p.vision ?? false}
                  onFlip={() => patch(p.id, { vision: !p.vision })}
                />
                <RowActions>
                  {checkButton(p)}
                  <SettingsButton
                    danger
                    icon={<TrashGlyph size={13} />}
                    label="Remove"
                    onClick={() => act(() => deleteProvider(p.id))}
                  />
                </RowActions>
              </div>
            ))}
            {addProvider}
          </SettingsCard>
        </>
      )}

      {runtimes.length === 0 && subscriptions.length === 0 && cloud.length === 0 && (
        <>
          <SettingsSection>Providers</SettingsSection>
          <SettingsCard>{addProvider}</SettingsCard>
        </>
      )}

      <SettingsSection>Defaults</SettingsSection>
      <InfoRow
        id="role-chat"
        title="Chat model"
        help="What every app runs on unless its own settings page names another model."
        value={
          <SettingsSelect
            value={catalog?.roles.chat ?? ''}
            options={[{ value: '', label: 'Automatic' }, ...chatCards.map(cardOption)]}
            onPick={(model) => act(() => setInferenceRole('chat', model || null))}
            minWidth={240}
          />
        }
      />
      <InfoRow
        id="role-utility"
        title="Utility model"
        help="What folds a long session and names it."
        value={
          <SettingsSelect
            value={catalog?.roles.utility ?? ''}
            placeholder="Choose a model"
            options={chatCards.map(cardOption)}
            onPick={(model) => act(() => setInferenceRole('utility', model))}
            minWidth={240}
          />
        }
      />
    </>
  );
}

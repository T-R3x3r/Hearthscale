/**
 * Providers: every place model cards come from, the keys that reach them,
 * and the card each kind of work runs on. Read-write for what the person
 * brought, a cloud endpoint, a runtime they installed, a Server on their
 * account, and read-only about this device's own Server, whose models,
 * loads and quantisations belong to the Server's own window. Every fact
 * comes from the daemon; a change is one call on the client and the page
 * redraws on `provider.changed`.
 */
import { useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type {
  AccountDirectory,
  ModelCard,
  ModelKind,
  ModelsAnswer,
  NewProvider,
  ProviderPatch,
  ProviderSummary,
} from '@hearthscale/contract';
import {
  BrandMark,
  brandOfHost,
  CloudGlyph,
  HelpTip,
  InfoRow,
  LaptopGlyph,
  NetworkGlyph,
  PersonGlyph,
  SettingsButton,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  TrashGlyph,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';

const STATUS_WORDS: Record<ProviderSummary['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  error: 'Not usable',
};

/** The roles in the order the page lists them, with what each is for. */
const ROLES: { kind: ModelKind | 'utility'; title: string; help: string }[] = [
  {
    kind: 'chat',
    title: 'Chat model',
    help: 'What every app runs on unless its own settings name another model.',
  },
  {
    kind: 'utility',
    title: 'Utility model',
    help: 'What folds a long session, names it and reviews commands.',
  },
  {
    kind: 'image',
    title: 'Image model',
    help: 'What draws a picture an app or an agent asks for.',
  },
  { kind: 'speech', title: 'Speech model', help: 'What reads text aloud.' },
  { kind: 'transcription', title: 'Transcription model', help: 'What writes down speech.' },
  { kind: 'music', title: 'Music model', help: 'What composes from a description.' },
  { kind: 'embedding', title: 'Embedding model', help: 'What turns text into vectors for search.' },
];

const KEY_HELP =
  'The key goes to this computer’s keychain, never to a file, and is never read back out.';

type ServerStatus = Awaited<ReturnType<typeof window.hearthscale.serverStatus>>;

/** A provider's own words, marked as text someone else wrote. */
const quoted = (message: string): string => `“${message}”`;

/** A provider's name behind its mark: this device's Server and a paired
 *  one wear the place they run at, a runtime or a cloud endpoint the
 *  vendor its host names, or else a cloud. */
function marked(p: ProviderSummary, label: string = p.label): ReactNode {
  const brand = p.baseUrl ? brandOfHost(p.baseUrl) : null;
  const mark =
    p.kind === 'hearthd' ? (
      p.remote ? (
        <NetworkGlyph size={16} style={{ color: 'var(--mut)' }} />
      ) : (
        <LaptopGlyph size={16} style={{ color: 'var(--mut)' }} />
      )
    ) : brand ? (
      <BrandMark brand={brand} size={16} />
    ) : (
      <CloudGlyph size={16} style={{ color: 'var(--mut)' }} />
    );
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      {mark}
      {label}
    </span>
  );
}

/** What one row states: its status, and how many cards it serves. */
function value(provider: ProviderSummary, cards: ModelCard[]): string {
  const count = cards.filter((c) => c.provider === provider.id).length;
  return `${STATUS_WORDS[provider.status]} · ${count} model${count === 1 ? '' : 's'}`;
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
      <SettingsInput
        className="hs-provider-field"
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

const EMPTY_DRAFT: NewProvider = {
  kind: 'openai-compatible',
  label: '',
  baseUrl: '',
  key: '',
  tools: true,
  vision: false,
};

export function ProvidersPage() {
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [models, setModels] = useState<ModelsAnswer | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<NewProvider>(EMPTY_DRAFT);

  const load = useCallback(() => {
    void client.providers
      .list()
      .then(setProviders)
      .catch(() => {});
    void client.models
      .list()
      .then(setModels)
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  const subscribe = useContext(PlatformEvents);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'provider.changed') load();
      }),
    [subscribe, load],
  );

  /** One write, whose refusal is the daemon's own sentence. */
  const act = (run: () => Promise<unknown>) => {
    setFailure(null);
    void run()
      .then(load)
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)));
  };
  const patch = (id: string, body: ProviderPatch) => act(() => client.providers.update(id, body));

  const cards = models?.cards ?? [];
  const device = providers.find((p) => p.kind === 'hearthd' && !p.remote);
  const computers = providers.filter((p) => p.kind === 'hearthd' && p.remote);
  const runtimes = providers.filter((p) => p.kind === 'ollama' || p.kind === 'lmstudio');
  const cloud = providers.filter((p) => p.kind === 'openai-compatible');

  // Why the client is not supervising an engine, which the engine's own
  // record cannot say: the port is held by another program, or the
  // restart cap stopped it.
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
  const stopped = server?.stopped;
  const supervision = server?.conflict
    ? server.conflict
    : stopped
      ? `Server stopped · exit code ${stopped.exitCode ?? 'none'} · ${stopped.lastLine}`
      : null;
  const deviceSub = supervision ?? (device?.message ? quoted(device.message) : null);

  // The account's computers, read while the control is open and never
  // cached. The list leaves out every computer a record already names,
  // this device's own Server included.
  const [offering, setOffering] = useState(false);
  const [listing, setListing] = useState<AccountDirectory | 'unlinked' | 'unavailable' | null>(
    null,
  );
  const [linking, setLinking] = useState<string | null>(null);
  const readListing = useCallback(() => {
    setListing(null);
    void client.account
      .state()
      .then(async (state) => {
        setLinking(state.linking);
        if (!state.linked) {
          setListing('unlinked');
          return;
        }
        setListing(await client.account.directory().catch(() => 'unavailable' as const));
      })
      .catch(() => setListing('unavailable'));
  }, []);
  useEffect(() => {
    if (offering) readListing();
  }, [offering, readListing]);
  // The approval happens in a browser and raises nothing here, so the
  // listing is read again while a link is in flight.
  useEffect(() => {
    if (!linking || !offering) return;
    const timer = setInterval(readListing, 2000);
    return () => clearInterval(timer);
  }, [linking, offering, readListing]);
  const served = new Set(
    providers.map((p) => p.remote?.endpointId ?? p.endpointId).filter(Boolean),
  );
  const offered =
    typeof listing === 'object' && listing
      ? listing.devices.filter((d) => d.kind === 'inference' && !served.has(d.endpointId))
      : [];
  const signIn = () =>
    act(async () => {
      const { linking } = await client.account.link();
      setLinking(linking);
      await window.hearthscale.openExternal(linking);
    });

  const providerLabel = (id: string) => providers.find((p) => p.id === id)?.label ?? id;
  // A chat card without a window is listed and cannot run; a card of any
  // other kind needs none.
  const cardOption = (card: ModelCard) => {
    const windowless = card.kind === 'chat' && card.contextTokens === undefined;
    return {
      value: card.id,
      label: card.label,
      sub: windowless
        ? `${providerLabel(card.provider)} · no context window`
        : card.state === 'ready'
          ? providerLabel(card.provider)
          : `${providerLabel(card.provider)} · ${card.state}`,
      ...((windowless || card.state !== 'ready') && { disabled: true }),
    };
  };

  const checkButton = (p: ProviderSummary) => (
    <SettingsButton label="Check again" onClick={() => act(() => client.providers.check(p.id))} />
  );
  const keyRow = (p: ProviderSummary) => (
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
  const windowRow = (p: ProviderSummary) => (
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
        id="add"
        title="Add provider"
        value={
          <SettingsButton
            label={adding ? 'Cancel' : 'Add provider'}
            onClick={() => setAdding(!adding)}
          />
        }
      />
      {adding && (
        <div className="hs-provider-box" data-row="add-form">
          <div style={{ display: 'flex', gap: 8 }}>
            <SettingsInput
              className="hs-provider-field"
              style={{ width: 160 }}
              placeholder="label (e.g. OpenRouter)"
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            />
            <SettingsInput
              className="hs-provider-field"
              style={{ flex: 1 }}
              placeholder="https://openrouter.ai/api/v1"
              value={draft.baseUrl ?? ''}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <SettingsInput
              className="hs-provider-field"
              type="password"
              style={{ flex: 1 }}
              placeholder="key — goes to the OS keychain, never a file"
              value={draft.key ?? ''}
              onChange={(e) => setDraft({ ...draft, key: e.target.value })}
            />
            <SettingsInput
              className="hs-provider-field"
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
              if (!draft.label.trim() || !draft.baseUrl?.trim()) return;
              act(() =>
                client.providers.create(draft).then(() => {
                  setAdding(false);
                  setDraft(EMPTY_DRAFT);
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
        <p className="hs-settings-note hs-model-error" role="alert">
          {failure}
        </p>
      )}

      <SettingsSection first>This device</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="device"
          title={device ? marked(device, 'This device') : 'This device'}
          help="The models this computer runs itself, and what a turn uses when an app asks for a kind of model instead of naming one."
          value={device ? value(device, cards) : 'Not reachable'}
          {...(deviceSub && { sub: deviceSub })}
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
          id="add-computer"
          title="Add a computer"
          sub="A Server on your account serves its models to this computer once it approves it."
          value={
            <SettingsButton
              label={offering ? 'Cancel' : 'Add a computer'}
              onClick={() => setOffering(!offering)}
            />
          }
        />
        {offering && (
          <div className="hs-provider-box" data-row="add-computer-form">
            {listing === null && <span className="hs-settings-note">Reading your computers…</span>}
            {listing === 'unlinked' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                  {linking
                    ? 'Waiting for the approval in your browser…'
                    : 'Sign in to list the computers on your account.'}
                </span>
                <SettingsButton
                  icon={<PersonGlyph size={13} />}
                  label={linking ? 'Open the approval page' : 'Sign in'}
                  onClick={() =>
                    linking ? void window.hearthscale.openExternal(linking) : signIn()
                  }
                />
              </div>
            )}
            {listing === 'unavailable' && (
              <span className="hs-settings-note">Your computers are not available right now.</span>
            )}
            {typeof listing === 'object' && listing !== null && offered.length === 0 && (
              <span className="hs-settings-note">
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
                    act(() =>
                      client.providers
                        .create({
                          kind: 'hearthd',
                          label: d.name,
                          remote: { endpointId: d.endpointId, name: d.name },
                        })
                        .then(() => setOffering(false)),
                    )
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
                  // A Server approves this computer on its own window, so
                  // the sentence under the row is this client's own about
                  // that machine rather than the machine's words.
                  value={p.status === 'unauthenticated' ? 'Not approved' : value(p, cards)}
                  {...(p.message && { sub: p.message })}
                />
                <RowActions>
                  {checkButton(p)}
                  <SettingsButton
                    danger
                    icon={<TrashGlyph size={13} />}
                    label="Detach"
                    onClick={() => act(() => client.providers.remove(p.id))}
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
                  value={value(p, cards)}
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
                  value={value(p, cards)}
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
                    onClick={() => act(() => client.providers.remove(p.id))}
                  />
                </RowActions>
              </div>
            ))}
            {addProvider}
          </SettingsCard>
        </>
      )}

      {runtimes.length === 0 && cloud.length === 0 && (
        <>
          <SettingsSection>Providers</SettingsSection>
          <SettingsCard>{addProvider}</SettingsCard>
        </>
      )}

      <SettingsSection>Defaults</SettingsSection>
      <div data-row="roles">
        {ROLES.map((role) => {
          const wanted: ModelKind = role.kind === 'utility' ? 'chat' : role.kind;
          const options = cards.filter((c) => c.kind === wanted).map(cardOption);
          return (
            <InfoRow
              key={role.kind}
              id={`role-${role.kind}`}
              title={role.title}
              help={role.help}
              value={
                <SettingsSelect
                  value={models?.roles[role.kind] ?? ''}
                  options={[
                    { value: '', label: role.kind === 'utility' ? 'None' : 'Automatic' },
                    ...options,
                  ]}
                  onPick={(card) => act(() => client.models.setRole(role.kind, card || null))}
                  minWidth={240}
                />
              }
            />
          );
        })}
      </div>
    </>
  );
}

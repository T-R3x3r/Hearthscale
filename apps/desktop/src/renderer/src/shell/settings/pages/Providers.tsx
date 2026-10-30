/**
 * Providers: every place model cards come from, the keys that reach them,
 * and the card each kind of work runs on. Read-write for what the person
 * brought, a cloud endpoint, a runtime they installed, a Server on their
 * account, and read-only about this device's own Server, whose models,
 * loads and quantisations belong to the Server's own window, which a
 * model's row opens at that model. Every fact comes from the daemon; a
 * change is one call on the client and the page redraws on
 * `provider.changed`.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  isAuxiliaryRole,
  type AccountDirectory,
  type CatalogModel,
  type ModelCard,
  type ModelKind,
  type ModelsAnswer,
  type NewProvider,
  type ProviderPatch,
  type ProviderSummary,
  type RemoteServer,
} from '@hearthscale/contract';
import {
  BrandMark,
  Button,
  EndpointId,
  InfoRow,
  ListRow,
  ModelAvatar,
  PersonGlyph,
  ProviderMark,
  SettingsActions,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  TextInput,
  ToggleRow,
  TrashGlyph,
  brandOfHost,
  modelKindWords,
  percentWords,
  sizeWords,
  whereWords,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { withDirectory } from '../../account/directory.ts';
import { usePlatformEvent } from '../../../events.ts';
import { settingChanged } from '../../telemetry.ts';
import { plural, problemWords } from '../../words.ts';

const STATUS_WORDS: Record<ProviderSummary['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  error: 'Not usable',
  stopped: 'Installed, not running',
};

/** What a model of this device's library is doing, in words. */
function stateWords(row: CatalogModel): string {
  switch (row.state) {
    case 'resident':
      return 'Loaded';
    case 'loading':
      return 'Loading';
    case 'downloading':
      return row.progress && row.progress.totalBytes > 0
        ? `Downloading, ${percentWords(row.progress.receivedBytes / row.progress.totalBytes)}`
        : 'Downloading';
    case 'failed':
      return 'Failed';
    case 'unavailable':
      return 'Cannot run here';
    default:
      return 'On this computer';
  }
}

/** What the roles with words of their own are for. */
const ROLE_HELP: Partial<Record<ModelKind, string>> = {
  chat: 'What every app runs on unless its own settings name another model.',
  utility: 'What folds a long conversation, names it and reviews commands.',
  image: 'What draws a picture an app or an agent asks for.',
  speech: 'What reads text aloud.',
  transcription: 'What writes down speech.',
  music: 'What composes from a description.',
  embedding: 'What turns text into vectors for search.',
  rerank: 'What orders search results by how well they answer the query.',
};

/** What a role is for: its own words, or what runs the jobs of its kind. */
const roleHelp = (kind: ModelKind): string =>
  ROLE_HELP[kind] ?? `What runs the ${kind} jobs apps and agents ask for.`;

/** The roles in the order the page lists them: chat and utility, then
 *  every other kind the platform names a choice of. */
function rolesOf(models: ModelsAnswer | null): ModelKind[] {
  const others = Object.keys(models?.effective ?? {}).filter(
    (kind) => kind !== 'chat' && kind !== 'utility',
  );
  return ['chat', 'utility', ...others];
}

/** Services with an OpenAI-compatible interface, offered by name, each
 *  with the address it publishes for that interface. */
const SERVICES: { name: string; baseUrl: string }[] = [
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1' },
  { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1' },
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { name: 'xAI', baseUrl: 'https://api.x.ai/v1' },
  { name: 'Hugging Face', baseUrl: 'https://router.huggingface.co/v1' },
];
const ANOTHER = 'another';

const KEY_HELP = 'Kept in this computer’s keychain, never in a file, and never shown again.';

/** A provider's own words, marked as text someone else wrote. */
const quoted = (message: string): string => `“${message}”`;

/** A provider's name behind its mark. */
function marked(p: ProviderSummary, label: string = p.label): ReactNode {
  return (
    <span className="hs-provider-title">
      <ProviderMark provider={p} />
      {label}
    </span>
  );
}

/** What one row states: its status, and how many cards it serves. */
function value(provider: ProviderSummary, cards: ModelCard[]): string {
  if (provider.status === 'stopped') return STATUS_WORDS.stopped;
  const count = cards.filter((c) => c.provider === provider.id).length;
  return `${STATUS_WORDS[provider.status]}, ${plural(count, 'model')}`;
}

/** What a runtime's model is for and can do, in words. */
function cardWords(card: ModelCard): string {
  const facts = [
    modelKindWords(card.kind),
    ...(card.contextTokens ? [`${card.contextTokens.toLocaleString()} tokens`] : []),
    ...(card.tools ? ['tools'] : []),
    ...(card.vision ? ['pictures'] : []),
  ];
  return facts.join(', ');
}

/** A row whose value is an editable field. The draft commits on Enter and
 *  on leaving the field, so a half-typed URL never reaches the daemon. A
 *  number cannot be unset: a number field left empty shows the stored
 *  number again. */
function FieldRow({
  id,
  title,
  help,
  text,
  placeholder,
  variant = 'text',
  onCommit,
}: {
  id: string;
  title: string;
  help?: string;
  text: string;
  placeholder: string;
  variant?: 'text' | 'number' | 'password';
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const commit = () => {
    if (variant === 'number' && draft === '') setDraft(text);
    else if (draft !== text) onCommit(draft);
  };
  return (
    <InfoRow
      id={id}
      title={title}
      {...(help && { help })}
      value={
        <TextInput
          variant={variant}
          aria-label={title}
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
        />
      }
    />
  );
}

/** The add form's fields: the service picked by name, and the record. */
type Draft = NewProvider & { service: string };

const EMPTY_DRAFT: Draft = {
  service: '',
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
  const [library, setLibrary] = useState<CatalogModel[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  const load = useCallback(() => {
    void client.providers
      .list()
      .then(setProviders)
      .catch(() => {});
    void client.models
      .list()
      .then(setModels)
      .catch(() => {});
    void client.models
      .device()
      .then((catalog) => setLibrary(catalog.models))
      .catch(() => setLibrary([]));
  }, []);
  useEffect(load, [load]);
  usePlatformEvent(['provider.changed', 'model.residency'], load);

  /** One write, whose refusal is the daemon's own sentence. */
  const act = (run: () => Promise<unknown>) => {
    setFailure(null);
    void run()
      .then(load)
      .catch((e: unknown) => setFailure(problemWords(e)));
  };
  const patch = (id: string, body: ProviderPatch) => act(() => client.providers.update(id, body));
  /** A switch of what a provider's models take, recorded once it is kept. */
  const takes = (id: string, body: { tools: boolean } | { vision: boolean }) =>
    act(async () => {
      await client.providers.update(id, body);
      settingChanged(
        'tools' in body
          ? { setting: 'provider_tools', value: body.tools }
          : { setting: 'provider_vision', value: body.vision },
      );
    });

  const cards = models?.cards ?? [];
  const device = providers.find((p) => p.kind === 'hearthd' && !p.remote);
  const computers = providers.filter((p) => p.kind === 'hearthd' && p.remote);
  const runtimes = providers.filter((p) => p.kind === 'ollama' || p.kind === 'lmstudio');
  const cloud = providers.filter((p) => p.kind === 'openai-compatible');

  // Why the client is not supervising an engine, which the engine's own
  // record cannot say: the port is held by another program, or the
  // Server stopped, kept from starting on its own or given up on by
  // supervision.
  const [server, setServer] = useState<ServerAppState | null>(null);
  useEffect(() => {
    const off = window.hearthscale.server.onState(setServer);
    void window.hearthscale.server.state().then(setServer);
    return off;
  }, []);
  const stopped = server?.kind === 'stopped';
  const exit = server?.kind === 'stopped' ? server.exit : null;
  const supervision =
    server?.kind === 'conflict'
      ? server.reason
      : server?.kind === 'older'
        ? `The Server here is version ${server.version}, older than Hearthscale. Update it.`
        : exit
          ? `Server stopped with exit code ${exit.code ?? 'none'}: ${exit.lastLine}`
          : null;
  const deviceSub = supervision ?? (!stopped && device?.message ? quoted(device.message) : null);
  // The Server's window belongs to the Server that runs on this computer.
  const serverHere =
    server?.kind === 'running' || server?.kind === 'attached' || server?.kind === 'older';

  // The computers the network and the account name, read while the
  // control is open and never cached. The list leaves out every computer
  // a record already names, this device's own Server included.
  const [offering, setOffering] = useState(false);
  const [nearby, setNearby] = useState<RemoteServer[]>([]);
  /** Why the Servers nearby are not listed. */
  const [unheard, setUnheard] = useState<string | null>(null);
  const [typed, setTyped] = useState<RemoteServer>({ endpointId: '', name: '' });
  const [listing, setListing] = useState<AccountDirectory | 'unlinked' | 'unavailable' | null>(
    null,
  );
  const [linking, setLinking] = useState<string | null>(null);
  const readListing = useCallback(() => {
    setListing(null);
    void client.account
      .state()
      .then(withDirectory)
      .then(({ state, directory }) => {
        setLinking(state.linking);
        setListing(directory ?? 'unlinked');
      })
      .catch(() => setListing('unavailable'));
  }, []);
  useEffect(() => {
    if (offering) readListing();
  }, [offering, readListing]);
  // A Server on the network is heard over a few seconds and goes quiet
  // when its computer sleeps, so the list is read again while open.
  useEffect(() => {
    if (!offering) return;
    const read = () =>
      void client.providers
        .nearby()
        .then((servers) => {
          setNearby(servers);
          setUnheard(null);
        })
        .catch((e: unknown) => {
          setNearby([]);
          setUnheard(problemWords(e));
        });
    read();
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, [offering]);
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
  const listed: RemoteServer[] =
    typeof listing === 'object' && listing
      ? listing.devices
          .filter((d) => d.kind === 'inference')
          .map((d) => ({ endpointId: d.endpointId, name: d.name }))
      : [];
  const offered = [
    ...nearby,
    ...listed.filter((d) => !nearby.some((n) => n.endpointId === d.endpointId)),
  ].filter((d) => !served.has(d.endpointId));
  const addComputer = (remote: RemoteServer) =>
    act(() =>
      client.providers.create({ kind: 'hearthd', label: remote.name, remote }).then(() => {
        setOffering(false);
        setTyped({ endpointId: '', name: '' });
      }),
    );
  const signIn = () =>
    act(async () => {
      window.hearthscale.telemetry.account('providers');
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
        ? `${providerLabel(card.provider)}, no context window`
        : card.state === 'ready'
          ? providerLabel(card.provider)
          : whereWords(
              card,
              providers.find((p) => p.id === card.provider),
            ),
      ...((windowless || card.state !== 'ready') && { disabled: true }),
    };
  };
  /** The name of the card a role runs on while it is unset: the
   *  recommended card of its kind, or the chat model for the utility
   *  role. */
  const unsetLabel = (kind: ModelKind) => {
    const card = kind === 'utility' ? models?.effective.utility?.card : models?.recommended[kind];
    return card ? cards.find((c) => c.id === card)?.label : undefined;
  };

  const checkButton = (p: ProviderSummary) => (
    <Button onClick={() => act(() => client.providers.check(p.id))}>Check again</Button>
  );
  const keyRow = (p: ProviderSummary) => (
    <FieldRow
      id={`${p.id}-key`}
      title="Key"
      help={KEY_HELP}
      text=""
      variant="password"
      placeholder={p.hasKey ? 'Stored, type a new one to replace it' : 'Not set'}
      onCommit={(text) => patch(p.id, { key: text })}
    />
  );
  const windowRow = (p: ProviderSummary) => (
    <FieldRow
      id={`${p.id}-window`}
      title="Context window"
      help="How many tokens its models read at once, for the models that do not say it themselves."
      text={p.contextTokens ? String(p.contextTokens) : ''}
      variant="number"
      placeholder="Not set"
      onCommit={(text) => patch(p.id, { contextTokens: Number(text) })}
    />
  );

  const pickService = (service: string) => {
    const known = SERVICES.find((s) => s.name === service);
    setDraft({
      ...EMPTY_DRAFT,
      service,
      label: known?.name ?? '',
      baseUrl: known?.baseUrl ?? '',
    });
  };
  const { service, ...record } = draft;
  const addProvider = (
    <>
      <InfoRow
        id="add"
        title="Add a service"
        sub="A cloud service, or a server on your network, that answers like OpenAI's."
        help="Its key goes to this computer's keychain and is never shown again. Set the context window and the capabilities to match the models you use there."
        value={
          <Button
            onClick={() => {
              setAdding(!adding);
              setDraft(EMPTY_DRAFT);
            }}
          >
            {adding ? 'Cancel' : 'Add a service'}
          </Button>
        }
      />
      {adding && (
        <div data-row="add-form">
          <InfoRow
            title="Service"
            value={
              <SettingsSelect
                label="Service"
                value={service}
                placeholder="Choose a service"
                options={[
                  ...SERVICES.map((s) => {
                    const brand = brandOfHost(s.baseUrl);
                    return {
                      value: s.name,
                      label: s.name,
                      ...(brand && { trailing: <BrandMark brand={brand} size={14} /> }),
                    };
                  }),
                  { value: ANOTHER, label: 'Another service' },
                ]}
                onPick={pickService}
                minWidth={220}
              />
            }
          />
          {service && (
            <>
              <InfoRow
                title="Name"
                sub="What Hearthscale calls it."
                value={
                  <TextInput
                    aria-label="Name"
                    placeholder="My service"
                    value={draft.label}
                    onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                  />
                }
              />
              <InfoRow
                title="Address"
                sub="Where its OpenAI-compatible interface answers."
                value={
                  <TextInput
                    aria-label="Address"
                    placeholder="https://api.example.com/v1"
                    value={draft.baseUrl ?? ''}
                    onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                  />
                }
              />
              <InfoRow
                title="Key"
                sub={KEY_HELP}
                value={
                  <TextInput
                    variant="password"
                    aria-label="Key"
                    value={draft.key ?? ''}
                    onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                  />
                }
              />
              <InfoRow
                title="Context window"
                sub="How many tokens its models read at once. The service does not say it, and chat needs it."
                value={
                  <TextInput
                    variant="number"
                    aria-label="Context window"
                    placeholder="32768"
                    value={draft.contextTokens ?? ''}
                    onChange={(e) => {
                      const { contextTokens: _drop, ...rest } = draft;
                      setDraft(
                        e.target.value ? { ...rest, contextTokens: Number(e.target.value) } : rest,
                      );
                    }}
                  />
                }
              />
              <ToggleRow
                id="add-tools"
                title="Its models can use tools"
                on={draft.tools ?? false}
                onFlip={() => setDraft({ ...draft, tools: !draft.tools })}
              />
              <ToggleRow
                id="add-vision"
                title="Its models can read pictures"
                on={draft.vision ?? false}
                onFlip={() => setDraft({ ...draft, vision: !draft.vision })}
              />
              <SettingsActions>
                <Button
                  variant="primary"
                  disabled={!draft.label.trim() || !draft.baseUrl?.trim()}
                  onClick={() =>
                    act(() =>
                      client.providers.create(record).then(() => {
                        setAdding(false);
                        setDraft(EMPTY_DRAFT);
                      }),
                    )
                  }
                >
                  Add
                </Button>
              </SettingsActions>
            </>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}

      <SettingsSection first>This device</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="device"
          title={device ? marked(device, 'This device') : 'This device'}
          help="The models this computer runs itself, and what a turn uses when an app asks for a kind of model instead of naming one. Their settings are in the Server's own window."
          value={stopped ? 'Server stopped' : device ? value(device, cards) : 'Not reachable'}
          {...(deviceSub && { sub: deviceSub })}
        />
        {stopped && (
          <SettingsActions>
            <Button onClick={() => void window.hearthscale.serverRetry()}>
              {exit ? 'Retry' : 'Start'}
            </Button>
          </SettingsActions>
        )}
        {library
          .filter((row) => row.state !== 'absent' && !isAuxiliaryRole(row.role))
          .map((row) => (
            <ListRow
              key={row.id}
              id={`device-${row.id}`}
              mark={<ModelAvatar identity={row.identity} server={device?.id} size={18} />}
              title={row.label}
              sub={[sizeWords(row.sizeBytes), row.quantization, stateWords(row)]
                .filter(Boolean)
                .join(', ')}
              {...(serverHere && {
                actions: (
                  <Button onClick={() => window.hearthscale.showServer({ model: row.id })}>
                    Settings in the Server
                  </Button>
                ),
              })}
            />
          ))}
        <InfoRow
          id="add-computer"
          title="Add a computer"
          sub="A Server on your network or your account serves its models to this computer once it approves it."
          help="The models run on that computer. Its files and its shell stay out of reach of this one."
          value={
            <Button onClick={() => setOffering(!offering)}>
              {offering ? 'Cancel' : 'Add a computer'}
            </Button>
          }
        />
        {offering && (
          <div className="hs-provider-box" data-row="add-computer-form">
            {listing === null && <SettingsNote>Reading your computers…</SettingsNote>}
            {listing === 'unlinked' && (
              <div className="hs-provider-offer">
                <span className="hs-provider-offer-name">
                  {linking
                    ? 'Waiting for the approval in your browser…'
                    : 'Sign in to list the computers on your account.'}
                </span>
                <Button
                  icon={<PersonGlyph size={13} />}
                  onClick={() =>
                    linking ? void window.hearthscale.openExternal(linking) : signIn()
                  }
                >
                  {linking ? 'Open the approval page' : 'Sign in'}
                </Button>
              </div>
            )}
            {listing === 'unavailable' && (
              <SettingsNote>Your computers are not available right now.</SettingsNote>
            )}
            {unheard && <SettingsNote>{unheard}</SettingsNote>}
            {typeof listing === 'object' && listing !== null && offered.length === 0 && (
              <SettingsNote>
                Every computer on this account and this network already serves models on this one.
              </SettingsNote>
            )}
            {offered.map((d) => (
              <div
                key={d.endpointId}
                className="hs-provider-offer"
                data-row={`computer-${d.endpointId.slice(0, 8)}`}
              >
                <span className="hs-provider-offer-name">
                  {d.name} <EndpointId id={d.endpointId} />
                </span>
                <Button variant="primary" onClick={() => addComputer(d)}>
                  Add
                </Button>
              </div>
            ))}
          </div>
        )}
        {offering && (
          <>
            <InfoRow
              id="add-computer-id"
              title="Endpoint id"
              help="The id a Server's window shows on its API & access page, under This device."
              value={
                <TextInput
                  aria-label="Endpoint id"
                  value={typed.endpointId}
                  onChange={(e) => setTyped({ ...typed, endpointId: e.target.value })}
                />
              }
            />
            <InfoRow
              id="add-computer-name"
              title="Name"
              value={
                <TextInput
                  aria-label="Computer name"
                  placeholder="Workstation"
                  value={typed.name}
                  onChange={(e) => setTyped({ ...typed, name: e.target.value })}
                />
              }
            />
            <SettingsActions>
              <Button
                variant="primary"
                disabled={!typed.endpointId.trim() || !typed.name.trim()}
                onClick={() =>
                  addComputer({ endpointId: typed.endpointId.trim(), name: typed.name.trim() })
                }
              >
                Add by endpoint id
              </Button>
            </SettingsActions>
          </>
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
                <SettingsActions>
                  {checkButton(p)}
                  <Button
                    variant="danger"
                    icon={<TrashGlyph size={13} />}
                    onClick={() => act(() => client.providers.remove(p.id))}
                  >
                    Detach
                  </Button>
                </SettingsActions>
              </div>
            ))}
          </SettingsCard>
        </>
      )}

      {runtimes.length > 0 && (
        <>
          <SettingsSection>Runtimes on this computer</SettingsSection>
          <SettingsCard>
            <SettingsNote>
              Hearthscale lists and uses another runtime’s models. It never installs, starts, stops
              or loads anything inside it.
            </SettingsNote>
            {runtimes.map((p) => (
              <div key={p.id}>
                <InfoRow
                  id={p.id}
                  title={marked(p)}
                  value={value(p, cards)}
                  // A stopped runtime's sentence is Hearthscale's own; any
                  // other message is the runtime's words.
                  {...(p.message && {
                    sub: p.status === 'stopped' ? p.message : quoted(p.message),
                  })}
                />
                {p.status === 'ready' &&
                  cards
                    .filter((c) => c.provider === p.id)
                    .map((card) => (
                      <ListRow
                        key={card.id}
                        id={`card-${card.id}`}
                        mark={<ProviderMark provider={p} size={14} />}
                        title={card.label}
                        sub={cardWords(card)}
                      />
                    ))}
                <FieldRow
                  id={`${p.id}-url`}
                  title="Address"
                  help="Where its server answers, as its own settings say. Change it only when Hearthscale looks in the wrong place."
                  text={p.baseUrl ?? ''}
                  placeholder="http://127.0.0.1:1234"
                  onCommit={(text) => patch(p.id, { baseUrl: text })}
                />
                {keyRow(p)}
                {windowRow(p)}
                <SettingsActions>{checkButton(p)}</SettingsActions>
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
                  title="Address"
                  text={p.baseUrl ?? ''}
                  placeholder="https://api.example.com/v1"
                  onCommit={(text) => patch(p.id, { baseUrl: text })}
                />
                {keyRow(p)}
                {windowRow(p)}
                <ToggleRow
                  id={`${p.id}-tools`}
                  title="Its models can use tools"
                  on={p.tools ?? false}
                  onFlip={() => takes(p.id, { tools: !p.tools })}
                />
                <ToggleRow
                  id={`${p.id}-vision`}
                  title="Its models can read pictures"
                  on={p.vision ?? false}
                  onFlip={() => takes(p.id, { vision: !p.vision })}
                />
                <SettingsActions>
                  {checkButton(p)}
                  <Button
                    variant="danger"
                    icon={<TrashGlyph size={13} />}
                    onClick={() => act(() => client.providers.remove(p.id))}
                  >
                    Remove
                  </Button>
                </SettingsActions>
              </div>
            ))}
            {addProvider}
          </SettingsCard>
        </>
      )}

      {runtimes.length === 0 && cloud.length === 0 && (
        <>
          <SettingsSection>Services</SettingsSection>
          <SettingsCard>{addProvider}</SettingsCard>
        </>
      )}

      <SettingsSection>Defaults</SettingsSection>
      <SettingsCard>
        <div data-row="roles">
          {rolesOf(models).map((kind) => {
            const wanted: ModelKind = kind === 'utility' ? 'chat' : kind;
            const options = cards.filter((c) => c.kind === wanted).map(cardOption);
            // A role may name a model its provider no longer lists: it shows
            // under the provider's own name for it, and cannot be picked.
            const set = models?.roles[kind];
            if (set && !options.some((o) => o.value === set)) {
              const provider = providers.find((p) => set.startsWith(`${p.id}/`));
              options.unshift({
                value: set,
                label: provider ? set.slice(provider.id.length + 1) : set,
                sub: provider?.message ?? 'Not available',
                disabled: true,
              });
            }
            const label = unsetLabel(kind);
            const unset =
              kind === 'utility'
                ? label
                  ? `The chat model (${label})`
                  : 'The chat model'
                : label
                  ? `Recommended (${label})`
                  : 'Recommended';
            return (
              <InfoRow
                key={kind}
                id={`role-${kind}`}
                title={modelKindWords(kind)}
                help={roleHelp(kind)}
                value={
                  <SettingsSelect
                    value={models?.roles[kind] ?? ''}
                    options={[{ value: '', label: unset }, ...options]}
                    onPick={(card) =>
                      act(async () => {
                        await client.models.setRole(kind, card || null);
                        settingChanged({
                          setting: 'role_model',
                          value: card ? 'chosen' : 'recommended',
                        });
                      })
                    }
                    minWidth={240}
                    menuWidth={360}
                  />
                }
              />
            );
          })}
        </div>
      </SettingsCard>
    </>
  );
}

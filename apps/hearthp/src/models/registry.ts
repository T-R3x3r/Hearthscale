/**
 * The provider registry: every source of model cards this daemon reaches,
 * merged into one catalogue under one id scheme, `<provider>/<model>`;
 * the roles a person set per kind and the cards they gave apps by hand;
 * and one streaming completion on a card. This device's Server is derived
 * at every start and cannot be removed; a paired Server is a record
 * dialled over iroh by its endpoint id; Ollama and LM Studio are found on
 * their ports; an OpenAI-compatible endpoint is a record the person wrote.
 * The daemon starts with every provider down and serves through an
 * unreachable one: sessions stay readable and a turn refuses in words.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOOPBACK_PORT, ROLE_KINDS } from '@hearthscale/contract';
import type {
  AgentDefinition,
  AppCards,
  AppEffectiveModel,
  ChatMessage,
  CompletionDelta,
  CompletionRequest,
  EffectiveModel,
  ModelCard,
  ModelKind,
  ModelSource,
  ModelsAnswer,
  NewProvider,
  PlatformEvent,
  ProviderKind,
  ProviderPatch,
  ProviderSummary,
  Roles,
} from '@hearthscale/contract';
import type { KeychainStore } from '../boot/secrets.ts';
import { DialFailed, type EngineDial } from '../identity/iroh.ts';
import { atomicWrite } from '../tools/write.ts';
import { RUNTIMES, answers, cardsFrom, place, type Runtime } from './adapters.ts';
import {
  ContractRefused,
  EngineLink,
  cardsOf,
  endpointIdOf,
  hello,
  readInferenceToken,
} from './hearthd.ts';
import {
  ModelError,
  dataUrl,
  send,
  streamChat,
  type Endpoint,
  type EngineHold,
  type PromptProgress,
  type WireMessage,
} from './openai.ts';

const LOCAL_ENGINE_ID = 'hearthd';

/** The reason a Server closes a dial from a peer it holds no grant for,
 *  which the peer reads back off the closed connection. */
const NOT_APPROVED = 'not_approved';

/** One provider as it is configured: what the person wrote in
 *  `<data>/providers.json`, or what the registry derived at this start. */
interface ProviderRecord {
  id: string;
  kind: ProviderKind;
  /** True for a record the registry recomputes at every start. */
  derived: boolean;
  label: string;
  baseUrl?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
  remote?: { endpointId: string; name: string };
}

type StoredProvider = Omit<ProviderRecord, 'derived'>;

/** What a person may state on a record the registry derives. */
type Override = Omit<ProviderPatch, 'key'>;

/** `<data>/providers.json`: only what a person authored. */
interface ProvidersFile {
  providers: StoredProvider[];
  overrides: Record<string, Override>;
  roles: Roles;
  apps: Record<string, AppCards>;
}

interface ProviderState {
  record: ProviderRecord;
  /** Null while a paired Server's dial has not answered an address. */
  endpoint: Endpoint | null;
  cards: ModelCard[];
  /** The row a Server names as its image describer, and the rows that
   *  read images and are on the machine. */
  visionModel: string | null;
  visionRows: Map<string, string>;
  status: ProviderSummary['status'];
  message?: string;
  checkedAt: number;
  hasKey: boolean;
  link?: EngineLink;
  dial?: EngineDial;
  endpointId?: string;
  /** The rows the Server reports loading, and who waits on the set. */
  loads: Set<string>;
  loadWatchers: Set<() => void>;
  /** When a stream last received a frame, per model, in epoch ms. */
  beats: Map<string, number>;
}

/** The hold a provider's requests wait under: held while its Server
 *  reports a load, and kept by the frames its streams receive. */
function holdOf(state: ProviderState): EngineHold {
  return {
    held: () => state.loads.size > 0,
    watch: (change) => {
      state.loadWatchers.add(change);
      return () => state.loadWatchers.delete(change);
    },
    beat: (model) => state.beats.set(model, Date.now()),
    lastBeat: (model) => state.beats.get(model) ?? 0,
  };
}

/** A chat card a turn may run on: past resolution the window is a number. */
export type ResolvedCard = ModelCard & { contextTokens: number };

/** A chosen card and where the choice came from. A chat or utility choice
 *  holds a resolved card. */
interface ModelChoice {
  card: ModelCard;
  source: ModelSource;
}

/** The vision model that describes images: a row of this device's own
 *  Server, reached on its endpoint. */
export interface VisionTarget {
  card: string;
  model: string;
  /** The name the model shows under. */
  label: string;
  endpoint: Endpoint;
  hold: EngineHold;
}

interface RegistryOptions {
  dataRoot: string;
  inferenceDataRoot: string;
  /** Where `provider:<id>` keys live; never the file. */
  secrets: KeychainStore;
  /** Dials a paired Server over iroh by its endpoint id alone. */
  dial(endpointId: string): Promise<EngineDial>;
  /** The bytes of an asset an image part names, or null for one that
   *  is not on this machine. */
  assetBytes(id: string): Promise<{ bytes: Uint8Array; mediaType: string } | null>;
  emit(event: PlatformEvent): void;
}

/** The completion body a caller sent, checked, with only the fields a
 *  request carries; or the refusal in words. */
export function completionOf(body: Partial<CompletionRequest>): CompletionRequest | string {
  if (!Array.isArray(body.messages) || body.messages.length === 0) return 'messages is required';
  if (body.format !== undefined) {
    if (!body.format || typeof body.format !== 'object' || typeof body.format.schema !== 'object')
      return 'format names a schema';
  }
  return {
    messages: body.messages,
    ...(body.tools && { tools: body.tools }),
    ...(body.format && { format: body.format }),
    ...(body.sampling && { sampling: body.sampling }),
    ...(body.reasoning && { reasoning: body.reasoning }),
  };
}

export class ModelRegistry {
  private readonly states = new Map<string, ProviderState>();
  private file: ProvidersFile = { providers: [], overrides: {}, roles: {}, apps: {} };

  constructor(private readonly options: RegistryOptions) {}

  /** Reads the file, derives this device's Server, attaches every record
   *  the person wrote, probes them all and looks for the runtimes. A
   *  record that cannot be built becomes an `error` row; nothing here
   *  throws into the boot path. */
  async init(): Promise<void> {
    this.file = await this.read();
    this.add({
      id: LOCAL_ENGINE_ID,
      kind: 'hearthd',
      derived: true,
      label: 'This device',
      baseUrl: `http://127.0.0.1:${LOOPBACK_PORT}`,
    });
    for (const stored of this.file.providers) this.add({ ...stored, derived: false });
    for (const state of this.states.values()) {
      state.hasKey = this.options.secrets.get(keyAccount(state.record.id)) !== null;
    }
    await Promise.all([...this.states.values()].map((state) => this.probe(state)));
    await this.discover();
  }

  async close(): Promise<void> {
    for (const state of this.states.values()) {
      state.link?.close();
      await state.dial?.close();
    }
  }

  /** The runtimes a person installed themselves, where their own settings
   *  say they serve, all at once. One whose server answers is a record
   *  serving its models; one that is installed and silent is a record
   *  that says so, whose models stay listed and cannot run; one that is
   *  neither leaves nothing behind. Run at boot and on every read of the providers, so a runtime
   *  started or stopped after the daemon shows at once. */
  async discover(): Promise<void> {
    await Promise.all(RUNTIMES.map((runtime) => this.find(runtime)));
  }

  private async find(runtime: Runtime): Promise<void> {
    const [baseUrl, installed] = await Promise.all([
      this.file.overrides[runtime.id]?.baseUrl ?? runtime.baseUrl(),
      runtime.installed(),
    ]);
    let state = this.states.get(runtime.id);
    const before = state ? answerOf(state) : null;
    if (!state) {
      if (!installed && !(await answers(`${baseUrl}${runtime.probe}`))) return;
      this.add({
        id: runtime.id,
        kind: runtime.kind,
        derived: true,
        label: runtime.label,
        baseUrl,
      });
      state = this.states.get(runtime.id)!;
      state.hasKey = this.options.secrets.get(keyAccount(runtime.id)) !== null;
    } else if (state.record.baseUrl !== baseUrl) {
      state.record.baseUrl = baseUrl;
      state.endpoint = this.endpointFor(state.record);
    }
    await this.probe(state);
    if (state.status === 'unreachable') {
      if (!installed) {
        this.states.delete(runtime.id);
        this.changed(runtime.id);
        return;
      }
      state.status = 'stopped';
      state.message = runtime.stopped;
      state.cards = state.cards.map((card) => ({ ...card, state: 'unavailable' }));
    }
    if (answerOf(state) !== before) this.changed(runtime.id);
  }

  /** Every provider as a surface reads it. */
  statuses(): ProviderSummary[] {
    return [...this.states.values()].map((state) => this.wire(state));
  }

  /** The merged catalogue, every provider, the roles and the app cards. */
  models(): Omit<ModelsAnswer, 'appEffective'> {
    return {
      providers: this.statuses(),
      cards: this.cards(),
      roles: { ...this.file.roles },
      apps: structuredClone(this.file.apps),
      effective: Object.fromEntries(
        ROLE_KINDS.map((kind) => [kind, this.effective(kind)]),
      ) as ModelsAnswer['effective'],
    };
  }

  cards(): ModelCard[] {
    return [...this.states.values()].flatMap((state) => state.cards);
  }

  card(id: string): ModelCard | null {
    for (const state of this.states.values()) {
      const found = state.cards.find((m) => m.id === id);
      if (found) return found;
    }
    return null;
  }

  private label(providerId: string): string {
    return this.states.get(providerId)?.record.label ?? providerId;
  }

  /** The endpoint a card's provider answers on, or null while it has
   *  none. */
  endpointOf(providerId: string): Endpoint | null {
    return this.states.get(providerId)?.endpoint ?? null;
  }

  /** This device's own Server, whose local plane the download and the
   *  library read speak to. */
  local(): Endpoint {
    const endpoint = this.states.get(LOCAL_ENGINE_ID)?.endpoint;
    if (!endpoint) throw new Error('this computer has no inference engine record');
    return endpoint;
  }

  /** The model that describes an image for a chat card: the card itself
   *  when it reads images, so no second model loads beside it; otherwise
   *  this device's Server's own setting, because a picture is described
   *  where it already is. Null when the engine names no row, or names one
   *  it cannot run. */
  visionTarget(card: ResolvedCard): VisionTarget | null {
    if (card.vision === true) {
      const own = this.states.get(card.provider);
      if (!own?.endpoint) return null;
      return {
        card: card.id,
        model: card.id.slice(card.provider.length + 1),
        label: card.label,
        endpoint: own.endpoint,
        hold: holdOf(own),
      };
    }
    const state = this.states.get(LOCAL_ENGINE_ID);
    if (!state?.endpoint || state.status !== 'ready' || !state.visionModel) return null;
    const label = state.visionRows.get(state.visionModel);
    if (label === undefined) return null;
    return {
      card: `${LOCAL_ENGINE_ID}/${state.visionModel}`,
      model: state.visionModel,
      label,
      endpoint: state.endpoint,
      hold: holdOf(state),
    };
  }

  /** The card an id names, or the reason in words it cannot serve a
   *  request. A chat card without a window is listed and cannot run,
   *  because everything a turn sends is sized on that number. */
  private usable(id: string): ModelCard | string {
    const state = [...this.states.values()].find((s) => s.cards.some((m) => m.id === id));
    const card = state?.cards.find((m) => m.id === id);
    if (!state || !card) {
      // A runtime found stopped since the daemon started lists no cards,
      // and says why.
      const provider = this.states.get(providerOf(id));
      return provider?.status === 'stopped' && provider.message
        ? provider.message
        : 'no provider on this computer serves it';
    }
    if (state.status !== 'ready') return state.message ?? `${state.record.label} is not reachable`;
    if (card.state === 'absent') return 'the engine that serves it has not downloaded it';
    if (card.state === 'unavailable') return 'the engine that serves it cannot run it';
    if (card.kind === 'chat' && card.contextTokens === undefined)
      return 'it states no context window';
    return card;
  }

  /** A chat card an id names, with its window, or the reason in words. */
  usableChat(id: string): ResolvedCard | string {
    const card = this.usable(id);
    if (typeof card === 'string') return card;
    if (card.kind !== 'chat') return `it answers as ${card.kind}, not chat`;
    return card as ResolvedCard;
  }

  /**
   * The card a request of a kind runs on, and where the choice came from:
   * the session's own model, the card the person gave the app, the role of
   * the kind, then, for an agent, the models its author recommends, then
   * the first usable card that meets the need, in catalogue order. A card
   * a person chose is never replaced: an unusable one refuses in words.
   * The utility role is the utility model the person set, used alone, or
   * else the chat model of the same context.
   */
  choose(
    kind: ModelKind | 'utility',
    context: { app?: string; agent?: AgentDefinition; session?: string | null } = {},
  ): ModelChoice | string {
    if (kind === 'utility') return this.utility(this.choose('chat', context));
    const { app, agent, session } = context;
    const need: AgentDefinition['model'] = agent?.model ?? { kind };
    const chosen = (id: string, what: string, remedy: string, source: ModelChoice['source']) => {
      const card = this.usable(id);
      const name = this.card(id)?.label ?? id;
      if (typeof card === 'string')
        return `${what}, ${name}, is not available: ${ended(card)} ${remedy}`;
      if (!meets(card, need)) return `${what}, ${name}, is not ${requirementWords(need)}.`;
      return { card, source };
    };
    if (session)
      return chosen(session, 'The model this session uses', 'Pick another model.', 'session');
    const appCard = app ? this.file.apps[app]?.[need.kind] : undefined;
    if (appCard) {
      const whose = agent ? agent.name : app;
      return chosen(
        appCard,
        `The model chosen for ${whose}`,
        'Pick another one in Settings.',
        'app',
      );
    }
    const role = this.file.roles[need.kind];
    if (role)
      return chosen(role, `The ${need.kind} model`, 'Pick another one in Settings.', 'role');
    const offered = this.offered(need.kind).filter((card) => meets(card, need));
    for (const name of need.recommend ?? []) {
      const found = offered.find((card) => card.id.slice(card.provider.length + 1) === name);
      if (found) return { card: found, source: 'automatic' };
    }
    const first = offered[0];
    if (first) return { card: first, source: 'automatic' };
    return agent
      ? `${agent.name} needs ${requirementWords(need)}. Nothing on this machine does. Install one, or add a provider in Settings.`
      : `No ${need.kind} model is set and none is available on this computer.`;
  }

  /** The choice of `choose` as the wire states it. */
  effective(
    kind: ModelKind | 'utility',
    context: { app?: string; agent?: AgentDefinition; session?: string | null } = {},
  ): EffectiveModel {
    const choice = this.choose(kind, context);
    return typeof choice === 'string'
      ? { card: null, reason: choice }
      : { card: choice.card.id, source: choice.source };
  }

  /** One app's choice of a kind as the wire states it: the choice of
   *  `choose`, the card the same rule picks while neither a session nor
   *  the app names one, and every card that meets the need, in any state,
   *  in catalogue order. */
  appEffective(app: string, kind: ModelKind, agent?: AgentDefinition): AppEffectiveModel {
    const need: AgentDefinition['model'] = agent?.model ?? { kind };
    const automatic = this.choose(kind, { ...(agent && { agent }) });
    return {
      ...this.effective(kind, { app, ...(agent && { agent }) }),
      automatic: typeof automatic === 'string' ? null : automatic.card.id,
      candidates: this.cards()
        .filter((card) => meets(card, need))
        .map((card) => card.id),
    };
  }

  /** The utility role over the chat choice of the same context: the
   *  utility model the person set, used alone, or else that chat card. */
  utility(chat: ModelChoice | string): ModelChoice | string {
    const set = this.file.roles.utility;
    if (!set) return typeof chat === 'string' ? chat : { card: chat.card, source: 'automatic' };
    const card = this.usableChat(set);
    return typeof card === 'string'
      ? `The utility model, ${this.card(set)?.label ?? set}, is not available: ${ended(card)} Pick another one in Settings, Providers.`
      : { card, source: 'role' };
  }

  /** Starts loading a card's model on the Server that holds it, before a
   *  request needs it; a card of any other provider loads nothing. Nothing
   *  waits for the answer: the load shows in the residency frames, and a
   *  load that fails is the next request's to report. */
  warm(card: ResolvedCard): void {
    const state = this.states.get(card.provider);
    if (state?.record.kind !== 'hearthd' || !state.endpoint) return;
    const model = card.id.slice(card.provider.length + 1);
    void send(state.endpoint, `/control/models/${model}/warm`, { method: 'POST' }).catch(() => {});
  }

  /** The chat card a session's turn runs on, by the rule of `choose`. */
  resolve(app: string, agent: AgentDefinition, sessionModel: string | null): ResolvedCard | string {
    const choice = this.choose('chat', { app, agent, session: sessionModel });
    return typeof choice === 'string' ? choice : (choice.card as ResolvedCard);
  }

  /** The card an app's own request of a kind runs on, by the rule of
   *  `choose`. */
  cardFor(app: string, kind: ModelKind): ModelCard | string {
    const choice = this.choose(kind, { app });
    return typeof choice === 'string' ? choice : choice.card;
  }

  /** The chat card an app's own completion runs on. */
  chatCardFor(app: string): ResolvedCard | string {
    const card = this.cardFor(app, 'chat');
    return typeof card === 'string' ? card : (card as ResolvedCard);
  }

  /** Every usable card of a kind, in catalogue order. */
  private offered(kind: ModelKind): ModelCard[] {
    const offered: ModelCard[] = [];
    for (const state of this.states.values()) {
      if (state.status !== 'ready') continue;
      for (const card of state.cards) {
        if (card.kind === kind && typeof this.usable(card.id) !== 'string') offered.push(card);
      }
    }
    return offered;
  }

  /** Writes a role, or clears it. Answers the refusal in words, or null
   *  when the file was written. */
  async setRole(kind: ModelKind | 'utility', cardId: string | null): Promise<string | null> {
    if (cardId === null) {
      const cleared = this.file.roles[kind];
      delete this.file.roles[kind];
      await this.write();
      if (cleared) this.changed(providerOf(cleared));
      return null;
    }
    const refusal = this.fits(cardId, kind === 'utility' ? 'chat' : kind, `the ${kind} role`);
    if (refusal) return refusal;
    this.file.roles[kind] = cardId;
    await this.write();
    this.changed(providerOf(cardId));
    return null;
  }

  /** Clears every card one app runs on, when what it left goes. */
  async forgetApp(app: string): Promise<void> {
    for (const kind of Object.keys(this.file.apps[app] ?? {}) as ModelKind[]) {
      await this.setAppCard(app, kind, null);
    }
  }

  /** Writes the card one app runs a kind on, or clears it. */
  async setAppCard(app: string, kind: ModelKind, cardId: string | null): Promise<string | null> {
    const held = this.file.apps[app] ?? {};
    if (cardId === null) {
      const cleared = held[kind];
      delete held[kind];
      if (Object.keys(held).length === 0) delete this.file.apps[app];
      else this.file.apps[app] = held;
      await this.write();
      if (cleared) this.changed(providerOf(cleared));
      return null;
    }
    const refusal = this.fits(cardId, kind, `${app}'s ${kind} card`);
    if (refusal) return refusal;
    this.file.apps[app] = { ...held, [kind]: cardId };
    await this.write();
    this.changed(providerOf(cardId));
    return null;
  }

  /** The refusal a card earns for a slot of a kind, or null. */
  private fits(cardId: string, kind: ModelKind, slot: string): string | null {
    const card = this.card(cardId);
    if (!card) return `no model "${cardId}" in the catalogue`;
    if (card.kind !== kind) return `"${cardId}" answers as ${card.kind}, and ${slot} needs ${kind}`;
    return null;
  }

  /** Creates a record the person brought and probes it once. The id is
   *  a slug of the label, or the paired endpoint's first eight characters,
   *  because it names the keychain entry and every card the record
   *  serves. Answers the new row, or the refusal in words. */
  async create(body: NewProvider): Promise<ProviderSummary | string> {
    if (body.kind !== 'openai-compatible' && body.kind !== 'hearthd') {
      return 'a provider is created as openai-compatible, or as a paired Server';
    }
    const label = typeof body.label === 'string' ? body.label.trim() : '';
    if (!label) return 'a label is required';
    if (body.kind === 'hearthd' && !body.remote?.endpointId)
      return 'a paired Server states its endpoint id';
    if (body.kind === 'openai-compatible' && !body.baseUrl) return 'a base URL is required';
    const refusal = shape(body);
    if (refusal) return refusal;
    const id = body.remote ? `hearthd-${body.remote.endpointId.slice(0, 8)}` : slug(label);
    if (!id || id === LOCAL_ENGINE_ID) return `"${label}" does not name a provider`;
    if (this.states.has(id)) return `a provider called "${id}" is already on this computer`;
    const stored: StoredProvider = {
      id,
      kind: body.kind,
      label,
      ...(body.baseUrl && { baseUrl: body.baseUrl.replace(/\/$/, '') }),
      ...(body.contextTokens !== undefined && { contextTokens: body.contextTokens }),
      ...(body.tools !== undefined && { tools: body.tools }),
      ...(body.vision !== undefined && { vision: body.vision }),
      ...(body.remote && {
        remote: { endpointId: body.remote.endpointId, name: body.remote.name },
      }),
    };
    this.file.providers.push(stored);
    await this.write();
    if (body.key) this.options.secrets.set(keyAccount(id), body.key);
    this.add({ ...stored, derived: false });
    const state = this.states.get(id)!;
    state.hasKey = Boolean(body.key);
    if (stored.remote) {
      // A knock is a durable question on the other computer, so the row
      // answers on the words it is waiting on and settles on the event.
      void this.probe(state).then(() => this.changed(id));
      return this.wire(state);
    }
    await this.probe(state);
    this.changed(id);
    return this.wire(state);
  }

  /** Edits a record the person created, or writes an override on one the
   *  registry derives, then probes with what it now says. A key goes to
   *  the keychain and never to the file; an empty key deletes the stored
   *  one. A paired Server is detached and added again, never re-pointed. */
  async update(id: string, patch: ProviderPatch): Promise<ProviderSummary | string> {
    const state = this.states.get(id);
    if (!state) return `no provider "${id}" on this computer`;
    const refusal = shape(patch);
    if (refusal) return refusal;
    if (state.record.remote && patch.baseUrl !== undefined) {
      return 'a paired Server is detached and added again, never re-pointed';
    }
    if (patch.key !== undefined) {
      if (patch.key) this.options.secrets.set(keyAccount(id), patch.key);
      else this.options.secrets.delete(keyAccount(id));
      state.hasKey = Boolean(patch.key);
    }
    const fields: Override = {
      ...(patch.label !== undefined && { label: patch.label.trim() }),
      ...(patch.baseUrl !== undefined && { baseUrl: patch.baseUrl.replace(/\/$/, '') }),
      ...(patch.contextTokens !== undefined && { contextTokens: patch.contextTokens }),
      ...(patch.tools !== undefined && { tools: patch.tools }),
      ...(patch.vision !== undefined && { vision: patch.vision }),
    };
    if (state.record.derived) {
      this.file.overrides[id] = { ...this.file.overrides[id], ...fields };
    } else {
      const stored = this.file.providers.find((p) => p.id === id);
      if (!stored) return `no provider "${id}" in the file`;
      Object.assign(stored, fields);
    }
    Object.assign(state.record, fields);
    await this.write();
    await this.recheck(state);
    return this.wire(state);
  }

  /** Removes a record the person created and the key that went with it.
   *  A derived record is refused: the next start would derive it again. */
  async remove(id: string): Promise<string | null> {
    const state = this.states.get(id);
    if (!state) return `no provider "${id}" on this computer`;
    if (state.record.derived) {
      return `"${state.record.label}" is found again at every start, so it cannot be removed`;
    }
    state.link?.close();
    await state.dial?.close();
    this.states.delete(id);
    this.file.providers = this.file.providers.filter((p) => p.id !== id);
    delete this.file.overrides[id];
    for (const [app, cards] of Object.entries(this.file.apps)) {
      for (const [kind, card] of Object.entries(cards)) {
        if (card && providerOf(card) === id) delete cards[kind as ModelKind];
      }
      if (Object.keys(cards).length === 0) delete this.file.apps[app];
    }
    for (const [kind, card] of Object.entries(this.file.roles)) {
      if (card && providerOf(card) === id) delete this.file.roles[kind as keyof Roles];
    }
    await this.write();
    this.options.secrets.delete(keyAccount(id));
    this.changed(id);
    return null;
  }

  /** Probes one record now and answers what it found. */
  async check(id: string): Promise<ProviderSummary | null> {
    const state = this.states.get(id);
    if (!state) return null;
    await this.recheck(state);
    return this.wire(state);
  }

  /** One streaming completion on a card. An image part becomes its data
   *  URL here, because the runtime holds no asset. A failure the provider
   *  raised moves the record's status, so the Providers page and what
   *  just happened agree. `onProgress` hears how far a Server's engine
   *  has read the prompt. */
  complete(
    card: ResolvedCard,
    request: CompletionRequest,
    signal: AbortSignal,
    onProgress?: (progress: PromptProgress) => void,
  ): AsyncGenerator<CompletionDelta> {
    const state = this.states.get(card.provider);
    if (!state?.endpoint)
      throw new Error(`no provider "${card.provider}" answers on this computer`);
    const model = card.id.slice(card.provider.length + 1);
    const endpoint = state.endpoint;
    const hold = holdOf(state);
    const notice = (error: unknown) => this.notice(error);
    const wireMessages = (messages: ChatMessage[]) =>
      Promise.all(messages.map((m) => this.wireMessage(m)));
    return (async function* () {
      try {
        const messages = await wireMessages(request.messages);
        yield* streamChat(endpoint, { ...request, messages, model }, signal, hold, onProgress);
      } catch (e) {
        notice(e);
        throw e;
      }
    })();
  }

  private async wireMessage(message: ChatMessage): Promise<WireMessage> {
    if (typeof message.content === 'string') return message as WireMessage;
    const content = await Promise.all(
      message.content.map(async (part) => {
        if (part.type === 'text') return part;
        const asset = await this.options.assetBytes(part.asset);
        if (!asset) throw new Error(`the image ${part.asset} is not on this computer`);
        return {
          type: 'image' as const,
          url: dataUrl(asset),
        };
      }),
    );
    return { ...message, content };
  }

  /** Starts a download on this device's Server. A card of any other
   *  provider is another machine's disk, and refuses in words. */
  async pull(cardId: string): Promise<Response | string> {
    const cut = cardId.indexOf('/');
    const provider = cut === -1 ? cardId : cardId.slice(0, cut);
    if (provider !== LOCAL_ENGINE_ID) {
      return `${cardId} is served by ${this.label(provider)}; its models are downloaded there`;
    }
    return send(this.local(), '/local/models/pull', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ catalogue: cardId.slice(cut + 1) }),
    });
  }

  private wire(state: ProviderState): ProviderSummary {
    const record = state.record;
    return {
      id: record.id,
      kind: record.kind,
      label: record.label,
      location: location(record),
      status: state.status,
      ...(state.message && { message: state.message }),
      checkedAt: state.checkedAt,
      hasKey: state.hasKey,
      ...(record.baseUrl && !record.remote && { baseUrl: record.baseUrl }),
      ...(record.contextTokens !== undefined && { contextTokens: record.contextTokens }),
      ...(record.tools !== undefined && { tools: record.tools }),
      ...(record.vision !== undefined && { vision: record.vision }),
      ...(record.remote && { remote: record.remote }),
      ...(state.endpointId && { endpointId: state.endpointId }),
    };
  }

  private changed(provider: string): void {
    this.options.emit({ type: 'provider.changed', provider });
  }

  private add(base: ProviderRecord): void {
    const record = base.derived ? { ...base, ...this.file.overrides[base.id] } : base;
    const state: ProviderState = {
      record,
      endpoint: this.endpointFor(record),
      cards: [],
      visionModel: null,
      visionRows: new Map(),
      status: 'unreachable',
      checkedAt: 0,
      hasKey: false,
      ...(record.remote && { endpointId: record.remote.endpointId }),
      loads: new Set(),
      loadWatchers: new Set(),
      beats: new Map(),
    };
    if (record.remote)
      state.message = `Waiting for ${record.remote.name} to approve this computer.`;
    this.states.set(record.id, state);
  }

  /** The endpoint one record speaks through. This device's Server
   *  answers to the install's own inference token; every other record
   *  answers to the key the person pasted, and a paired Server to
   *  neither, because the iroh grant is already the principal there. */
  private endpointFor(record: ProviderRecord): Endpoint | null {
    if (!record.baseUrl) return null;
    const base = record.baseUrl;
    const openai = record.kind === 'openai-compatible' ? base : `${base}/v1`;
    let token: string | null | undefined;
    const key = async (): Promise<string | null | undefined> => {
      if (record.remote) return null;
      // This device's Server mints its token at its first start, which may
      // come after the daemon's: a token not minted yet is read again on
      // the next request.
      if (record.id === LOCAL_ENGINE_ID) {
        return readInferenceToken(this.options.inferenceDataRoot).catch(() => undefined);
      }
      return this.options.secrets.get(keyAccount(record.id));
    };
    return {
      provider: record.id,
      base,
      openai,
      progress: record.kind === 'hearthd',
      headers: async () => {
        if (token === undefined) token = await key();
        return token ? { authorization: `Bearer ${token}` } : {};
      },
    };
  }

  /** Builds the record's endpoint from what it now says and probes
   *  again. The cards of the previous probe are dropped: a base URL that
   *  moved points at another library. */
  private async recheck(state: ProviderState): Promise<void> {
    state.link?.close();
    delete state.link;
    if (!state.record.remote) state.endpoint = this.endpointFor(state.record);
    state.cards = [];
    state.visionModel = null;
    state.visionRows.clear();
    state.checkedAt = Date.now();
    await this.probe(state);
    this.changed(state.record.id);
  }

  /** The status a turn's own failure leaves on the record it ran against.
   *  A Server's own event stream is the truth about its reach, so one
   *  request that went unanswered there moves the words and not the
   *  status; a record with no stream has only its requests to go by. */
  private notice(error: unknown): void {
    if (!(error instanceof ModelError) || error.code === 'cancelled') return;
    const state = this.states.get(error.provider);
    if (!state) return;
    const status =
      error.code === 'upstream_auth'
        ? 'unauthenticated'
        : error.code === 'upstream_unavailable' && !state.link
          ? 'unreachable'
          : state.status;
    const moved = status !== state.status || error.message !== state.message;
    state.message = error.message;
    state.checkedAt = Date.now();
    state.status = status;
    if (moved) this.changed(state.record.id);
  }

  /** A Server's catalogue subscription, held open; a paired one is
   *  dialled first; every other record is asked for its model list. */
  private async probe(state: ProviderState): Promise<void> {
    if (state.record.kind !== 'hearthd') {
      await this.reach(state);
      return;
    }
    if (state.record.remote && !(await this.greet(state))) return;
    const endpoint = state.endpoint;
    if (!endpoint) return;
    const record = state.record;
    state.link = new EngineLink(endpoint, {
      onCatalog: (catalog) => {
        const taken = cardsOf(record.id, location(record), catalog);
        state.cards = taken.cards;
        state.visionModel = taken.visionModel;
        state.visionRows = taken.visionRows;
        state.status = 'ready';
        delete state.message;
        state.checkedAt = Date.now();
        void this.identify(state).finally(() => this.changed(record.id));
      },
      // The last probe's cards stay, listed and disabled, so a person
      // whose model stopped working sees which one it was and why.
      onLost: (message) => {
        state.loads.clear();
        for (const watcher of state.loadWatchers) watcher();
        const before = answerOf(state);
        if (record.remote) this.wordMachine(state, state.dial?.closeReason() ?? null);
        else {
          state.status = 'unreachable';
          state.message = message;
          state.checkedAt = Date.now();
        }
        if (answerOf(state) !== before) this.changed(record.id);
      },
      onRefused: (message) => {
        state.loads.clear();
        for (const watcher of state.loadWatchers) watcher();
        this.refuse(state, message);
        this.changed(record.id);
      },
      onResidency: (frame) => {
        const loading = frame.state === 'loading';
        if (loading !== state.loads.has(frame.modelId)) {
          if (loading) state.loads.add(frame.modelId);
          else state.loads.delete(frame.modelId);
          for (const watcher of state.loadWatchers) watcher();
        }
        this.options.emit({
          type: 'model.residency',
          model: `${record.id}/${frame.modelId}`,
          state: frame.state,
          ...(frame.progress && { progress: frame.progress }),
          ...(frame.load !== undefined && { load: frame.load }),
          ...(frame.waiting !== undefined && { waiting: frame.waiting }),
        });
      },
    });
    await state.link.start();
  }

  /** Dials a paired Server and asks it the one question that settles the
   *  row. A completed dial is not an approved dial: the engine finishes
   *  the handshake and then closes a peer it holds no grant for, so the
   *  status comes from `POST /hello` and never from the connection. */
  private async greet(state: ProviderState): Promise<boolean> {
    const remote = state.record.remote!;
    await state.dial?.close();
    delete state.dial;
    let dial: EngineDial;
    try {
      dial = await this.options.dial(remote.endpointId);
    } catch (e) {
      this.wordMachine(state, e instanceof DialFailed ? e.closeReason : null);
      return false;
    }
    state.dial = dial;
    state.record.baseUrl = dial.baseUrl;
    state.endpoint = this.endpointFor(state.record);
    try {
      await hello(state.endpoint!);
    } catch (e) {
      if (e instanceof ContractRefused) this.refuse(state, e.message);
      else this.wordMachine(state, dial.closeReason());
      return false;
    }
    return true;
  }

  /** A Server of another contract major serves nothing here; its row says
   *  so in the Server's words. */
  private refuse(state: ProviderState, message: string): void {
    state.status = 'error';
    state.message = message;
    state.checkedAt = Date.now();
  }

  /** What a paired Server's row says when it is not serving. A refusal
   *  and an absence are different facts and never read the same; it says
   *  "has not approved" rather than "declined", because the engine closes
   *  the same way whether the question was answered no or never at all. */
  private wordMachine(state: ProviderState, closeReason: string | null): void {
    const name = state.record.remote?.name ?? state.record.label;
    const refused = closeReason?.includes(NOT_APPROVED) ?? false;
    state.status = refused ? 'unauthenticated' : 'unreachable';
    state.message = refused
      ? `${name} has not approved this computer. Approve it on that computer, then check again.`
      : `${name} did not answer. It may be off, or not on a network this computer can reach.`;
    state.checkedAt = Date.now();
  }

  /** This device's own Server identity, read once from its control
   *  route; a paired Server states its id in the record. */
  private async identify(state: ProviderState): Promise<void> {
    if (state.endpointId || !state.endpoint) return;
    const id = await endpointIdOf(state.endpoint);
    if (id) state.endpointId = id;
  }

  /** One catalogue read for a record with no event stream. What the
   *  provider answers becomes the row's cards; how it refused becomes
   *  the row's status and message, in the provider's own words. */
  private async reach(state: ProviderState): Promise<void> {
    state.checkedAt = Date.now();
    if (!state.endpoint) {
      state.status = 'error';
      state.message = 'the record states no base URL';
      return;
    }
    try {
      state.cards = await cardsFrom(state.record, location(state.record), state.endpoint);
      state.status = 'ready';
      delete state.message;
    } catch (e) {
      state.status =
        e instanceof ModelError
          ? e.code === 'upstream_auth'
            ? 'unauthenticated'
            : e.code === 'upstream_unavailable'
              ? 'unreachable'
              : 'error'
          : 'error';
      state.message = e instanceof Error ? e.message : String(e);
    }
  }

  private async read(): Promise<ProvidersFile> {
    const file = join(this.options.dataRoot, 'providers.json');
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      return { providers: [], overrides: {}, roles: {}, apps: {} };
    }
    const parsed = JSON.parse(text) as Partial<ProvidersFile>;
    return {
      providers: parsed.providers ?? [],
      overrides: parsed.overrides ?? {},
      roles: parsed.roles ?? {},
      apps: parsed.apps ?? {},
    };
  }

  private async write(): Promise<void> {
    await atomicWrite(
      join(this.options.dataRoot, 'providers.json'),
      `${JSON.stringify(this.file, null, 2)}\n`,
    );
  }
}

function providerOf(cardId: string): string {
  return cardId.slice(0, cardId.indexOf('/'));
}

/** The keychain account one record's key lives under. */
function keyAccount(providerId: string): string {
  return `provider:${providerId}`;
}

/** What one row says right now, so a re-probe that moved nothing emits
 *  nothing. */
function answerOf(state: ProviderState): string {
  return `${state.status}:${state.cards.length}:${state.message ?? ''}`;
}

/** Where a record's bytes go. A paired Server is `lan` with no host to
 *  read: iroh dials an endpoint id, and the machine is one the person
 *  owns. */
function location(record: ProviderRecord): ModelCard['location'] {
  if (record.remote) return 'lan';
  return place(record.baseUrl ?? '');
}

/** A label as an id: the characters a card id and a keychain account
 *  can carry, and nothing else. */
function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The refusal a malformed field earns, or null when every field the
 *  body states is the type the record holds. */
function shape(body: ProviderPatch): string | null {
  if (body.contextTokens !== undefined) {
    if (!Number.isInteger(body.contextTokens) || body.contextTokens <= 0) {
      return 'a context window is a whole number of tokens above zero';
    }
  }
  for (const field of ['label', 'baseUrl', 'key'] as const) {
    if (body[field] !== undefined && typeof body[field] !== 'string') return `${field} is text`;
  }
  for (const field of ['tools', 'vision'] as const) {
    if (body[field] !== undefined && typeof body[field] !== 'boolean') {
      return `${field} is true or false`;
    }
  }
  if (body.baseUrl !== undefined && !/^https?:\/\/\S+$/.test(body.baseUrl)) {
    return 'a base URL starts with http:// or https://';
  }
  return null;
}

/** A reason as the end of a sentence. */
function ended(reason: string): string {
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

/** Whether a card meets a need: its kind, and tools where the need takes
 *  them. */
function meets(card: ModelCard, need: AgentDefinition['model']): boolean {
  return card.kind === need.kind && (!need.tools || card.tools === true);
}

function requirementWords(need: AgentDefinition['model']): string {
  const noun = `${need.kind === 'chat' ? 'a' : 'an'} ${need.kind} model`;
  return need.tools ? `${noun} that takes tool definitions` : noun;
}

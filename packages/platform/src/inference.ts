/**
 * The provider registry: every place tokens can come from, merged into
 * one catalogue of cards under one id scheme, `<providerId>/<modelId>`.
 * This machine's `hearthd` is one record among them, derived at every
 * start; a paired engine is a second record beside it, dialled over iroh.
 * An unreachable provider is a state the daemon serves through — sessions
 * stay readable and a turn refuses with the reason in words — never a
 * reason not to start.
 *
 * Wire note: the generation routes are proxied byte-for-byte to the
 * engine, so they speak the OpenAI snake_case shape; this file translates
 * from the camelCase contract types. Control routes speak camelCase
 * directly.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import {
  LOOPBACK_PORT,
  meetsModelRequirement,
  modelRequirementWords,
  type AgentModelRequirement,
  type AppAgent,
  type AppModelChoice,
  type CatalogModel,
  type ChatCompletionChunk,
  type ChatCompletionRequest,
  type ChatMessage,
  type ControlEvent,
  type ImageGenerationRequest,
  type ImageGenerationResponse,
  type RenderJob,
  type InferenceCatalog,
  type InferenceError as InferenceErrorBody,
  type InferenceErrorCode,
  type ModelCard,
  type ModelCatalog,
  type PlatformEvent,
  type ProviderKind,
  type ProviderStatus,
  type ToolCall,
} from '@hearthscale/contract';
import type { ImageProvider, InferenceProvider, ResolvedCard } from '@hearthscale/agent';
import { inferenceDataRoot } from './paths.ts';
import type { SecretStore } from './secrets.ts';

/** No chunk for this long aborts a model stream (§10): a provider that
 *  slept on another machine ends the turn instead of hanging it. */
const IDLE_DEADLINE_MS = 60_000;

/** How long a dropped event stream waits before it dials again. */
const RECONNECT_MS = 2_000;

/** This machine's own engine, and the one record the registry always
 *  derives. */
const LOOPBACK_ENGINE = `http://127.0.0.1:${LOOPBACK_PORT}`;
const LOCAL_ENGINE_ID = 'hearthd';

/** A refusal a provider named. Every non-2xx answer carries one, and the
 *  turn that caused it reports the code rather than matching prose. */
export class InferenceError extends Error {
  constructor(
    readonly code: InferenceErrorCode,
    message: string,
    readonly provider: string,
  ) {
    super(message);
    this.name = 'InferenceError';
  }
}

/** One provider as it is configured: what the user wrote in
 *  `<data>/providers.json`, or what the registry derived at this start. */
export interface ProviderRecord {
  id: string;
  kind: ProviderKind;
  /** False for every record the user created; true for a record the
   *  registry recomputes at every start and that cannot be removed. */
  derived: boolean;
  label?: string;
  baseUrl?: string;
  /** The window every card from this provider takes when the provider
   *  itself reports none. Stated by the user; never invented. */
  contextTokens?: number;
  /** Whether this provider's models take request-side tool definitions,
   *  and whether they take image content parts. An endpoint that only
   *  lists its models cannot say, so the user does. */
  tools?: boolean;
  vision?: boolean;
  /** Only a `hearthd` record for another machine: the endpoint id the
   *  core dials over iroh, and the machine name the user was shown when
   *  they paired it. This machine's own engine record has none. */
  remote?: { endpointId: string; name: string };
  /** An absolute path to a subscription binary, for a daemon that did not
   *  inherit the login shell's PATH. */
  binPath?: string;
}

/** A record as `<data>/providers.json` holds it. A record in the file is
 *  one the user created, so it states no `derived`. */
export type StoredProvider = Omit<ProviderRecord, 'derived'>;

/** What a user may state on a record the registry derives. The endpoint's
 *  identity is not among them: a paired machine is detached and added
 *  again rather than re-pointed. */
export type ProviderOverride = Pick<
  ProviderRecord,
  'label' | 'baseUrl' | 'contextTokens' | 'tools' | 'vision' | 'binPath'
>;

/** The body `POST /provider` carries. */
export interface NewProvider extends ProviderOverride {
  kind: ProviderKind;
  label: string;
  key?: string;
  remote?: { endpointId: string; name: string };
}

/** `<data>/providers.json`: only what a user authored. Everything else is
 *  derived again at every daemon start. */
interface ProvidersFile {
  providers: StoredProvider[];
  /** Overrides on derived records, keyed by the derived id, kept as the
   *  user wrote them. */
  overrides: Record<string, ProviderOverride>;
  roles: { chat?: string; utility?: string };
  /** One entry per app whose user picked a model instead of leaving it
   *  automatic. */
  apps: Record<string, string>;
}

/** One provider in memory: the record, the client that speaks to it, and
 *  what the last probe found. */
interface ProviderState {
  record: ProviderRecord;
  /** Null for a kind this build has no adapter for. */
  provider: HttpProvider | null;
  /** Present only on a record whose kind can serve `kind: 'image'` cards. */
  image?: ImageProvider;
  models: ModelCard[];
  /** Card ids this provider cannot run a turn on right now. */
  unusable: Set<string>;
  /** Card ids whose weights are not on the machine yet: what an app with
   *  no usable model is offered. */
  absent: Set<string>;
  /** The card id of the engine's first `utility` row, which seeds the
   *  `utility` role. */
  utilityRow: string | null;
  /** The row this engine names as its image describer, and the
   *  `role: "vision"` rows it can run. A vision row raises no card, so it
   *  is held here rather than among the models. */
  visionModel: string | null;
  visionRows: Set<string>;
  status: ProviderStatus['status'];
  message?: string;
  checkedAt: number;
  /** Whether the keychain holds `provider:<id>`. The key itself is read
   *  only where a request needs it. */
  hasKey: boolean;
  /** The catalogue subscription, on a `hearthd` record. */
  link?: EngineLink;
}

/** The bare model id a request carries: a card id without its provider. */
export function bareModel(card: ModelCard): string {
  return card.id.slice(card.provider.length + 1);
}

export interface ProviderRegistryOptions {
  dataRoot: string;
  /** Where `provider:<id>` keys live. A key is written here and never
   *  into `<data>/providers.json`. */
  secrets: SecretStore;
  /** Dials a paired engine over iroh and answers the loopback URL its
   *  proxy listens on. */
  dial(endpointId: string): Promise<string>;
  emit(event: PlatformEvent): void;
}

/** How long a provider with no event stream has to answer its model list
 *  before the row reads as unreachable. */
const REACH_DEADLINE_MS = 5_000;

export class ProviderRegistry {
  private readonly states = new Map<string, ProviderState>();
  private file: ProvidersFile = { providers: [], overrides: {}, roles: {}, apps: {} };

  constructor(private readonly options: ProviderRegistryOptions) {}

  /** Reads the file, derives this machine's engine, dials every paired
   *  one, and probes them all. A record that cannot be built becomes an
   *  `error` row; nothing here throws into the boot path. */
  async init(): Promise<void> {
    this.file = await this.read();
    this.add({
      id: LOCAL_ENGINE_ID,
      kind: 'hearthd',
      derived: true,
      label: 'This device',
      baseUrl: LOOPBACK_ENGINE,
    });
    for (const stored of this.file.providers) {
      await this.attach({ ...stored, derived: false });
    }
    for (const state of this.states.values()) {
      state.hasKey = (await this.options.secrets.get(keyAccount(state.record.id))) !== null;
    }
    await Promise.all([...this.states.values()].map((state) => this.probe(state)));
    await this.seedUtility();
  }

  /** Puts one record the user created into the registry, dialling a
   *  paired machine first. A record that cannot be built becomes an
   *  `error` row rather than throwing. */
  private async attach(record: ProviderRecord): Promise<void> {
    if (record.kind === 'openai-compatible') {
      this.add(record);
      return;
    }
    if (record.kind !== 'hearthd') {
      this.add(record, `no adapter for kind ${record.kind}`);
      return;
    }
    if (!record.remote) {
      this.add(record, 'a second engine record states no paired machine');
      return;
    }
    try {
      record.baseUrl = await this.options.dial(record.remote.endpointId);
      this.add(record);
    } catch (e) {
      this.add(record, e instanceof Error ? e.message : String(e));
    }
  }

  close(): void {
    for (const state of this.states.values()) state.link?.close();
  }

  /** Every provider as a surface reads it. */
  statuses(): ProviderStatus[] {
    return [...this.states.values()].map((state) => this.wire(state));
  }

  private wire(state: ProviderState): ProviderStatus {
    const record = state.record;
    return {
      id: record.id,
      kind: record.kind,
      label: label(record),
      location: location(record),
      status: state.status,
      ...(state.message && { message: state.message }),
      checkedAt: state.checkedAt,
      modelCount: state.models.length,
      removable: !record.derived,
      hasKey: state.hasKey,
      ...(record.baseUrl && { baseUrl: record.baseUrl }),
      ...(record.contextTokens !== undefined && { contextTokens: record.contextTokens }),
      ...(record.tools !== undefined && { tools: record.tools }),
      ...(record.vision !== undefined && { vision: record.vision }),
      ...(record.binPath && { binPath: record.binPath }),
    };
  }

  /** The merged catalogue, plus what every installed app's next turn
   *  would run on. An app with no agent runs no turn, so it has no
   *  requirement to resolve and no entry. */
  catalogue(agents: { id: string; agent: AppAgent }[]): InferenceCatalog {
    const apps: Record<string, AppModelChoice> = {};
    for (const { id, agent } of agents) apps[id] = this.choice(id, agent);
    return {
      providers: this.statuses(),
      models: this.cards(),
      roles: { ...this.file.roles },
      apps,
    };
  }

  cards(): ModelCard[] {
    return [...this.states.values()].flatMap((state) => state.models);
  }

  card(id: string): ModelCard | null {
    for (const state of this.states.values()) {
      const found = state.models.find((m) => m.id === id);
      if (found) return found;
    }
    return null;
  }

  label(providerId: string): string {
    const state = this.states.get(providerId);
    return state ? label(state.record) : providerId;
  }

  /** This machine's engine: the record the OpenAI-compatible relay and
   *  the download route speak to, and the only one either may reach. */
  engine(): HttpProvider {
    const state = this.states.get(LOCAL_ENGINE_ID);
    if (!state?.provider) throw new Error('this computer has no inference engine record');
    return state.provider;
  }

  /** The client a turn runs through: the record's own adapter, with every
   *  failure it raises moving the record's status. */
  client(providerId: string): InferenceProvider {
    const state = this.states.get(providerId);
    if (!state?.provider) throw new Error(`no provider "${providerId}" on this computer`);
    const provider = state.provider;
    const notice = (error: unknown) => this.notice(error);
    return {
      async *complete(request, signal) {
        try {
          yield* provider.complete(request, signal);
        } catch (e) {
          notice(e);
          throw e;
        }
      },
    };
  }

  /** The image half of the first ready record that serves an image card,
   *  in catalogue order; null while no provider does. */
  imageProvider(): ImageProvider | null {
    for (const state of this.states.values()) {
      if (state.status !== 'ready' || !state.image) continue;
      if (state.models.some((m) => m.kind === 'image')) return state.image;
    }
    return null;
  }

  /** The card a session's turn runs on: what the session itself names,
   *  then what the app's user picked, then the automatic pick against the
   *  agent's requirement. A card a person chose is never replaced — an
   *  unusable one refuses. */
  resolveChat(appId: string, agent: AppAgent, sessionModel?: string): ResolvedCard {
    if (sessionModel) {
      const card = this.usable(sessionModel);
      if (typeof card === 'string') {
        throw new Error(
          `The model this session uses, \`${sessionModel}\`, is not available: ${card}. Pick another model.`,
        );
      }
      return card;
    }
    const picked = this.picked(appId, agent.model);
    if (typeof picked === 'string') {
      throw new Error(`${picked} Pick another one on the app's settings page.`);
    }
    if (picked) return picked;
    const automatic = this.automatic(agent.model);
    if (!automatic) throw new Error(this.nothingMeets(agent));
    return automatic;
  }

  /** The model that describes an image for a chat card that cannot see
   *  one. It is this machine's engine's own setting: an image is
   *  described where the picture already is, and a paired machine's
   *  library is not this one's to spend. Null when the engine names no
   *  row, or names one it cannot run. */
  resolveVision(): { provider: string; model: string } | null {
    const state = this.states.get(LOCAL_ENGINE_ID);
    if (!state || state.status !== 'ready') return null;
    const named = state.visionModel;
    if (!named || !state.visionRows.has(named)) return null;
    return { provider: LOCAL_ENGINE_ID, model: named };
  }

  /** The card that folds history and names a session. It comes from
   *  `roles.utility` alone: no app owns compaction, so there is nothing
   *  to pick against, and an unset role folds nothing. */
  resolveUtility(): ResolvedCard | null {
    const named = this.file.roles.utility;
    if (!named) return null;
    const card = this.usable(named);
    return typeof card === 'string' ? null : card;
  }

  /** Writes a role default, or clears the `chat` preference. Both roles
   *  end in a chat completion, so a card of another kind is refused
   *  however it was named. Answers the refusal in words, or null when the
   *  file was written. */
  async setRole(role: 'chat' | 'utility', model: string | null): Promise<string | null> {
    if (model === null) {
      if (role !== 'chat') return 'the utility role names the card that folds a session';
      const cleared = this.file.roles.chat;
      delete this.file.roles.chat;
      await this.write();
      if (cleared) this.options.emit({ type: 'provider/changed', provider: providerOf(cleared) });
      return null;
    }
    const card = this.card(model);
    if (!card) return `no model "${model}" in the catalogue`;
    if (card.kind !== 'chat') {
      return `"${model}" answers as ${card.kind}, and both roles end in a chat completion`;
    }
    if (card.contextTokens === undefined) return `"${model}" states no context window`;
    this.file.roles[role] = model;
    await this.write();
    // Every surface that draws a resolved model holds the catalogue this
    // write changes, and refetches on this event.
    this.options.emit({ type: 'provider/changed', provider: card.provider });
    return null;
  }

  /** Writes one app's own model, or clears it and returns the app to the
   *  automatic pick. Answers the refusal in words, or null when the file
   *  was written. */
  async setAppModel(appId: string, agent: AppAgent, model: string | null): Promise<string | null> {
    if (model === null) {
      delete this.file.apps[appId];
      await this.write();
      return null;
    }
    const card = this.card(model);
    if (!card) return `no model "${model}" in the catalogue`;
    if (card.contextTokens === undefined) return `"${model}" states no context window`;
    if (!meetsModelRequirement(card, agent.model)) {
      return `${agent.name} needs ${modelRequirementWords(agent.model)}, and "${model}" is not one`;
    }
    this.file.apps[appId] = model;
    await this.write();
    return null;
  }

  /** Creates a record the user brought and probes it once. The id is
   *  minted here — a slug of the label, or the paired endpoint's first
   *  eight characters — because it names the keychain entry and every
   *  card the record serves. Answers the new row, or the refusal in
   *  words. */
  async create(body: NewProvider): Promise<ProviderStatus | string> {
    if (body.kind !== 'openai-compatible' && body.kind !== 'hearthd') {
      return `a provider record is created as openai-compatible or hearthd, not "${body.kind}"`;
    }
    if (typeof body.label !== 'string') return 'a label is required';
    const label = body.label.trim();
    if (!label) return 'a label is required';
    if (body.kind === 'hearthd' && !body.remote?.endpointId) {
      return 'a paired machine states its endpoint id';
    }
    if (body.kind === 'openai-compatible' && !body.baseUrl) return 'a base URL is required';
    const id = body.remote ? `hearthd-${body.remote.endpointId.slice(0, 8)}` : slug(label);
    if (!id || id === LOCAL_ENGINE_ID) return `"${label}" does not name a provider`;
    if (this.states.has(id)) return `a provider called "${id}" is already on this computer`;
    const refusal = shape(body);
    if (refusal) return refusal;

    const stored: StoredProvider = {
      id,
      kind: body.kind,
      label,
      ...(body.baseUrl && { baseUrl: body.baseUrl.replace(/\/$/, '') }),
      ...(body.contextTokens !== undefined && { contextTokens: body.contextTokens }),
      ...(body.tools !== undefined && { tools: body.tools }),
      ...(body.vision !== undefined && { vision: body.vision }),
      ...(body.remote && { remote: body.remote }),
    };
    this.file.providers.push(stored);
    await this.write();
    if (body.key) await this.options.secrets.set(keyAccount(id), body.key);
    await this.attach({ ...stored, derived: false });
    const state = this.states.get(id);
    if (!state) return `"${id}" could not be built`;
    state.hasKey = Boolean(body.key);
    await this.probe(state);
    this.options.emit({ type: 'provider/changed', provider: id });
    return this.wire(state);
  }

  /** Edits a record the user created, or writes `overrides.<id>` on one
   *  the registry derives, then probes with what it now says. A key that
   *  arrives is written to the keychain and never to the file; an empty
   *  key deletes the stored one. */
  async update(
    id: string,
    patch: ProviderOverride & { key?: string },
  ): Promise<ProviderStatus | string> {
    const state = this.states.get(id);
    if (!state) return `no provider "${id}" on this computer`;
    const refusal = shape(patch);
    if (refusal) return refusal;

    if (patch.key !== undefined) {
      if (patch.key) await this.options.secrets.set(keyAccount(id), patch.key);
      else await this.options.secrets.delete(keyAccount(id));
      state.hasKey = Boolean(patch.key);
    }
    const fields: ProviderOverride = {
      ...(patch.label !== undefined && { label: patch.label.trim() }),
      ...(patch.baseUrl !== undefined && { baseUrl: patch.baseUrl.replace(/\/$/, '') }),
      ...(patch.contextTokens !== undefined && { contextTokens: patch.contextTokens }),
      ...(patch.tools !== undefined && { tools: patch.tools }),
      ...(patch.vision !== undefined && { vision: patch.vision }),
      ...(patch.binPath !== undefined && { binPath: patch.binPath }),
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

  /** Removes a record the user created and the key that went with it. A
   *  derived record is refused: the next start would derive it again. */
  async remove(id: string): Promise<string | null> {
    const state = this.states.get(id);
    if (!state) return `no provider "${id}" on this computer`;
    if (state.record.derived) {
      return `"${label(state.record)}" is found again at every start, so it cannot be removed`;
    }
    state.link?.close();
    this.states.delete(id);
    this.file.providers = this.file.providers.filter((p) => p.id !== id);
    delete this.file.overrides[id];
    await this.write();
    await this.options.secrets.delete(keyAccount(id));
    this.options.emit({ type: 'provider/changed', provider: id });
    return null;
  }

  /** Probes one record now and answers what it found. */
  async check(id: string): Promise<ProviderStatus | null> {
    const state = this.states.get(id);
    if (!state) return null;
    await this.recheck(state);
    return this.wire(state);
  }

  /** Builds the record's client from what it now says and probes again.
   *  The cards of the previous probe are dropped: a base URL that moved
   *  points at another library. */
  private async recheck(state: ProviderState): Promise<void> {
    state.link?.close();
    delete state.link;
    const provider =
      state.record.kind === 'hearthd' && state.record.baseUrl
        ? new HttpProvider(
            state.record.id,
            state.record.baseUrl,
            state.record.id === LOCAL_ENGINE_ID,
          )
        : null;
    state.provider = provider;
    if (provider) state.image = provider;
    else delete state.image;
    state.models = [];
    state.unusable.clear();
    state.absent.clear();
    state.utilityRow = null;
    state.visionRows.clear();
    state.visionModel = null;
    state.checkedAt = Date.now();
    if (provider || state.record.kind === 'openai-compatible') {
      state.status = 'unreachable';
      delete state.message;
    } else {
      state.status = 'error';
      state.message = `no adapter for kind ${state.record.kind}`;
    }
    await this.probe(state);
    this.options.emit({ type: 'provider/changed', provider: state.record.id });
  }

  /** The status a turn's own failure leaves on the record it ran against,
   *  so the Providers page and the picker agree with what just happened. */
  private notice(error: unknown): void {
    if (!(error instanceof InferenceError)) return;
    const state = this.states.get(error.provider);
    if (!state) return;
    const status =
      error.code === 'upstream_auth'
        ? 'unauthenticated'
        : error.code === 'upstream_unavailable'
          ? 'unreachable'
          : state.status;
    state.message = error.message;
    state.checkedAt = Date.now();
    if (status === state.status) return;
    state.status = status;
    this.options.emit({ type: 'provider/changed', provider: state.record.id });
  }

  private add(base: ProviderRecord, error?: string): void {
    // What the user stated about a record they did not create sits in
    // `overrides` and is applied wherever that record came from.
    const record = base.derived ? { ...base, ...this.file.overrides[base.id] } : base;
    const provider =
      record.kind === 'hearthd' && record.baseUrl
        ? new HttpProvider(record.id, record.baseUrl, record.id === LOCAL_ENGINE_ID)
        : null;
    const state: ProviderState = {
      record,
      provider,
      ...(provider && { image: provider }),
      models: [],
      unusable: new Set(),
      absent: new Set(),
      utilityRow: null,
      visionModel: null,
      visionRows: new Set(),
      status: error ? 'error' : 'unreachable',
      ...(error && { message: error }),
      checkedAt: 0,
      hasKey: false,
    };
    this.states.set(record.id, state);
  }

  /** Opens a `hearthd` record's catalogue subscription and holds it open:
   *  every later change arrives on the engine's own stream. A provider
   *  with no such stream is asked for its model list instead. */
  private async probe(state: ProviderState): Promise<void> {
    if (state.record.kind === 'openai-compatible') {
      await this.reach(state);
      return;
    }
    if (!state.provider) return;
    state.link = new EngineLink(state.provider, {
      onCatalog: (catalog) => {
        this.take(state, catalog);
        this.options.emit({ type: 'provider/changed', provider: state.record.id });
        void this.seedUtility().catch(() => {});
      },
      // The last probe's cards stay, listed and disabled, so a user whose
      // model stopped working sees which one it was and why.
      onLost: (message) => {
        const changed = state.status !== 'unreachable';
        state.status = 'unreachable';
        state.message = message;
        state.checkedAt = Date.now();
        if (changed) this.options.emit({ type: 'provider/changed', provider: state.record.id });
      },
      onResidency: (frame) =>
        this.options.emit({
          type: 'model/residency',
          modelId: frame.modelId,
          state: frame.state,
          ...(frame.progress && { progress: frame.progress }),
        }),
    });
    await state.link.start();
  }

  /** One request for a record's model list, whose outcome is the row's
   *  status and whose words are the row's message. */
  private async reach(state: ProviderState): Promise<void> {
    state.checkedAt = Date.now();
    const baseUrl = state.record.baseUrl;
    if (!baseUrl) {
      state.status = 'error';
      state.message = 'the record states no base URL';
      return;
    }
    const key = state.hasKey ? await this.options.secrets.get(keyAccount(state.record.id)) : null;
    try {
      const res = await fetch(`${baseUrl}/models`, {
        ...(key && { headers: { authorization: `Bearer ${key}` } }),
        signal: AbortSignal.timeout(REACH_DEADLINE_MS),
      });
      const text = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) {
        state.status = 'unauthenticated';
        state.message = parseError(text)?.message ?? (text.trim() || `HTTP ${res.status}`);
        return;
      }
      if (!res.ok) {
        state.status = 'error';
        state.message = parseError(text)?.message ?? (text.trim() || `HTTP ${res.status}`);
        return;
      }
      state.status = 'ready';
      delete state.message;
    } catch (e) {
      state.status = 'unreachable';
      state.message = reason(e);
    }
  }

  /** Builds this record's cards from an engine catalogue. A `vision` row
   *  raises no card: it is the core's described-image helper, never a
   *  model a session runs on. */
  private take(state: ProviderState, catalog: ModelCatalog): void {
    const place = location(state.record);
    state.models = [];
    state.unusable.clear();
    state.absent.clear();
    state.utilityRow = null;
    state.visionModel = catalog.visionModel;
    state.visionRows.clear();
    for (const row of catalog.models) {
      if (row.role === 'vision') {
        if (row.state !== 'absent' && row.state !== 'unavailable') state.visionRows.add(row.id);
      }
      const kind = cardKind(row.role);
      if (!kind) continue;
      const id = `${state.record.id}/${row.id}`;
      if (row.role === 'utility' && !state.utilityRow) state.utilityRow = id;
      const window =
        row.instance?.contextLength ?? row.plannedContextLength ?? state.record.contextTokens;
      state.models.push({
        id,
        provider: state.record.id,
        name: row.name,
        kind,
        location: place,
        ...(window && { contextTokens: window }),
        tools: row.capabilities.tools,
        vision: row.capabilities.vision,
        ...(row.params !== null && { params: row.params }),
      });
      if (row.state === 'absent') state.absent.add(id);
      if (row.state === 'absent' || row.state === 'unavailable') state.unusable.add(id);
    }
    state.status = 'ready';
    state.message = undefined;
    state.checkedAt = Date.now();
  }

  /** The card an id names, or the reason in words it cannot serve a turn. */
  private usable(id: string): ResolvedCard | string {
    const state = [...this.states.values()].find((s) => s.models.some((m) => m.id === id));
    const card = state?.models.find((m) => m.id === id);
    if (!state || !card) return 'no provider on this computer serves it';
    if (state.status !== 'ready') {
      return state.message ?? `${label(state.record)} ${STATUS_WORDS[state.status]}`;
    }
    if (state.unusable.has(id)) return 'the engine that serves it does not have it';
    if (card.contextTokens === undefined) return 'it states no context window';
    return card as ResolvedCard;
  }

  /** The card the app's own pick names, the reason in words it cannot
   *  serve a turn, or null while nobody picked one. */
  private picked(appId: string, block: AgentModelRequirement): ResolvedCard | string | null {
    const chosen = this.file.apps[appId];
    if (!chosen) return null;
    const card = this.usable(chosen);
    if (typeof card === 'string') {
      return `The model chosen for this app, \`${chosen}\`, is not available: ${card}.`;
    }
    if (!meetsModelRequirement(card, block)) {
      return `The model chosen for this app, \`${chosen}\`, is not ${modelRequirementWords(block)}.`;
    }
    return card;
  }

  /** The best card this machine can run for one requirement: the user's
   *  stated preference when it meets the block, then a model the author
   *  names, then the largest, then catalogue order. */
  private automatic(block: AgentModelRequirement): ResolvedCard | null {
    const preferred = this.file.roles.chat;
    if (preferred) {
      const card = this.usable(preferred);
      if (typeof card !== 'string' && meetsModelRequirement(card, block)) return card;
    }
    const offered = this.offered(block);
    const named = new Set(block.models ?? []);
    // A card with no count sorts below every card with one, and the sort
    // is stable, so two equal cards keep catalogue order.
    offered.sort(
      (a, b) =>
        Number(named.has(bareModel(b))) - Number(named.has(bareModel(a))) ||
        (b.params ?? -1) - (a.params ?? -1),
    );
    return offered[0] ?? null;
  }

  /** Every card a turn could run on right now for one requirement. */
  private offered(block: AgentModelRequirement): ResolvedCard[] {
    const offered: ResolvedCard[] = [];
    for (const state of this.states.values()) {
      if (state.status !== 'ready') continue;
      for (const card of state.models) {
        if (state.unusable.has(card.id) || !meetsModelRequirement(card, block)) continue;
        offered.push(card as ResolvedCard);
      }
    }
    return offered;
  }

  /** The refusal when this machine holds nothing the agent can use. */
  private nothingMeets(agent: AppAgent): string {
    return `${agent.name} needs ${modelRequirementWords(agent.model)}. Nothing on this machine does. Install one, or add a provider in Settings → Providers.`;
  }

  private choice(appId: string, agent: AppAgent): AppModelChoice {
    const picked = this.picked(appId, agent.model);
    if (picked && typeof picked !== 'string') return { model: picked.id, chosen: true };
    if (typeof picked === 'string') {
      return { model: null, reason: picked, candidates: this.candidates(agent.model) };
    }
    const automatic = this.automatic(agent.model);
    if (automatic) return { model: automatic.id, chosen: false };
    return {
      model: null,
      reason: this.nothingMeets(agent),
      candidates: this.candidates(agent.model),
    };
  }

  /** The rows this device's engine could pull that would meet the
   *  requirement. A row on a paired machine is another machine's disk, so
   *  it is never offered here. */
  private candidates(block: AgentModelRequirement): string[] {
    const state = this.states.get(LOCAL_ENGINE_ID);
    if (!state) return [];
    return state.models
      .filter((card) => state.absent.has(card.id) && meetsModelRequirement(card, block))
      .map((card) => card.id);
  }

  /** Compaction and titling are the core's own work and no app asks for
   *  them, so the small model is the honest default the user may change.
   *  `roles.chat` is never seeded: it would pre-empt the automatic pick. */
  private async seedUtility(): Promise<void> {
    if (this.file.roles.utility) return;
    const state = this.states.get(LOCAL_ENGINE_ID);
    if (!state || state.status !== 'ready' || !state.utilityRow) return;
    this.file.roles.utility = state.utilityRow;
    await this.write();
  }

  private async read(): Promise<ProvidersFile> {
    try {
      const parsed = JSON.parse(
        await readFile(join(this.options.dataRoot, 'providers.json'), 'utf8'),
      ) as Partial<ProvidersFile>;
      return {
        providers: parsed.providers ?? [],
        overrides: parsed.overrides ?? {},
        roles: parsed.roles ?? {},
        apps: parsed.apps ?? {},
      };
    } catch {
      return { providers: [], overrides: {}, roles: {}, apps: {} };
    }
  }

  private async write(): Promise<void> {
    await writeFile(
      join(this.options.dataRoot, 'providers.json'),
      JSON.stringify(this.file, null, 2),
      'utf8',
    );
  }
}

const STATUS_WORDS: Record<ProviderStatus['status'], string> = {
  ready: 'is ready',
  unreachable: 'is not reachable',
  unauthenticated: 'is not signed in',
  'not-installed': 'is not installed',
  error: 'cannot be used',
};

/** The task a row serves, as an endpoint shape. A `vision` row is the
 *  core's described-image helper and raises no card. */
function cardKind(role: CatalogModel['role']): ModelCard['kind'] | null {
  switch (role) {
    case 'chat':
    case 'utility':
      return 'chat';
    case 'image':
      return 'image';
    case 'vision':
      return null;
  }
}

function label(record: ProviderRecord): string {
  return record.label ?? record.remote?.name ?? record.id;
}

/** `fetch` reports every transport failure as "fetch failed"; what
 *  actually happened is on the cause. */
function reason(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: unknown }).cause;
  return cause instanceof Error ? cause.message : e.message;
}

/** The record a card id names. */
function providerOf(cardId: string): string {
  return cardId.slice(0, cardId.indexOf('/'));
}

/** The keychain account one record's key lives under. */
function keyAccount(providerId: string): string {
  return `provider:${providerId}`;
}

/** A label as an id: the same characters a card id and a keychain account
 *  can carry, and nothing else. */
function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The refusal a malformed field earns, or null when every field the body
 *  states is the type the record holds. */
function shape(body: ProviderOverride & { key?: string }): string | null {
  if (body.contextTokens !== undefined) {
    if (!Number.isInteger(body.contextTokens) || body.contextTokens <= 0) {
      return 'a context window is a whole number of tokens above zero';
    }
  }
  for (const field of ['label', 'baseUrl', 'binPath', 'key'] as const) {
    if (body[field] !== undefined && typeof body[field] !== 'string') {
      return `${field} is text`;
    }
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

/** Where a record's bytes go: this machine for the engine it derives, and
 *  a machine the user owns for one they paired. */
function location(record: ProviderRecord): ModelCard['location'] {
  return record.remote ? 'lan' : 'local';
}

/** One provider's HTTP client: the OpenAI-compatible generation routes
 *  and the engine's control routes over one base URL. On this machine's
 *  engine the bearer token is the principal; over the iroh proxy the
 *  grant already is, and a peer cannot read this machine's keychain. */
export class HttpProvider implements InferenceProvider, ImageProvider {
  private token: string | null = null;

  constructor(
    readonly id: string,
    readonly baseUrl: string,
    private readonly bearer: boolean,
  ) {}

  /** The headers every request to this provider carries. */
  async headers(): Promise<Record<string, string>> {
    if (!this.bearer) return {};
    if (!this.token) this.token = await readInferenceToken();
    return { authorization: `Bearer ${this.token}` };
  }

  /** One image. The engine answers a job at once and renders it from its
   *  queue; this call follows the job until it ends, and cancels it on
   *  the host when the caller aborts. */
  async generateImage(
    request: ImageGenerationRequest,
    signal: AbortSignal,
  ): Promise<ImageGenerationResponse> {
    const submitted = await this.send('/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!submitted.ok) throw await this.refusal(submitted);
    const { jobId } = (await submitted.json()) as { jobId: string };
    const cancel = () => {
      void this.send(`/control/renders/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const res = await this.send(`/control/renders/${jobId}`, { signal });
        if (!res.ok) throw await this.refusal(res);
        const job = (await res.json()) as RenderJob;
        if (job.state === 'done') {
          return { created: Math.floor(Date.now() / 1000), data: job.data ?? [] };
        }
        if (job.state === 'failed') throw new InferenceError('engine_failed', job.error, this.id);
        if (job.state === 'cancelled') {
          throw new InferenceError(
            'engine_failed',
            'the render was cancelled on the host',
            this.id,
          );
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1000);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        signal.throwIfAborted();
      }
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  /** Streams one completion. Text deltas pass through as they arrive;
   *  tool-call fragments accumulate and emerge complete on the final
   *  chunk, so consumers never see a partial call. The provider's own
   *  token counts arrive on a chunk of their own after the reply has
   *  finished.
   *
   *  An idle deadline (§10) covers a provider that went to sleep on
   *  another machine: with no chunk for `IDLE_DEADLINE_MS` the request
   *  aborts and the turn ends with a named error, instead of hanging
   *  forever on a stream that will never produce a token. */
  async *complete(
    request: ChatCompletionRequest,
    signal: AbortSignal,
  ): AsyncIterable<ChatCompletionChunk> {
    const idle = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    let idled = false;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        idled = true;
        idle.abort();
      }, IDLE_DEADLINE_MS);
    };
    arm();
    const combined = AbortSignal.any([signal, idle.signal]);
    let res: Response;
    try {
      res = await this.send('/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(toWire(request)),
        signal: combined,
      });
    } catch (e) {
      clearTimeout(timer);
      if (idled) {
        throw new InferenceError(
          'upstream_unavailable',
          'the inference machine stopped responding',
          this.id,
        );
      }
      throw e;
    }
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      throw await this.refusal(res);
    }

    const calls: ToolCall[] = [];
    for await (const frame of sseJson(res.body)) {
      arm();
      const wire = frame as WireChunk;
      const chunk: ChatCompletionChunk = {
        id: wire.id ?? '',
        model: wire.model ?? request.model,
        delta: {},
      };
      if (wire.usage) {
        chunk.usage = {
          promptTokens: wire.usage.prompt_tokens,
          completionTokens: wire.usage.completion_tokens,
        };
      }

      const choice = wire.choices?.[0];
      const fragments = choice?.delta?.tool_calls;
      if (fragments) {
        for (const f of fragments) {
          const call = (calls[f.index] ??= { id: '', name: '', arguments: '' });
          if (f.id) call.id = f.id;
          if (f.function?.name) call.name += f.function.name;
          if (f.function?.arguments) call.arguments += f.function.arguments;
        }
      }
      if (choice?.delta?.content) chunk.delta.content = choice.delta.content;
      if (choice?.finish_reason) {
        chunk.finishReason = finishReason(choice.finish_reason);
        if (calls.length) chunk.delta.toolCalls = calls.filter(Boolean);
      }
      if (chunk.delta.content || chunk.finishReason || chunk.usage) yield chunk;
    }
    clearTimeout(timer);
  }

  /** One request to this provider. A connection that never opens is the
   *  provider being away, which is a code the record's status reads. */
  async send(path: string, init?: RequestInit): Promise<Response> {
    const headers = {
      ...(await this.headers()),
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    };
    try {
      return await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      throw new InferenceError(
        'upstream_unavailable',
        e instanceof Error ? e.message : String(e),
        this.id,
      );
    }
  }

  /** The error a non-2xx answer states, or an engine failure carrying the
   *  text when the body is not the contract's shape. */
  private async refusal(res: Response): Promise<InferenceError> {
    const text = await res.text().catch(() => '');
    const named = parseError(text);
    if (named) return new InferenceError(named.code, named.message, this.id);
    return new InferenceError('engine_failed', text.trim() || `HTTP ${res.status}`, this.id);
  }
}

/** The frame the engine emits when a model's load state moves. */
export type ResidencyFrame = Extract<ControlEvent, { type: 'model/residency' }>;

/** One `hearthd` record's catalogue, kept current by the engine's event
 *  stream for as long as the daemon runs. */
class EngineLink {
  private events: AbortController | null = null;
  private stream: ReadableStream<Uint8Array> | null = null;
  private timer: NodeJS.Timeout | undefined;
  private waking: (() => void) | null = null;
  private closed = false;

  constructor(
    private readonly provider: HttpProvider,
    private readonly on: {
      onCatalog: (catalog: ModelCatalog) => void;
      onLost: (message: string) => void;
      onResidency: (frame: ResidencyFrame) => void;
    },
  ) {}

  /** One connect at boot, so the first `GET /inference/models` reports a
   *  real state, then the subscription that keeps it current. */
  async start(): Promise<void> {
    await this.connect().catch((e: unknown) => {
      this.on.onLost(e instanceof Error ? e.message : String(e));
    });
    void this.pump();
  }

  /** Ends the subscription: the open stream is aborted and the reconnect
   *  wait is released, so nothing holds the process open. */
  close(): void {
    this.closed = true;
    this.events?.abort();
    clearTimeout(this.timer);
    this.waking?.();
  }

  /** Opens the event stream, then reads the catalogue: a document fetched
   *  after the stream is live cannot miss a change the stream announced. */
  private async connect(): Promise<void> {
    const controller = new AbortController();
    this.events = controller;
    const res = await this.provider.send('/control/events', { signal: controller.signal });
    if (!res.ok || !res.body) throw new Error(`the engine answered HTTP ${res.status}`);
    this.stream = res.body;
    const catalog = await this.refresh();
    // A surface that saw the engine go away learns each row's state again.
    for (const row of catalog.models) {
      this.on.onResidency({ type: 'model/residency', modelId: row.id, state: row.state });
    }
  }

  /** Consumes the stream, dialling again after a short wait when it ends;
   *  a catalogue read on every connect makes a missed frame harmless. */
  private async pump(): Promise<void> {
    for (;;) {
      let lost = 'the inference engine is not reachable';
      try {
        if (!this.stream) await this.connect();
        const stream = this.stream;
        this.stream = null;
        if (stream) {
          for await (const frame of sseJson(stream)) this.notice(frame as ControlEvent);
        }
      } catch (e) {
        this.stream = null;
        lost = e instanceof Error ? e.message : String(e);
      }
      this.on.onLost(lost);
      if (this.closed) return;
      await new Promise<void>((resolve) => {
        this.waking = resolve;
        this.timer = setTimeout(resolve, RECONNECT_MS);
        this.timer.unref();
      });
      if (this.closed) return;
    }
  }

  private notice(event: ControlEvent): void {
    if (event.type === 'catalog/changed') {
      void this.refresh().catch(() => {});
      return;
    }
    if (event.type !== 'model/residency') return;
    this.on.onResidency(event);
    // A residency change moves the row's state and, on a load, the window
    // the engine allocated; download progress moves neither.
    if (event.state !== 'downloading') void this.refresh().catch(() => {});
  }

  private async refresh(): Promise<ModelCatalog> {
    const res = await this.provider.send('/control/models');
    if (!res.ok) throw new Error(`the engine answered HTTP ${res.status}`);
    const catalog = (await res.json()) as ModelCatalog;
    this.on.onCatalog(catalog);
    return catalog;
  }
}

/** The install's one inference token: the keychain where the OS has one,
 *  and an owner-only file on the headless shape that has no Secret
 *  Service to answer. */
export async function readInferenceToken(): Promise<string> {
  if (process.platform === 'linux') {
    return (await readFile(join(inferenceDataRoot(), 'token'), 'utf8')).trim();
  }
  const password = new Entry('hearthscale', 'inference-token').getPassword();
  if (!password) throw new Error('the inference engine has minted no token on this computer');
  return password;
}

function parseError(text: string): InferenceErrorBody['error'] | null {
  try {
    const body = JSON.parse(text) as Partial<InferenceErrorBody>;
    const error = body.error;
    if (error && typeof error.code === 'string' && typeof error.message === 'string') return error;
  } catch {
    return null;
  }
  return null;
}

interface WireChunk {
  id?: string;
  model?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    finish_reason?: string | null;
  }[];
}

function finishReason(wire: string): NonNullable<ChatCompletionChunk['finishReason']> {
  return wire === 'length' || wire === 'tool_calls' ? wire : 'stop';
}

/** Yields each JSON payload of an SSE byte stream; ends at `[DONE]`. */
async function* sseJson(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) !== -1) {
      const event = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of event.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (data === '[DONE]') return;
        yield JSON.parse(data);
      }
    }
  }
}

function toWire(request: ChatCompletionRequest): unknown {
  return {
    model: request.model,
    stream: true,
    stream_options: { include_usage: true },
    messages: request.messages.map(toWireMessage),
    ...(request.maxTokens !== undefined && { max_tokens: request.maxTokens }),
    ...(request.tools?.length && {
      tools: request.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    }),
  };
}

function toWireMessage(m: ChatMessage): unknown {
  return {
    role: m.role,
    content: m.content,
    ...(m.toolCalls?.length && {
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.name, arguments: c.arguments },
      })),
    }),
    ...(m.toolCallId && { tool_call_id: m.toolCallId }),
  };
}

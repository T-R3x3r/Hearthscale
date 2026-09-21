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
  CONTRACT_VERSION,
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
  type HelloRequest,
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
import { CodexProvider, findCodex } from './codex/index.ts';
import { DialFailed } from './iroh.ts';
import { MODEL_TABLE } from './model-table.ts';
import { inferenceDataRoot } from './paths.ts';
import type { SecretStore } from './secrets.ts';

/** No chunk for this long aborts a model stream: a provider that
 *  slept on another machine ends the turn instead of hanging it. */
const IDLE_DEADLINE_MS = 60_000;

/** How long a dropped event stream waits before it dials again. */
const RECONNECT_MS = 2_000;

/** This machine's own engine, and the one record the registry always
 *  derives. */
const LOOPBACK_ENGINE = `http://127.0.0.1:${LOOPBACK_PORT}`;
const LOCAL_ENGINE_ID = 'hearthd';

/** The reason `hearthd` closes a dial from a peer it holds no grant for,
 *  which the peer reads back off the closed connection. */
const NOT_APPROVED = 'not_approved';

/** The subscription record, derived at every start from whether the
 *  vendor's binary is on this machine. */
const CODEX_ID = 'codex';
const CODEX_ABSENT = 'Codex CLI (`codex`) was not found on PATH.';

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
  /** Null for a kind this build has no adapter for, and for a
   *  subscription whose binary is not on the machine. */
  provider: HttpProvider | CodexProvider | null;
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
  /** The row this engine names as its image describer, and the rows with
   *  vision support it can run. A dedicated vision row raises no card. */
  visionModel: string | null;
  visionRows: Set<string>;
  status: ProviderStatus['status'];
  message?: string;
  /** Who a signed-in subscription answers as. */
  account?: { email: string; plan: string };
  checkedAt: number;
  /** Whether the keychain holds `provider:<id>`. The key itself is read
   *  only where a request needs it. */
  hasKey: boolean;
  /** The catalogue subscription, on a `hearthd` record. */
  link?: EngineLink;
  /** The iroh identity a `hearthd` record serves from: the endpoint id
   *  the record names for a paired machine, and the one this computer's
   *  own engine reports for the derived record. */
  endpointId?: string;
  /** The live dialer behind a paired machine's proxy. */
  dial?: EngineDial;
}

/** The bare model id a request carries: a card id without its provider. */
export function bareModel(card: ModelCard): string {
  return card.id.slice(card.provider.length + 1);
}

/** One paired machine's dialer. A completed dial is not an approved
 *  dial — the engine accepts the connection and then refuses a peer it
 *  has no grant for — so the handle carries the peer's close reason
 *  beside the proxy's URL, and closing it unbinds the endpoint. */
export interface EngineDial {
  /** The loopback URL the dialer's proxy answers on. */
  baseUrl: string;
  /** The peer's own close code and reason from the last dial or stream
   *  that died, or null while nothing has closed. */
  closeReason(): string | null;
  close(): Promise<void>;
}

export interface ProviderRegistryOptions {
  dataRoot: string;
  /** Where `provider:<id>` keys live. A key is written here and never
   *  into `<data>/providers.json`. */
  secrets: SecretStore;
  /** Dials a paired engine over iroh by its endpoint id alone. */
  dial(endpointId: string): Promise<EngineDial>;
  emit(event: PlatformEvent): void;
  /** The per-turn MCP server a subscription's child is told to start
   *  (`packages/platform/host/codex-bridge.cjs`), resolved by the
   *  embedder because bundlers move files. */
  codexBridgePath: string;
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
    this.add({
      id: CODEX_ID,
      kind: 'codex',
      derived: true,
      label: 'ChatGPT (Codex CLI)',
    });
    for (const stored of this.file.providers) {
      this.attach({ ...stored, derived: false });
    }
    for (const state of this.states.values()) {
      state.hasKey = (await this.options.secrets.get(keyAccount(state.record.id))) !== null;
    }
    await Promise.all([...this.states.values()].map((state) => this.probe(state)));
    await this.discover();
    await this.seedUtility();
  }

  /** The runtimes a user installed themselves, on the ports they serve
   *  on. One that answers is a record at once and needs no enabling
   *  click: it is the user's own software, on their own machine, and
   *  listing it manages nothing inside it. One that refuses the
   *  connection is not installed and leaves nothing behind — the next
   *  start simply does not derive it. */
  async discover(): Promise<void> {
    for (const runtime of RUNTIMES) {
      const known = this.states.get(runtime.id);
      if (known) {
        await this.refresh(known);
        continue;
      }
      const baseUrl = this.file.overrides[runtime.id]?.baseUrl ?? runtime.baseUrl();
      if (!(await answers(`${baseUrl}${runtime.probe}`))) continue;
      this.add({
        id: runtime.id,
        kind: runtime.kind,
        derived: true,
        label: runtime.label,
        baseUrl,
      });
      const state = this.states.get(runtime.id);
      if (!state) continue;
      state.hasKey = (await this.options.secrets.get(keyAccount(runtime.id))) !== null;
      await this.probe(state);
      this.options.emit({ type: 'provider/changed', provider: runtime.id });
    }
  }

  /** A probe whose event fires only when the row's own answer moved, so a
   *  surface that refetches on the event does not refetch for ever. */
  private async refresh(state: ProviderState): Promise<void> {
    const before = answerOf(state);
    await this.probe(state);
    if (answerOf(state) !== before) {
      this.options.emit({ type: 'provider/changed', provider: state.record.id });
    }
  }

  /** Puts one record the user created into the registry. A paired
   *  machine's row starts at the question it is waiting on; the dial and
   *  the probe behind it settle the rest. */
  private attach(record: ProviderRecord): void {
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
    this.add(record);
    const state = this.states.get(record.id);
    if (!state) return;
    state.endpointId = record.remote.endpointId;
    state.message = `Waiting for ${record.remote.name} to approve this computer.`;
  }

  async close(): Promise<void> {
    for (const state of this.states.values()) {
      state.link?.close();
      await state.dial?.close();
      if (state.provider instanceof CodexProvider) state.provider.close();
    }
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
      ...(state.account && { account: state.account }),
      checkedAt: state.checkedAt,
      modelCount: state.models.length,
      removable: !record.derived,
      hasKey: state.hasKey,
      ...(state.endpointId && { endpointId: state.endpointId }),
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

  /** The engine's own id for a card this machine holds, or the reason
   *  another machine holds it. `hearthd`'s local plane is loopback only,
   *  so a download starts on the machine whose engine serves the row. */
  deviceModel(id: string): { model: string } | { refusal: string } {
    const cut = id.indexOf('/');
    const provider = cut === -1 ? id : id.slice(0, cut);
    if (provider === LOCAL_ENGINE_ID) return { model: id.slice(cut + 1) };
    return {
      refusal: `${id} is served by ${this.label(provider)}; its models are downloaded there`,
    };
  }

  label(providerId: string): string {
    const state = this.states.get(providerId);
    return state ? label(state.record) : providerId;
  }

  /** This machine's engine: the record the OpenAI-compatible relay and
   *  the download route speak to, and the only one either may reach. */
  engine(): HttpProvider {
    return this.provider(LOCAL_ENGINE_ID);
  }

  /** One Server's record — this computer's engine or a paired machine —
   *  as the client that speaks its contract plane. */
  provider(id: string): HttpProvider {
    const state = this.states.get(id);
    if (state?.record.kind !== 'hearthd' || !(state.provider instanceof HttpProvider)) {
      throw new Error(
        id === LOCAL_ENGINE_ID
          ? 'this computer has no inference engine record'
          : `"${id}" is not a Server on this computer's providers`,
      );
    }
    return state.provider;
  }

  /** The id of this computer's own engine record. */
  localEngineId(): string {
    return LOCAL_ENGINE_ID;
  }

  /** The reason a turn nobody is watching may not run on a record, or
   *  null when it may. A subscription is one person's seat at a vendor's
   *  service, reached through their own sign-in and their own quota, so a
   *  timer that spends it while they are away is not the timer's to
   *  start. */
  unattendedRefusal(providerId: string): string | null {
    const state = this.states.get(providerId);
    if (state?.record.kind !== 'codex') return null;
    return `${label(state.record)} answers a person at the keyboard, so a scheduled run cannot use it. Choose a model from another provider for this app.`;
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
          `The model this session uses, \`${sessionModel}\`, is not available: ${ended(card)} Pick another model.`,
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
    const cleared = this.file.apps[appId];
    if (model === null) {
      delete this.file.apps[appId];
      await this.write();
      if (cleared) this.options.emit({ type: 'provider/changed', provider: providerOf(cleared) });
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
    // Every surface that draws a resolved model holds the catalogue this
    // write changes, and refetches on this event.
    this.options.emit({ type: 'provider/changed', provider: card.provider });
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
    this.attach({ ...stored, derived: false });
    const state = this.states.get(id);
    if (!state) return `"${id}" could not be built`;
    state.hasKey = Boolean(body.key);
    if (stored.remote) {
      // A knock is a durable question on the other computer, not a wait
      // inside one connection, so the row is answered on the words it is
      // waiting on and the settled status arrives on the event.
      void this.probe(state).then(() =>
        this.options.emit({ type: 'provider/changed', provider: id }),
      );
      return this.wire(state);
    }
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
    // The dialer's endpoint unbinds with it, so a machine that added a
    // computer stops publishing itself to iroh's directory when it
    // removes the last one.
    await state.dial?.close();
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
      state.record.kind === 'codex'
        ? codexAdapter(state.record, this.options.codexBridgePath)
        : this.http(state.record);
    if (state.provider instanceof CodexProvider) state.provider.close();
    state.provider = provider;
    if (provider instanceof HttpProvider && state.record.kind === 'hearthd') state.image = provider;
    else delete state.image;
    delete state.account;
    state.models = [];
    state.unusable.clear();
    state.absent.clear();
    state.utilityRow = null;
    state.visionRows.clear();
    state.visionModel = null;
    state.checkedAt = Date.now();
    const pending = waiting(state.record, provider);
    state.status = pending.status;
    if (pending.message) state.message = pending.message;
    else delete state.message;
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
    const moved = status !== state.status || error.message !== state.message;
    state.message = error.message;
    state.checkedAt = Date.now();
    state.status = status;
    // A code that leaves the status alone still changes what the row
    // says: an endpoint that rejected tool definitions stays ready, and
    // its own words are what the row must show beside the user's claim.
    if (moved) this.options.emit({ type: 'provider/changed', provider: state.record.id });
  }

  /** The HTTP client one record speaks through. This machine's engine
   *  answers to the install's own inference token; every other record
   *  answers to the key the user pasted, and a paired engine to neither,
   *  because the iroh grant is already the principal there. */
  private http(record: ProviderRecord): HttpProvider | null {
    if (!record.baseUrl) return null;
    const openai = record.kind === 'openai-compatible' ? record.baseUrl : `${record.baseUrl}/v1`;
    return new HttpProvider(record.id, record.baseUrl, openai, () =>
      record.id === LOCAL_ENGINE_ID
        ? readInferenceToken()
        : this.options.secrets.get(keyAccount(record.id)),
    );
  }

  private add(base: ProviderRecord, error?: string): void {
    // What the user stated about a record they did not create sits in
    // `overrides` and is applied wherever that record came from.
    const record = base.derived ? { ...base, ...this.file.overrides[base.id] } : base;
    const provider =
      record.kind === 'codex'
        ? codexAdapter(record, this.options.codexBridgePath)
        : this.http(record);
    const pending = error
      ? { status: 'error' as const, message: error }
      : waiting(record, provider);
    const state: ProviderState = {
      record,
      provider,
      ...(provider instanceof HttpProvider && record.kind === 'hearthd' && { image: provider }),
      models: [],
      unusable: new Set(),
      absent: new Set(),
      utilityRow: null,
      visionModel: null,
      visionRows: new Set(),
      status: pending.status,
      ...(pending.message && { message: pending.message }),
      checkedAt: 0,
      hasKey: false,
    };
    this.states.set(record.id, state);
  }

  /** Opens a `hearthd` record's catalogue subscription and holds it open:
   *  every later change arrives on the engine's own stream. A provider
   *  with no such stream is asked for its model list instead. */
  private async probe(state: ProviderState): Promise<void> {
    if (state.record.kind !== 'hearthd' && state.record.kind !== 'codex') {
      await this.reach(state);
      return;
    }
    if (state.record.kind === 'codex') {
      await this.ask(state);
      return;
    }
    if (state.record.remote && !(await this.greet(state))) return;
    if (!(state.provider instanceof HttpProvider)) return;
    state.link = new EngineLink(state.provider, {
      onCatalog: (catalog) => {
        this.take(state, catalog);
        void this.identify(state).finally(() => {
          this.options.emit({ type: 'provider/changed', provider: state.record.id });
          void this.seedUtility().catch(() => {});
        });
      },
      // The last probe's cards stay, listed and disabled, so a user whose
      // model stopped working sees which one it was and why.
      onLost: (message) => {
        const before = answerOf(state);
        // A paired machine's row is worded about the machine at every
        // step, so a dropped iroh stream reads as the machine, not as the
        // stream.
        if (state.record.remote) this.wordMachine(state, state.dial?.closeReason() ?? null);
        else {
          state.status = 'unreachable';
          state.message = message;
          state.checkedAt = Date.now();
        }
        if (answerOf(state) !== before) {
          this.options.emit({ type: 'provider/changed', provider: state.record.id });
        }
      },
      onResidency: (frame) =>
        this.options.emit({
          type: 'model/residency',
          modelId: frame.modelId,
          state: frame.state,
          ...(frame.progress && { progress: frame.progress }),
        }),
      onPlan: (digest) =>
        this.options.emit({ type: 'plan/changed', provider: state.record.id, digest }),
    });
    await state.link.start();
  }

  /** Dials a paired machine and asks it the one question that settles the
   *  row. A completed dial is not an approved dial: the engine finishes
   *  the handshake and then closes a peer it holds no grant for, so the
   *  status comes from `POST /hello` and never from the connection.
   *  Answers whether the machine is serving. */
  private async greet(state: ProviderState): Promise<boolean> {
    const remote = state.record.remote;
    if (!remote) return false;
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
    state.provider = this.http(state.record);
    const provider = state.provider;
    try {
      if (!(provider instanceof HttpProvider)) throw new Error('the dial answered no address');
      const hello: HelloRequest = { contractVersion: CONTRACT_VERSION };
      const res = await provider.send('/hello', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(hello),
      });
      if (!res.ok) throw new Error(`the engine answered HTTP ${res.status}`);
      await res.json();
    } catch {
      this.wordMachine(state, dial.closeReason());
      return false;
    }
    return true;
  }

  /** What a paired machine's row says when it is not serving. A refusal
   *  and an absence are different facts and never read the same. It says
   *  "has not approved" rather than "declined", because the engine closes
   *  the same way whether the question was answered no or never answered
   *  at all, and naming a decline would be a guess told as a fact. */
  private wordMachine(state: ProviderState, closeReason: string | null): void {
    const name = state.record.remote?.name ?? label(state.record);
    const refused = closeReason?.includes(NOT_APPROVED) ?? false;
    state.status = refused ? 'unauthenticated' : 'unreachable';
    state.message = refused
      ? `${name} has not approved this computer. Approve it on that computer, then check again.`
      : `${name} did not answer. It may be off, or not on a network this computer can reach.`;
    state.checkedAt = Date.now();
  }

  /** This computer's own engine identity, read from the record's own base
   *  URL — loopback, behind the engine's own bearer token, never through
   *  the plane, which answers for whichever provider a request names. A
   *  paired machine states its id in the record, so the derived record is
   *  the only one with anything to ask. */
  private async identify(state: ProviderState): Promise<void> {
    if (state.endpointId || !(state.provider instanceof HttpProvider)) return;
    const res = await state.provider.send('/control/endpoint').catch(() => null);
    if (!res?.ok) return;
    const body = (await res.json().catch(() => null)) as { endpointId?: string } | null;
    if (body?.endpointId) state.endpointId = body.endpointId;
  }

  /** One handshake with the subscription binary: the account it is signed
   *  in as drives the row, and the models it offers become the cards. The
   *  cards carry the turn's tool set through the bridge, and their window
   *  is the one the user stated on the row — the vendor reports none. */
  private async ask(state: ProviderState): Promise<void> {
    state.checkedAt = Date.now();
    if (!(state.provider instanceof CodexProvider)) {
      state.status = 'not-installed';
      state.message = CODEX_ABSENT;
      return;
    }
    const probe = await state.provider.probe();
    state.status = probe.status;
    if (probe.message) state.message = probe.message;
    else delete state.message;
    if (probe.account) state.account = probe.account;
    else delete state.account;
    state.models = probe.models.map((row) => ({
      id: `${state.record.id}/${row.id}`,
      provider: state.record.id,
      name: row.name,
      kind: 'chat' as const,
      location: location(state.record),
      ...(state.record.contextTokens && { contextTokens: state.record.contextTokens }),
      // The turn's tool set reaches this card through the bridge: one
      // MCP server of ours, started for the turn and gone with it.
      tools: true,
      // A Codex turn carries text, so a picture on the branch reaches
      // this card as the core's description of it.
      vision: false,
      ...(MODEL_TABLE[row.id]?.params !== undefined && { params: MODEL_TABLE[row.id]?.params }),
    }));
    state.checkedAt = Date.now();
  }

  /** One catalogue read for a record with no event stream. What the
   *  provider answers becomes the row's cards; how it refused becomes the
   *  row's status and the row's message, in the provider's own words. */
  private async reach(state: ProviderState): Promise<void> {
    state.checkedAt = Date.now();
    const provider = state.provider;
    if (!(provider instanceof HttpProvider)) {
      state.status = 'error';
      state.message = 'the record states no base URL';
      return;
    }
    try {
      state.models = await cards(state.record, provider);
      state.status = 'ready';
      delete state.message;
    } catch (e) {
      // The last probe's cards stay, listed and disabled, so a user whose
      // model stopped working sees which one it was and why.
      state.status = failureStatus(e);
      state.message = e instanceof Error ? e.message : String(e);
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
      if (row.capabilities.vision) {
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
        identity: row.identity,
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
      return `The model chosen for this app, \`${chosen}\`, is not available: ${ended(card)}`;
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
    case 'embedding':
      return 'embedding';
    case 'vision':
    case 'transcription':
    case 'speech':
    case 'music':
    case 'rerank':
    case 'draft-eagle3':
    case 'draft-dflash':
    case 'draft-dspark':
    case 'draft-mtp':
      return null;
  }
}

function label(record: ProviderRecord): string {
  return record.label ?? record.remote?.name ?? record.id;
}

/** A reason as the end of a sentence. A record's reason is a fragment on
 *  one row and a whole sentence on another — a paired machine's row states
 *  one — so the full stop is added only where the reason has none. */
function ended(reason: string): string {
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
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

/** Where a record's bytes go, read from the host its base URL names. A
 *  kind is not a place, so the rule does not branch on one: a record
 *  pointed at loopback is `local` whatever it is, and one pointed at
 *  someone else's machine is `cloud`. A paired engine is `lan` with no
 *  host to read: iroh dials an endpoint id, and the machine is one the
 *  user owns. */
function location(record: ProviderRecord): ModelCard['location'] {
  // A subscription has no base URL to read a host from: the child reaches
  // the vendor, so every card it serves leaves the machine.
  if (record.kind === 'codex') return 'cloud';
  if (record.remote) return 'lan';
  return place(record.baseUrl ?? '');
}

/** `127.0.0.1`, `::1` and `localhost` give `local`; a private or
 *  link-local address, a `.local` name and a single-label host name give
 *  `lan`; every other host gives `cloud`. */
function place(baseUrl: string): ModelCard['location'] {
  let host: string;
  try {
    host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return 'cloud';
  }
  if (host === '127.0.0.1' || host === '::1' || host === 'localhost') return 'local';
  if (host.includes(':')) return /^(f[cd]|fe[89ab])/.test(host) ? 'lan' : 'cloud';
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return 'lan';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return 'cloud';
  return host.endsWith('.local') || !host.includes('.') ? 'lan' : 'cloud';
}

/** The runtimes a user brings, on the ports they serve on. No port is
 *  ever scanned: a refused connection on one of these means the runtime
 *  is not installed, and nothing is shown. */
const RUNTIMES: {
  id: string;
  kind: ProviderKind;
  label: string;
  baseUrl: () => string;
  probe: string;
}[] = [
  {
    id: 'ollama',
    kind: 'ollama',
    label: 'Ollama',
    baseUrl: ollamaHost,
    probe: '/api/version',
  },
  {
    id: 'lmstudio',
    kind: 'lmstudio',
    label: 'LM Studio',
    baseUrl: () => 'http://127.0.0.1:1234',
    probe: '/api/v1/models',
  },
];

/** How long a well-known port has to answer before the runtime behind it
 *  counts as absent. */
const DISCOVERY_DEADLINE_MS = 500;

/** What an LM Studio too old for the catalogue route is told. There is no
 *  second catalogue shape for one runtime. */
const LMSTUDIO_OLD =
  'This LM Studio is older than 0.4.0. Update it, or add it by hand as an OpenAI-compatible provider.';

/** What a runtime that answered 401 is told, since the key field beside
 *  the row is the remedy. */
const REQUIRE_AUTH =
  "LM Studio's Require Authentication is on. Paste the token from LM Studio's own settings on this row.";

/** Where this machine's Ollama listens: the variable Ollama itself binds
 *  by, where the user set one. */
function ollamaHost(): string {
  const stated = process.env.OLLAMA_HOST?.trim();
  if (!stated) return 'http://127.0.0.1:11434';
  return /^https?:\/\//.test(stated) ? stated.replace(/\/$/, '') : `http://${stated}`;
}

/** Whether anything is behind a URL. Any answer means the software is
 *  there — a 401 is a runtime asking for its token, a 404 is one too old
 *  to serve the route — while a refused connection means nothing is
 *  listening. */
async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(DISCOVERY_DEADLINE_MS) });
    return true;
  } catch {
    return false;
  }
}

/** What one row says right now, so a re-probe that moved nothing emits
 *  nothing. */
function answerOf(state: ProviderState): string {
  return `${state.status}:${state.models.length}:${state.message ?? ''}`;
}

/** The row a failed catalogue read leaves. The remedy differs by code, so
 *  the code decides and the shape of the body never does. */
function failureStatus(e: unknown): ProviderStatus['status'] {
  if (!(e instanceof InferenceError)) return 'error';
  if (e.code === 'upstream_auth') return 'unauthenticated';
  if (e.code === 'upstream_unavailable') return 'unreachable';
  return 'error';
}

/** Every card one record serves, from the catalogue its kind publishes. */
async function cards(record: ProviderRecord, provider: HttpProvider): Promise<ModelCard[]> {
  switch (record.kind) {
    case 'openai-compatible':
      return openAiCards(record, await catalogue<OpenAiModels>(provider, '/models', record));
    case 'ollama':
      return ollamaCards(record, provider);
    case 'lmstudio':
      return lmStudioCards(
        record,
        await catalogue<LmStudioModels>(provider, '/api/v1/models', record),
      );
    default:
      throw new InferenceError('engine_failed', `no adapter for kind ${record.kind}`, record.id);
  }
}

/** One catalogue call. A refusal carries the provider's own words, and a
 *  code that decides the row it leaves. */
async function catalogue<T>(
  provider: HttpProvider,
  path: string,
  record: ProviderRecord,
): Promise<T> {
  const res = await within(provider, record, path);
  if (!res.ok) throw await catalogueRefusal(res, record);
  return (await res.json()) as T;
}

/** One call a probe makes, under the deadline a row waits for. Anything
 *  that is not the provider's own answer is the provider not answering. */
async function within(
  provider: HttpProvider,
  record: ProviderRecord,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await provider.send(path, { ...init, signal: AbortSignal.timeout(REACH_DEADLINE_MS) });
  } catch (e) {
    if (e instanceof InferenceError) throw e;
    throw new InferenceError('upstream_unavailable', reason(e), record.id);
  }
}

async function catalogueRefusal(res: Response, record: ProviderRecord): Promise<InferenceError> {
  const text = await res.text().catch(() => '');
  if (res.status === 404 && record.kind === 'lmstudio') {
    return new InferenceError('engine_failed', LMSTUDIO_OLD, record.id);
  }
  const body = upstreamError(text);
  const message = body?.message ?? text.trim();
  if (res.status === 401 || res.status === 403) {
    return new InferenceError(
      'upstream_auth',
      record.kind === 'lmstudio' ? REQUIRE_AUTH : message || `HTTP ${res.status}`,
      record.id,
    );
  }
  return new InferenceError(
    upstreamCode(res.status, body?.code, false),
    message || `HTTP ${res.status}`,
    record.id,
  );
}

/** The fields every card carries whatever answered for it. */
function cardHead(
  record: ProviderRecord,
  model: string,
  name: string,
): Pick<ModelCard, 'id' | 'provider' | 'name' | 'location'> {
  return {
    id: `${record.id}/${model}`,
    provider: record.id,
    name,
    location: location(record),
  };
}

interface OpenAiModels {
  data?: { id?: unknown }[];
}

/** `GET /v1/models` reports a list of ids and nothing else, so the window
 *  and the two capabilities are what the record states, and the count is
 *  what the maintained table publishes about that name. */
function openAiCards(record: ProviderRecord, body: OpenAiModels): ModelCard[] {
  const out: ModelCard[] = [];
  for (const row of body.data ?? []) {
    if (typeof row.id !== 'string' || !row.id) continue;
    const published = MODEL_TABLE[row.id]?.params;
    out.push({
      ...cardHead(record, row.id, row.id),
      kind: 'chat',
      ...(record.contextTokens && { contextTokens: record.contextTokens }),
      tools: record.tools ?? false,
      vision: record.vision ?? false,
      ...(published !== undefined && { params: published }),
    });
  }
  return out;
}

interface OllamaTags {
  models?: { name?: unknown; digest?: unknown; details?: { parameter_size?: unknown } }[];
}

/** `POST /api/show` costs a round trip per model, and a digest names the
 *  content it answers about, so an answer is held for the life of the
 *  daemon. */
const ollamaCapabilities = new Map<string, string[]>();

/** Ollama states a model's capabilities on a call of its own and its
 *  rounded parameter count on the library listing. It reports no window
 *  at all, so a card's window is the number the user stated on the row,
 *  and a card with none is listed and cannot be run. */
async function ollamaCards(record: ProviderRecord, provider: HttpProvider): Promise<ModelCard[]> {
  const tags = await catalogue<OllamaTags>(provider, '/api/tags', record);
  const out: ModelCard[] = [];
  for (const row of tags.models ?? []) {
    if (typeof row.name !== 'string' || typeof row.digest !== 'string') continue;
    let capabilities = ollamaCapabilities.get(row.digest);
    if (!capabilities) {
      capabilities = await ollamaShow(provider, record, row.name);
      ollamaCapabilities.set(row.digest, capabilities);
    }
    const params = parseParams(row.details?.parameter_size);
    out.push({
      ...cardHead(record, row.name, row.name),
      kind: capabilities.includes('embedding') ? 'embedding' : 'chat',
      ...(record.contextTokens && { contextTokens: record.contextTokens }),
      tools: capabilities.includes('tools'),
      vision: capabilities.includes('vision'),
      ...(params !== undefined && { params }),
    });
  }
  return out;
}

async function ollamaShow(
  provider: HttpProvider,
  record: ProviderRecord,
  model: string,
): Promise<string[]> {
  const res = await within(provider, record, '/api/show', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  if (!res.ok) throw await catalogueRefusal(res, record);
  const body = (await res.json()) as { capabilities?: unknown };
  const stated = Array.isArray(body.capabilities) ? body.capabilities : [];
  return stated.filter((c): c is string => typeof c === 'string');
}

interface LmStudioModels {
  models?: {
    key?: unknown;
    display_name?: unknown;
    type?: unknown;
    params_string?: unknown;
    loaded_instances?: { config?: { context_length?: unknown } }[];
    capabilities?: { vision?: unknown; trained_for_tool_use?: unknown };
  }[];
}

/** LM Studio reports its whole library and what is loaded in one
 *  document. A loaded instance's `context_length` is what was actually
 *  allocated and is the window; the model's maximum is what the weights
 *  support and is never a budget. `type` is a closed set, and a row
 *  outside it names an endpoint shape no card can state. */
function lmStudioCards(record: ProviderRecord, body: LmStudioModels): ModelCard[] {
  const out: ModelCard[] = [];
  for (const row of body.models ?? []) {
    if (typeof row.key !== 'string' || !row.key) continue;
    if (row.type !== 'llm' && row.type !== 'embedding') continue;
    const loaded = row.loaded_instances?.[0]?.config?.context_length;
    const window = typeof loaded === 'number' ? loaded : record.contextTokens;
    const params = parseParams(row.params_string);
    out.push({
      ...cardHead(
        record,
        row.key,
        typeof row.display_name === 'string' ? row.display_name : row.key,
      ),
      kind: row.type === 'embedding' ? 'embedding' : 'chat',
      ...(window && { contextTokens: window }),
      tools: row.capabilities?.trained_for_tool_use === true,
      vision: row.capabilities?.vision === true,
      ...(params !== undefined && { params }),
    });
  }
  return out;
}

/** A rounded parameter string as a raw count: `"3.2B"` is 3.2 billion,
 *  and a mixture's `"26B-A4B"` is its total, which is the count before
 *  the dash. */
function parseParams(stated: unknown): number | undefined {
  if (typeof stated !== 'string') return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*([kmb])/i.exec(stated.trim());
  if (!match) return undefined;
  const [, size, unit] = match;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[unit?.toLowerCase() ?? ''];
  return scale === undefined ? undefined : Math.round(Number(size) * scale);
}

/** The subscription's adapter, or null when the binary the record names
 *  is not on this machine. */
function codexAdapter(record: ProviderRecord, bridgePath: string): CodexProvider | null {
  const bin = findCodex(record.binPath);
  return bin ? new CodexProvider(record.id, bin, bridgePath) : null;
}

/** The row one record starts at, before its probe has answered. A
 *  subscription with no binary is `not-installed` rather than an error,
 *  because the remedy is a path rather than a retry. */
function waiting(
  record: ProviderRecord,
  provider: HttpProvider | CodexProvider | null,
): { status: ProviderStatus['status']; message?: string } {
  if (provider) return { status: 'unreachable' };
  if (record.kind === 'codex') return { status: 'not-installed', message: CODEX_ABSENT };
  // A paired machine has no address until its dial answers, so a record
  // with no client is one whose dial has not run yet, not a broken one.
  if (record.kind === 'openai-compatible' || record.kind === 'hearthd') {
    return { status: 'unreachable' };
  }
  return { status: 'error', message: `no adapter for kind ${record.kind}` };
}

/** One provider's HTTP client: the OpenAI-compatible generation routes,
 *  a runtime's own catalogue routes, and the engine's control routes.
 *  On this machine's engine the bearer token is the principal; over the
 *  iroh proxy the grant already is, and a peer cannot read this machine's
 *  keychain. */
export class HttpProvider implements InferenceProvider, ImageProvider {
  private token?: string | null;

  constructor(
    readonly id: string,
    /** The record's own base URL: what a runtime's catalogue routes and
     *  the engine's control routes hang off. */
    readonly baseUrl: string,
    /** What `/chat/completions` and `/images/generations` hang off. A
     *  runtime serves them under `/v1`; an OpenAI-compatible record's
     *  base URL already names them. */
    private readonly openai: string,
    /** This record's bearer token, or null when it takes none. A key
     *  that changes is written through a new client, so the answer is
     *  read once and held. */
    private readonly key: () => Promise<string | null>,
  ) {}

  /** The headers every request to this provider carries. */
  async headers(): Promise<Record<string, string>> {
    if (this.token === undefined) this.token = await this.key();
    return this.token ? { authorization: `Bearer ${this.token}` } : {};
  }

  /** One image. The engine answers a job at once and renders it from its
   *  queue; this call follows the job until it ends, and cancels it on
   *  the host when the caller aborts. */
  async generateImage(
    request: ImageGenerationRequest,
    signal: AbortSignal,
  ): Promise<ImageGenerationResponse> {
    const submitted = await this.request(`${this.openai}/images/generations`, {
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
   *  An idle deadline covers a provider that went to sleep on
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
      res = await this.request(`${this.openai}/chat/completions`, {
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
      throw await this.refusal(res, Boolean(request.tools?.length));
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

  /** One request to a path under the record's own base URL: a runtime's
   *  catalogue routes and the engine's control routes. */
  async send(path: string, init?: RequestInit): Promise<Response> {
    return this.request(`${this.baseUrl}${path}`, init);
  }

  /** One request to this provider. A connection that never opens is the
   *  provider being away, which is a code the record's status reads. */
  private async request(url: string, init?: RequestInit): Promise<Response> {
    const headers = {
      ...(await this.headers()),
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    };
    try {
      return await fetch(url, { ...init, headers });
    } catch (e) {
      if (init?.signal?.aborted) throw e;
      throw new InferenceError('upstream_unavailable', reason(e), this.id);
    }
  }

  /** The error a non-2xx answer states, classified for the caller that
   *  keys on the code. A third party answers in its own vocabulary, so
   *  the status carries the classification where the body does not, and
   *  the words shown are always the upstream's own. */
  private async refusal(res: Response, sentTools = false): Promise<InferenceError> {
    const text = await res.text().catch(() => '');
    const named = parseError(text);
    if (named) return new InferenceError(named.code, named.message, this.id);
    const body = upstreamError(text);
    const message = body?.message ?? text.trim() ?? '';
    return new InferenceError(
      upstreamCode(res.status, body?.code, sentTools),
      message || `HTTP ${res.status}`,
      this.id,
    );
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
      onPlan: (digest: string) => void;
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
    if (event.type === 'plan/changed') {
      this.on.onPlan(event.digest);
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

/** Every code the contract names. A third party answers in a vocabulary
 *  of its own, so a body is only read as the contract's when the code it
 *  states is one of these. */
const CONTRACT_CODES: Record<InferenceErrorCode, true> = {
  contract_version: true,
  invalid_request: true,
  invalid_config: true,
  model_unknown: true,
  model_unavailable: true,
  context_overflow: true,
  no_capacity: true,
  engine_failed: true,
  tools_unsupported: true,
  upstream_auth: true,
  upstream_rate_limit: true,
  upstream_unavailable: true,
  disk_full: true,
  checksum_mismatch: true,
  checksum_unavailable: true,
  engine_absent: true,
  not_approved: true,
};

function parseError(text: string): InferenceErrorBody['error'] | null {
  try {
    const body = JSON.parse(text) as Partial<InferenceErrorBody>;
    const error = body.error;
    if (
      error &&
      typeof error.code === 'string' &&
      typeof error.message === 'string' &&
      CONTRACT_CODES[error.code]
    ) {
      return error;
    }
  } catch {
    return null;
  }
  return null;
}

/** The OpenAI error body a third party answers with: `error` as an object
 *  carrying its own vocabulary, or as a bare sentence, which is the shape
 *  Ollama uses. */
function upstreamError(text: string): { code?: string; message?: string } | null {
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === 'string') return { message: body.error };
    if (body.error && typeof body.error === 'object') {
      const error = body.error as { code?: unknown; message?: unknown };
      return {
        ...(typeof error.code === 'string' && { code: error.code }),
        ...(typeof error.message === 'string' && { message: error.message }),
      };
    }
  } catch {
    return null;
  }
  return null;
}

/** What a third party's refusal is, in the contract's vocabulary. A 400
 *  on a request that carried tool definitions is the endpoint rejecting
 *  them, which is the one thing about an OpenAI-compatible record that
 *  nobody could ask the endpoint in advance; it refuses the turn and
 *  edits nothing the user typed. */
function upstreamCode(
  status: number,
  code: string | undefined,
  sentTools: boolean,
): InferenceErrorCode {
  if (code === 'context_length_exceeded') return 'context_overflow';
  if (status === 401 || status === 403) return 'upstream_auth';
  if (status === 429) return 'upstream_rate_limit';
  if (status >= 500) return 'upstream_unavailable';
  if (status === 400 && sentTools) return 'tools_unsupported';
  return 'engine_failed';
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
    ...(request.temperature !== undefined && { temperature: request.temperature }),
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

/**
 * Control: the first-party half of the contract — everything the OpenAI
 * shape cannot express. Served by the inference client beside the generation
 * routes.
 */

/** The handshake. Version mismatch is answered, never silently dropped. */
export interface HelloRequest {
  contractVersion: string;
}

export interface HelloResponse {
  contractVersion: string;
  /** Set when the requester's major version is older than the server's:
   *  a human-readable statement that the requester must update. The
   *  requester surfaces it; it does not retry. */
  outdated?: string;
}

export interface HealthStatus {
  ok: boolean;
  /** Engine and host details a requester may show in diagnostics. */
  detail?: string;
  /** The daemon's own version, for the update card. */
  version: string;
  /** Every engine kind the host knows, with the state of the one it
   *  selected. */
  engines: EngineState[];
  /** Set when a selected engine is not running. */
  degraded?: boolean;
}

export interface EngineState {
  /** The engine kind: `llama.cpp`, `stable-diffusion.cpp`. */
  name: string;
  /** The selected build, e.g. `b10825`. */
  version: string;
  state: 'running' | 'stopped' | 'failed';
  reason?: string;
}

/** The task served by the model's runtime adapter. */
export type CatalogRole =
  | 'chat'
  | 'utility'
  | 'vision'
  | 'image'
  | 'transcription'
  | 'speech'
  | 'music'
  | 'embedding'
  | 'rerank'
  | 'draft-eagle3'
  | 'draft-dflash'
  | 'draft-dspark'
  | 'draft-mtp';

export type CatalogModelState =
  'absent' | 'downloading' | 'present' | 'loading' | 'resident' | 'failed' | 'unavailable';

/** How much of a model the device holds: a fraction of its layers, none of
 *  them, or all of them. */
export type GpuOffload = number | 'off' | 'max';

/** What the engine allocated for a loaded model, and the load settings it
 *  was asked for; present only while it is loaded. `contextLength` here is
 *  the effective window, which `--fit` may have made smaller than the plan.
 *  A setting no layer of the resolution order stated is absent, because the
 *  value is the engine's own and the host does not know it. */
export interface ModelInstance {
  contextLength: number;
  gpuOffload?: GpuOffload;
  flashAttention?: boolean;
  loadedAt: number;
  keepAliveSeconds: number;
  /** Seconds since the last request through this model ended, which is
   *  what the keep-alive counts; null while one is streaming through it. */
  idleSeconds: number | null;
  pinned: boolean;
  /** The engine's own `timings.predicted_per_second` from its last
   *  completion, passed through unchanged. */
  tokensPerSecond?: number;
}

/** Resolved publisher identity, independent of the model architecture. */
export interface ModelIdentity {
  publisher: string;
  /** The Hub repository whose publisher supplies the artwork; null for other sources. */
  repository: string | null;
}

/** One model this engine serves, in every state from absent to resident. */
export interface CatalogModel {
  /** `<publisher>/<model>` on this device. */
  id: string;
  name: string;
  identity: ModelIdentity;
  role: CatalogRole;
  engine: string;
  format: string;
  quantization: string;
  sizeBytes: number;
  /** The raw parameter count the file states, or null. */
  params: number | null;
  /** What the weights support, never a budget. */
  maxContextLength: number | null;
  /** The load config the host resolved and will ask the engine for. */
  plannedContextLength: number | null;
  capabilities: { vision: boolean; tools: boolean; reasoning: boolean; tasks: string[] };
  /** Every row this engine serves is on its own device. */
  location: 'device';
  /** The provider id recorded on every turn that runs here. */
  provider: string;
  state: CatalogModelState;
  /** On `failed` and `unavailable`: `engine_absent`, `checksum_mismatch`,
   *  `disk_full`, … */
  reason?: string;
  /** While `downloading`. */
  progress?: DownloadProgressBytes;
  instance?: ModelInstance;
  curated: boolean;
  /** A Hub download outside the curated set that no plan names: nothing
   *  installed through a plan still counts on it. */
  unused: boolean;
}

export interface DownloadProgressBytes {
  receivedBytes: number;
  totalBytes: number;
}

/** `GET /control/models`: the library and what is loaded, in one document. */
export interface ModelCatalog {
  catalogVersion: string;
  /** The tier this host's device memory earns: `small`, `mid` or `large`. */
  tier: string;
  /** Every byte the tier holds, downloaded or not. */
  tierBytes: number;
  /** The ids the tier offers this machine, in the tier's order. */
  tierModels: string[];
  /** The `role: "vision"` model that describes images for a text-only
   *  chat model, or null. */
  visionModel: string | null;
  models: CatalogModel[];
}

/** Where a model comes from. A closed union: a record naming anything
 *  else has no adapter and says so on its row. */
export type ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible' | 'codex';

/** The endpoint shape a model answers on. */
export type ModelKind = 'chat' | 'embedding' | 'image';

/** One model as the platform's registry offers it. No daemon serves a
 *  card: its id and its location are facts about the provider record,
 *  which only the registry holds. */
export interface ModelCard {
  /** `<providerId>/<modelId>`; globally unique across every provider. */
  id: string;
  provider: string;
  name: string;
  /** Publisher identity supplied by a model catalogue, when known. */
  identity?: ModelIdentity;
  /** The endpoint shape. An app declares the kind its agent needs. */
  kind: ModelKind;
  /** Derived from the resolved host: `127.0.0.1`, `::1` and `localhost`
   *  give `local`; a private or link-local address, a `.local` name and a
   *  single-label host name give `lan`; every other host gives `cloud`. */
  location: 'local' | 'lan' | 'cloud';
  /** The effective window, in tokens. Absent when neither the provider
   *  nor the record states one; a card with no window is never offered. */
  contextTokens?: number;
  /** Whether the model accepts request-side tool definitions. */
  tools: boolean;
  /** Whether the model accepts image content parts. */
  vision: boolean;
  /** The model's own parameter count, in the raw unit the engine states —
   *  a 4-billion-parameter model carries `4022458880`, never `4`. Absent
   *  when nothing states one; absent is unknown, never zero. */
  params?: number;
}

/** One provider record as a wire answer: what the Providers page and the
 *  picker draw, without the live client behind it. */
export interface ProviderStatus {
  id: string;
  kind: ProviderKind;
  label: string;
  location: 'local' | 'lan' | 'cloud';
  status: 'ready' | 'unreachable' | 'unauthenticated' | 'not-installed' | 'error';
  /** The upstream's own words, rendered as quoted untrusted text. */
  message?: string;
  checkedAt: number;
  modelCount: number;
  /** False for a record the registry derives rather than the user creates. */
  removable: boolean;
  /** Present on a signed-in subscription record. */
  account?: { email: string; plan: string };
  /** Whether a key is stored. Never the key. */
  hasKey: boolean;
  /** The iroh identity a `hearthd` record serves from: the endpoint id a
   *  paired machine is dialled at, and this computer's own engine id on
   *  the derived record. It is what lets a surface offering the account's
   *  computers leave out the ones already serving models here. */
  endpointId?: string;
  /** The fields the Providers page edits through `PATCH /provider/:id`,
   *  as they stand. Absent where the record states none. */
  baseUrl?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
  binPath?: string;
}

/** What one installed app's next turn runs on: the card it resolves to
 *  and whether a person chose it, or the reason it resolves to none with
 *  the rows this device's engine could pull to meet it. */
export type AppModelChoice =
  { model: string; chosen: boolean } | { model: null; reason: string; candidates: string[] };

/** `GET /inference/models` on the platform: every provider, the merged
 *  catalogue and what each role and each installed app resolves to. */
export interface InferenceCatalog {
  providers: ProviderStatus[];
  models: ModelCard[];
  roles: { chat?: string; utility?: string };
  apps: Record<string, AppModelChoice>;
}

export type InferenceErrorCode =
  | 'contract_version'
  | 'invalid_request'
  | 'invalid_config'
  | 'model_unknown'
  | 'model_unavailable'
  | 'context_overflow'
  | 'no_capacity'
  | 'engine_failed'
  | 'tools_unsupported'
  | 'upstream_auth'
  | 'upstream_rate_limit'
  | 'upstream_unavailable'
  | 'disk_full'
  | 'checksum_mismatch'
  | 'checksum_unavailable'
  | 'engine_absent'
  | 'not_approved';

/** Every error body the inference client answers. */
export interface InferenceError {
  error: { code: InferenceErrorCode; message: string };
}

/** The frames on `GET /control/events`. */
export type ControlEvent =
  | {
      type: 'model/residency';
      modelId: string;
      state: CatalogModelState;
      progress?: DownloadProgressBytes;
    }
  | ({ type: 'render/progress'; jobId: string } & RenderState)
  | { type: 'engine/state'; engines: EngineState[] }
  | { type: 'catalog/changed' }
  | { type: 'plan/changed'; digest: string };

/** A render job as `GET /control/renders/:jobId` and the progress frame
 *  state it: `waiting` is a job at the head that stepped back because
 *  turns were still running. */
export type RenderState =
  | { state: 'queued' }
  | { state: 'waiting'; running: number }
  | { state: 'running'; progress: number }
  | { state: 'done' }
  | { state: 'cancelled' }
  | { state: 'failed'; error: string };

/** `GET /control/renders/:jobId`: the state, and the image once done. */
export type RenderJob = RenderState & { data?: { b64Json: string }[] };

/** One runtime build as the engine set names it. */
export interface RuntimeSpec {
  name: string;
  engine: string;
  /** The GitHub repository whose release carries the assets, as
   *  `owner/name`: the family's upstream, or a fork the user added. */
  repo: string;
  /** How the runtime executes: one server child driven over HTTP, or one
   *  job process per request. */
  shape: 'server' | 'job';
  build: string;
  platform: string;
  cpu: { arch: string };
  gpu: { make: string | null; framework: string };
  formats: string[];
  roles: string[];
  /** The build a host of this platform takes for the kind when nothing
   *  names another. */
  default: boolean;
  assets: { url: string; sha256: string; bytes: number }[];
}

/** Who an installation plan is for: the user's library, or one inference
 *  slot of an app, with the digest of the app archive the catalogue listed
 *  where there was one. */
export type PlanOwner =
  { kind: 'library' } | { kind: 'app'; app: string; slot: string; artifact?: string };

/** Where an installation plan stands. */
export type PlanState =
  | 'prepared'
  | 'awaiting_approval'
  | 'installing'
  | 'ready'
  | 'failed'
  | 'cancelled'
  | 'denied'
  | 'expired';

/** One installation plan on the Server's local plane: the model it
 *  downloads, the runtime that runs it, what the whole of it costs, and
 *  where the work stands. The digest names the plan. */
export interface InstallPlan {
  digest: string;
  owner: PlanOwner;
  requester: string;
  target: string;
  runtime: RuntimeSpec;
  /** Whether the plan installs the runtime, or only uses it. */
  install: boolean;
  /** Whether the plan makes its build the family's active build once it
   *  is ready, because the owner named that build. */
  select: boolean;
  /** Whether the runtime's survey has passed on the Server; a build the
   *  plan installs is checked once it is on disk. */
  verified: boolean;
  model: {
    id: string;
    name: string;
    role: string;
    engine: string;
    quantization: string;
    files: { path: string; part: string; sizeBytes: number }[];
  };
  cost: { fetchBytes: number; storeBytes: number; reusedBytes: number; freeBytes: number };
  state: PlanState;
  reason?: string;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
}

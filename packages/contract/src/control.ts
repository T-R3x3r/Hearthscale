/**
 * Control: the first-party half of the contract — everything the OpenAI
 * shape cannot express. Served by the inference client beside the generation
 * routes.
 *
 * Stubs: shapes fill in as the desktop harness and inference client grow
 * their first vertical slice.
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

/** The task a model serves. Four values, and no surface admits a fifth. */
export type CatalogRole = 'chat' | 'utility' | 'vision' | 'image';

export type CatalogModelState =
  | 'absent'
  | 'downloading'
  | 'present'
  | 'loading'
  | 'resident'
  | 'failed'
  | 'unavailable';

/** What the engine allocated for a loaded model; present only while it is
 *  loaded. `contextLength` here is the effective window, which `--fit` may
 *  have made smaller than the plan. */
export interface ModelInstance {
  contextLength: number;
  flashAttention: boolean;
  loadedAt: number;
  keepAliveSeconds: number;
  pinned: boolean;
  /** The engine's own `timings.predicted_per_second` from its last
   *  completion, passed through unchanged. */
  tokensPerSecond?: number;
}

/** One row of the catalogue: a model this engine serves, in every state
 *  from absent to resident. */
export interface CatalogModel {
  /** `<publisher>/<model>` on this device. */
  id: string;
  name: string;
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
  capabilities: { vision: boolean; tools: boolean };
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
}

export interface DownloadProgressBytes {
  receivedBytes: number;
  totalBytes: number;
}

/** `GET /control/models`: the library and what is loaded, in one document. */
export interface ModelCatalog {
  catalogVersion: string;
  tier: string;
  /** The `role: "vision"` model that describes images for a text-only
   *  chat model, or null. */
  visionModel: string | null;
  models: CatalogModel[];
}

export type InferenceErrorCode =
  | 'contract_version'
  | 'model_unknown'
  | 'model_unavailable'
  | 'context_overflow'
  | 'no_capacity'
  | 'engine_failed'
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
  | { type: 'catalog/changed' };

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

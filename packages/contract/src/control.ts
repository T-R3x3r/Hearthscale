/**
 * Control: the first-party half of the inference contract — everything the
 * OpenAI shape cannot express. Served by the Server (`hearthd`) beside the
 * generation routes.
 */
import type { Embedding } from './platform.ts';
import type { FirstInstallModel, OfferedLicense } from './recommend.ts';

/** The handshake. Version mismatch is answered, never silently dropped. */
export interface HelloRequest {
  contractVersion: string;
}

export interface HelloResponse {
  contractVersion: string;
  /** Set when the requester's major version differs from the server's: a
   *  human-readable statement of the mismatch. The requester surfaces it;
   *  it does not retry. */
  outdated?: string;
  /** The Server's id: a random UUID made at its first start, the
   *  `distinct_id` of its usage events. */
  serverId: string;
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
  /** The runtime families whose newer build the person has not seen. */
  runtimeUpdates: string[];
}

/** The names a person reads for the runtime families whose id is not
 *  their name. */
const RUNTIME_NAMES: Record<string, string> = {
  diffusers: 'Diffusers',
  'nemo-speech': 'NeMo-Speech.cpp',
};

/** The name a person reads for a runtime family, by its engine id. */
export const runtimeName = (engine: string) => RUNTIME_NAMES[engine] ?? engine;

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
  | 'video'
  | 'transcription'
  | 'speech'
  | 'music'
  | 'separation'
  | 'upscale'
  | 'diarization'
  | 'embedding'
  | 'rerank'
  | 'draft-eagle3'
  | 'draft-dflash'
  | 'draft-dspark'
  | 'draft-mtp'
  | 'adapter';

export const isDraftRole = (role: string): boolean =>
  role === 'draft-eagle3' ||
  role === 'draft-dflash' ||
  role === 'draft-dspark' ||
  role === 'draft-mtp';

/** Weights that load only beside another model: a draft or an adapter. */
export const isAuxiliaryRole = (role: string): boolean => isDraftRole(role) || role === 'adapter';

export type CatalogModelState =
  'absent' | 'downloading' | 'present' | 'loading' | 'resident' | 'failed' | 'unavailable';

/** How much of a model the device holds: a fraction of its layers, none of
 *  them, or all of them. */
export type GpuOffload = number | 'off' | 'max';

/** How much a model thinks before it answers, least first, as a chat
 *  request's `reasoning_effort` names it: `none` is Off and `max` thinks
 *  with no limit. A model that lacks a level runs at the nearest one it
 *  has, the higher of two as near. */
export type Reasoning = 'none' | 'low' | 'medium' | 'high' | 'max';

/** What the engine allocated for a loaded model, and the load settings it
 *  was asked for; present only while it is loaded. `contextLength` here is
 *  the effective window of one slot, which `--fit` may have made smaller
 *  than the plan; a model that reads no window, such as a speech engine's,
 *  has none. A setting no layer of the resolution order stated is absent,
 *  because the value is the engine's own and the host does not know it. */
export interface ModelInstance {
  contextLength?: number;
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

/** Resolved publisher identity, independent of the model architecture.
 *  `GET /v1/publishers/{owner}/picture` answers the picture of the Hub
 *  user or organisation `repository` names first: its bytes as
 *  `image/png`, `image/jpeg`, `image/webp`, `image/gif` or
 *  `image/svg+xml`, with `cache-control: max-age=86400`. A 404
 *  `invalid_request` says no picture is known for the owner, and a 400
 *  `invalid_request` refuses a name that is not one Hub path segment of
 *  ASCII letters, digits, `-`, `_` and `.`. */
export interface ModelIdentity {
  publisher: string;
  /** The Hub repository whose publisher supplies the artwork; null for other sources. */
  repository: string | null;
}

/** What a transcription model's card and file state about it. A list is empty,
 *  and a field null, where neither says. */
export interface SpeechFacts {
  /** The languages it hears, by their short codes. */
  languages: string[];
  /** The percent of words, or of characters in a language written without
   *  spaces, its publisher measured wrong on a public test set, by language. */
  errors: Record<string, number>;
  /** How long 30 s of speech took on a graphics device, as its publisher measured
   *  it on the reference computer most like its Server. */
  seconds: number | null;
  /** The same on the processor. */
  processorSeconds: number | null;
  /** It writes English from another language. */
  translates: boolean | null;
  /** It tells the language by itself. */
  detects: boolean | null;
}

/** One model this engine serves, in every state from absent to resident. */
export interface CatalogModel {
  /** `<publisher>/<model>` on this device. */
  id: string;
  name: string;
  /** The name the person sees the model under, in every list and in the
   *  Server's own words. */
  label: string;
  identity: ModelIdentity;
  role: CatalogRole;
  engine: string;
  format: string;
  quantization: string;
  sizeBytes: number;
  /** The projector's among `sizeBytes`, 0 where the model has none. */
  projectorBytes: number;
  /** The raw parameter count the file states, or null. */
  params: number | null;
  /** What the weights support, never a budget. */
  maxContextLength: number | null;
  /** The window one request gets: a slot's, as the loaded instance states
   *  it while one is resident, and before that the plan's pool divided by
   *  the slots. */
  contextTokens: number | null;
  capabilities: {
    vision: boolean;
    tools: boolean;
    reasoning: boolean;
    /** The levels a request's `reasoning_effort` names that the model
     *  thinks at, least first; absent for a model that does not think. */
    reasoningLevels?: Reasoning[];
    /** The level a request that names none runs at, where the model's
     *  settings run it at one. */
    reasoningLevel?: Reasoning;
    tasks: string[];
    speech?: SpeechFacts;
  };
  /** Every row this engine serves is on its own device. */
  location: 'device';
  /** The provider id recorded on every turn that runs here. */
  provider: string;
  state: CatalogModelState;
  /** On `failed` and `absent`, why the last load or download failed; on
   *  `unavailable`, in words, what the model needs to run here and where
   *  the person gets it. */
  reason?: string;
  /** While `downloading`. */
  progress?: DownloadProgressBytes;
  /** How much of the load is done, 0 to 1, while `loading` and the runtime
   *  reports it. */
  load?: number;
  instance?: ModelInstance;
  curated: boolean;
  /** A Hub download outside the curated set that no plan names: nothing
   *  installed through a plan still counts on it. */
  unused: boolean;
  /** Why this computer cannot hold the model and still leave half of its
   *  system memory to everything else, in words, weighed from its total
   *  memory and the model's files, never from what is free at the moment.
   *  Stated for a present model of a language runtime that does not fit. */
  cramped?: string;
  /** What loading the model takes now, as the memory broker plans it:
   *  stated for a present model of a language runtime that its build has
   *  read, and not while it is resident; for a present media model, what a
   *  job of it takes for the request the plan's words name. */
  memory?: MemoryPlan;
  /** The kinds of media job the model runs, by kind. */
  jobs: Record<string, JobSpec>;
  /** For a present adapter, the ids of the present models it fits. */
  fits?: string[];
  /** For an adapter, the prompt words that bring out what it learned. */
  triggers?: string[];
  /** The licence the recommendation states. */
  license?: OfferedLicense;
  /** The bytes of the newer files the recommendation names for this model. */
  newerBytes?: number;
  /** Embedding models only: how the recommendation writes their inputs. */
  embedding?: Embedding;
}

/** A job kind a model runs: the JSON Schema (draft-07) of its input, every
 *  object of it closed. A property of `"format": "asset"`, alone or as the
 *  items of an array, names a file by its asset id on the app's side,
 *  `contentMediaType` saying what it takes, and its `description` the
 *  limits the model sets on it; it reaches the Server as a `RenderUpload`
 *  in the same place. A property of `"format": "model"` names another
 *  model of the same Server by its card id; it reaches the Server as that
 *  model's id. A property's `default` is what the model's saved settings
 *  give a job that leaves it out. */
export interface JobSpec {
  input: Record<string, unknown>;
}

/** An asset field's value in a render request: an upload of the
 *  requester's. */
export interface RenderUpload {
  upload: string;
}

/** `POST /control/uploads`: one file a render request will name, its bytes
 *  the body, streamed, `Content-Type` its media type and `Content-Length`
 *  its size, which the Server's free disk must hold before it keeps any;
 *  an upload that sends nothing for 60 s is refused. An upload is its
 *  requester's alone. The job a render request queues takes the uploads
 *  it names, and they go when that job ends; a render request whose input
 *  fits its model but which the Server refuses removes the uploads it
 *  names. `DELETE /control/uploads/{id}` removes an upload of the
 *  requester's that no job has taken, which otherwise goes an hour after
 *  it arrived; every upload goes as the Server starts. */
export interface UploadAccepted {
  upload: string;
  /** The bytes the Server holds. */
  bytes: number;
}

/** The plan of a load or a media job against the memory as it stands, in
 *  MiB. A loaded model's process holds the graphics and system memory, and
 *  may fill the growth beside them as it keeps conversations ready; a
 *  job's process holds them at most while it runs. */
export interface MemoryPlan {
  graphicsMib: number;
  systemMib: number;
  growthMib: number;
  /** The graphics and system memory together, written as the words write
   *  an amount of memory. */
  takes: string;
  /** The context a language model's load takes, shorter than its settings
   *  ask where the memory free now holds no more; absent for a media job. */
  contextTokens?: number;
  /** Whether the broker takes the load or the job now: it starts at once,
   *  or once the busy models and jobs it waits for finish. It is the check
   *  a load or a job meets as it starts, on the memory free now, and the
   *  catalogue says it changed when it does. */
  ready: boolean;
  /** The plan in words, or why the load cannot start now: the limit that
   *  stops it, the system memory free or what Windows can still commit,
   *  and what the person closes or changes. */
  words: string;
}

export interface DownloadProgressBytes {
  receivedBytes: number;
  totalBytes: number;
}

/** What Hearthscale's api recommends for this computer, by its rows' ids. */
export interface ModelRecommendations {
  /** Why the last question got no answer, in words. */
  problem?: string;
  /** For each kind, what runs on this computer, best first. */
  ranked: Record<string, string[]>;
  firstInstall: FirstInstallModel[];
}

/** `GET /control/models`: the library and what is loaded, in one document.
 *  `POST /control/models/:publisher/:model/warm` loads one of them as a
 *  chat request would, before the request: its body may name
 *  `contextTokens`, the least context the request will need, as a chat
 *  request's `context_tokens` does. It answers 202 at once with no body,
 *  and the load shows in `model/residency` frames. */
export interface ModelCatalog {
  /** The model the Server recommends on this computer for each role: the
   *  first install's for each role it names, the recommendation's best for
   *  each other kind. */
  recommended: Record<string, string>;
  /** Whether this computer runs models on a graphics device. */
  graphics: boolean;
  /** The Server still installs a runtime the recommendation and its
   *  models wait on; it settles once every one is in or has failed. */
  runtimesInstalling: boolean;
  /** The `role: "vision"` model that describes images for a text-only
   *  chat model, or null. */
  visionModel: string | null;
  models: CatalogModel[];
  /** Absent on a Server older than the recommendations of the api. */
  recommendations?: ModelRecommendations;
}

/** Every code an error body of the Server states. */
export const INFERENCE_ERROR_CODES = [
  'contract_version',
  'invalid_request',
  'invalid_config',
  'model_unknown',
  'model_unavailable',
  'context_overflow',
  'no_capacity',
  'engine_failed',
  'upstream_unavailable',
  'disk_full',
  'checksum_mismatch',
  'checksum_unavailable',
  'engine_absent',
  'not_approved',
  'cancelled',
  'plan_unknown',
  'stream_unknown',
] as const;

export type InferenceErrorCode = (typeof INFERENCE_ERROR_CODES)[number];

/** Every error body the Server answers. A `context_overflow` states the
 *  tokens the request takes and the window the model loaded with, the
 *  longest the model reads where the request is longer than that, or the
 *  longest that memory holds where a load with the request's context does
 *  not fit, where the runtime counts them. */
export interface InferenceError {
  error: {
    code: InferenceErrorCode;
    message: string;
    requestTokens?: number;
    contextTokens?: number;
  };
}

/** The frames on `GET /control/events`. */
export type ControlEvent =
  | {
      type: 'model/residency';
      modelId: string;
      state: CatalogModelState;
      progress?: DownloadProgressBytes;
      /** How much of the load is done, 0 to 1, on a `loading` frame whose
       *  runtime reports it; sent again as it moves while the model loads. */
      load?: number;
      /** Why the load has not started, on a `loading` frame whose load waits
       *  for memory that busy models hold. */
      waiting?: string;
    }
  | ({ type: 'render/progress'; jobId: string } & RenderState)
  | { type: 'engine/state'; engines: EngineState[] }
  | { type: 'catalog/changed' }
  | { type: 'plan/changed'; digest: string };

/** `POST /control/renders`: one media job. `kind` names the adapter, and
 *  `input` must fit the schema the model lists for that kind in `jobs`,
 *  each asset field a `RenderUpload`; the Server refuses a misfit in words.
 *  An `interactive` job, one a person waits on, runs before every `batch`
 *  job of its lane; every job names its priority. */
export interface RenderRequest {
  kind: string;
  model: string;
  input: Record<string, unknown>;
  priority: 'interactive' | 'batch';
}

/** The kinds of media job the Server's adapters run. */
export type RenderKind =
  | 'image'
  | 'video'
  | 'music'
  | 'speech'
  | 'transcription'
  | 'separation'
  | 'upscale'
  | 'diarization';

/** `POST /v1/tokenize`: a text to count on a language model. */
export interface TokenizeRequest {
  model: string;
  text: string;
}

/** The tokens the text takes on the model, by its runtime's own tokenizer. */
export interface TokenCount {
  tokens: number;
}

/** `POST /v1/audio/transcriptions/streams` opens a transcription stream
 *  on a transcription model; the answer names the stream. `pauses` says
 *  whether a pause in the sound ends a segment; else one segment runs
 *  until the stream ends. `words` names terms the sound holds, such as
 *  names: an engine that takes hints favours them, and on any other the text
 *  is corrected to them. `aliases` names, for a term, what the model may write
 *  for it. `translate` asks for English on a model that translates, or not,
 *  over the model's saved setting; any other model writes what it hears.
 *  `filterSilence` leaves out what holds no voice, once the voice detector runs. */
export interface TranscriptionStreamOpen {
  model: string;
  language?: string;
  pauses: boolean;
  words?: string[];
  aliases?: Record<string, string[]>;
  translate?: boolean;
  filterSilence?: boolean;
}

/** `live` says whether the open segment's words come while they are
 *  spoken, as `partial` frames; else each segment comes once it ends. */
export interface TranscriptionStreamOpened {
  id: string;
  live: boolean;
}

/** `POST /v1/audio/transcriptions/streams/{id}/audio`: at most 10 s of
 *  16 kHz mono 16-bit little-endian PCM, in base64. */
export interface TranscriptionStreamAudio {
  pcm: string;
}

/** The frames on `GET /v1/audio/transcriptions/streams/{id}/events`: the
 *  open segment's text so far, each segment's text with its start and end
 *  in seconds from the stream's start, in order, a segment that failed,
 *  and `done` after the last. */
export type TranscriptionStreamEvent =
  | {
      type: 'partial';
      index: number;
      text: string;
      /** The words after `text` that may still change. */
      tentative?: string;
    }
  | { type: 'segment'; index: number; start: number; end: number; text: string }
  | { type: 'error'; index: number; message: string }
  | { type: 'done' };

/** The answer to `POST /control/renders`, sent at once. */
export interface RenderAccepted {
  jobId: string;
}

/** One file a completed media job made; `bytes` is its size. */
export interface RenderOutput {
  name: string;
  mediaType: string;
  bytes: number;
}

/** A media job as `GET /control/renders/:jobId` and the progress frame
 *  state it: `waiting` is a job at the head of its lane held back for the
 *  `reason` it states, such as busy models holding the memory it needs.
 *  A running job's `progress` is the share done, 0 to 1, `phase` the step
 *  its engine names, and `preview` how many preview pictures it has drawn
 *  so far; `GET /control/renders/:jobId/preview` answers the latest while
 *  it runs. Each of a completed job's `outputs` is read once from
 *  `GET /control/renders/:jobId/outputs/:index`: an image job's
 *  `image-<n>.png` with `data.seeds`, a video job's `video.webm` with
 *  `data.seed`, `frames`, `frameRate`, `seconds` and `sound`, `music.wav` (or `music-<n>.wav`
 *  where a model writes more than one), `speech.wav`, `transcript.txt`
 *  with `data.segments`, the runtime's own timed stretches or one for
 *  each part the Server sent the recording in, a separation's
 *  `<stem>.wav` for each stem, an upscale's `image.png`, and a
 *  diarization's `data.turns` with no file. */
export type RenderState =
  | { state: 'queued' }
  | { state: 'waiting'; reason: string }
  | { state: 'running'; progress: number; phase?: string; preview?: number }
  | { state: 'completed'; outputs: RenderOutput[]; data?: Record<string, unknown> }
  | { state: 'cancelled' }
  | { state: 'failed'; error: string };

/** One runtime build as the engine set names it. */
export interface RuntimeSpec {
  name: string;
  engine: string;
  /** The GitHub repository whose release carries the assets, as
   *  `owner/name`: the family's upstream, or a fork the user added. */
  repo: string;
  /** How the runtime executes: one server child driven over HTTP, one
   *  such child per model kept while it is used, or one job process per
   *  request. */
  shape: 'server' | 'resident' | 'job';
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
    role: string;
    engine: string;
    quantization: string;
    files: { path: string; part: string; sizeBytes: number }[];
  };
  /** The name the person sees the model under, as the library labelled
   *  it when the plan was prepared. */
  label: string;
  /** Whose artwork the model wears. */
  identity?: ModelIdentity;
  cost: { fetchBytes: number; storeBytes: number; reusedBytes: number; freeBytes: number };
  state: PlanState;
  reason?: string;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
}

/** The kinds of model a Discover search lists, as `task` names them:
 *  `text` for chat models in GGUF, one word for each kind of media and
 *  vector model, `adapter` for LoRA adapters, `draft` for the draft
 *  weights of speculative decoding, and `all` for every format a runtime
 *  of the Server reads. */
export type HubTask =
  | 'text'
  | 'image'
  | 'video'
  | 'transcription'
  | 'diarization'
  | 'separation'
  | 'speech'
  | 'music'
  | 'embedding'
  | 'rerank'
  | 'adapter'
  | 'draft'
  | 'all';

/** The order of a Discover search; trending first where `sort` names
 *  none. */
export type HubSort = 'trending' | 'downloads' | 'likes' | 'updated';

/** One Hugging Face repository as Discover lists it: who published it, the
 *  model it quantises, how it is used, and what its header states of its
 *  size, its architecture and its window. */
export interface HubRepository {
  identity: ModelIdentity;
  formats: string[];
  tasks: string[];
  repo: string;
  author: string;
  /** The repository the weights were quantised from, where the card
   *  names one. */
  baseModel: string | null;
  downloads: number;
  likes: number;
  /** A gated repository's files are read only with the Hugging Face token
   *  the Server holds. */
  gated: boolean;
  updatedAt: string | null;
  pipeline: string | null;
  architecture: string | null;
  params: number | null;
  contextLength: number | null;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
  /** What a speech model's card states about it. */
  speech: SpeechFacts | null;
}

/** A file that can fill a companion role: where it is, how big it is, and
 *  whether its checksum is published. */
export interface CompanionOption {
  repo: string;
  path: string;
  sizeBytes: number;
  verifiable: boolean;
  installed?: {
    modelId: string;
    path: string;
    source: { type: string; repo: string; revision: string };
    sha256: string;
    sizeBytes: number;
  };
  containsVision?: boolean;
  /** The licence the recommendations state for a usual part of a family. */
  license?: OfferedLicense;
}

/** A companion role of a candidate and the files that fill it. */
export interface CompanionRole {
  role: string;
  label: string;
  options: CompanionOption[];
  /** A gated base or encoder repository whose files this caller cannot read. */
  gated?: string;
}

/** One file of a repository a pull can name: the whole shard set where it
 *  is a numbered shard, with the weights' projector beside it where the
 *  repository holds one. */
export interface HubCandidate {
  /** The model id the pull makes, with the projector a lone one picks. */
  id: string;
  /** The name the pulled model goes by where no other model of the
   *  library shares it, as `CatalogModel.label` names it. */
  name: string;
  path: string;
  quantization: string;
  /** Every byte the pull writes for this file, its set and its projector. */
  sizeBytes: number;
  engine: string;
  /** Whether every byte of it publishes a checksum; a pull refuses the
   *  rest by name rather than downloading them unverified. */
  verifiable: boolean;
  /** The files the repository supplies beside the weights. */
  components: { role: string; label: string; path: string }[];
  /** Companion roles whose files the pull selects from compatible installed
   *  components, the model's family or the encoder's own releases. */
  requires: CompanionRole[];
  /** The companion roles the model loads where a pull names a file for
   *  them: `llm_vision`, the vision
   *  part of a language model encoder, for a family that reads reference
   *  pictures through it. */
  offers: CompanionRole[];
  /** Whether the repository holds vision projectors beside the file. */
  projector: boolean;
  /** The projectors to choose from where there is more than one, each
   *  with the model id a pull with it makes. */
  projectorOptions: { path: string; id: string; sizeBytes: number; verifiable: boolean }[];
  /** The task the model serves, as `CatalogRole` names it. */
  role: string;
  format: string;
  /** For an adapter: model ids from a Server, card ids from the platform. */
  fits?: string[];
  /** Why the file cannot be pulled, in the Server's words. */
  reason?: string;
}

/** `GET /control/discover?task=&q=&sort=` answers the repositories of one
 *  task that `q` matches, or with no `q` the whole set, at most 30, as
 *  `HubRepository[]`; and `GET /control/discover/{owner}/{repo}` one
 *  repository as `HubListing`: the files a runtime of the Server runs, how
 *  many files it publishes in all, so a repository whose listing yields
 *  no candidate is one no runtime there runs, and every file a pull of
 *  another repository's model can name as a companion. Both read Hugging
 *  Face on a person's act and on nothing else, and with no token, so they
 *  reach the public repositories alone; the Server's own window reads the
 *  same answers from `/local/discover`, with the token the person stored. */
export interface HubListing {
  repo: string;
  model: HubRepository;
  files: number;
  /** The path of the file a press takes, where one can be taken. */
  fileToTake: string | null;
  candidates: HubCandidate[];
  companions: CompanionOption[];
  capabilities: { vision: boolean; tools: boolean; reasoning: boolean; tasks: string[] };
}

/** `GET /local/models/folder`; POST starts relocation and returns 202.
 *  Moves carry owned model directories, shared weights and partial downloads.
 *  A nonempty destination receives a `Hearthscale models` subfolder.
 *  File operations are refused during relocation or unresolved recovery.
 *  The `models/folder` event announces changes to this document. */
export interface ModelsFolder {
  path: string;
  moving: { to: string; movedBytes: number; totalBytes: number } | null;
  error: string | null;
}

export interface ModelsFolderChange {
  /** The folder the models move to, by its absolute path. */
  path: string;
}

export interface ModelsFolderCheck {
  path: string;
  models: string[];
  runtime?: string;
}

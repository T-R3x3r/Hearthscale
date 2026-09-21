/**
 * The shapes the daemon's local plane answers with, and the words the
 * dashboard puts on them. The catalogue's own shapes come from
 * `@hearthscale/contract`; everything here is local-plane only.
 */
import type { CatalogModel, ModelIdentity, RenderState } from '@hearthscale/contract';

export interface Host {
  endpointId: string;
  version: string;
  tier: string;
  catalogVersion: string;
  /** Each engine kind with the state of its selection. */
  engines: { name: string; version: string; state: string; reason?: string }[];
  /** What the selected text engine can see. */
  devices: { id: string; name: string; totalMib: number; freeMib: number }[];
  /** The machine's physical memory. */
  memoryMib: number;
  /** Where the library sits: `<model id>` under it is a model's folder. */
  modelsDir: string;
  /** The platform daemon's discovery file, which names its own port. */
  platformDiscoveryFile: string;
}

export interface Account {
  linked: boolean;
  linking: string | null;
}

export interface LibraryFiles {
  ids: string[];
  pendingIds: string[];
  importIds: string[];
}

export interface DirectoryDevice {
  endpointId: string;
  name: string;
  self: boolean;
}

/** One runtime build as the engine set names it. */
export interface RuntimeSpec {
  name: string;
  engine: string;
  build: string;
  assets: { url: string }[];
  /** The row this machine takes for the kind when nothing names another;
   *  every other row is a pack. */
  default: boolean;
  gpu: { make: string | null; framework: string };
  cpu: { arch: string };
  platform: string;
  formats: string[];
  roles: string[];
}

export interface EngineRow extends RuntimeSpec {
  installed: boolean;
  /** What an install would download here. */
  fetchBytes: number;
  status: { state: string; reason?: string };
  installing?: { receivedBytes: number; totalBytes: number; phase: string | null };
  installError?: string;
}

export interface EngineSet {
  engines: EngineRow[];
  /** Engine kind -> `<name>@<build>`. */
  selected: Record<string, string>;
}

/** One installation plan, as `GET /local/plans` lists it: the model it
 *  downloads, the runtime that runs it, and where the work stands. */
export interface Plan {
  digest: string;
  owner: { kind: 'library' };
  requester: string;
  target: string;
  runtime: RuntimeSpec;
  install: boolean;
  compatibility: { state: string; reason?: string; verified: boolean };
  model: {
    id: string;
    name: string;
    role: string;
    engine: string;
    quantization: string;
    files: { path: string; part: string; sizeBytes: number }[];
  };
  cost: { fetchBytes: number; storeBytes: number; reusedBytes: number; freeBytes: number };
  state: 'prepared' | 'installing' | 'ready' | 'failed' | 'cancelled' | 'expired';
  reason?: string;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
}

/** A render that has not ended, as `GET /control/renders` lists it. */
export type RenderRow = { jobId: string; model: string; prompt: string } & RenderState;

/** The daemon's settings, as `GET /local/settings` answers them. */
export interface DaemonSettings {
  keepAliveSeconds: number;
  maxLoaded: number;
  cacheRamMib: number;
  renderGateSeconds: number;
  visionModel: string | null;
  jit: boolean;
  verboseLogs: boolean;
  redactLogs: boolean;
  renderMode: 'parallel' | 'exclusive';
  fitTargetMib: number;
  fitMinContext: number;
}

/** One consumer of this engine, as `GET /local/surfaces` lists it. */
export interface SurfaceRow {
  kind: 'platform' | 'peer';
  /** `loopback` for the platform on this machine, an endpoint id for a peer. */
  id: string;
  connected: boolean;
  since: number | null;
  /** The models it asked for that are resident now. */
  models: string[];
}

/** One repository a Hugging Face listing named, with what the hub states
 *  about it and what its GGUF header says. */
export interface Found {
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
  gated: boolean;
  updatedAt: string | null;
  pipeline: string | null;
  architecture: string | null;
  params: number | null;
  contextLength: number | null;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
}

/** One file of a repository a pull can name. */
export interface Candidate {
  /** The files the repository supplies beside the weights. */
  components: { role: string; label: string; path: string }[];
  /** The companion roles the repository lacks; a pull names a file for each. */
  requires: { role: string; label: string; options: CompanionOption[] }[];
  id: string;
  path: string;
  quantization: string;
  sizeBytes: number;
  engine: string;
  verifiable: boolean;
  projector: boolean;
  projectorOptions: { path: string; id: string; sizeBytes: number; verifiable: boolean }[];
  role: string;
  format: string;
  reason?: string;
}

/** A file that can fill a companion role: found in the model's family or
 *  listed from a repository the user names. */
export interface CompanionOption {
  repo: string;
  path: string;
  sizeBytes: number;
  verifiable: boolean;
}

export interface Listing {
  repo: string;
  model: Found;
  files: number;
  candidates: Candidate[];
  capabilities: { vision: boolean; tools: boolean; reasoning: boolean; tasks: string[] };
}

/** What `POST /local/models/estimate` projects: the engine's own fit tool,
 *  which reports no total. */
export interface Estimate {
  fits: boolean;
  gpuBytes: number | null;
  freeBytes: number | null;
}

export const gb = (bytes: number) =>
  bytes < 1024 ** 3
    ? `${(bytes / 1024 ** 2).toFixed(bytes >= 100 * 1024 ** 2 ? 0 : 1)} MB`
    : `${(bytes / 1024 ** 3).toFixed(1)} GB`;

export const formatLabel = (format: string): string =>
  ({
    gguf: 'GGUF',
    mlx: 'MLX',
    pytorch: 'PyTorch',
    tf: 'TensorFlow',
    flax: 'Flax',
    coreml: 'Core ML',
    tflite: 'TensorFlow Lite',
    ggml: 'GGML',
    bin: 'GGML',
    onnx: 'ONNX',
    safetensors: 'Safetensors',
    diffusers: 'Diffusers',
    ckpt: 'Checkpoint',
  })[format] ?? format.toUpperCase();

export const runtimeName = (engine: string) => (engine === 'diffusers' ? 'Diffusers' : engine);

export const accelerationName = (framework: string) =>
  ({ cpu: 'CPU', none: 'CPU', cuda: 'CUDA', vulkan: 'Vulkan', metal: 'Metal', rocm: 'ROCm' })[
    framework.toLowerCase()
  ] ?? framework;

/** A build named whole: acceleration and its version where the archive's
 *  name states one, runtime, operating system, architecture and release. */
export function buildLabel(runtime: RuntimeSpec): string {
  let acceleration = accelerationName(runtime.gpu.framework);
  if (acceleration === 'CUDA' || acceleration === 'ROCm') {
    const names = [
      ...runtime.assets.map((asset) => new URL(asset.url).pathname.split('/').at(-1) ?? ''),
      runtime.name,
    ];
    const pattern =
      acceleration === 'CUDA'
        ? /(?:cuda[-_]?|cu)(\d+(?:\.\d+)*)(?=[-_.]|$)/i
        : /rocm[-_]?(\d+(?:\.\d+)*)(?=[-_.]|$)/i;
    const version = names.map((name) => pattern.exec(name)?.[1]).find(Boolean);
    if (version) {
      const readable =
        acceleration === 'CUDA' && /^\d{3}$/.test(version)
          ? `${version.slice(0, -1)}.${version.slice(-1)}`
          : version;
      acceleration += ` ${readable}`;
    }
  }
  return `${acceleration} ${runtimeName(runtime.engine)} (${hostLabel(runtime)}), ${runtime.build}`;
}

/** The operating system and architecture a build is made for. */
export function hostLabel(runtime: { platform: string; cpu: { arch: string } }): string {
  const os =
    { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[runtime.platform] ?? runtime.platform;
  return `${os} ${runtime.cpu.arch === 'arm64' ? 'ARM64' : runtime.cpu.arch}`;
}

export const roleLabel = (role: string): string =>
  ({
    text: 'Text generation',
    chat: 'Chat',
    utility: 'Utility',
    vision: 'Vision',
    image: 'Image generation',
    music: 'Music generation',
    transcription: 'Transcription',
    speech: 'Speech synthesis',
    embedding: 'Embeddings',
    rerank: 'Reranking',
    'draft-eagle3': 'EAGLE 3 draft',
    'draft-dflash': 'DFlash draft',
    'draft-dspark': 'DSpark draft',
    'draft-mtp': 'MTP draft',
  })[role] ?? role;

export const isDraftRole = (role: string): boolean =>
  role === 'draft-eagle3' ||
  role === 'draft-dflash' ||
  role === 'draft-dspark' ||
  role === 'draft-mtp';

export const shortKey = (id: string) => `${id.slice(0, 8)}…${id.slice(-8)}`;

export const tokens = (n: number) => n.toLocaleString('en-US');

/** A parameter count as a person reads it, from the raw count the file
 *  states. */
export function params(count: number): string {
  if (count >= 1e9) return `${(count / 1e9).toFixed(count >= 1e10 ? 0 : 1)}B parameters`;
  return `${(count / 1e6).toFixed(0)}M parameters`;
}

/** Seconds as a countdown reads them. */
export function countdown(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  return minutes > 0 ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

export function stateLabel(m: CatalogModel, operation: 'download' | 'import' = 'download'): string {
  switch (m.state) {
    case 'resident':
      return 'running';
    case 'loading':
      return 'starting…';
    case 'present':
      return 'not running';
    case 'downloading':
      return m.progress?.totalBytes
        ? m.progress.receivedBytes >= m.progress.totalBytes
          ? 'Finishing…'
          : `${operation === 'import' ? 'importing' : 'downloading'} ${Math.round((100 * m.progress.receivedBytes) / m.progress.totalBytes)}%`
        : operation === 'import'
          ? 'importing'
          : 'downloading';
    case 'absent':
      return operation === 'import' ? 'not imported' : 'not downloaded';
    case 'failed':
      return 'failed';
    case 'unavailable':
      return 'unavailable';
  }
}

export function renderLabel(r: RenderState): string {
  switch (r.state) {
    case 'queued':
      return 'queued';
    case 'waiting':
      return `waiting for ${r.running} running turn${r.running === 1 ? '' : 's'}`;
    case 'running':
      return `rendering ${Math.round(r.progress * 100)}%`;
    default:
      return r.state;
  }
}

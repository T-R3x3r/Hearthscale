/**
 * The shapes the daemon's local plane answers with, and the words the
 * dashboard puts on them. The catalogue's own shapes come from
 * `@hearthscale/contract`; everything here is local-plane only.
 */
import type {
  CatalogModel,
  ModelIdentity,
  RenderKind,
  RenderState,
  RuntimeSpec,
} from '@hearthscale/contract';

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

export interface EngineRow extends RuntimeSpec {
  installed: boolean;
  /** What an install would download here. */
  fetchBytes: number;
  status: { state: string; reason?: string };
  installing?: { receivedBytes: number; totalBytes: number; phase: string | null };
  installError?: string;
  /** Installed, recommended by no default row, and named by no model
   *  record and no plan. */
  unused: boolean;
  installedBytes: number;
}

export interface EngineSet {
  engines: EngineRow[];
  /** Engine kind -> `<name>@<build>`. */
  selected: Record<string, string>;
  /** Engine kind -> the upstream repository the engine set names. */
  upstream: Record<string, string>;
  /** Engine kind -> the repositories of the forks the user added. */
  forks: Record<string, string[]>;
}

/** A media job that has not ended, as `GET /control/renders` lists it.
 *  `prompt` is the prompt, the text to speak, or the length of the audio
 *  to transcribe. */
export type RenderRow = {
  jobId: string;
  kind: RenderKind;
  model: string;
  prompt: string;
} & RenderState;

/** The daemon's settings, as `GET /local/settings` answers them. A memory
 *  setting that is null is sized by the Server. */
export interface DaemonSettings {
  keepAliveSeconds: number;
  maxLoaded: number | null;
  cacheRamMib: number | null;
  renderGateSeconds: number;
  visionModel: string | null;
  jit: boolean;
  verboseLogs: boolean;
  redactLogs: boolean;
  renderMode: 'parallel' | 'exclusive';
  reserveMib: number | null;
  deviceLimitMib: number | null;
  systemLimitMib: number | null;
  fitMinContext: number;
}

/** What a loaded model holds, in MiB: graphics memory by device, and
 *  system memory. */
export interface MemoryClaim {
  devices: Record<string, number>;
  hostMib: number;
  /** The runtime reported the sizes once the model loaded. */
  measured: boolean;
}

/** `GET /local/memory`: the memory view. */
export interface MemoryView {
  devices: {
    id: string;
    name: string;
    totalMib: number;
    freeMib: number;
    unified: boolean;
    /** `runtime` where only the runtime's own view of free memory was there. */
    source: 'system' | 'runtime';
  }[];
  system: { totalMib: number; availableMib: number; commitMib?: number };
  /** Graphics memory kept free on each device for other programs. */
  reserveMib: number;
  /** System memory kept free for the system and other programs. */
  systemReserveMib: number;
  /** What a new load could take now without unloading anything. */
  headroom: { devices: Record<string, number>; systemMib: number };
  models: {
    id: string;
    name: string;
    claim: MemoryClaim;
    busy: boolean;
    pinned: boolean;
    /** Graphics memory the driver moved off the device since the model
     *  loaded, where it runs much slower, in MiB; 0 when none did. */
    spilledMib: number;
  }[];
  /** The broker's recent decisions, newest last; `at` in unix seconds. */
  decisions: { at: number; text: string }[];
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

/** Whether a role is served by a language runtime. */
export const isTextRole = (role: string) =>
  ['chat', 'utility', 'vision', 'embedding', 'rerank'].includes(role) || isDraftRole(role);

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

export const RENDER_KIND_LABELS: Record<RenderKind, string> = {
  image: 'Image',
  music: 'Music',
  speech: 'Speech',
  transcription: 'Transcription',
};

export function renderLabel(r: RenderState): string {
  switch (r.state) {
    case 'queued':
      return 'queued';
    case 'waiting':
      return `waiting for ${r.running} running turn${r.running === 1 ? '' : 's'}`;
    case 'running':
      return `${Math.round(r.progress * 100)}% done`;
    default:
      return r.state;
  }
}

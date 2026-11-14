/**
 * The shapes the daemon's local plane answers with, and the words the
 * dashboard puts on them. The catalogue's own shapes come from
 * `@hearthscale/contract`; everything here is local-plane only.
 */
import {
  isDraftRole,
  runtimeName,
  type CatalogModel,
  type FitComputer,
  type MemoryPlan,
  type ModelIdentity,
  type RenderKind,
  type RenderState,
  type RuntimeSpec,
} from '@hearthscale/contract';
import { percentWords } from '@hearthscale/ui';

export interface Host {
  endpointId: string;
  /** When this run of the Server started, in Unix milliseconds. */
  startedAt: number;
  version: string;
  /** Each engine kind with the state of its selection. */
  engines: { name: string; version: string; state: string; reason?: string }[];
  /** What the selected text engine can see. */
  devices: { id: string; name: string; totalMib: number; freeMib: number }[];
  /** The machine's physical memory. */
  memoryMib: number;
  /** The computer as the recommendations' question states it. */
  computer: FitComputer;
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
  /** The rows that run another app's file in place. */
  linkedIds: string[];
}

export interface DirectoryDevice {
  endpointId: string;
  kind: 'platform' | 'inference';
  name: string;
  self: boolean;
  /** The other program on the same computer. */
  partner: string | null;
  /** Servers only. */
  online?: boolean;
  /** Hearthscale only. */
  connected?: boolean;
  /** Servers only; null where it did not answer. */
  models?: { id: string; label: string; identity: ModelIdentity }[] | null;
}

/** A computer that dialled this Server with no grant. */
export interface Knock {
  endpointId: string;
  name?: string;
  firstSeen: number;
  lastSeen: number;
  dials: number;
  /** Absent while the request waits for an answer. */
  approved?: boolean;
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
  /** Engine kind -> its newer build, beside the one it uses. */
  updates: Record<string, RuntimeUpdate>;
  /** Engine kind -> its switch to another build under way. */
  switches: Record<string, RuntimeSwitch>;
  /** The kinds of model no runtime has a build for on this computer. A Server
   *  of an earlier version does not send it. */
  kindsOff?: string[];
  /** Whether the engine set names a faster build for this device's graphics
   *  card. A Server of an earlier version does not send it. */
  upgradable?: boolean;
}

/** The sentence for kinds of model no runtime has a build for here. */
export function kindsOffWords(kinds: string[]): string {
  const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(kinds.map(roleLabel));
  return `${list} ${kinds.length === 1 ? 'is' : 'are'} off on this device. No runtime has a build for this system yet.`;
}

/** A family's switch to another build under way: an install from Build or
 *  an update, cancellable until the switch itself begins. */
interface RuntimeSwitch {
  /** The build it puts in place, as `<name>@<build>`. */
  to: string;
  update: boolean;
  switching: boolean;
}

/** A family's newer build: the newest of the same name and source as the
 *  build in use. */
export interface RuntimeUpdate {
  /** The build in use, as `<name>@<build>`. */
  from: string;
  /** The newer build, as `<name>@<build>`. */
  to: string;
  /** The newer build's tag. */
  build: string;
  /** Whether the person has not seen the notice of the newer build. */
  unseen: boolean;
  /** Whether the newer build installs now. */
  installing: boolean;
  /** Why its last install left the build in use in place. */
  error?: string;
}

/** A media job that has not ended, as `GET /local/renders` lists it.
 *  `prompt` is the prompt, the text to speak, or the length of the audio
 *  to transcribe. `memory` is the plan the memory broker weighed once the
 *  job reached the head of its lane. */
export type RenderRow = {
  jobId: string;
  kind: RenderKind;
  model: string;
  prompt: string;
  memory?: MemoryPlan;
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
  /** Whether each runtime on a default build moves to the faster build for
   *  this device's graphics card once setup is done. */
  upgradeRuntimes: boolean;
  renderMode: 'automatic' | 'exclusive';
  reserveMib: number | null;
  deviceLimitMib: number | null;
  systemLimitMib: number | null;
  allMemory: boolean;
  fitMinContext: number;
}

/** What a loaded model holds, in MiB: graphics memory by device, system
 *  memory, and the system memory it may still fill as it serves. */
interface MemoryClaim {
  devices: Record<string, number>;
  hostMib: number;
  growthMib: number;
  /** The system reported what the process held once the model loaded. */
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
  /** A `peer` holds a grant; an `account` peer is a device of the account. */
  kind: 'platform' | 'peer' | 'account';
  /** `loopback` for the platform on this machine, an endpoint id for a peer. */
  id: string;
  /** Account peers only. */
  name?: string;
  connected: boolean;
  since: number | null;
  /** The labels of the models it asked for that are resident now. */
  models: string[];
  manages: boolean;
  /** How this window can change `manages`: either way, only off, or not at
   *  all because a Server with a setup page keeps it (`account`, `only`).
   *  With none, the row shows no switch. */
  switch?: 'any' | 'off' | 'account' | 'only' | null;
}

export interface ServerUpdate {
  version: string;
  package: 'client' | 'window' | 'archive' | 'container';
  available: { version: string; notes: string } | null;
  installing: Progress | null;
  error: string | null;
}

export interface Progress {
  received: number;
  total: number;
}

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

/** A runtime family's name where it differs from its engine id. */
/** Whether a role is served by a language runtime. */
export const isTextRole = (role: string) =>
  ['chat', 'utility', 'vision', 'embedding', 'rerank', 'adapter'].includes(role) ||
  isDraftRole(role);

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
    video: 'Video generation',
    music: 'Music generation',
    transcription: 'Transcription',
    speech: 'Speech synthesis',
    separation: 'Stem separation',
    upscale: 'Image upscaling',
    diarization: 'Speaker diarization',
    embedding: 'Embeddings',
    rerank: 'Reranking',
    'draft-eagle3': 'EAGLE 3 draft',
    'draft-dflash': 'DFlash draft',
    'draft-dspark': 'DSpark draft',
    'draft-mtp': 'MTP draft',
    adapter: 'LoRA adapter',
  })[role] ?? role;

export const tokens = (n: number) => n.toLocaleString('en-US');

/** A parameter count as a person reads it, from the raw count the file
 *  states. */
export function params(count: number): string {
  if (count >= 1e9) return `${(count / 1e9).toFixed(count >= 1e10 ? 0 : 1)}B parameters`;
  return `${(count / 1e6).toFixed(0)}M parameters`;
}

export function fitsWords(fits: string[] | undefined, models: CatalogModel[]): string {
  if (!fits?.length) return 'No installed model';
  return fits.map((id) => models.find((model) => model.id === id)?.label ?? id).join(', ');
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
          : `${operation === 'import' ? 'importing' : 'downloading'} ${percentWords(m.progress.receivedBytes / m.progress.totalBytes)}`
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
  video: 'Video',
  music: 'Music',
  speech: 'Speech',
  transcription: 'Transcription',
  separation: 'Separation',
  upscale: 'Upscale',
  diarization: 'Diarization',
};

export function renderLabel(r: RenderState): string {
  switch (r.state) {
    case 'queued':
      return 'queued';
    case 'waiting':
      return r.reason;
    case 'running':
      return `${percentWords(r.progress)} done`;
    default:
      return r.state;
  }
}

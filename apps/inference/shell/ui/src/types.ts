/**
 * The shapes the daemon's local plane answers with, and the words the
 * dashboard puts on them. The catalogue's own shapes come from
 * `@hearthscale/contract`; everything here is local-plane only.
 */
import type { CatalogModel, GpuOffload, RenderState } from '@hearthscale/contract';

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

export interface DirectoryDevice {
  endpointId: string;
  name: string;
  self: boolean;
}

export interface EngineRow {
  name: string;
  engine: string;
  build: string;
  /** The row this machine takes for the kind when nothing names another;
   *  every other row is a pack. */
  default: boolean;
  gpu: { make: string | null; framework: string };
  installed: boolean;
  /** What an install would download here. */
  fetchBytes: number;
  status: { state: string; reason?: string };
  installing?: { receivedBytes: number; totalBytes: number };
}

export interface EngineSet {
  engines: EngineRow[];
  /** Engine kind -> `<name>@<build>`. */
  selected: Record<string, string>;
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
  path: string;
  quantization: string;
  sizeBytes: number;
  engine: string;
  verifiable: boolean;
  projector: boolean;
}

export interface Listing {
  repo: string;
  files: number;
  candidates: Candidate[];
}

/** A KV cache element type llama.cpp accepts. */
export type CacheType =
  'f32' | 'f16' | 'bf16' | 'q8_0' | 'q5_1' | 'q5_0' | 'q4_1' | 'q4_0' | 'iq4_nl';

/** The load settings: the public five, then the advanced seven. A field
 *  left out is one no layer of the resolution order states, so the
 *  engine's own default decides it. */
export interface LoadConfig {
  contextLength?: number;
  gpuOffload?: GpuOffload;
  flashAttention?: boolean;
  kvCacheOnGpu?: boolean;
  evalBatchSize?: number;
  kCacheQuant?: CacheType;
  vCacheQuant?: CacheType;
  cpuThreads?: number;
  parallel?: number;
  keepInMemory?: boolean;
  mmap?: boolean;
  seed?: number;
}

/** What `POST /local/models/estimate` projects: the engine's own fit tool,
 *  which reports no total. */
export interface Estimate {
  fits: boolean;
  gpuBytes: number | null;
  freeBytes: number | null;
}

export const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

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

export function stateLabel(m: CatalogModel): string {
  switch (m.state) {
    case 'resident':
      return 'running';
    case 'loading':
      return 'starting…';
    case 'present':
      return 'not running';
    case 'downloading':
      return m.progress?.totalBytes
        ? `downloading ${Math.round((100 * m.progress.receivedBytes) / m.progress.totalBytes)}%`
        : 'downloading';
    case 'absent':
      return 'not downloaded';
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

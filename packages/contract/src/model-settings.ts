import type { GpuOffload } from './control.ts';

export type CacheType =
  'f32' | 'f16' | 'bf16' | 'q8_0' | 'q5_1' | 'q5_0' | 'q4_1' | 'q4_0' | 'iq4_nl';

export interface LoadConfig {
  speculativeType?:
    | 'none'
    | 'draft-simple'
    | 'draft-eagle3'
    | 'draft-mtp'
    | 'draft-dflash'
    | 'draft-dspark'
    | 'ngram-simple'
    | 'ngram-map-k'
    | 'ngram-map-k4v'
    | 'ngram-mod'
    | 'ngram-cache';
  draftProbability?: number;
  fit?: boolean;
  contextCheckpoints?: number;
  swaFull?: boolean;
  imageMinTokens?: number;
  imageMaxTokens?: number;
  contextShift?: boolean;
  contextLength?: number;
  gpuOffload?: GpuOffload;
  gpuLayers?: number;
  flashAttention?: boolean;
  kvCacheOnGpu?: boolean;
  evalBatchSize?: number;
  microBatchSize?: number;
  kCacheQuant?: CacheType;
  vCacheQuant?: CacheType;
  cpuThreads?: number;
  cpuThreadsBatch?: number;
  parallel?: number;
  loadMode?: 'auto' | 'none' | 'mmap' | 'mlock' | 'mmap+mlock' | 'dio';
  cpuMoe?: boolean;
  cpuMoeLayers?: number;
  mainGpu?: number;
  splitMode?: 'none' | 'layer' | 'row' | 'tensor';
  tensorSplit?: number[];
  devices?: string[];
  ropeScaling?: 'none' | 'linear' | 'yarn';
  ropeFrequencyBase?: number;
  ropeFrequencyScale?: number;
  yarnOriginalContext?: number;
  unifiedKv?: boolean;
  continuousBatching?: boolean;
  offloadProjector?: boolean;
  draftModel?: string;
  /** `adapter` is a library id; `weight` is -2 to 2, default 1. */
  loras?: { adapter: string; weight?: number }[];
  draftMaxTokens?: number;
  draftMinTokens?: number;
  draftGpuLayers?: number;
}

export interface GenerationConfig {
  structuredOutput?:
    | { type: 'text' }
    | { type: 'json_object' }
    | { type: 'json_schema'; schema: Record<string, unknown> };
  grammar?: string;
  logitBias?: Record<string, number>;
  logprobs?: boolean;
  topLogprobs?: number;
  nKeep?: number;
  temperature?: number;
  topK?: number;
  topP?: number;
  minP?: number;
  typicalP?: number;
  repeatPenalty?: number;
  repeatLastN?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  maxTokens?: number;
  seed?: number;
  stop?: string[];
  xtcProbability?: number;
  xtcThreshold?: number;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  dryPenaltyLastN?: number;
  mirostat?: number;
  mirostatTau?: number;
  mirostatEta?: number;
}

export interface PromptConfig {
  enableThinking?: boolean;
  chatTemplateKwargs?: Record<string, unknown>;
  reasoningBudgetMessage?: string;
  systemPrompt?: string;
  chatTemplate?: string;
  reasoningBudget?: number;
}

export interface ImageConfig {
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  seed?: number;
  negativePrompt?: string;
  sampler?: string;
  scheduler?: string;
  offloadToCpu?: boolean;
  clipOnCpu?: boolean;
  vaeOnCpu?: boolean;
  vaeTiling?: boolean;
  /** The runtime's model arguments, by key, among the keys the selected
   *  build lists for `--model-args`. */
  modelArgs?: Record<string, string>;
}

/** What a video model's clip has beside what it is drawn with, which its
 *  `image` settings state. */
export interface VideoConfig {
  frames?: number;
  frameRate?: number;
}

export interface AudioConfig {
  threads?: number;
  language?: string;
  translate?: boolean;
  speaker?: number;
  speed?: number;
  /** Where a resident speech model runs: `cpu`, or a device its runtime names.
   *  With none it runs on the graphics device where it fits, and on the
   *  processor where that fails. */
  hardware?: string;
  /** How long a resident speech model stays loaded while idle, over the
   *  Server's own time. */
  unloadSeconds?: number;
}

export interface ModelSettings {
  music?: {
    durationSeconds?: number;
    steps?: number;
    guidanceScale?: number;
    seed?: number;
    offload?: 'none' | 'model' | 'group';
  };
  audio?: AudioConfig;
  load?: LoadConfig;
  generation?: GenerationConfig;
  prompt?: PromptConfig;
  image?: ImageConfig;
  video?: VideoConfig;
}

export interface ModelSettingsDocument {
  overrides: ModelSettings;
  catalog: ModelSettings;
  effective: ModelSettings;
  loaded: LoadConfig | null;
  supportedValues: Record<string, string[]>;
  unavailableSettings: Record<string, string>;
  unavailableValues: Record<string, Record<string, string>>;
  files: { filename: string; sizeBytes: number; part: string }[];
  /** The graphics devices a speech model's runtime can name. A Server of an
   *  earlier version sends none, and then offers no choice of hardware. */
  hardware?: { id: string; name: string }[];
}

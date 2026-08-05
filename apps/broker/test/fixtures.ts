import type { HardwareInfo, InstalledModel } from '@hearthscale/protocol';

export const DEFAULT_HARDWARE: HardwareInfo = {
  platform: 'macos',
  chip: 'Apple M4',
  memoryBytes: 34_359_738_368,
};

export const DEFAULT_MODELS: InstalledModel[] = [
  {
    id: 'qwen3-8b-q4_k_m',
    name: 'Qwen3 8B',
    toolSupport: 'native',
    contextLength: 32_768,
    sizeBytes: 5_030_000_000,
  },
];

export const MODEL_ID = DEFAULT_MODELS[0]!.id;

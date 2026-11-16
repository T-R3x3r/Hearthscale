/**
 * What a Server asks Hearthscale's api about models and what it answers:
 * the models that suit one computer, best first for each kind, with the
 * exact files of each. The Server keeps the last answer on disk.
 */
import type { ModelIdentity } from './control.ts';
import type { Embedding } from './platform.ts';

/** One computer, as its Server measures it. */
export interface ModelsRecommendAsk {
  /** The computer's physical memory, in MiB. */
  systemMib: number;
  /** The largest graphics device's memory, in MiB; 0 where it has none. */
  graphicsMib: number;
  /** The graphics device and the processor share one memory. */
  sharedMemory: boolean;
  /** The runtimes this Server runs models on. */
  runtimes: string[];
}

export interface OfferedSource {
  type: 'huggingface';
  repo: string;
  revision: string;
}

export interface OfferedFile {
  path: string;
  part: string;
  sizeBytes: number;
  sha256: string;
  /** Where a companion lies outside the model's own repository. */
  source?: OfferedSource;
}

/** A model's licence: its name, and whether it is open for commercial use. */
export interface OfferedLicense {
  name: string;
  commercial: boolean;
}

/** One model with the files this computer takes of it. */
export interface OfferedModel {
  id: string;
  name: string;
  publisher: string;
  /** Whose artwork the model wears: its maker, not whoever uploaded the file. */
  identity?: ModelIdentity;
  role: string;
  engine: string;
  format: string;
  quantization: string;
  files: OfferedFile[];
  source: OfferedSource;
  capabilities: {
    vision?: boolean;
    tools?: boolean;
    reasoning?: string;
  };
  defaults?: Record<string, unknown>;
  spec?: Record<string, unknown>;
  license?: OfferedLicense;
  /** For an embedding model, how its inputs are written. */
  embedding?: Embedding;
}

/** One model the first install offers: the role it fills there, and whether
 *  the offer ticks it. */
export interface FirstInstallModel {
  role: string;
  id: string;
  ticked: boolean;
}

/** A file models of one family usually load for one role, wherever a model's
 *  own repository leaves the role open. */
export interface UsualPart {
  /** The family's name as the Server tells it from a file's layout. */
  family: string;
  role: string;
  repo: string;
  path: string;
  revision: string;
  sizeBytes: number;
  sha256: string;
  /** The licence the file's repository states. */
  license?: OfferedLicense;
}

export interface ModelsRecommendAnswer {
  /** Changes whenever the data behind the answer changes. */
  version: string;
  /** For each kind, the models that suit this computer, best first: those its
   *  graphics device holds whole by `modelFit`, and those the same computer
   *  with no graphics device would be offered. */
  kinds: Record<string, OfferedModel[]>;
  firstInstall: FirstInstallModel[];
  /** Every family's usual parts, the first of a family's role the first choice. */
  usualParts: UsualPart[];
  /** The context a chat model must hold, in tokens: the shell's first turn of
   *  its default app, as measured on a real run. A Server offers a chat row
   *  only once its own planning holds the row with this context, or with more
   *  where the platform asked more of it. */
  contextTokens: number;
  /** The writing speed of each text model of `kinds` on this computer, in
   *  tokens a second, as the ranking estimates it from the parameters a token
   *  uses, by the model's id. A model that states no parameters has none. */
  estimatedSpeeds: Record<string, number>;
}

/** The most graphics memory each group of measured speeds holds, in GB, one
 *  group a bound; one more group holds the computers with more. */
const MEASURED_BANDS = [8, 12, 16, 24] as const;

/** The computers a measured speed stands for: those with no graphics card of
 *  their own, integrated graphics counting as none; those whose largest
 *  graphics card of its own has more than `aboveGb` and at most `upToGb` of
 *  memory, with no bound in the last group; or those whose largest graphics
 *  card of its own is one card, by the name its driver gives and its memory. */
export type MeasuredGraphics =
  | { kind: 'none' }
  | { kind: 'memory'; aboveGb: number; upToGb?: number }
  | { kind: 'card'; name: string; gb: number };

/** The group of `MEASURED_BANDS` that a computer's largest graphics card of
 *  its own falls in, by its memory in GB, 0 for none. */
export function graphicsGroup(gb: number): MeasuredGraphics {
  if (gb <= 0) return { kind: 'none' };
  const band = MEASURED_BANDS.findIndex((upTo) => gb <= upTo);
  return band < 0
    ? { kind: 'memory', aboveGb: MEASURED_BANDS[MEASURED_BANDS.length - 1]! }
    : { kind: 'memory', aboveGb: MEASURED_BANDS[band - 1] ?? 0, upToGb: MEASURED_BANDS[band]! };
}

/** How fast one model wrote on one group of computers, from the daily
 *  performance reports. */
export interface MeasuredSpeed {
  /** The model as a performance report names it: `reportedModel`. */
  model: string;
  /** Empty where the model states none. */
  quantization: string;
  graphics: MeasuredGraphics;
  /** The computers the figure stands on, each a processor, a system memory
   *  and a largest graphics device of its own: a report names no device. */
  computers: number;
  /** The median, over the computers, of each one's median writing speed, in
   *  tokens a second. */
  answerPerSecond: number;
}

/** What `GET /api/models/measured` answers: every measured speed that at
 *  least `leastComputers` computers stand on, from the reports of the last
 *  `days` days, today included. */
export interface MeasuredSpeedsAnswer {
  days: number;
  leastComputers: number;
  speeds: MeasuredSpeed[];
}

/** One computer's memory, as its Server measures it. */
export type FitComputer = Pick<ModelsRecommendAsk, 'systemMib' | 'graphicsMib' | 'sharedMemory'>;

/** A model's files: all of them, and the projector's among them. */
export interface FitFiles {
  bytes: number;
  projectorBytes: number;
}

/** The files of a model as `modelFit` weighs them. */
export const fitFiles = (files: { part: string; sizeBytes: number }[]): FitFiles => ({
  bytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
  projectorBytes: files
    .filter((file) => file.part === 'projector')
    .reduce((sum, file) => sum + file.sizeBytes, 0),
});

/** Whole on the graphics device, in part on it and the rest in system
 *  memory, in system memory on a computer with no graphics device, or
 *  nowhere. */
export type ModelFitKind = 'whole' | 'part' | 'processor' | 'none';

export interface ModelFitting {
  kind: ModelFitKind;
  /** The files as they weigh once loaded, in MiB. */
  filesMib: number;
  /** What the work keeps beside the files on the graphics device, in MiB. */
  workingMib: number;
  /** What models may take of the graphics device, in MiB. */
  graphicsMib: number;
  /** What models may take of system memory, in MiB. */
  systemMib: number;
}

const GRAPHICS_RESERVE_MIB = 512;
const CONTEXT_SHARE = 0.15;
const CONTEXT_LEAST_MIB = 1536;
const JOB_SHARE = 0.75;

/**
 * Where a model fits on one computer, by the Server's memory rule: the api
 * ranks recommended models by it, and the Server's window shows it beside
 * every model it offers. A projector weighs a third more once loaded than
 * its file. A graphics device, less the 512 MiB the Server leaves to other
 * programs, holds a model whole with room for its work: a text model's
 * context takes 15% of its files and at least 1.5 GiB, and a job's model
 * fills at most three quarters of the device. What the device does not hold
 * takes at most half of system memory. A memory the processor shares counts
 * as system memory alone.
 */
export function modelFit(computer: FitComputer, files: FitFiles, role: string): ModelFitting {
  const filesMib = Math.floor((files.bytes + files.projectorBytes / 3) / 1024 ** 2);
  const graphicsMib = computer.sharedMemory
    ? 0
    : Math.max(0, computer.graphicsMib - GRAPHICS_RESERVE_MIB);
  const systemMib = computer.systemMib / 2;
  const workingMib =
    role === 'chat' || role === 'utility'
      ? Math.max(CONTEXT_LEAST_MIB, filesMib * CONTEXT_SHARE)
      : graphicsMib * (1 - JOB_SHARE);
  const whole = computer.sharedMemory
    ? filesMib <= systemMib
    : graphicsMib > 0 && filesMib + workingMib <= graphicsMib;
  const kind: ModelFitKind = whole
    ? 'whole'
    : filesMib - graphicsMib > systemMib
      ? 'none'
      : graphicsMib > 0
        ? 'part'
        : 'processor';
  return { kind, filesMib, workingMib, graphicsMib, systemMib };
}

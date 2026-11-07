/**
 * What a Server asks Hearthscale's api about models and what it answers:
 * the models that suit one computer, best first for each kind, with the
 * exact files of each. The Server keeps the last answer on disk.
 */
import type { ModelIdentity } from './control.ts';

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
  /** The kinds of model wanted; every kind where absent. */
  kinds?: string[] | undefined;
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
   *  graphics device holds whole, and only where it holds none of the kind, those
   *  that fit at all with system memory beside it. */
  kinds: Record<string, OfferedModel[]>;
  firstInstall: FirstInstallModel[];
  /** Every family's usual parts, the first of a family's role the first choice. */
  usualParts: UsualPart[];
}

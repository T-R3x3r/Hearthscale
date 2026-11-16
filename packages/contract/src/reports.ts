/**
 * Performance reports: one day of how models ran on one computer, which
 * its Server sends to hearthscale.com once a day while the person's Share
 * usage data switch is on. A report names no person, account, device or
 * file; a model imported from disk is only `custom`. The Server's
 * `/local/telemetry` shows the next report and every sent one, and the
 * api's `POST /api/reports` takes them.
 */

export const REPORT_FORMAT = 2;

export interface PerformanceReport {
  /** The api refuses a format it does not read. */
  format: typeof REPORT_FORMAT;
  /** 32 random hex digits, so the api keeps a report sent twice once. */
  nonce: string;
  /** The day, in UTC, the report covers: `2026-09-28`. */
  day: string;
  /** The Server's version. */
  server: string;
  system: ReportSystem;
  models: ReportModel[];
}

export interface ReportSystem {
  /** `windows`, `macos` or `linux`. */
  os: string;
  /** The system's own name for its release, as `Windows 11 (26200)`,
   *  where the system states one. */
  osVersion?: string;
  /** `x64` or `arm64`. */
  arch: string;
  /** The processor's model name, where the system states one. */
  cpu?: string;
  /** Logical processors. */
  threads: number;
  /** System memory in whole gigabytes. */
  memoryGb: number;
  devices: ReportDevice[];
}

/** One graphics device the Server can run models on. */
export interface ReportDevice {
  name: string;
  /** Its memory in whole gigabytes: for a unified one, what a runtime may
   *  take of the system's. */
  memoryGb: number;
  /** It takes its memory from the system's, as Apple silicon does. */
  unified: boolean;
  /** The driver's version, where the system reports one. */
  driver?: string;
}

/** How a report names a model from Hugging Face: `huggingface:<repo>`,
 *  followed by `/<file>` where one file holds its weights. The Server's
 *  `reports::identity` names every model it reports by the same rule. */
export function reportedModel(model: {
  source: { repo: string };
  files: { path: string; part: string }[];
}): string {
  const weights = model.files.filter((file) => file.part === 'weights' || file.part === 'archive');
  const place = `huggingface:${model.source.repo}`;
  return weights.length === 1 ? `${place}/${weights[0]!.path}` : place;
}

/** One model that loaded, answered or ran a job in the day. */
export interface ReportModel {
  /** `catalogue:<id>` for a model from Hearthscale's catalogue,
   *  `huggingface:<repo>` for one from the Hub and `github:<repo>/<release>`
   *  for a GitHub release asset, each followed by `/<file>` when the model
   *  is one file of it; else `custom`. */
  model: string;
  /** The runtime build that ran it, as the engine set names it:
   *  `llama.cpp-win32-x64-cuda-13.4@b11076`. */
  build: string;
  format: string;
  /** Where the model states one, as `Q4_K_M`. */
  quantization?: string;
  /** The model's files in gigabytes, to one decimal. */
  sizeGb: number;
  /** Parameters, where the model states them. */
  params?: number;
  loads?: ReportLoads;
  answers?: ReportAnswers;
  jobs?: ReportJobs[];
}

/** Medians are over the loads that succeeded. */
export interface ReportLoads {
  ok: number;
  failed: number;
  seconds?: number;
  /** The context the runtime allocated, in tokens. */
  context?: number;
  /** Graphics memory the model held, in MiB, all devices together. */
  deviceMib?: number;
  /** System memory the model held, in MiB. */
  hostMib?: number;
}

/** Medians in tokens per second: the prompt over answers that read at
 *  least 128 new prompt tokens, the answer over answers of at least 32. */
export interface ReportAnswers {
  promptPerSecond?: number;
  answerPerSecond?: number;
}

/** Media jobs of one kind; the median is over the jobs that succeeded. */
export interface ReportJobs {
  kind:
    | 'image'
    | 'video'
    | 'music'
    | 'speech'
    | 'transcription'
    | 'separation'
    | 'upscale'
    | 'diarization';
  ok: number;
  failed: number;
  seconds?: number;
}

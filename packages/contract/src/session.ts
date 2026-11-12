/**
 * The values and words of the session API beside its types, which
 * `platform.ts` holds: the API major, the bound on a daemon's close, the
 * names of the permission levels and of the thinking levels, the level a
 * model thinks at, the words a surface shows for a load, a read and the
 * bypass warning, and the Discover task of a kind of model.
 *
 * This file stays free of Node imports: browser renderers import it
 * directly.
 */
import type { Reasoning } from './control.ts';
import type { DiscoverTask, Entry, ModelKind, PermissionLevel } from './platform.ts';

/** The session API major. */
export const PLATFORM_API = 3;

/** The bound on a daemon's close, from `POST /shutdown` or a signal to the
 *  end of its process: the running turns drain, then the teardown runs,
 *  inside it. A client that asked for the close ends the daemon's process
 *  tree once the bound has passed. */
export const SHUTDOWN_MS = 30_000;

/** The name of each level as every surface shows it; the authority line
 *  of a change carries the name the person read. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
  bypass: 'Bypass all permissions',
};

/** The name of each thinking level as every surface shows it, least
 *  first. */
export const REASONING_LABELS: Record<Reasoning, string> = {
  none: 'Off',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  max: 'Max',
};

const REASONING_ORDER = Object.keys(REASONING_LABELS) as Reasoning[];

/** The level a model with `levels`, at least one, thinks at when `wanted`
 *  is asked: that level where the model has it, else the nearest it has,
 *  the higher of two as near. */
export function reasoningOn(levels: readonly Reasoning[], wanted: Reasoning): Reasoning {
  const rank = (level: Reasoning) => REASONING_ORDER.indexOf(level);
  const distance = (level: Reasoning) => Math.abs(rank(level) - rank(wanted));
  return levels.reduce((best, level) =>
    distance(level) < distance(best) ||
    (distance(level) === distance(best) && rank(level) > rank(best))
      ? level
      : best,
  );
}

/** A model loading into memory, in the chat's and the CLI's words, with
 *  the share done where the Server reports it. */
export function loadingWords(label: string, load: number | null): string {
  return `Loading ${label} into memory${load === null ? '' : `, ${Math.round(load * 100)} %`}`;
}

/** A model reading a turn's prompt before its first words, in the chat's
 *  words. */
export function readingWords(processed: number, total: number): string {
  return `Reading the conversation, ${Math.floor((processed / total) * 100)} %`;
}

/** The warning a person reads before an app goes to Bypass all
 *  permissions, in the window's dialog and in the CLI. */
export function bypassWarning(app: string): { title: string; body: string } {
  return {
    title: `Bypass all permissions for ${app}?`,
    body: `${app}'s agent runs every command, and ${app}'s backend every program, with no sandbox and no checks. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it. Use this only with an app and a model you trust.`,
  };
}

/** The Discover task that lists models of a kind: a kind whose word is a
 *  task's is that task, and `chat`, `utility` and `vision` are `text`;
 *  null for a kind no task lists, such as `upscale` or a kind a runtime
 *  adds. */
export function discoverTask(kind: ModelKind): DiscoverTask | null {
  switch (kind) {
    case 'chat':
    case 'utility':
    case 'vision':
    case 'text':
      return 'text';
    case 'image':
    case 'video':
    case 'transcription':
    case 'diarization':
    case 'separation':
    case 'speech':
    case 'music':
    case 'embedding':
    case 'rerank':
    case 'adapter':
      return kind;
    default:
      return null;
  }
}

/** Whether an entry is a node of the branch tree. */
export function isTreeEntry(entry: Entry): entry is Entry & { parent: string | null } {
  return 'parent' in entry;
}

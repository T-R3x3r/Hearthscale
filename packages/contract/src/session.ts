/**
 * The values and words of the session API beside its types, which
 * `platform.ts` holds: the API major, the bound on a daemon's close, the
 * names of the permission levels, and the words a surface shows for a
 * load, a read and the bypass warning.
 *
 * This file stays free of Node imports: browser renderers import it
 * directly.
 */
import type { Entry, PermissionLevel } from './platform.ts';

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
    body: `${app}'s agent runs every command, and its backend every program, with no sandbox and no checks. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it. Use this only with an app and a model you trust.`,
  };
}

/** Whether an entry is a node of the branch tree. */
export function isTreeEntry(entry: Entry): entry is Entry & { parent: string | null } {
  return 'parent' in entry;
}

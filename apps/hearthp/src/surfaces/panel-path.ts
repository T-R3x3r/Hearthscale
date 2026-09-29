/**
 * The path of a panel's own read. The file browser and the diff panel
 * read with the person's own authority, so no read raises a card; a path
 * in the deny-read set is refused in words, unless the window's app is at
 * Bypass all permissions. A read that fails is refused in words too.
 */
import { resolve } from 'node:path';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal } from '../authority/principals.ts';
import { isInsideAny } from '../tools/paths.ts';

/** The refusal of a path in the deny-read set, as a panel shows it. */
const DENY_READ_WORDS =
  'This path holds credentials or another program’s secrets, so it is not opened.';

/** The refusal of a folder where a file was asked for. */
export const NOT_A_FILE = 'This is a folder, not a file.';

/** The deny-read set a panel of the window's app reads under: none at
 *  Bypass all permissions. */
export function deniedFor(app: string, levels: LevelStore, denyRead: string[]): string[] {
  return levels.levelFor(app) === 'bypass' ? [] : denyRead;
}

/** Refuses a path inside the deny-read set a panel reads under. */
export function refuseDenied(path: string, denied: string[]): void {
  if (isInsideAny(path, denied)) throw new Refusal('refused', DENY_READ_WORDS);
}

/** The path a panel read names in the query `name`, resolved; refused
 *  when it or the window's app is missing. */
export function panelPath(
  c: { req: { query(name: string): string | undefined } },
  name: string,
  levels: LevelStore,
  denyRead: string[],
): string {
  const raw = c.req.query(name);
  const app = c.req.query('app');
  if (!raw) throw new Refusal('invalid', `${name} is required`);
  if (!app) throw new Refusal('invalid', 'app is required');
  // Resolved, because a client that walks up from `C:\Users` arrives at
  // `C:`, which names the drive's working directory, not its root.
  const path = resolve(raw);
  refuseDenied(path, deniedFor(app, levels, denyRead));
  return path;
}

/** A failed read of a folder or a file, in the panel's words; a failure
 *  with another code, or with none, keeps its own message. */
function readWords(e: unknown, what: 'folder' | 'file'): string {
  switch ((e as NodeJS.ErrnoException).code) {
    case 'ENOENT':
      return `This ${what} does not exist.`;
    case 'ENOTDIR':
      return 'This is a file, not a folder.';
    case 'EISDIR':
      return NOT_A_FILE;
    case 'EACCES':
    case 'EPERM':
      return `You do not have permission to open this ${what}.`;
    case 'EBUSY':
      return `Another program is using this ${what}.`;
    default:
      return e instanceof Error ? e.message : String(e);
  }
}

/** One read of the file system; its failure is refused in words. */
export async function reading<T>(what: 'folder' | 'file', step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    throw new Refusal('invalid', readWords(e, what));
  }
}

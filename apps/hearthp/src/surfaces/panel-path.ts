/**
 * The path of a panel's own read. The file browser and the diff panel
 * read with the person's own authority, so no read raises a card; a path
 * in the deny-read set is refused in words, unless the window's app is at
 * Bypass all permissions.
 */
import { resolve } from 'node:path';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal } from '../authority/principals.ts';
import { isInsideAny } from '../tools/paths.ts';

/** The refusal of a path in the deny-read set, as a panel shows it. */
export const DENY_READ_WORDS =
  'This path holds credentials or another program’s secrets, so it is not opened.';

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
  if (isInsideAny(path, denyRead) && levels.levelFor(app) !== 'bypass') {
    throw new Refusal('refused', DENY_READ_WORDS);
  }
  return path;
}

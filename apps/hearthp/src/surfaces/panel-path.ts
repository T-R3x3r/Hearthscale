/**
 * The path of a panel's own read. The file browser and the diff panel
 * read with the person's own authority, so no read raises a card; a view
 * reads for its app, and only inside the folders and files the person
 * gave that app. A path in the deny-read set is refused in words, unless
 * the app is at Bypass all permissions. A read that fails is refused in
 * words too.
 */
import { resolve } from 'node:path';
import type { Mount } from '@hearthscale/contract';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, ownApp, type Caller } from '../authority/principals.ts';
import { isInsideAny } from '../tools/paths.ts';

/** What a panel's read is held to: the levels, the deny-read set, and
 *  the mounts of each app's host, which hold a view's reads. */
export interface PanelReach {
  levels: LevelStore;
  denyRead: string[];
  mountsOf(app: string): Mount[];
}

/** The refusal of a path in the deny-read set, as a panel shows it. */
const DENY_READ_WORDS =
  'This path holds credentials or another program’s secrets, so it is not opened.';

/** The refusal of a path a view names outside its app's mounts. */
const OUTSIDE_WORDS = 'This path is outside the folders and files the person gave this app.';

/** Whether a view reads past its app's mounts at `path`; a window never
 *  does. */
export function outsideMounts(
  caller: Caller,
  path: string,
  app: string,
  reach: PanelReach,
): boolean {
  return (
    caller.scope === 'realm' &&
    !isInsideAny(
      path,
      reach.mountsOf(app).map((m) => m.path),
    )
  );
}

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
 *  when it or the app is missing, and for a view, when the app is not its
 *  own or the path lies outside its app's mounts. */
export function panelPath(
  c: { req: { query(name: string): string | undefined }; get(key: 'caller'): Caller },
  name: string,
  reach: PanelReach,
): string {
  const raw = c.req.query(name);
  const app = c.req.query('app');
  if (!raw) throw new Refusal('invalid', `${name} is required`);
  if (!app) throw new Refusal('invalid', 'app is required');
  const caller = c.get('caller');
  ownApp(caller, app);
  // Resolved, because a client that walks up from `C:\Users` arrives at
  // `C:`, which names the drive's working directory, not its root.
  const path = resolve(raw);
  if (outsideMounts(caller, path, app, reach)) throw new Refusal('refused', OUTSIDE_WORDS);
  refuseDenied(path, deniedFor(app, reach.levels, reach.denyRead));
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

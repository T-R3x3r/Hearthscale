/**
 * Where the platform keeps its state: one data root per install, per OS,
 * never inside a synced folder. `HEARTHSCALE_DATA_ROOT` overrides it so a
 * scratch daemon and a real one can exist at once.
 */
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export function platformDataRoot(): string {
  if (process.env.HEARTHSCALE_DATA_ROOT) return resolve(process.env.HEARTHSCALE_DATA_ROOT);
  switch (process.platform) {
    case 'win32': {
      if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
      return join(process.env.LOCALAPPDATA, 'Hearthscale', 'platform');
    }
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'platform');
    default: {
      const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
      return join(base, 'hearthscale', 'platform');
    }
  }
}

/** What the data root holds besides the workspace: the platform's own
 *  state, which no tool reads or writes at any level. The workspace is
 *  the one tree under the root that agents work in. */
export function protectedDataRootEntries(dataRoot: string): string[] {
  return [
    'sessions',
    'apps',
    'app-data',
    'assets',
    'prompt',
    'logs',
    'authority.jsonl',
    'apps.json',
    'grants.json',
    'levels.json',
    'providers.json',
    'index.db',
    'index.db-wal',
    'index.db-shm',
    'assets.db',
    'assets.db-wal',
    'assets.db-shm',
    'seq',
    'format.json',
    'hearthp.json',
    'hearthp.lock',
  ].map((name) => join(dataRoot, name));
}

/** The inference Server's data root: the platform's sibling under the one
 *  Hearthscale folder. */
export function inferenceDataRoot(dataRoot: string): string {
  return join(dirname(dataRoot), 'inference');
}

/**
 * Where the platform daemon keeps its state, as the client needs it: the
 * discovery file to find a running daemon, the keychain service the
 * bootstrap token lives under, and the inference Server's root beside it.
 * The daemon owns these folders; the client only reads their names.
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

/** The inference Server's data root: the platform's sibling. */
export function inferenceDataRoot(): string {
  return join(dirname(platformDataRoot()), 'inference');
}

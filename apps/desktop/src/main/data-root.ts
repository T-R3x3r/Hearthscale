/**
 * Where the platform daemon keeps its state, as the client needs it: the
 * discovery file to find a running daemon, the keychain service the
 * bootstrap token lives under, and the inference Server's root beside it.
 * The daemons own these folders. The client writes only one file there:
 * the usage-data switch it leaves for the Server (`telemetry.ts`).
 */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** The one Hearthscale folder in the OS's per-user app-data location,
 *  which holds a folder for each program of the product. */
function productRoot(): string {
  switch (process.platform) {
    case 'win32': {
      if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
      return join(process.env.LOCALAPPDATA, 'Hearthscale');
    }
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'Hearthscale');
    default: {
      const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
      return join(base, 'hearthscale');
    }
  }
}

export function platformDataRoot(): string {
  if (process.env.HEARTHSCALE_DATA_ROOT) return resolve(process.env.HEARTHSCALE_DATA_ROOT);
  return join(productRoot(), 'platform');
}

/** The inference Server's data root, which `HEARTHSCALE_DATA_ROOT` never
 *  moves: the Server reads no such variable. */
export function inferenceDataRoot(): string {
  return join(productRoot(), 'inference');
}

/**
 * Where the platform keeps its state. One data root per install, never
 * inside a synced folder; `HEARTHSCALE_DATA_ROOT` overrides it so a scratch
 * daemon and a real one can exist at once during development.
 */
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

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

/** The inference daemon's data root: the platform's own sibling under the
 *  one Hearthscale root. */
export function inferenceDataRoot(): string {
  return join(dirname(platformDataRoot()), 'inference');
}

/** True when `path` is `root` or lies inside it. Windows paths compare
 *  case-insensitively, matching the filesystem. */
export function isInside(path: string, root: string): boolean {
  let p = resolve(path);
  let r = resolve(root);
  if (process.platform === 'win32') {
    p = p.toLowerCase();
    r = r.toLowerCase();
  }
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}

export function isInsideAny(path: string, roots: string[]): boolean {
  return roots.some((root) => isInside(path, root));
}

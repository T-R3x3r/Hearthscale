/**
 * Path containment, shared by every root-confined tool and every policy
 * check. Windows paths compare case-insensitively, matching the
 * filesystem.
 */
import { realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

/** True when `path` is `root` or lies inside it. */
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

/** The path a link or junction under `path` leads to, when it leaves
 *  `root`; null when every segment stays inside. A path that does not
 *  exist yet is checked through its nearest existing ancestor. */
export async function escapesThroughLink(path: string, root: string): Promise<string | null> {
  let probe = resolve(path);
  for (;;) {
    try {
      const real = await realpath(probe);
      const rootReal = await realpath(root).catch(() => resolve(root));
      return isInside(real, rootReal) ? null : real;
    } catch {
      const parent = resolve(probe, '..');
      if (parent === probe) return null;
      probe = parent;
    }
  }
}

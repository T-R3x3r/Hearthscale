/**
 * Path containment, shared by root-confined tools and every policy check.
 */
import { resolve, sep } from 'node:path';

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

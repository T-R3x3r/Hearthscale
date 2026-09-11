/**
 * Path containment, shared by root-confined tools and every policy check.
 */
import { homedir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';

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

export function resolvePath(cwd: string, path: string): string {
  if (path === '~' || path.startsWith('~/') || path.startsWith('~\\')) {
    return join(homedir(), path.slice(1));
  }
  return isAbsolute(path) ? resolve(path) : resolve(cwd, path);
}

/** The path a root-confined tool will open: resolved against the tool's
 *  own root, and refused when it lands outside that root and outside
 *  every further tree the user granted, unless `reach` says the tool may
 *  go anywhere, which the gate in front of it then decides on. */
export function confine(
  root: string,
  path: string,
  roots?: () => string[],
  reach?: () => boolean,
): string {
  const resolved = resolvePath(root, path);
  if (reach?.()) return resolved;
  if (!isInside(resolved, root) && !(roots?.() ?? []).some((r) => isInside(resolved, r))) {
    throw new Error(`${path} is outside the granted root ${root}`);
  }
  return resolved;
}

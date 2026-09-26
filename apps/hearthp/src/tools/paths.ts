/**
 * Path containment, shared by every root-confined tool and every policy
 * check. Windows paths compare case-insensitively, matching the
 * filesystem.
 */
import { statSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { basename, resolve, sep } from 'node:path';

/** A path in the form two paths compare in. */
function comparable(path: string): string {
  const p = resolve(path);
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

/** True when `path` is `root` or lies inside it. */
export function isInside(path: string, root: string): boolean {
  const p = comparable(path);
  const r = comparable(root);
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}

export function isInsideAny(path: string, roots: string[]): boolean {
  return roots.some((root) => isInside(path, root));
}

/** True when both paths name the same file. */
export function samePath(a: string, b: string): boolean {
  return comparable(a) === comparable(b);
}

/** True when the path is a file that exists; a folder or a missing path
 *  is not one. */
export function isOneFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** The path a name given inside a one-file root resolves to: its base
 *  name, "." or "" name the file itself, and nothing else lies inside it. */
export function inOneFile(file: string, path: string): string | null {
  const name = basename(file);
  const named =
    process.platform === 'win32' ? path.toLowerCase() === name.toLowerCase() : path === name;
  return path === '' || path === '.' || named ? resolve(file) : null;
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

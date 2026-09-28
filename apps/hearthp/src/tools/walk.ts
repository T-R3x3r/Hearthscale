/**
 * The workspace walker: one bounded recursive `readdir` under a root, and
 * the ranking every search result is ordered by. The walk prunes each
 * deny-read subtree, so a broad granted root never becomes a way to
 * enumerate a credential store, and it prunes `.git` and `node_modules`,
 * which no search is ever asking for.
 */
import { readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { isInsideAny } from './paths.ts';

/** One entry the walk found. `path` is absolute. */
export interface WalkEntry {
  path: string;
  dir: boolean;
}

interface WalkResult {
  entries: WalkEntry[];
  truncated: boolean;
}

/** The caps: a walk answers a keystroke, so it stops at whichever comes
 *  first and says so. A tree this size is walked again at most once every
 *  15 seconds, unless the walk asks for the tree as it is on disk. */
const MAX_ENTRIES = 20_000;
const MAX_MS = 250;
const CACHE_MS = 15_000;

const cache = new Map<string, { at: number; result: WalkResult }>();

export async function walkRoot(
  root: string,
  deny: string[],
  options: { fresh?: boolean } = {},
): Promise<WalkResult> {
  const key = `${resolve(root)}\0${deny.join('\0')}`;
  const now = Date.now();
  const cached = cache.get(key);
  if (!options.fresh && cached && now - cached.at < CACHE_MS) return cached.result;

  const entries: WalkEntry[] = [];
  const deadline = now + MAX_MS;
  // Breadth first, so a truncated walk still holds everything near the
  // root rather than one deep branch of it.
  const queue = [resolve(root)];
  let truncated = false;
  while (queue.length > 0 && !truncated) {
    if (Date.now() > deadline) {
      truncated = true;
      break;
    }
    const dir = queue.shift() as string;
    let listing;
    try {
      listing = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const item of listing) {
      const isDir = item.isDirectory();
      if (isDir && (item.name === '.git' || item.name === 'node_modules')) continue;
      const path = join(dir, item.name);
      if (isInsideAny(path, deny)) continue;
      entries.push({ path, dir: isDir });
      if (isDir) queue.push(path);
      if (entries.length >= MAX_ENTRIES) {
        truncated = true;
        break;
      }
    }
  }

  const result: WalkResult = { entries, truncated };
  for (const [k, v] of cache) if (now - v.at >= CACHE_MS) cache.delete(k);
  cache.set(key, { at: now, result });
  return result;
}

/** How well one string answers the query: exact, then prefix, then a hit
 *  that starts at a word boundary, then a plain substring, then nothing. */
function tier(text: string, query: string): number {
  if (text === query) return 4;
  if (text.startsWith(query)) return 3;
  const at = text.indexOf(query);
  if (at < 0) return 0;
  return /[-_/.]/.test(text[at - 1]!) ? 2 : 1;
}

/** A match on the name always outranks a match on the rest of the path. */
function score(name: string, path: string, query: string): number {
  const named = tier(name, query);
  return named > 0 ? named + 4 : tier(path, query);
}

/** The ranked answer, with each path made relative to `base` and its
 *  separators normalised to `/` — the form the token grammar accepts and
 *  the form a match is scored against. A path outside `base` keeps its
 *  absolute form. */
export function rankMatches(
  entries: WalkEntry[],
  query: string,
  base: string,
  limit: number,
): WalkEntry[] {
  const wanted = query.trim().toLowerCase().replaceAll('\\', '/');
  const scored: { entry: WalkEntry; score: number }[] = [];
  for (const entry of entries) {
    const path = relativeTo(base, entry.path);
    const lower = path.toLowerCase();
    const found = wanted === '' ? 1 : score(lower.slice(lower.lastIndexOf('/') + 1), lower, wanted);
    if (found === 0) continue;
    scored.push({ entry: { path, dir: entry.dir }, score: found });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.path.length - b.entry.path.length ||
      a.entry.path.localeCompare(b.entry.path),
  );
  return scored.slice(0, limit).map((s) => s.entry);
}

export function relativeTo(base: string, path: string): string {
  const rel = relative(base, path);
  return rel === '' || rel.startsWith('..') ? path : rel.split(sep).join('/');
}

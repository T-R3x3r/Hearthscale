/**
 * Agent Skills (`docs/PLATFORM.md` §7.3): progressive-disclosure folders of
 * `<name>/SKILL.md` in the published format. Only name and description
 * enter the prompt; the body arrives as a tool result when the model reads
 * the skill's handle. Unknown frontmatter keys are accepted and ignored,
 * and a UTF-8 BOM is stripped before any hand-authored file is parsed.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { shortId } from './session/ids.ts';

export interface SkillIndexEntry {
  name: string;
  description: string;
  /** The attachment handle whose `file:` token the read tool resolves to
   *  the SKILL.md path. */
  handle: string;
  path: string;
  source: 'user' | 'app';
  /** The app whose folder holds it; absent for a user skill. */
  app?: string;
}

/** One skill as a surface reads it. A handle is the model's token for a
 *  body, so no surface is given one. */
export type SkillListing = Omit<SkillIndexEntry, 'handle' | 'path'>;

/** One name declared twice: which owner's skill the index carries, and
 *  whose were dropped. An owner is an app id, or `user` for the user's
 *  own skills folder. */
export interface SkillCollision {
  name: string;
  kept: string;
  dropped: string[];
}

/** Whose folder is being scanned. */
export type SkillOrigin = { source: 'user' } | { source: 'app'; app: string };

const owner = (entry: SkillIndexEntry): string => entry.app ?? 'user';

/** Adds one skill under its name, keeping the first found and recording
 *  every later claim on that name. */
function keep(
  known: Map<string, SkillIndexEntry>,
  entry: SkillIndexEntry,
  collisions: SkillCollision[],
): void {
  const clash = known.get(entry.name);
  if (!clash) {
    known.set(entry.name, entry);
    return;
  }
  const seen = collisions.find((c) => c.name === entry.name);
  if (seen) seen.dropped.push(owner(entry));
  else collisions.push({ name: entry.name, kept: owner(clash), dropped: [owner(entry)] });
}

/** Scans one skills directory into `known`. A folder that fails to parse
 *  is skipped; a name already taken is dropped and reported. */
export async function loadSkills(
  dir: string,
  known: Map<string, SkillIndexEntry>,
  origin: SkillOrigin,
): Promise<SkillCollision[]> {
  const collisions: SkillCollision[] = [];
  let folders;
  try {
    folders = (await readdir(dir, { withFileTypes: true })).filter((f) => f.isDirectory());
  } catch {
    return collisions;
  }
  for (const folder of folders) {
    const path = join(dir, folder.name, 'SKILL.md');
    try {
      const raw = await readFile(path, 'utf8');
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      const meta = frontmatter(text);
      const name = meta.get('name') ?? folder.name;
      const description = meta.get('description') ?? '';
      keep(known, { name, description, handle: shortId(), path, ...origin }, collisions);
    } catch {
      // No SKILL.md, or unreadable: not a skill folder.
    }
  }
  return collisions;
}

/** The index one agent carries: an app's own skills, then the user's own
 *  where the name is still free. */
export function resolveIndex(
  app: Map<string, SkillIndexEntry>,
  user: Iterable<SkillIndexEntry>,
): { skills: SkillIndexEntry[]; collisions: SkillCollision[] } {
  const known = new Map(app);
  const collisions: SkillCollision[] = [];
  for (const entry of user) keep(known, entry, collisions);
  return { skills: [...known.values()], collisions };
}

/** The `key: value` pairs of a leading `---` block; everything else is
 *  body. Unknown keys pass through untouched. */
function frontmatter(text: string): Map<string, string> {
  const meta = new Map<string, string>();
  if (!text.startsWith('---')) return meta;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return meta;
  for (const line of text.slice(3, end).split('\n')) {
    const cut = line.indexOf(':');
    if (cut === -1) continue;
    meta.set(line.slice(0, cut).trim(), line.slice(cut + 1).trim());
  }
  return meta;
}

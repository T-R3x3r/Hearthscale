/**
 * Agent Skills: folders of `<name>/SKILL.md` in the published format,
 * disclosed progressively. The prompt carries the name and the first
 * sentence of the description; the body arrives as a tool result when
 * the model reads the skill's folder, which it reaches as a read-only
 * root of its own, so `references/` and `scripts/` beside it resolve.
 * Unknown frontmatter keys are accepted and ignored, and a UTF-8 BOM is
 * stripped before a hand-authored file is parsed. An app's own skill
 * wins a name over the person's, and every collision is reported. A
 * skill the person switched off, `<data>/skills.json`, is carried by no
 * agent; Settings still lists it.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { SessionRoot, SkillCollision, SkillRow } from '@hearthscale/contract';
import { tokensOf } from './estimate.ts';

/** Whose folder is being scanned. */
export type SkillOrigin = { source: 'user' } | { source: 'app'; app: string };

/** The index one agent carries has at least this much room. */
const INDEX_FLOOR_TOKENS = 150;

const owner = (entry: SkillRow): string => entry.app ?? 'user';

/** A skill's name in words: "summarise-notes" is "Summarise notes". */
function titleOf(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The skills the person switched off, by `<owner>/<name>`. A file that
 *  does not parse stops the boot with its path. */
export class SkillSwitches {
  private off = new Set<string>();

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    if (!existsSync(this.file)) return;
    let parsed: { off?: unknown };
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf8')) as { off?: unknown };
    } catch (e) {
      throw new Error(`${this.file} does not parse: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!Array.isArray(parsed.off) || parsed.off.some((key) => typeof key !== 'string'))
      throw new Error(`${this.file}: "off" is a list of "<owner>/<name>"`);
    this.off = new Set(parsed.off as string[]);
  }

  /** The row as the person set it. */
  mark(row: SkillRow): SkillRow {
    return { ...row, enabled: !this.off.has(`${owner(row)}/${row.name}`) };
  }

  async set(ownerId: string, name: string, enabled: boolean): Promise<void> {
    const key = `${ownerId}/${name}`;
    if (enabled) this.off.delete(key);
    else this.off.add(key);
    const temp = join(dirname(this.file), `.${Date.now()}.skills.tmp`);
    await writeFile(
      temp,
      `${JSON.stringify({ off: [...this.off].sort() }, null, 2)}
`,
    );
    await rename(temp, this.file);
  }
}

/** The `key: value` pairs of a leading `---` block. */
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

/** The skills of one folder; a subfolder without a readable SKILL.md is
 *  not a skill. */
export async function scanSkills(dir: string, origin: SkillOrigin): Promise<SkillRow[]> {
  let folders;
  try {
    folders = (await readdir(dir, { withFileTypes: true })).filter((f) => f.isDirectory());
  } catch {
    return [];
  }
  const out: SkillRow[] = [];
  for (const folder of folders) {
    const path = join(dir, folder.name);
    try {
      const raw = await readFile(join(path, 'SKILL.md'), 'utf8');
      const meta = frontmatter(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
      const name = meta.get('name') ?? folder.name;
      out.push({
        name,
        title: titleOf(name),
        description: meta.get('description') ?? '',
        path,
        ...origin,
        enabled: true,
      });
    } catch {
      continue;
    }
  }
  return out;
}

/** Merges lists in precedence order: the first claim on a name is kept
 *  and every later one is reported. The result is sorted by name so its
 *  bytes stay stable across scans. */
export function mergeSkills(lists: SkillRow[][]): {
  skills: SkillRow[];
  collisions: SkillCollision[];
} {
  const known = new Map<string, SkillRow>();
  const collisions: SkillCollision[] = [];
  for (const list of lists) {
    for (const entry of list) {
      const clash = known.get(entry.name);
      if (!clash) {
        known.set(entry.name, entry);
        continue;
      }
      const seen = collisions.find((c) => c.name === entry.name);
      if (seen) seen.dropped.push(owner(entry));
      else collisions.push({ name: entry.name, kept: owner(clash), dropped: [owner(entry)] });
    }
  }
  return {
    skills: [...known.values()].sort((a, b) => a.name.localeCompare(b.name)),
    collisions,
  };
}

/** The root handle of a skill folder: stable for one path. */
export function skillHandle(path: string): string {
  return `skill-${createHash('sha256').update(resolve(path)).digest('hex').slice(0, 8)}`;
}

/** The read-only roots the model reads skills through. */
export function skillRoots(skills: SkillRow[]): SessionRoot[] {
  return skills.map((s) => ({
    handle: skillHandle(s.path),
    path: resolve(s.path),
    mode: 'read',
    kind: 'skill',
  }));
}

function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const cut = flat.search(/[.!?](\s|$)/);
  return cut === -1 ? flat : flat.slice(0, cut + 1);
}

/** The index layer: one line per skill under the ceiling, the rest
 *  counted in a closing line. Empty with no skills. */
export function skillsIndex(skills: SkillRow[], ceiling: number): string {
  if (skills.length === 0) return '';
  const room = Math.max(INDEX_FLOOR_TOKENS, ceiling);
  const head =
    'Skills you can use. Read one with the read tool, root as given and path SKILL.md; its references/ and scripts/ sit beside it in that root.';
  const lines = skills.map(
    (s) => `- ${s.name} (root ${skillHandle(s.path)}): ${firstSentence(s.description)}`,
  );
  let kept = lines.length;
  const render = (n: number) =>
    [
      head,
      ...lines.slice(0, n),
      ...(n < lines.length ? [`(${lines.length - n} more skills)`] : []),
    ].join('\n');
  while (kept > 0 && tokensOf(render(kept)) > room) kept -= 1;
  return render(kept);
}

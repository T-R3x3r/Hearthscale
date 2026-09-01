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
}

/** Scans one skills directory. A folder that fails to parse is reported
 *  and skipped; a name collision warns and keeps the first found. */
export async function loadSkills(dir: string, known: Map<string, SkillIndexEntry>): Promise<void> {
  let folders;
  try {
    folders = (await readdir(dir, { withFileTypes: true })).filter((f) => f.isDirectory());
  } catch {
    return;
  }
  for (const folder of folders) {
    const path = join(dir, folder.name, 'SKILL.md');
    try {
      const raw = await readFile(path, 'utf8');
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      const meta = frontmatter(text);
      const name = meta.get('name') ?? folder.name;
      const description = meta.get('description') ?? '';
      if (known.has(name)) {
        console.warn(`skill "${name}" at ${path} collides; keeping the first found`);
        continue;
      }
      known.set(name, { name, description, handle: shortId(), path });
    } catch {
      // No SKILL.md, or unreadable: not a skill folder.
    }
  }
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

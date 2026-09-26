/**
 * The `memory` tool: the one way an agent keeps and drops notes in its
 * memory root. A note is `<slug>.md` with its frontmatter and the fact,
 * and one line in `index.md`, the index the prompt reads; the layout is
 * the tool's, so what is kept is always found. Every change keeps the
 * previous version of the file it touches.
 */
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionRoot } from '@hearthscale/contract';
import { stringArg, text, type CoreTool } from './types.ts';
import { atomicWrite } from './write.ts';

/** The longest line the index keeps for one note. */
const INDEX_LINE_CHARS = 150;

/** A note's file name from its title: lowercase words joined by dashes. */
function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug || 'note';
}

/** The first sentence of a fact, the hook its index line shows. */
function hookOf(fact: string): string {
  const flat = fact.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  return end === -1 ? flat : flat.slice(0, end + 1);
}

/** One index line, cut to the index's limit. */
function indexLine(title: string, file: string, hook: string): string {
  const head = `- [${title}](${file}) — `;
  const room = INDEX_LINE_CHARS - head.length;
  return head + (hook.length <= room ? hook : `${hook.slice(0, Math.max(0, room - 1))}…`);
}

async function readIndex(path: string): Promise<string[]> {
  const raw = await readFile(path, 'utf8').catch(() => '');
  return raw.split(/\r?\n/).filter((line) => line.trim());
}

function memoryRoot(roots: SessionRoot[]): SessionRoot | string {
  const root = roots.find((r) => r.kind === 'memory');
  if (!root) return 'this session keeps no notes: memory is off, or the agent names no memory root';
  if (root.mode !== 'read-write') return "the notes here are the person's, and they are read only";
  return root;
}

export const memoryTool: CoreTool = {
  title: 'Keep a note',
  definition: {
    name: 'memory',
    description:
      'Keeps a durable fact as a note for later sessions, or forgets a note. "remember" needs a short title and the fact; "forget" needs the title of a note the memory index lists.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['remember', 'forget'] },
        title: { type: 'string', description: 'A title of a few words' },
        fact: { type: 'string', description: 'The fact to keep; for "remember" only' },
      },
      required: ['action', 'title'],
    },
  },
  mutating: true,
  outbound: false,
  target: (args, roots) => {
    const root = memoryRoot(roots);
    if (typeof root === 'string') return root;
    return { root, path: join(root.path, `${slugOf(stringArg(args, 'title'))}.md`) };
  },
  async body(args, run) {
    const root = memoryRoot(run.roots);
    if (typeof root === 'string') throw new Error(root);
    const action = stringArg(args, 'action');
    const title = stringArg(args, 'title').replace(/\s+/g, ' ').trim();
    const file = `${slugOf(title)}.md`;
    const path = join(root.path, file);
    const indexPath = join(root.path, 'index.md');
    const lines = await readIndex(indexPath);
    const others = lines.filter((line) => !line.includes(`](${file})`));
    if (action === 'remember') {
      const fact = stringArg(args, 'fact', false).trim();
      if (!fact) throw new Error('"fact" is required to remember');
      const hook = hookOf(fact);
      await run.keepPrevious(path);
      await atomicWrite(
        path,
        `---\nname: ${title}\ndescription: ${hook}\nupdated: ${new Date().toISOString()}\n---\n\n${fact}\n`,
      );
      run.wrote(path);
      await run.keepPrevious(indexPath);
      await atomicWrite(indexPath, `${[...others, indexLine(title, file, hook)].join('\n')}\n`);
      run.wrote(indexPath);
      return text(`Saved the note "${title}".`);
    }
    if (action !== 'forget') throw new Error('"action" is "remember" or "forget"');
    if (others.length === lines.length) {
      const titles = lines.map((line) => /^- \[(.+?)\]/.exec(line)?.[1]).filter(Boolean);
      throw new Error(
        `no note is titled "${title}"; the index lists: ${titles.join(', ') || 'nothing'}`,
      );
    }
    await run.keepPrevious(path);
    await rm(path, { force: true });
    run.wrote(path);
    await run.keepPrevious(indexPath);
    await atomicWrite(indexPath, others.length ? `${others.join('\n')}\n` : '');
    run.wrote(indexPath);
    return text(`Forgot the note "${title}".`);
  },
};

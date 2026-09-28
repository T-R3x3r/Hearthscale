/**
 * The `edit` tool: exact-text replacements with the fuzzy space and the
 * uniqueness rules of the matcher. The answer is the changed region with
 * its line numbers, so no second read is needed; a miss names the lines
 * nearest to what was looked for.
 */
import { readFile } from 'node:fs/promises';
import { nothingAt, resolveForBody, resolveIn, writeRefusal } from '../session/roots.ts';
import {
  applyEdits,
  detectLineEnding,
  normalizeToLF,
  restoreLineEndings,
  stripBom,
  type Edit,
} from './edit-match.ts';
import { numbered } from './read.ts';
import { stringArg, text, type CoreTool } from './types.ts';
import { atomicWrite } from './write.ts';

/** Lines of context shown around a changed region. */
const CONTEXT = 2;

/** The lines of a file that look most like the first line of a missed
 *  edit: the same trimmed text, else the most shared words. */
function nearest(lines: string[], wanted: string): string {
  const probe = wanted.split('\n').find((l) => l.trim()) ?? '';
  const words = new Set(
    probe
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2),
  );
  let bestAt = -1;
  let best = 0;
  lines.forEach((line, i) => {
    if (line.trim() === probe.trim() && probe.trim()) {
      bestAt = i;
      best = Infinity;
      return;
    }
    if (best === Infinity) return;
    const own = line.toLowerCase().split(/\W+/);
    const shared = own.filter((w) => words.has(w)).length;
    if (shared > best) {
      best = shared;
      bestAt = i;
    }
  });
  if (bestAt === -1) return '';
  const from = Math.max(0, bestAt - CONTEXT);
  const to = Math.min(lines.length, bestAt + CONTEXT + 1);
  return `\nThe nearest lines:\n${numbered(lines.slice(from, to), from + 1)}`;
}

function checkEdits(value: unknown): Edit[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new Error('"edits" must be a non-empty list');
  return value.map((edit: { oldText?: unknown; newText?: unknown }, i) => {
    if (typeof edit?.oldText !== 'string' || typeof edit.newText !== 'string') {
      throw new Error(`edits[${i}] must have oldText and newText strings`);
    }
    return { oldText: edit.oldText, newText: edit.newText };
  });
}

export const editTool: CoreTool = {
  title: 'Edit a file',
  definition: {
    name: 'edit',
    description:
      'Replaces exact text in a file. Each oldText must appear exactly once; include enough surrounding lines to make it unique. Minor whitespace differences are tolerated. Answers with the changed lines and their numbers.',
    parameters: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'The root handle the path is inside' },
        path: { type: 'string', description: 'The path inside the root, or an absolute path' },
        edits: {
          type: 'array',
          description: 'Replacements to apply, in order',
          items: {
            type: 'object',
            properties: {
              oldText: { type: 'string', description: 'Exact text to replace' },
              newText: { type: 'string', description: 'Text to replace it with' },
            },
            required: ['oldText', 'newText'],
          },
        },
      },
      required: ['root', 'path', 'edits'],
    },
  },
  mutating: true,
  outbound: false,
  target: (args, roots) => resolveIn(roots, stringArg(args, 'root'), stringArg(args, 'path')),
  async body(args, run) {
    const asked = stringArg(args, 'path');
    const resolved = resolveForBody(run.roots, stringArg(args, 'root'), asked);
    const refusal = writeRefusal(resolved.root);
    if (refusal) throw new Error(refusal);
    const target = resolved.path;
    const edits = checkEdits(args.edits);
    const held = await readFile(target, 'utf8').catch((e: NodeJS.ErrnoException) => {
      throw e.code === 'ENOENT' ? nothingAt(resolved, asked) : e;
    });
    const { bom, text: original } = stripBom(held);
    const ending = detectLineEnding(original);
    const before = normalizeToLF(original);
    let after: string;
    try {
      after = applyEdits(before, edits, target);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // The message names the edit it missed as edits[i] when there are
      // several.
      const index = Number(/edits\[(\d+)\]/.exec(message)?.[1] ?? 0);
      const missed = message.startsWith('Could not find')
        ? nearest(before.split('\n'), edits[index]!.oldText)
        : '';
      throw new Error(`${message}${missed}`);
    }
    await run.keepPrevious(target);
    await atomicWrite(target, bom + restoreLineEndings(after, ending));
    run.wrote(target);
    run.markRead(target);
    return text(changedRegion(before.split('\n'), after.split('\n')));
  },
};

/** The lines that differ between two versions, with context and the new
 *  numbering: the first and last changed line bound the region. */
function changedRegion(before: string[], after: string[]): string {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tailBefore = before.length - 1;
  let tailAfter = after.length - 1;
  while (tailBefore >= head && tailAfter >= head && before[tailBefore] === after[tailAfter]) {
    tailBefore--;
    tailAfter--;
  }
  const from = Math.max(0, head - CONTEXT);
  const to = Math.min(after.length, tailAfter + 1 + CONTEXT);
  const removed = tailBefore - head + 1;
  const added = tailAfter - head + 1;
  const summary = `Replaced ${removed} line${removed === 1 ? '' : 's'} with ${added} at line ${head + 1}.`;
  return `${summary}\n${numbered(after.slice(from, to), from + 1)}`;
}

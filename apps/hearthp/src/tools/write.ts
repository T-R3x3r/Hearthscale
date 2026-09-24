/**
 * The `write` tool: an atomic write with parent creation. A file that
 * exists keeps its byte-order mark and its line ending, and is overwritten
 * only when the session has read it, so a model never replaces what it
 * has not seen.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { resolveForBody, resolveIn } from '../session/roots.ts';
import { detectLineEnding, restoreLineEndings, stripBom } from './edit-match.ts';
import { stringArg, text, type CoreTool } from './types.ts';

/** Writes a sibling temp file, then renames it over the target. */
export async function atomicWrite(target: string, data: string | Buffer): Promise<void> {
  const temp = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(temp, data);
  await rename(temp, target);
}

export const writeTool: CoreTool = {
  definition: {
    name: 'write',
    description:
      'Writes a whole file, creating parent folders. An existing file is overwritten only after you have read it in this session; use edit to change part of a file.',
    parameters: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'The root handle the path is inside' },
        path: { type: 'string', description: 'The path inside the root' },
        content: { type: 'string', description: 'The whole content of the file' },
      },
      required: ['root', 'path', 'content'],
    },
  },
  mutating: true,
  outbound: false,
  target: (args, roots) => resolveIn(roots, stringArg(args, 'root'), stringArg(args, 'path')),
  async body(args, run) {
    const resolved = resolveForBody(run.roots, stringArg(args, 'root'), stringArg(args, 'path'));
    if (resolved.root.mode !== 'read-write') {
      throw new Error(`the root "${resolved.root.handle}" is read only`);
    }
    const target = resolved.path;
    const content = stringArg(args, 'content');
    const existing = await stat(target).catch(() => null);
    if (existing?.isDirectory()) throw new Error(`${target} is a folder`);
    let data: string = content;
    if (existing) {
      if (!run.hasRead(target)) {
        throw new Error(
          `${target} exists and this session has not read it; read it first, or use edit`,
        );
      }
      const { bom, text: old } = stripBom(await readFile(target, 'utf8'));
      data = bom + restoreLineEndings(content.replace(/\r\n/g, '\n'), detectLineEnding(old));
    }
    await mkdir(dirname(target), { recursive: true });
    await atomicWrite(target, data);
    run.wrote(target);
    run.markRead(target);
    return text(`Wrote ${Buffer.byteLength(data)} bytes to ${target}`);
  },
};

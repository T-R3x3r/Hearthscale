/**
 * The `write` tool: an atomic write with parent creation. A file that
 * exists keeps its byte-order mark and its line ending, and is overwritten
 * only when the session has read it, so a model never replaces what it
 * has not seen. A written picture is also kept as an asset, so the chat
 * renders it.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { mediaTypeOf } from '@hearthscale/contract';
import { Refusal } from '../authority/principals.ts';
import { resolveForBody, resolveIn, writeRefusal } from '../session/roots.ts';
import { detectLineEnding, restoreLineEndings, stripBom } from './edit-match.ts';
import { stringArg, text, type CoreTool } from './types.ts';

/** Writes a sibling temp file, then renames it over the target; a rename
 *  that fails leaves no temp file behind. */
export async function atomicWrite(target: string, data: string | Buffer): Promise<void> {
  const temp = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(temp, data);
  await rename(temp, target).catch(async (e: unknown) => {
    await rm(temp, { force: true });
    throw e;
  });
}

/** A queue that runs each task once the one before it has settled; a
 *  task's failure reaches its own caller only. */
export function serialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = last.then(task);
    last = next.catch(() => {});
    return next;
  };
}

/** A failed save of one of the platform's own files in the data folder,
 *  in words; a failure the system names no known code for keeps its own
 *  message. */
export function saveFailure(e: unknown, file: string): Error {
  switch ((e as NodeJS.ErrnoException).code) {
    case 'EPERM':
    case 'EACCES':
    case 'EBUSY':
      return new Error(
        `The change was not saved: the data folder ${dirname(file)} or ${basename(file)} is read-only, or another program is using it.`,
      );
    case 'ENOSPC':
      return new Refusal('storage.full', 'The change was not saved: the disk is full.');
    default:
      return e instanceof Error ? e : new Error(String(e));
  }
}

export const writeTool: CoreTool = {
  title: 'Write a file',
  definition: {
    name: 'write',
    description:
      'Writes a whole file, creating parent folders. An existing file is overwritten only after you have read it in this session; use edit to change part of a file.',
    parameters: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'The root handle the path is inside' },
        path: { type: 'string', description: 'The path inside the root, or an absolute path' },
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
    const refusal = writeRefusal(resolved.root);
    if (refusal) throw new Error(refusal);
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
    await run.keepPrevious(target);
    await mkdir(dirname(target), { recursive: true });
    await atomicWrite(target, data);
    run.wrote(target);
    run.markRead(target);
    const mediaType = mediaTypeOf(target);
    const answer = text(`Wrote ${Buffer.byteLength(data)} bytes to ${target}`);
    if (mediaType.startsWith('image/'))
      answer.push(await run.spill(Buffer.from(data), basename(target), mediaType));
    return answer;
  },
};

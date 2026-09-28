/**
 * The panel's file browser: a listing, the head of one file, one file's
 * bytes for a preview, and the search behind the composer's mention
 * menu. A read's path follows `panelPath`.
 */
import { execFile } from 'node:child_process';
import { open, readdir, stat } from 'node:fs/promises';
import { parse } from 'node:path';
import { promisify } from 'node:util';
import { Hono } from 'hono';
import { mediaTypeOf, type FoundFiles, type FsListing, type FsRead } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { ProjectStore } from '../projects/projects.ts';
import { projectRoot, type Roots } from '../session/roots.ts';
import type { SessionStore } from '../session/store/store.ts';
import { rankMatches, walkRoot } from '../tools/walk.ts';
import { rangedBody } from './media.ts';
import { panelPath } from './panel-path.ts';
import { targetOf } from './target.ts';

const execFileAsync = promisify(execFile);

/** Only the head of a file is ever shown, so only the head is read. */
const HEAD_BYTES = 256 * 1024;

export interface FileRoutesOptions {
  levels: LevelStore;
  denyRead: string[];
  store: SessionStore;
  apps: AppCatalogue;
  projects: ProjectStore;
  roots: Roots;
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });

/** The refusal of a folder where a file was asked for. */
const NOT_A_FILE = 'This is a folder, not a file.';

/** A failed read of a folder or a file, in the panel's words; a failure
 *  the system names no code for keeps its own message. */
function readWords(e: unknown, what: 'folder' | 'file'): string {
  switch ((e as NodeJS.ErrnoException).code) {
    case 'ENOENT':
      return `This ${what} does not exist.`;
    case 'ENOTDIR':
      return 'This is a file, not a folder.';
    case 'EISDIR':
      return NOT_A_FILE;
    case 'EACCES':
    case 'EPERM':
      return `You do not have permission to open this ${what}.`;
    case 'EBUSY':
      return `Another program is using this ${what}.`;
    default:
      return e instanceof Error ? e.message : String(e);
  }
}

/** One read of the file system; its failure is refused in words. */
async function reading<T>(what: 'folder' | 'file', step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    throw new Refusal('invalid', readWords(e, what));
  }
}

/** The hidden entries of a folder on Windows, where the fact lives in a
 *  file attribute Node does not surface; the system's own tool answers,
 *  with the folder as its working directory so no name is expanded. */
async function hiddenIn(dir: string): Promise<Set<string>> {
  if (process.platform !== 'win32') return new Set();
  const { stdout } = await execFileAsync('cmd', ['/d', '/c', 'dir', '/a:h', '/b'], {
    cwd: dir,
    windowsHide: true,
  }).catch(() => ({ stdout: '' }));
  return new Set(
    stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );
}

export function fileRoutes(options: FileRoutesOptions): Hono<{ Variables: Variables }> {
  const { levels, denyRead } = options;
  const app = new Hono<{ Variables: Variables }>();

  // The search behind the composer's mention menu: paths relative to the
  // target's primary root, its project's folder or else its workspace,
  // answered with that root's handle, so a client never learns an
  // absolute path it did not already hold.
  app.get('/find', scoped('surface', 'realm'), async (c) => {
    const target = targetOf(
      { session: c.req.query('session'), app: c.req.query('app'), project: c.req.query('project') },
      c.get('caller'),
      options,
    );
    const root = target.project
      ? projectRoot(target.project.folder)
      : options.roots.rootsFor(target.app, target.agent, []).find((r) => r.kind === 'workspace');
    if (!root) throw new Refusal('refused', 'this agent has no workspace and no project to search');
    const limit = Number(c.req.query('limit') ?? 50);
    if (!Number.isInteger(limit) || limit < 1)
      throw new Refusal('invalid', 'limit is a positive integer');
    const { entries, truncated } = await walkRoot(root.path, denyRead);
    const found: FoundFiles = {
      root: root.handle,
      entries: rankMatches(entries, c.req.query('q') ?? '', root.path, limit),
      truncated,
    };
    return c.json(found);
  });

  app.use('*', scoped('surface'));

  const readable = (c: { req: { query(name: string): string | undefined } }): string =>
    panelPath(c, 'path', levels, denyRead);

  app.get('/list', async (c) => {
    const path = readable(c);
    const entries = await reading('folder', () => readdir(path, { withFileTypes: true }));
    const concealed = await hiddenIn(path);
    const shown = entries.filter((e) => !e.name.startsWith('.') && !concealed.has(e.name));
    const listing: FsListing = {
      path,
      root: parse(path).root,
      dirs: shown
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(byName),
      files: shown
        .filter((e) => e.isFile())
        .map((e) => e.name)
        .sort(byName),
    };
    return c.json(listing);
  });

  // A file whole, for the panel's preview, under the same deny list as
  // a read.
  app.get('/raw', async (c) => {
    const path = readable(c);
    const info = await reading('file', () => stat(path));
    if (!info.isFile()) throw new Refusal('invalid', NOT_A_FILE);
    c.header('content-type', mediaTypeOf(path));
    return rangedBody(c, path, info.size);
  });

  app.get('/read', async (c) => {
    const path = readable(c);
    const answer = await reading('file', async (): Promise<FsRead> => {
      const file = await open(path, 'r');
      try {
        const buffer = Buffer.alloc(HEAD_BYTES);
        const { bytesRead } = await file.read(buffer, 0, HEAD_BYTES, 0);
        const { size } = await file.stat();
        const head = buffer.subarray(0, bytesRead);
        return head.subarray(0, 8000).includes(0)
          ? { path, size, binary: true }
          : { path, size, binary: false, text: head.toString('utf8') };
      } finally {
        await file.close();
      }
    });
    return c.json(answer);
  });

  return app;
}

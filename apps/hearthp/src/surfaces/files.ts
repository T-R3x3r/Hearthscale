/**
 * The panel's file browser: a listing, the head of one file, one file's
 * bytes for a preview, and the search behind the composer's mention menu. The panel reads with the
 * person's own authority, so no read raises a card; a path in the
 * deny-read set is refused in words, unless the window's app is at Bypass
 * all permissions.
 */
import { execFile } from 'node:child_process';
import { open, readdir, stat } from 'node:fs/promises';
import { parse, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Hono } from 'hono';
import type { FoundFiles, FsListing, FsRead } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import { DENY_READ_WORDS } from '../consent/reach.ts';
import type { ProjectStore } from '../projects/projects.ts';
import { projectRoot, type Roots } from '../session/roots.ts';
import type { SessionStore } from '../session/store/store.ts';
import { isInsideAny } from '../tools/paths.ts';
import { rankMatches, walkRoot } from '../tools/walk.ts';
import { mediaTypeOf, rangedBody } from './media.ts';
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

  app.get('/list', async (c) => {
    const raw = c.req.query('path');
    const appId = c.req.query('app');
    if (!raw) throw new Refusal('invalid', 'path is required');
    if (!appId) throw new Refusal('invalid', 'app is required');
    // Resolved, because a client that walks up from `C:\Users` arrives at
    // `C:`, which names the drive's working directory, not its root.
    const path = resolve(raw);
    if (isInsideAny(path, denyRead) && levels.levelFor(appId) !== 'bypass') {
      throw new Refusal('refused', DENY_READ_WORDS);
    }
    let entries;
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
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
    const raw = c.req.query('path');
    const appId = c.req.query('app');
    if (!raw) throw new Refusal('invalid', 'path is required');
    if (!appId) throw new Refusal('invalid', 'app is required');
    const path = resolve(raw);
    if (isInsideAny(path, denyRead) && levels.levelFor(appId) !== 'bypass') {
      throw new Refusal('refused', DENY_READ_WORDS);
    }
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) throw new Refusal('invalid', `${path} is not a file`);
    c.header('content-type', mediaTypeOf(path));
    return rangedBody(c, path, info.size);
  });

  app.get('/read', async (c) => {
    const raw = c.req.query('path');
    const appId = c.req.query('app');
    if (!raw) throw new Refusal('invalid', 'path is required');
    if (!appId) throw new Refusal('invalid', 'app is required');
    const path = resolve(raw);
    if (isInsideAny(path, denyRead) && levels.levelFor(appId) !== 'bypass') {
      throw new Refusal('refused', DENY_READ_WORDS);
    }
    let answer: FsRead;
    try {
      const file = await open(path, 'r');
      try {
        const buffer = Buffer.alloc(HEAD_BYTES);
        const { bytesRead } = await file.read(buffer, 0, HEAD_BYTES, 0);
        const { size } = await file.stat();
        const head = buffer.subarray(0, bytesRead);
        answer = head.subarray(0, 8000).includes(0)
          ? { path, size, binary: true }
          : { path, size, binary: false, text: head.toString('utf8') };
      } finally {
        await file.close();
      }
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
    return c.json(answer);
  });

  return app;
}

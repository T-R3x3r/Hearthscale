/**
 * The panel's file browser: a listing, the head of one file, and the
 * search behind a session's workspace. The panel reads with the person's
 * own authority, so no read raises a card; a path in the deny-read set is
 * refused in words, unless the window's app is at Bypass all permissions.
 */
import { execFile } from 'node:child_process';
import { open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { parse, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Hono } from 'hono';
import type { FsListing, FsRead } from '@hearthscale/contract';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import { DENY_READ_WORDS, type Reach } from '../consent/reach.ts';
import type { SessionStore } from '../session/store/store.ts';
import { isInsideAny } from '../tools/paths.ts';
import { rankMatches, walkRoot } from '../tools/walk.ts';

const execFileAsync = promisify(execFile);

/** Only the head of a file is ever shown, so only the head is read. */
const HEAD_BYTES = 256 * 1024;

export interface FileRoutesOptions {
  reach: Reach;
  levels: LevelStore;
  denyRead: string[];
  store: SessionStore;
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
  const { reach, levels, denyRead, store } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/list', async (c) => {
    // Resolved, because a client that walks up from `C:\Users` arrives at
    // `C:`, which names the drive's working directory, not its root.
    const path = resolve(c.req.query('path') || parse(homedir()).root);
    const appId = c.req.query('app');
    if (!appId) throw new Refusal('invalid', 'app is required');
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

  // The search behind the composer's mention menu: workspace-relative
  // answers for one session, so a client never learns an absolute path
  // it did not already hold.
  app.get('/find', async (c) => {
    const sessionId = c.req.query('session');
    if (!sessionId) throw new Refusal('invalid', 'session is required');
    const summary = store.summary(sessionId);
    if (!summary) throw new Refusal('not-found', 'no such session');
    const workspace = reach.workspaceOf(summary.app);
    const limit = Number(c.req.query('limit') ?? 50);
    if (!Number.isInteger(limit) || limit < 1)
      throw new Refusal('invalid', 'limit is a positive integer');
    const { entries, truncated } = await walkRoot(workspace, denyRead);
    return c.json({
      entries: rankMatches(entries, c.req.query('q') ?? '', workspace, limit),
      truncated,
    });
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

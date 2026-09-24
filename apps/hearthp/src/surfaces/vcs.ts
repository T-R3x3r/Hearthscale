/**
 * The version-control routes behind the diff panel: what `git` says about
 * a folder, the branches a comparison may use, and one scope's patch.
 * Every read is inside the root set or raises the `root` card.
 */
import { resolve } from 'node:path';
import { Hono } from 'hono';
import type { VcsDiffQuery } from '@hearthscale/contract';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import { Reach } from '../consent/reach.ts';
import { diffOf, refsOf, repoAt } from '../env/vcs.ts';

/** A ref name as `git check-ref-format` allows it, without the flags a
 *  value could smuggle in. */
const REF_NAME = /^[^\s~^:?*[\\]+$/;

export function vcsRoutes(reach: Reach): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  const folder = (
    c: { req: { query(name: string): string | undefined } },
    name: string,
  ): string => {
    const raw = c.req.query(name);
    const appId = c.req.query('app');
    if (!raw) throw new Refusal('invalid', `${name} is required`);
    if (!appId) throw new Refusal('invalid', 'app is required');
    const path = resolve(raw);
    const verdict = reach.check(path, appId, 'folder');
    if (verdict !== 'ok') throw new Refusal('refused', Reach.words(verdict));
    return path;
  };

  app.get('/repo', async (c) => {
    const path = folder(c, 'path');
    try {
      const head = await repoAt(path, c.req.raw.signal);
      return head
        ? c.json(head)
        : c.json({ error: 'not-a-repo', message: 'This folder is not in a git repository.' }, 404);
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  });

  app.get('/refs', async (c) => {
    const root = folder(c, 'root');
    try {
      return c.json(await refsOf(root, c.req.raw.signal));
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  });

  app.get('/diff', async (c) => {
    const root = folder(c, 'root');
    const scope = c.req.query('scope');
    if (scope !== 'working' && scope !== 'staged' && scope !== 'branch') {
      throw new Refusal('invalid', 'scope is working, staged or branch');
    }
    const base = c.req.query('base');
    if (scope === 'branch' && !base) throw new Refusal('invalid', 'base is required');
    if (base !== undefined && (!REF_NAME.test(base) || base.startsWith('-'))) {
      throw new Refusal('invalid', 'base is not a ref name');
    }
    const query: VcsDiffQuery = {
      root,
      scope,
      ...(base && { base }),
      paths: (c.req.queries('paths') ?? []).filter((p) => !p.startsWith('-')),
    };
    try {
      return c.json(await diffOf(query, c.req.raw.signal));
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  });

  return app;
}

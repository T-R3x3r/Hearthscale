/**
 * The version-control routes behind the diff panel: what `git` says about
 * a folder, the branches a comparison may use, and one scope's patch.
 * A read's path follows `panelPath`.
 */
import { Hono } from 'hono';
import type { VcsDiffQuery } from '@hearthscale/contract';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, refusing, scoped, type Variables } from '../authority/principals.ts';
import { diffOf, refsOf, repoAt } from '../env/vcs.ts';
import { panelPath } from './panel-path.ts';

/** A ref name as `git check-ref-format` allows it, without the flags a
 *  value could smuggle in. */
const REF_NAME = /^[^\s~^:?*[\\]+$/;

export interface VcsRoutesOptions {
  levels: LevelStore;
  denyRead: string[];
}

export function vcsRoutes(options: VcsRoutesOptions): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  const folder = (c: { req: { query(name: string): string | undefined } }, name: string): string =>
    panelPath(c, name, options.levels, options.denyRead);

  app.get('/repo', async (c) => {
    const path = folder(c, 'path');
    return c.json(await refusing('invalid', () => repoAt(path, c.req.raw.signal)));
  });

  app.get('/refs', async (c) => {
    const root = folder(c, 'root');
    return c.json(await refusing('invalid', () => refsOf(root, c.req.raw.signal)));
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
    return c.json(await refusing('invalid', () => diffOf(query, c.req.raw.signal)));
  });

  return app;
}

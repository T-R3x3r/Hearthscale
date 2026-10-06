/**
 * The version-control routes behind the diff panel and a view's reads of
 * its app's repositories: what `git` says about a folder, the branches a
 * comparison may use, one scope's patch, and one file whole as the
 * scope's new side holds it.
 * A read's path follows `panelPath`, and so does every path inside the
 * repository a read names; a patch leaves out what the deny-read set holds
 * and says how many changed files that is. `git` reads a whole repository
 * wherever in it a read starts, so a view reads only a repository whose
 * top lies inside its app's mounts.
 */
import { relative, resolve, sep } from 'node:path';
import { Hono, type Context } from 'hono';
import type { VcsDiffQuery, VcsFileQuery } from '@hearthscale/contract';
import { Refusal, refusing, scoped, type Variables } from '../authority/principals.ts';
import { diffOf, fileOf, refsOf, repoAt, topOf } from '../env/vcs.ts';
import { isInside } from '../tools/paths.ts';
import {
  deniedFor,
  outsideMounts,
  panelPath,
  reading,
  refuseDenied,
  type PanelReach,
} from './panel-path.ts';

/** The refusal of a repository a view reads that reaches past its app's
 *  mounts. */
const PAST_MOUNTS_WORDS =
  'This folder belongs to a repository that reaches past the folders the person gave this app.';

/** A ref name as `git check-ref-format` allows it, without the flags a
 *  value could smuggle in. */
const REF_NAME = /^[^\s~^:?*[\\]+$/;

export function vcsRoutes(options: PanelReach): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'view'));

  const folder = (c: Context<{ Variables: Variables }>, name: string): string =>
    panelPath(c, name, options);
  /** A repository's root as `folder` reads it, and for a view, refused
   *  when the repository's top lies outside its app's mounts. */
  const repository = async (c: Context<{ Variables: Variables }>): Promise<string> => {
    const root = folder(c, 'root');
    const caller = c.get('caller');
    if (caller.scope === 'view') {
      const top = await refusing('invalid', () => topOf(root, c.req.raw.signal));
      if (top !== null && outsideMounts(caller, top, c.req.query('app')!, options)) {
        throw new Refusal('refused', PAST_MOUNTS_WORDS);
      }
    }
    return root;
  };
  /** The deny-read set of the window's app; `folder` runs first and
   *  requires the app. */
  const denied = (c: { req: { query(name: string): string | undefined } }): string[] =>
    deniedFor(c.req.query('app')!, options.levels, options.denyRead);

  const scopeOf = (c: { req: { query(name: string): string | undefined } }) => {
    const scope = c.req.query('scope');
    if (scope !== 'working' && scope !== 'staged' && scope !== 'branch') {
      throw new Refusal('invalid', 'scope is working, staged or branch');
    }
    return scope;
  };

  app.get('/repo', async (c) => {
    const path = folder(c, 'path');
    const repo = await refusing('invalid', () => repoAt(path, c.req.raw.signal));
    if (repo && outsideMounts(c.get('caller'), repo.root, c.req.query('app')!, options)) {
      throw new Refusal('refused', PAST_MOUNTS_WORDS);
    }
    return c.json(repo);
  });

  app.get('/refs', async (c) => {
    const root = await repository(c);
    return c.json(await refusing('invalid', () => refsOf(root, c.req.raw.signal)));
  });

  app.get('/diff', async (c) => {
    const root = await repository(c);
    const scope = scopeOf(c);
    const base = c.req.query('base');
    if (scope === 'branch' && !base) throw new Refusal('invalid', 'base is required');
    if (base !== undefined && (!REF_NAME.test(base) || base.startsWith('-'))) {
      throw new Refusal('invalid', 'base is not a ref name');
    }
    const hidden = denied(c);
    const paths = (c.req.queries('paths') ?? []).filter((p) => !p.startsWith('-'));
    for (const path of paths) refuseDenied(resolve(root, path), hidden);
    const query: VcsDiffQuery = { root, scope, ...(base && { base }), paths };
    return c.json(await refusing('invalid', () => diffOf(query, hidden, c.req.raw.signal)));
  });

  app.get('/file', async (c) => {
    const root = await repository(c);
    const scope = scopeOf(c);
    const raw = c.req.query('path');
    if (!raw) throw new Refusal('invalid', 'path is required');
    const full = resolve(root, raw);
    if (full === root || !isInside(full, root)) {
      throw new Refusal('invalid', 'path is not inside the repository');
    }
    refuseDenied(full, denied(c));
    const query: VcsFileQuery = { root, scope, path: relative(root, full).split(sep).join('/') };
    return c.json(await reading('file', () => fileOf(query, c.req.raw.signal)));
  });

  return app;
}

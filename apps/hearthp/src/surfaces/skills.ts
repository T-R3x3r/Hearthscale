/**
 * The skills route: every skill this machine holds, the person's own
 * folder and each enabled app's, with the names two folders claim; or,
 * for the composer's target, exactly the skills its agent carries.
 */
import { Hono } from 'hono';
import { join } from 'node:path';
import type { SkillIndex, SkillRow } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { ProjectStore } from '../projects/projects.ts';
import { mergeSkills, scanSkills } from '../session/skills.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { TurnRunner } from '../session/turn.ts';
import { targetOf } from './target.ts';

export interface SkillRoutesOptions {
  apps: AppCatalogue;
  store: SessionStore;
  projects: ProjectStore;
  turns: TurnRunner;
  /** `<data>/skills`, the person's own folder. */
  personDir: string;
}

/** Every skills folder an app's manifest names, once each. */
export function appSkillFolders(apps: AppCatalogue, id: string): string[] {
  const manifest = apps.manifest(id);
  const dir = apps.dir(id);
  if (!manifest || !dir) return [];
  const folders = new Set<string>();
  for (const block of [manifest.agent, ...Object.values(manifest.agents ?? {})]) {
    for (const folder of block?.skills ?? []) folders.add(folder);
  }
  for (const folder of manifest.capabilities?.skills ?? []) folders.add(folder);
  return [...folders].map((folder) => join(dir, folder));
}

export function skillRoutes(options: SkillRoutesOptions): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  app.get('/', async (c) => {
    const query = {
      session: c.req.query('session'),
      app: c.req.query('app'),
      project: c.req.query('project'),
    };
    if (query.session || query.app) {
      const target = targetOf(query, c.get('caller'), options);
      const skills: SkillRow[] = await options.turns.skillsOf(target.app, target.agent);
      return c.json(skills);
    }
    if (c.get('caller').scope !== 'surface')
      throw new Refusal('scope', 'every skill on this machine is not open to the realm scope');
    const lists: SkillRow[][] = [];
    for (const record of options.apps.records()) {
      if (record.state !== 'enabled') continue;
      for (const folder of appSkillFolders(options.apps, record.id)) {
        lists.push(await scanSkills(folder, { source: 'app', app: record.id }));
      }
    }
    lists.push(await scanSkills(options.personDir, { source: 'user' }));
    const index: SkillIndex = mergeSkills(lists);
    return c.json(index);
  });

  return app;
}

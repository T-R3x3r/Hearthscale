/**
 * The skills route: every skill this machine holds, the person's own
 * folder and each enabled app's, with the names two folders claim.
 */
import { Hono } from 'hono';
import { join } from 'node:path';
import type { SkillIndex, SkillRow } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { scoped, type Variables } from '../authority/principals.ts';
import { mergeSkills, scanSkills } from '../session/skills.ts';

export interface SkillRoutesOptions {
  apps: AppCatalogue;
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
  app.use('*', scoped('surface'));

  app.get('/', async (c) => {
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

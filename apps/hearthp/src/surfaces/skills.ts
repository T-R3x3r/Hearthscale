/**
 * The skills route: every skill this machine holds, the person's own
 * folder and each enabled app's, with the names two folders claim and
 * whether each is on; or, for the composer's target, exactly the skills
 * its agent carries. One skill, by its owner and name, is read whole or
 * switched on or off.
 */
import { Hono } from 'hono';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SkillDetail, SkillIndex, SkillRow } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { ProjectStore } from '../projects/projects.ts';
import { mergeSkills, scanSkills, type SkillSwitches } from '../session/skills.ts';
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
  switches: SkillSwitches;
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

  /** Every skill folder's rows, each app's before the person's, as set. */
  const everySkill = async (): Promise<SkillRow[][]> => {
    const lists: SkillRow[][] = [];
    for (const record of options.apps.records()) {
      if (record.state !== 'enabled') continue;
      for (const folder of appSkillFolders(options.apps, record.id)) {
        lists.push(await scanSkills(folder, { source: 'app', app: record.id }));
      }
    }
    lists.push(await scanSkills(options.personDir, { source: 'user' }));
    return lists.map((rows) => rows.map((row) => options.switches.mark(row)));
  };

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
    const index: SkillIndex = mergeSkills(await everySkill());
    return c.json(index);
  });

  /** One owner's skill by name, from every skill folder. */
  const skillOf = async (owner: string, name: string): Promise<SkillRow> => {
    const row = (await everySkill())
      .flat()
      .find((r) => (r.app ?? 'user') === owner && r.name === name);
    if (!row) throw new Refusal('not-found', `no skill ${name} of ${owner}`);
    return row;
  };

  app.get('/:owner/:name', async (c) => {
    if (c.get('caller').scope !== 'surface')
      throw new Refusal('scope', 'reading a skill is not open to the realm scope');
    const skill = await skillOf(c.req.param('owner'), c.req.param('name'));
    const text = await readFile(join(skill.path, 'SKILL.md'), 'utf8');
    const detail: SkillDetail = { skill, text };
    return c.json(detail);
  });

  app.patch('/:owner/:name', async (c) => {
    if (c.get('caller').scope !== 'surface')
      throw new Refusal('scope', 'switching a skill is not open to the realm scope');
    const owner = c.req.param('owner');
    const name = c.req.param('name');
    const body = (await c.req.json().catch(() => ({}))) as { enabled?: unknown };
    if (typeof body.enabled !== 'boolean') throw new Refusal('invalid', 'enabled is true or false');
    await skillOf(owner, name);
    await options.switches.set(owner, name, body.enabled);
    return c.json({ ok: true });
  });

  return app;
}

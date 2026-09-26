/**
 * The project routes: the list per app, create, rename and instructions,
 * delete. A realm reads its own app's projects; only a surface changes
 * them. A deleted project's conversations stay, filed under no project.
 */
import { Hono } from 'hono';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { EventBus } from '../session/bus.ts';
import type { SessionStore } from '../session/store/store.ts';

export interface ProjectRoutesOptions {
  projects: ProjectStore;
  apps: AppCatalogue;
  bus: EventBus;
  store: SessionStore;
}

export function projectRoutes(options: ProjectRoutesOptions): Hono<{ Variables: Variables }> {
  const { projects, apps, bus } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  const surfaceOnly = (c: { get(key: 'caller'): Variables['caller'] }) => {
    if (c.get('caller').scope !== 'surface')
      throw new Refusal('scope', 'this route is not open to the realm scope');
  };

  app.get('/', (c) => {
    const caller = c.get('caller');
    const appId = caller.scope === 'realm' ? caller.realm!.app : c.req.query('app');
    return c.json(projects.list(appId || undefined));
  });

  app.post('/', async (c) => {
    surfaceOnly(c);
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; name?: unknown };
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    if (typeof body.name !== 'string' || !body.name.trim())
      throw new Refusal('invalid', 'name is required');
    ownApp(c.get('caller'), body.app);
    const manifest = apps.manifest(body.app);
    if (!manifest?.agent?.projects) {
      throw new Refusal(
        'refused',
        `${manifest?.name ?? body.app} does not file sessions into projects`,
      );
    }
    try {
      const project = await projects.create(body.app, body.name.trim());
      bus.emit({ type: 'project.changed' });
      return c.json(project, 201);
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  });

  app.patch('/:id', async (c) => {
    surfaceOnly(c);
    const id = c.req.param('id');
    if (!projects.get(id)) throw new Refusal('not-found', 'no such project');
    const body = (await c.req.json().catch(() => ({}))) as {
      name?: unknown;
      instructions?: unknown;
      rank?: unknown;
    };
    if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim()))
      throw new Refusal('invalid', 'name is a string');
    if (body.instructions !== undefined && typeof body.instructions !== 'string')
      throw new Refusal('invalid', 'instructions is a string');
    if (body.rank !== undefined && typeof body.rank !== 'number')
      throw new Refusal('invalid', 'rank is a number');
    try {
      if (typeof body.name === 'string') await projects.rename(id, body.name.trim());
      const patch = {
        ...(typeof body.instructions === 'string' && { instructions: body.instructions }),
        ...(typeof body.rank === 'number' && { rank: body.rank }),
      };
      const project = Object.keys(patch).length
        ? await projects.update(id, patch)
        : projects.get(id);
      bus.emit({ type: 'project.changed' });
      return c.json(project);
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  });

  app.delete('/:id', async (c) => {
    surfaceOnly(c);
    const id = c.req.param('id');
    const project = projects.get(id);
    if (!project) throw new Refusal('not-found', 'no such project');
    const by = c.get('caller').principal;
    const members = [
      ...options.store.list({ app: project.app }),
      ...options.store.list({ app: project.app, archived: true }),
    ].filter((s) => s.project === id);
    for (const session of members) {
      bus.emit({
        type: 'entry',
        entry: await options.store.append(
          session.id,
          {
            type: 'session.filing',
            project: null,
            pinned: session.pinned,
            archived: session.archived,
            rank: session.rank,
          },
          { by, origin: 'user' },
        ),
      });
      bus.emit({ type: 'session.changed', session: session.id });
    }
    await projects.delete(id);
    bus.emit({ type: 'project.changed' });
    return c.json({ deleted: true });
  });

  return app;
}

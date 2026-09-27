/**
 * The memory routes: the switch, the user-wide stores per app, and the
 * files of every store for the person to read, edit, delete and undo.
 */
import { Hono } from 'hono';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { AuthorityLog } from '../authority/log.ts';
import type { Memory } from '../session/memory.ts';

export interface MemoryRoutesOptions {
  memory: Memory;
  authority: AuthorityLog;
}

export function memoryRoutes(options: MemoryRoutesOptions): Hono<{ Variables: Variables }> {
  const { memory, authority } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  const named = (value: unknown): string => {
    if (typeof value !== 'string' || !value.trim())
      throw new Refusal('invalid', 'name is required');
    return value;
  };
  const failing = async <T>(step: () => Promise<T>): Promise<T> => {
    try {
      return await step();
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  };

  app.get('/', async (c) =>
    c.json({
      enabled: memory.enabled(),
      userWide: memory.userWide(),
      stores: await memory.stores(),
    }),
  );

  app.put('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      enabled?: unknown;
      userWide?: unknown;
    };
    const by = c.get('caller').principal;
    if (body.enabled !== undefined) {
      if (typeof body.enabled !== 'boolean') throw new Refusal('invalid', 'enabled is a boolean');
      await memory.setEnabled(body.enabled);
      await authority.append(by, { type: 'memory.switched', enabled: body.enabled });
    }
    if (body.userWide !== undefined) {
      const u = body.userWide as { app?: unknown; on?: unknown };
      if (typeof u?.app !== 'string' || typeof u.on !== 'boolean')
        throw new Refusal('invalid', 'userWide is { app, on }');
      await failing(() => memory.setUserWide(u.app as string, u.on as boolean));
      await authority.append(by, { type: 'memory.userWide', app: u.app, on: u.on });
    }
    return c.json({ enabled: memory.enabled(), userWide: memory.userWide() });
  });

  app.get('/:app/:scope/file', async (c) =>
    c.json({
      text: await failing(() =>
        memory.read(c.req.param('app'), c.req.param('scope'), named(c.req.query('name'))),
      ),
    }),
  );

  app.put('/:app/:scope/file', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; text?: unknown };
    if (typeof body.text !== 'string') throw new Refusal('invalid', 'text is a string');
    await failing(() =>
      memory.write(c.req.param('app'), c.req.param('scope'), named(body.name), body.text as string),
    );
    return c.json({ written: true });
  });

  app.delete('/:app/:scope/file', async (c) => {
    await failing(() =>
      memory.delete(c.req.param('app'), c.req.param('scope'), named(c.req.query('name'))),
    );
    return c.json({ deleted: true });
  });

  app.post('/:app/:scope/undo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown };
    await failing(() => memory.undo(c.req.param('app'), c.req.param('scope'), named(body.name)));
    return c.json({ restored: true });
  });

  return app;
}

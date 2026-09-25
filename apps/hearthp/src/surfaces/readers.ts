/**
 * The reader routes: every claim with its promotion and whether it is
 * live, and the person's promote and demote.
 */
import { Hono } from 'hono';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { Readers } from '../readers/readers.ts';

export function readerRoutes(readers: Readers): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  const claim = async (c: {
    req: { json(): Promise<unknown> };
  }): Promise<{ app: string; extension: string }> => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; extension?: unknown };
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    if (typeof body.extension !== 'string' || !body.extension.startsWith('.'))
      throw new Refusal('invalid', 'extension is required, with its dot');
    return { app: body.app, extension: body.extension };
  };

  app.get('/', (c) => c.json(readers.claims()));

  app.post('/promote', async (c) => {
    const { app: id, extension } = await claim(c);
    try {
      await readers.promote(id, extension, c.get('caller').principal);
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
    return c.json({ promoted: true });
  });

  app.post('/demote', async (c) => {
    const { app: id, extension } = await claim(c);
    await readers.demote(id, extension, c.get('caller').principal);
    return c.json({ promoted: false });
  });

  return app;
}

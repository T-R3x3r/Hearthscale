/**
 * The app routes: the catalogue, one record, and the enable act that
 * accepts an app's consent facts.
 */
import { Hono } from 'hono';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';

export function appRoutes(apps: AppCatalogue): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/', (c) => c.json(apps.records()));

  app.get('/:id', (c) => {
    const record = apps.record(c.req.param('id'));
    if (!record) throw new Refusal('not-found', `no app "${c.req.param('id')}"`);
    return c.json(record);
  });

  app.post('/:id/enable', async (c) => {
    const id = c.req.param('id');
    if (!apps.record(id)) throw new Refusal('not-found', `no app "${id}"`);
    try {
      return c.json(await apps.enable(id, c.get('caller').principal));
    } catch (e) {
      throw new Refusal('refused', e instanceof Error ? e.message : String(e));
    }
  });

  return app;
}

/**
 * The Marketplace routes: the catalogue in force, one refresh, and an
 * install with the recommended ids the person ticked on the confirm.
 */
import { Hono } from 'hono';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { Market } from '../market/market.ts';

export function marketRoutes(market: Market): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/', (c) => c.json(market.list()));

  app.post('/refresh', async (c) => {
    try {
      return c.json(await market.refresh());
    } catch (e) {
      throw new Refusal('refused', e instanceof Error ? e.message : String(e));
    }
  });

  /** `enable: false` lands the package without enabling it: the install
   *  a person accepted from an agent's suggestion, whose facts they have
   *  not seen, waits on its enable card. */
  app.post('/install/:id', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      recommends?: unknown;
      enable?: unknown;
    };
    const recommends = Array.isArray(body.recommends)
      ? body.recommends.filter((r): r is string => typeof r === 'string')
      : [];
    try {
      await market.install(
        c.req.param('id'),
        c.get('caller').principal,
        recommends,
        body.enable !== false,
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Refusal(message === 'market.busy' ? 'busy' : 'refused', message);
    }
    return c.json({ installed: true });
  });

  return app;
}
